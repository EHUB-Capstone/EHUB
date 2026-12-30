using EHub.Application.Common.Interfaces.Persistence;
using Microsoft.EntityFrameworkCore;

namespace EHub.Application.Features.Chat;

/// <summary>
/// The active members of one group, looked up by account id. It lets a message carry the sender's member id and
/// nickname so the client never needs other people's account ids to show or mention them.
/// </summary>
public sealed class ChatMemberDirectory
{
    public static readonly ChatMemberDirectory Empty = new(new Dictionary<Guid, Entry>());

    private readonly IReadOnlyDictionary<Guid, Entry> _byAccountId;

    private ChatMemberDirectory(IReadOnlyDictionary<Guid, Entry> byAccountId) => _byAccountId = byAccountId;

    public sealed record Entry(Guid MemberId, string? Nickname);

    public Entry? Find(Guid accountId) => _byAccountId.GetValueOrDefault(accountId);

    public static async Task<ChatMemberDirectory> LoadAsync(
        IApplicationDbContext context, Guid chatGroupId, CancellationToken cancellationToken)
    {
        var rows = await context.ChatGroupMembers.AsNoTracking()
            .Where(member => member.ChatGroupId == chatGroupId && member.IsActive && !member.IsDeleted)
            .Select(member => new
            {
                member.Id,
                AccountId = member.UserId ?? (member.Student != null ? member.Student.UserId : null),
                member.Nickname
            })
            .ToListAsync(cancellationToken);

        var map = new Dictionary<Guid, Entry>();
        foreach (var row in rows)
        {
            if (row.AccountId.HasValue)
            {
                map.TryAdd(row.AccountId.Value, new Entry(row.Id, row.Nickname));
            }
        }

        return new ChatMemberDirectory(map);
    }
}
