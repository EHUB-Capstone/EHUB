using EHub.Contracts.Chat;
using EHub.Shared.Results;

namespace EHub.Application.Features.Chat.MarkChatRead;

public interface IMarkChatReadCommandHandler
{
    Task<Result<ChatReadStateResponse>> HandleAsync(
        Guid chatGroupId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        MarkChatReadRequest request,
        CancellationToken cancellationToken = default);
}
