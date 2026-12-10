using EHub.Application.Common.Interfaces.Persistence;
using EHub.Application.Common.Interfaces.Services;
using EHub.Contracts.Chat;
using EHub.Domain.Entities;
using EHub.Domain.Enums;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using FluentValidation;

namespace EHub.Application.Features.Chat.SendChatMessage;

public sealed class SendChatMessageCommandHandler(
    IApplicationDbContext context,
    ChatWriterResolver writers,
    ChatMentionResolver mentions,
    ChatBroadcaster broadcaster,
    IDateTimeProvider clock,
    IValidator<SendChatMessageRequest> validator) : ISendChatMessageCommandHandler
{
    public async Task<Result<ChatMessageResponse>> HandleAsync(
        Guid chatGroupId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        SendChatMessageRequest request,
        CancellationToken cancellationToken = default)
    {
        if (userId == Guid.Empty)
        {
            return Result.Failure<ChatMessageResponse>(
                ErrorCodes.CommonUnauthorizedError, "A signed-in user is required.");
        }

        var validation = await validator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid)
        {
            return Result.Failure<ChatMessageResponse>(
                ErrorCodes.CommonValidationError, validation.Errors[0].ErrorMessage);
        }

        var writerResult = await writers.ResolveAsync(chatGroupId, userId, roles, cancellationToken);
        if (writerResult.IsFailure)
        {
            return Result.Failure<ChatMessageResponse>(writerResult.Error);
        }

        var writer = writerResult.Value!;
        var text = ChatMessageRules.NormalizeText(request.Text);

        if (request.Attachment is not null && !ChatMessageRules.IsOwnUpload(request.Attachment.Url, chatGroupId))
        {
            return Result.Failure<ChatMessageResponse>(
                ErrorCodes.CommonValidationError, "The attachment was not uploaded to this chat group.");
        }

        var message = new ChatMessage
        {
            ChatGroupId = chatGroupId,
            SenderUserId = userId,
            SenderName = writer.DisplayName,
            SenderRole = writer.SenderRole,
            CreatedBy = userId
        };

        if (request.Sticker is not null)
        {
            message.MessageType = ChatMessageType.Sticker;
            message.Text = request.Sticker.Emoji;
        }
        else
        {
            message.Text = text;
            if (request.Attachment is not null)
            {
                message.AttachmentJson = ChatMessageJson.Write(new ChatAttachmentResponse
                {
                    Url = request.Attachment.Url!,
                    Name = request.Attachment.Name!.Trim(),
                    FileType = request.Attachment.FileType!
                });
                message.MessageType = text is not null
                    ? ChatMessageType.Mixed
                    : request.Attachment.FileType == ChatMessageRules.ImageFileType
                        ? ChatMessageType.Image
                        : ChatMessageType.File;
            }
            else
            {
                message.MessageType = ChatMessageType.Text;
            }

            var resolved = await mentions.ResolveAsync(chatGroupId, request.Mentions, cancellationToken);
            if (resolved.Count > 0)
            {
                message.MentionsJson = ChatMessageJson.Write(resolved.ToList());
            }
        }

        // Message and the group's activity time are saved by one SaveChanges. The DbContext stamps
        // CreatedAt at save time, so LastMessageAt may precede it by milliseconds (see ChatGroup).
        writer.Group.LastMessageAt = clock.UtcNow;
        writer.Group.UpdatedBy = userId;
        context.ChatMessages.Add(message);
        await context.SaveChangesAsync(cancellationToken);

        var response = ChatMessageMapper.ToResponse(
            message, await ChatMemberDirectory.LoadAsync(context, chatGroupId, cancellationToken));
        await broadcaster.BroadcastCreatedAsync(response, cancellationToken);
        return Result.Success(response);
    }
}
