using EHub.Contracts.Chat;
using EHub.Shared.Results;

namespace EHub.Application.Features.Chat.UpdateChatNickname;

public interface IUpdateChatNicknameCommandHandler
{
    Task<Result<ChatNicknameResponse>> HandleAsync(
        Guid chatGroupId,
        Guid userId,
        UpdateChatNicknameRequest request,
        CancellationToken cancellationToken = default);
}
