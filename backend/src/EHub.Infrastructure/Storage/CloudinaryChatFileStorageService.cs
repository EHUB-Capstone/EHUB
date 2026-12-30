using CloudinaryDotNet;
using CloudinaryDotNet.Actions;
using EHub.Application.Common.Interfaces.Storage;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using Microsoft.Extensions.Logging;

namespace EHub.Infrastructure.Storage;

public sealed class CloudinaryChatFileStorageService(
    Cloudinary cloudinary,
    ILogger<CloudinaryChatFileStorageService> logger) : IChatFileStorageService
{
    public async Task<Result<ChatFileUploadResult>> UploadAsync(
        Stream content,
        string fileName,
        bool isImage,
        Guid chatGroupId,
        CancellationToken cancellationToken = default)
    {
        try
        {
            // The folder is part of the URL; ChatMessageRules.IsOwnUpload relies on it to accept an attachment.
            var folder = $"ehub/chat/{chatGroupId:N}";
            var id = Guid.NewGuid().ToString("N");

            UploadResult upload = isImage
                ? await cloudinary.UploadAsync(new ImageUploadParams
                {
                    File = new FileDescription(fileName, content),
                    PublicId = $"{folder}/{id}",
                    Overwrite = false,
                    UseFilename = false,
                    UniqueFilename = false
                }, cancellationToken)
                : await cloudinary.UploadAsync(new RawUploadParams
                {
                    File = new FileDescription(fileName, content),
                    // Raw assets keep the extension in the public id so downloads open with the right type.
                    PublicId = $"{folder}/{id}{Path.GetExtension(fileName).ToLowerInvariant()}",
                    Overwrite = false,
                    UseFilename = false,
                    UniqueFilename = false
                }, null, cancellationToken);

            if (upload.Error is not null || upload.SecureUrl is null)
            {
                logger.LogWarning("Cloudinary chat upload failed. StatusCode: {StatusCode}; Error: {Error}",
                    upload.StatusCode, upload.Error?.Message ?? "Cloudinary did not return a secure URL.");
                return Result.Failure<ChatFileUploadResult>(
                    ErrorCodes.CommonValidationError, "File upload could not be completed.");
            }

            return Result.Success(new ChatFileUploadResult(upload.SecureUrl.ToString()));
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "Cloudinary chat upload failed for group {ChatGroupId}.", chatGroupId);
            return Result.Failure<ChatFileUploadResult>(
                ErrorCodes.CommonValidationError, "File upload could not be completed.");
        }
    }
}
