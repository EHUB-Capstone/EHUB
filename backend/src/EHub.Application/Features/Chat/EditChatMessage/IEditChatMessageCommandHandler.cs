using EHub.Contracts.Chat;
using EHub.Shared.Results;

namespace EHub.Application.Features.Chat.EditChatMessage;

public interface IEditChatMessageCommandHandler
{
    Task<Result<ChatMessageResponse>> HandleAsync(
        Guid chatGroupId,
        Guid messageId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        EditChatMessageRequest request,
        CancellationToken cancellationToken = default);
}
