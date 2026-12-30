using EHub.Contracts.Chat;
using EHub.Shared.Results;

namespace EHub.Application.Features.Chat.RevokeChatMessage;

public interface IRevokeChatMessageCommandHandler
{
    Task<Result<ChatMessageResponse>> HandleAsync(
        Guid chatGroupId,
        Guid messageId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default);
}
