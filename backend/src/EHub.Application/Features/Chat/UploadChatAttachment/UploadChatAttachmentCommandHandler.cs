using EHub.Application.Common.Interfaces.Storage;
using EHub.Contracts.Chat;
using EHub.Shared.Errors;
using EHub.Shared.Results;

namespace EHub.Application.Features.Chat.UploadChatAttachment;

public sealed class UploadChatAttachmentCommandHandler(
    ChatWriterResolver writers,
    IChatFileStorageService storage) : IUploadChatAttachmentCommandHandler
{
    public async Task<Result<ChatAttachmentResponse>> HandleAsync(
        Guid chatGroupId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        Stream content,
        string fileName,
        long declaredLength,
        CancellationToken cancellationToken = default)
    {
        if (userId == Guid.Empty)
        {
            return Result.Failure<ChatAttachmentResponse>(
                ErrorCodes.CommonUnauthorizedError, "A signed-in user is required.");
        }

        // Permission first: a non-member must learn nothing about what files would be accepted.
        var writerResult = await writers.ResolveAsync(chatGroupId, userId, roles, cancellationToken);
        if (writerResult.IsFailure)
        {
            return Result.Failure<ChatAttachmentResponse>(writerResult.Error);
        }

        var safeName = SanitizeFileName(fileName);
        var extension = Path.GetExtension(safeName);
        if (string.IsNullOrEmpty(safeName) || !ChatFileTypes.IsAllowed(extension))
        {
            return Invalid("This file type is not allowed. Use an image, PDF, DOCX, PPTX, XLSX or TXT file.");
        }

        if (declaredLength <= 0 || declaredLength > ChatFileTypes.MaxFileSizeBytes)
        {
            return Invalid("File must be between 1 byte and 10 MB.");
        }

        // The declared length is client-controlled; read at most one byte past the limit to enforce it for real.
        var buffer = new MemoryStream();
        var chunk = new byte[81920];
        int read;
        while ((read = await content.ReadAsync(chunk, cancellationToken)) > 0)
        {
            if (buffer.Length + read > ChatFileTypes.MaxFileSizeBytes)
            {
                return Invalid("File must be between 1 byte and 10 MB.");
            }

            buffer.Write(chunk, 0, read);
        }

        var bytes = buffer.ToArray();
        if (!ChatFileTypes.HasValidContent(bytes, extension))
        {
            return Invalid("The file content does not match its type.");
        }

        var isImage = ChatFileTypes.IsImage(extension);
        buffer.Position = 0;
        var stored = await storage.UploadAsync(buffer, safeName, isImage, chatGroupId, cancellationToken);
        if (stored.IsFailure)
        {
            return Result.Failure<ChatAttachmentResponse>(stored.Error);
        }

        return Result.Success(new ChatAttachmentResponse
        {
            Url = stored.Value!.SecureUrl,
            Name = safeName,
            FileType = isImage ? ChatMessageRules.ImageFileType : ChatMessageRules.DocumentFileType
        });
    }

    private static Result<ChatAttachmentResponse> Invalid(string message) =>
        Result.Failure<ChatAttachmentResponse>(ErrorCodes.CommonValidationError, message);

    /// <summary>Drops any path, control characters and over-long names; the name is display-only.</summary>
    internal static string SanitizeFileName(string? fileName)
    {
        var name = Path.GetFileName((fileName ?? string.Empty).Replace('\\', '/'));
        var cleaned = new string(name.Where(character => !char.IsControl(character)).ToArray()).Trim();
        if (cleaned.Length <= ChatMessageRules.MaxAttachmentNameLength)
        {
            return cleaned;
        }

        var extension = Path.GetExtension(cleaned);
        return cleaned[..(ChatMessageRules.MaxAttachmentNameLength - extension.Length)] + extension;
    }
}
