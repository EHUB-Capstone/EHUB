using EHub.Application.Common.Interfaces.Persistence;
using EHub.Application.Common.Interfaces.Services;
using EHub.Contracts.Chat;
using EHub.Domain.Enums;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace EHub.Application.Features.Chat.EditChatMessage;

public sealed class EditChatMessageCommandHandler(
    IApplicationDbContext context,
    ChatWriterResolver writers,
    ChatMentionResolver mentions,
    ChatBroadcaster broadcaster,
    IDateTimeProvider clock,
    IValidator<EditChatMessageRequest> validator) : IEditChatMessageCommandHandler
{
    private const int MaxAttempts = 3;

    public async Task<Result<ChatMessageResponse>> HandleAsync(
        Guid chatGroupId,
        Guid messageId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        EditChatMessageRequest request,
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

        var text = ChatMessageRules.NormalizeText(request.Text)!;
        var resolvedMentions = await mentions.ResolveAsync(chatGroupId, request.Mentions, cancellationToken);

        for (var attempt = 0; attempt < MaxAttempts; attempt++)
        {
            var message = await context.ChatMessages
                .FirstOrDefaultAsync(item => item.Id == messageId && item.ChatGroupId == chatGroupId, cancellationToken);

            if (message is null)
            {
                return Result.Failure<ChatMessageResponse>(ErrorCodes.ChatMessageNotFound, "Message was not found.");
            }

            if (message.SenderUserId != userId)
            {
                return Result.Failure<ChatMessageResponse>(
                    ErrorCodes.CommonForbiddenError, "You can only edit your own messages.");
            }

            if (message.IsRevoked)
            {
                return Result.Failure<ChatMessageResponse>(
                    ErrorCodes.CommonConflictError, "A revoked message cannot be edited.");
            }

            // Stickers and attachment-only messages carry no text to edit.
            if (message.MessageType is not (ChatMessageType.Text or ChatMessageType.Mixed))
            {
                return Result.Failure<ChatMessageResponse>(
                    ErrorCodes.CommonConflictError, "This kind of message cannot be edited.");
            }

            message.Text = text;
            message.MentionsJson = resolvedMentions.Count == 0 ? null : ChatMessageJson.Write(resolvedMentions.ToList());
            message.IsEdited = true;
            message.EditedAt = clock.UtcNow;
            message.UpdatedBy = userId;

            try
            {
                await context.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                context.ClearChanges();
                continue;
            }

            var response = ChatMessageMapper.ToResponse(
                message, await ChatMemberDirectory.LoadAsync(context, chatGroupId, cancellationToken));
            await broadcaster.BroadcastUpdatedAsync(response, cancellationToken);
            return Result.Success(response);
        }

        return Result.Failure<ChatMessageResponse>(
            ErrorCodes.CommonConflictError, "The message was changed at the same time. Please try again.");
    }
}
