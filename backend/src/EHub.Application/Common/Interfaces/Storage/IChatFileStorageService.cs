using EHub.Shared.Results;

namespace EHub.Application.Common.Interfaces.Storage;

public interface IChatFileStorageService
{
    /// <summary>Stores a validated chat attachment under a folder owned by the chat group.</summary>
    Task<Result<ChatFileUploadResult>> UploadAsync(
        Stream content,
        string fileName,
        bool isImage,
        Guid chatGroupId,
        CancellationToken cancellationToken = default);
}

public sealed record ChatFileUploadResult(string SecureUrl);
