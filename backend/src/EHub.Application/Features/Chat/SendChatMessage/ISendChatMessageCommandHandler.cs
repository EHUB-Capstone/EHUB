using EHub.Contracts.Chat;
using EHub.Shared.Results;

namespace EHub.Application.Features.Chat.SendChatMessage;

public interface ISendChatMessageCommandHandler
{
    Task<Result<ChatMessageResponse>> HandleAsync(
        Guid chatGroupId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        SendChatMessageRequest request,
        CancellationToken cancellationToken = default);
}
