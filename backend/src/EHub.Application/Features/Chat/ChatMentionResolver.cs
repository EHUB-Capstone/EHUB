using EHub.Application.Common.Interfaces.Persistence;
using EHub.Contracts.Chat;
using Microsoft.EntityFrameworkCore;

namespace EHub.Application.Features.Chat;

/// <summary>
/// Keeps only mentions of people who really belong to the group, and replaces the client-supplied name with the
/// server's (nickname first). A client cannot tag an outsider or forge how a member is displayed.
/// </summary>
public sealed class ChatMentionResolver(IApplicationDbContext context)
{
    public async Task<IReadOnlyList<ChatMentionResponse>> ResolveAsync(
        Guid chatGroupId,
        IEnumerable<ChatMentionRequest>? requested,
        CancellationToken cancellationToken)
    {
        var ids = (requested ?? [])
            .Where(item => item.UserId.HasValue)
            .Select(item => item.UserId!.Value)
            .Distinct()
            .Take(ChatMessageRules.MaxMentions)
            .ToList();

        if (ids.Count == 0)
        {
            return [];
        }

        var members = await context.ChatGroupMembers.AsNoTracking()
            .Where(member => member.ChatGroupId == chatGroupId && member.IsActive && !member.IsDeleted)
            .Select(member => new
            {
                AccountId = member.UserId ?? (member.Student != null ? member.Student.UserId : null),
                member.Nickname,
                StudentName = member.Student != null ? member.Student.FullName : null,
                UserName = member.User != null ? member.User.FullName : null
            })
            .ToListAsync(cancellationToken);

        return members
            .Where(member => member.AccountId.HasValue && ids.Contains(member.AccountId.Value))
            .GroupBy(member => member.AccountId!.Value)
            .Select(group => group.First())
            .Select(member => new ChatMentionResponse
            {
                UserId = member.AccountId,
                Name = member.Nickname ?? member.StudentName ?? member.UserName ?? "Member"
            })
            .ToList();
    }
}
