using EHub.Application.Common.Interfaces.Persistence;
using EHub.Contracts.Chat;
using EHub.Shared.Constants;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using Microsoft.EntityFrameworkCore;

namespace EHub.Application.Features.Chat.GetChatMembers;

public sealed class GetChatMembersQueryHandler(
    IApplicationDbContext context,
    ChatReadAccessHandler access) : IGetChatMembersQueryHandler
{
    public async Task<Result<ChatMembersResponse>> HandleAsync(
        Guid chatGroupId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default)
    {
        if (userId == Guid.Empty)
        {
            return Result.Failure<ChatMembersResponse>(
                ErrorCodes.CommonUnauthorizedError,
                "A signed-in user is required.");
        }

        if (!await access.CanReadAsync(chatGroupId, userId, roles, cancellationToken))
        {
            return Result.Failure<ChatMembersResponse>(
                ErrorCodes.ClassAccessDenied,
                "You cannot access this chat group.");
        }

        // Email is personal data: only staff who manage the class may see it.
        var canViewEmail =
            roles.Contains(SystemRoles.Admin, StringComparer.OrdinalIgnoreCase) ||
            roles.Contains(SystemRoles.Lecturer, StringComparer.OrdinalIgnoreCase);

        var rows = await context.ChatGroupMembers.AsNoTracking()
            .Where(member => member.ChatGroupId == chatGroupId && member.IsActive)
            .Select(member => new
            {
                member.Id,
                AccountId = member.UserId ?? (member.Student != null ? member.Student.UserId : null),
                member.StudentId,
                StudentCode = member.Student != null ? member.Student.RollNumber : null,
                StudentName = member.Student != null ? member.Student.FullName : null,
                StudentEmail = member.Student != null ? member.Student.Email : null,
                UserName = member.User != null ? member.User.FullName : null,
                UserEmail = member.User != null ? member.User.Email : null,
                member.Role,
                member.Nickname
            })
            .ToListAsync(cancellationToken);

        var members = rows
            .Select(row => new ChatMemberResponse
            {
                Id = row.Id,
                // A user id is already visible as a message sender id, and the client needs it to
                // resolve nicknames and mentions, so it is returned to every member.
                UserId = row.AccountId,
                StudentId = row.StudentId,
                StudentCode = row.StudentCode,
                DisplayName = row.StudentName ?? row.UserName ?? "Member",
                Email = canViewEmail ? row.StudentEmail ?? row.UserEmail : null,
                Role = row.Role.ToString().ToUpperInvariant(),
                Nickname = row.Nickname,
                IsCurrentUser = row.AccountId == userId
            })
            .OrderBy(member => member.DisplayName, StringComparer.CurrentCultureIgnoreCase)
            .ToList();

        return Result.Success(new ChatMembersResponse { Members = members });
    }
}
