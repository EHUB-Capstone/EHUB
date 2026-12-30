using EHub.Application.Common.Interfaces.Persistence;
using EHub.Application.Common.Interfaces.Services;
using EHub.Contracts.Chat;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using Microsoft.EntityFrameworkCore;

namespace EHub.Application.Features.Chat.MarkChatRead;

public sealed class MarkChatReadCommandHandler(
    IApplicationDbContext context,
    ChatReadAccessHandler access,
    IDateTimeProvider clock) : IMarkChatReadCommandHandler
{
    public async Task<Result<ChatReadStateResponse>> HandleAsync(
        Guid chatGroupId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        MarkChatReadRequest request,
        CancellationToken cancellationToken = default)
    {
        if (userId == Guid.Empty)
        {
            return Result.Failure<ChatReadStateResponse>(
                ErrorCodes.CommonUnauthorizedError,
                "A signed-in user is required.");
        }

        if (!await access.CanReadAsync(chatGroupId, userId, roles, cancellationToken))
        {
            return Result.Failure<ChatReadStateResponse>(
                ErrorCodes.ClassAccessDenied,
                "You cannot access this chat group.");
        }

        // Admins and lecturers may read without holding a member row; they have no pointer to move.
        var member = await context.ActiveChatMembershipsOf(userId)
            .FirstOrDefaultAsync(item => item.ChatGroupId == chatGroupId, cancellationToken);

        if (member is null)
        {
            return Result.Success(new ChatReadStateResponse { LastReadAt = null });
        }

        // The client reports what it has displayed; it can never claim a time in the future,
        // and the pointer never moves backwards.
        var now = clock.UtcNow;
        var target = request.ReadUpTo.HasValue
            ? DateTime.SpecifyKind(request.ReadUpTo.Value, DateTimeKind.Utc)
            : now;
        if (target > now)
        {
            target = now;
        }

        if (member.LastReadAt is null || target > member.LastReadAt)
        {
            member.LastReadAt = target;
            member.UpdatedBy = userId;
            await context.SaveChangesAsync(cancellationToken);
        }

        return Result.Success(new ChatReadStateResponse { LastReadAt = member.LastReadAt });
    }
}
