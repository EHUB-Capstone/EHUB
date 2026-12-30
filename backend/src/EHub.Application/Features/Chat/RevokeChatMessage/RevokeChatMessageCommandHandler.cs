using EHub.Application.Common.Interfaces.Persistence;
using EHub.Application.Common.Interfaces.Services;
using EHub.Contracts.Chat;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using Microsoft.EntityFrameworkCore;

namespace EHub.Application.Features.Chat.RevokeChatMessage;

public sealed class RevokeChatMessageCommandHandler(
    IApplicationDbContext context,
    ChatWriterResolver writers,
    ChatBroadcaster broadcaster,
    IDateTimeProvider clock) : IRevokeChatMessageCommandHandler
{
    private const int MaxAttempts = 3;

    public async Task<Result<ChatMessageResponse>> HandleAsync(
        Guid chatGroupId,
        Guid messageId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken = default)
    {
        if (userId == Guid.Empty)
        {
            return Result.Failure<ChatMessageResponse>(
                ErrorCodes.CommonUnauthorizedError, "A signed-in user is required.");
        }

        var writerResult = await writers.ResolveAsync(chatGroupId, userId, roles, cancellationToken);
        if (writerResult.IsFailure)
        {
            return Result.Failure<ChatMessageResponse>(writerResult.Error);
        }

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
                    ErrorCodes.CommonForbiddenError, "You can only revoke your own messages.");
            }

            if (message.IsRevoked)
            {
                // Idempotent: a retried request must not fail or push a second event.
                return Result.Success(ChatMessageMapper.ToResponse(
                    message, await ChatMemberDirectory.LoadAsync(context, chatGroupId, cancellationToken)));
            }

            // The original content stays in the database as an audit record; it is never returned again.
            message.IsRevoked = true;
            message.RevokedAt = clock.UtcNow;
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
