using EHub.Contracts.Chat;
using EHub.Shared.Results;

namespace EHub.Application.Features.Chat.GetChatMessages;

public interface IGetChatMessagesQueryHandler
{
    Task<Result<ChatMessagePageResponse>> HandleAsync(
        Guid chatGroupId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        DateTime? beforeCreatedAt,
        int? limit,
        CancellationToken cancellationToken = default);
}
