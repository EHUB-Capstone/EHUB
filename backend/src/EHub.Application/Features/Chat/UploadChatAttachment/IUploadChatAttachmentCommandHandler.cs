using EHub.Contracts.Chat;
using EHub.Shared.Results;

namespace EHub.Application.Features.Chat.UploadChatAttachment;

public interface IUploadChatAttachmentCommandHandler
{
    Task<Result<ChatAttachmentResponse>> HandleAsync(
        Guid chatGroupId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        Stream content,
        string fileName,
        long declaredLength,
        CancellationToken cancellationToken = default);
}
