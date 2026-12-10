using EHub.Application.Common.Interfaces.Persistence;
using EHub.Contracts.Chat;
using EHub.Domain.Entities;
using EHub.Domain.Enums;
using EHub.Shared.Constants;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using Microsoft.EntityFrameworkCore;

namespace EHub.Application.Features.Chat.GetMyChatGroups;

public sealed class GetMyChatGroupsQueryHandler(IApplicationDbContext context) : IGetMyChatGroupsQueryHandler
{
    private const int MaxGroups = 200;
    private const int LastMessageToleranceSeconds = 5;

    public async Task<Result<IReadOnlyList<ChatGroupResponse>>> HandleAsync(
        Guid userId,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default)
    {
        if (userId == Guid.Empty)
        {
            return Result.Failure<IReadOnlyList<ChatGroupResponse>>(
                ErrorCodes.CommonUnauthorizedError,
                "A signed-in user is required.");
        }

        // Visibility must match ChatReadAccessHandler: Admin sees all, Lecturer sees assigned
        // classes, everyone else needs an active membership.
        var isAdmin = roles.Contains(SystemRoles.Admin, StringComparer.OrdinalIgnoreCase);
        var isLecturer = roles.Contains(SystemRoles.Lecturer, StringComparer.OrdinalIgnoreCase);

        IQueryable<ChatGroup> visible = context.ChatGroups.AsNoTracking();
        if (!isAdmin)
        {
            visible = isLecturer
                ? visible.Where(group =>
                    group.Class.PrimaryLecturerId == userId ||
                    group.Class.ClassLecturers.Any(item => item.LecturerId == userId))
                : visible.Where(group => group.Members.Any(member =>
                    member.IsActive &&
                    !member.IsDeleted &&
                    (member.UserId == userId || (member.Student != null && member.Student.UserId == userId))));
        }

        // Postgres sorts NULL first on DESC, so groups without messages are pushed last explicitly.
        var rows = await visible
            .OrderByDescending(group => group.LastMessageAt.HasValue)
            .ThenByDescending(group => group.LastMessageAt)
            .ThenBy(group => group.GroupType)
            .ThenBy(group => group.GroupName)
            .Take(MaxGroups)
            .Select(group => new
            {
                group.Id,
                group.GroupName,
                group.GroupType,
                group.ClassId,
                ClassCode = group.Class.ClassCode,
                group.TeamId,
                TeamName = group.Team != null ? group.Team.TeamName : null,
                group.IsReadOnly,
                group.LastMessageAt,
                MemberCount = group.Members.Count(member => member.IsActive && !member.IsDeleted)
            })
            .ToListAsync(cancellationToken);

        var activeGroupIds = rows.Where(row => row.LastMessageAt.HasValue).Select(row => row.Id).ToList();
        var lastByGroup = await LoadLastMessagesAsync(activeGroupIds, cancellationToken);

        var unreadByGroup = await CountUnreadAsync(userId, activeGroupIds, cancellationToken);

        IReadOnlyList<ChatGroupResponse> response = rows
            .Select(row => new ChatGroupResponse
            {
                Id = row.Id,
                GroupName = row.GroupName,
                GroupType = row.GroupType.ToString(),
                ClassId = row.ClassId,
                ClassCode = row.ClassCode,
                TeamId = row.TeamId,
                TeamName = row.TeamName,
                IsReadOnly = row.IsReadOnly,
                MemberCount = row.MemberCount,
                UnreadCount = unreadByGroup.GetValueOrDefault(row.Id),
                LastMessageAt = row.LastMessageAt,
                LastMessage = lastByGroup.TryGetValue(row.Id, out var last)
                    ? new ChatLastMessageResponse
                    {
                        // Revoked content must not leak into the preview.
                        Text = last.IsRevoked ? null : last.Text,
                        SenderName = last.SenderName,
                        MessageType = last.MessageType.ToString(),
                        IsRevoked = last.IsRevoked,
                        CreatedAt = last.CreatedAt
                    }
                    : null
            })
            .ToList();

        return Result.Success(response);
    }


    private sealed record LastMessageRow(
        Guid ChatGroupId, string? Text, string SenderName, ChatMessageType MessageType, bool IsRevoked, DateTime CreatedAt);

    /// <summary>
    /// Latest message per group without a window function over the whole table: only rows at or after the
    /// group's own LastMessageAt (minus a small tolerance, see ChatGroup.LastMessageAt) are read, which the
    /// (chat_group_id, created_at) index serves directly. The newest one wins in memory.
    /// </summary>
    private async Task<Dictionary<Guid, LastMessageRow>> LoadLastMessagesAsync(
        List<Guid> groupIds,
        CancellationToken cancellationToken)
    {
        if (groupIds.Count == 0)
        {
            return [];
        }

        var candidates = await (
                from message in context.ChatMessages.AsNoTracking()
                join chatGroup in context.ChatGroups.AsNoTracking() on message.ChatGroupId equals chatGroup.Id
                where groupIds.Contains(message.ChatGroupId)
                      && chatGroup.LastMessageAt != null
                      && message.CreatedAt >= chatGroup.LastMessageAt.Value.AddSeconds(-LastMessageToleranceSeconds)
                select new LastMessageRow(
                    message.ChatGroupId,
                    message.Text,
                    message.SenderName,
                    message.MessageType,
                    message.IsRevoked,
                    message.CreatedAt))
            .ToListAsync(cancellationToken);

        return candidates
            .GroupBy(item => item.ChatGroupId)
            .ToDictionary(grouped => grouped.Key, grouped => grouped.MaxBy(item => item.CreatedAt)!);
    }

    /// <summary>
    /// One grouped query. Only groups whose LastMessageAt is newer than the caller's read pointer
    /// are scanned, so quiet groups cost nothing. The pointer falls back to JoinedAt so a new member
    /// does not see the whole backlog as unread.
    /// </summary>
    private async Task<Dictionary<Guid, int>> CountUnreadAsync(
        Guid userId,
        List<Guid> candidateGroupIds,
        CancellationToken cancellationToken)
    {
        if (candidateGroupIds.Count == 0)
        {
            return [];
        }

        var memberships = context.ActiveChatMembershipsOf(userId);

        return await (
                from message in context.ChatMessages.AsNoTracking()
                join member in memberships on message.ChatGroupId equals member.ChatGroupId
                where candidateGroupIds.Contains(message.ChatGroupId)
                      && member.ChatGroup.LastMessageAt > (member.LastReadAt ?? member.JoinedAt)
                      && message.CreatedAt > (member.LastReadAt ?? member.JoinedAt)
                      && message.SenderUserId != userId
                      && !message.IsRevoked
                group message by message.ChatGroupId into grouped
                select new { GroupId = grouped.Key, Count = grouped.Select(item => item.Id).Distinct().Count() })
            .ToDictionaryAsync(item => item.GroupId, item => item.Count, cancellationToken);
    }
}
