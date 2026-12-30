using EHub.Contracts.Chat;
using EHub.Shared.Results;

namespace EHub.Application.Features.Chat.ReactChatMessage;

public interface IReactChatMessageCommandHandler
{
    Task<Result<ChatMessageResponse>> HandleAsync(
        Guid chatGroupId,
        Guid messageId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        ReactChatMessageRequest request,
        CancellationToken cancellationToken = default);
}
