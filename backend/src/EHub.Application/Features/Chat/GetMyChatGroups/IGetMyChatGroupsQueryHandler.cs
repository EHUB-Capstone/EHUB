using EHub.Contracts.Chat;
using EHub.Shared.Results;

namespace EHub.Application.Features.Chat.GetMyChatGroups;

public interface IGetMyChatGroupsQueryHandler
{
    Task<Result<IReadOnlyList<ChatGroupResponse>>> HandleAsync(
        Guid userId,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default);
}
