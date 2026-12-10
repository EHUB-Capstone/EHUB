using EHub.Application.Common.Interfaces.Persistence;
using EHub.Contracts.Chat;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace EHub.Application.Features.Chat.ReactChatMessage;

public sealed class ReactChatMessageCommandHandler(
    IApplicationDbContext context,
    ChatWriterResolver writers,
    ChatBroadcaster broadcaster,
    IValidator<ReactChatMessageRequest> validator) : IReactChatMessageCommandHandler
{
    private const int MaxAttempts = 3;

    public async Task<Result<ChatMessageResponse>> HandleAsync(
        Guid chatGroupId,
        Guid messageId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        ReactChatMessageRequest request,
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
        var emoji = request.Emoji!;

        // Reactions are a read-modify-write on one jsonb column, so a concurrent toggle is detected by the
        // xmin token and retried against fresh data instead of silently dropping someone's reaction.
        for (var attempt = 0; attempt < MaxAttempts; attempt++)
        {
            var message = await context.ChatMessages
                .FirstOrDefaultAsync(item => item.Id == messageId && item.ChatGroupId == chatGroupId, cancellationToken);

            if (message is null)
            {
                return Result.Failure<ChatMessageResponse>(ErrorCodes.ChatMessageNotFound, "Message was not found.");
            }

            if (message.IsRevoked)
            {
                return Result.Failure<ChatMessageResponse>(
                    ErrorCodes.CommonConflictError, "You cannot react to a revoked message.");
            }

            var reactions = ChatMessageJson.ReadReactions(message.ReactionsJson).ToList();
            var existing = reactions.FindIndex(item => item.UserId == userId && item.Emoji == emoji);
            if (existing >= 0)
            {
                reactions.RemoveAt(existing);
            }
            else
            {
                reactions.Add(new ChatReactionResponse { Emoji = emoji, UserId = userId, UserName = writer.DisplayName });
            }

            message.ReactionsJson = reactions.Count == 0 ? null : ChatMessageJson.Write(reactions);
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
