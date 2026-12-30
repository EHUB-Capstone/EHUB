using EHub.Application.Common.Interfaces.Persistence;
using EHub.Contracts.Chat;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using Microsoft.EntityFrameworkCore;

namespace EHub.Application.Features.Chat.GetChatMessages;

public sealed class GetChatMessagesQueryHandler(
    IApplicationDbContext context,
    ChatReadAccessHandler access) : IGetChatMessagesQueryHandler
{
    public const int DefaultLimit = 50;
    public const int MaxLimit = 100;

    public async Task<Result<ChatMessagePageResponse>> HandleAsync(
        Guid chatGroupId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        DateTime? beforeCreatedAt,
        int? limit,
        CancellationToken cancellationToken = default)
    {
        if (userId == Guid.Empty)
        {
            return Result.Failure<ChatMessagePageResponse>(
                ErrorCodes.CommonUnauthorizedError,
                "A signed-in user is required.");
        }

        var pageSize = limit ?? DefaultLimit;
        if (pageSize is < 1 or > MaxLimit)
        {
            return Result.Failure<ChatMessagePageResponse>(
                ErrorCodes.CommonValidationError,
                $"Limit must be between 1 and {MaxLimit}.");
        }

        if (!await access.CanReadAsync(chatGroupId, userId, roles, cancellationToken))
        {
            return Result.Failure<ChatMessagePageResponse>(
                ErrorCodes.ClassAccessDenied,
                "You cannot access this chat group.");
        }

        var query = context.ChatMessages.AsNoTracking()
            .Where(message => message.ChatGroupId == chatGroupId);

        if (beforeCreatedAt.HasValue)
        {
            var before = DateTime.SpecifyKind(beforeCreatedAt.Value, DateTimeKind.Utc);
            query = query.Where(message => message.CreatedAt < before);
        }

        // Newest first so the page is the latest slice; fetch one extra row to know if older pages exist.
        var rows = await query
            .OrderByDescending(message => message.CreatedAt)
            .Take(pageSize + 1)
            .ToListAsync(cancellationToken);

        var hasMore = rows.Count > pageSize;
        var directory = await ChatMemberDirectory.LoadAsync(context, chatGroupId, cancellationToken);
        var items = rows
            .Take(pageSize)
            .Reverse()
            .Select(message => ChatMessageMapper.ToResponse(message, directory))
            .ToList();

        return Result.Success(new ChatMessagePageResponse { Items = items, HasMore = hasMore });
    }
}
