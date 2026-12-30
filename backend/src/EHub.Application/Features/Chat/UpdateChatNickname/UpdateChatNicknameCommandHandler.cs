using EHub.Application.Common.Interfaces.Persistence;
using EHub.Contracts.Chat;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace EHub.Application.Features.Chat.UpdateChatNickname;

public sealed class UpdateChatNicknameCommandHandler(
    IApplicationDbContext context,
    IValidator<UpdateChatNicknameRequest> validator) : IUpdateChatNicknameCommandHandler
{
    public async Task<Result<ChatNicknameResponse>> HandleAsync(
        Guid chatGroupId,
        Guid userId,
        UpdateChatNicknameRequest request,
        CancellationToken cancellationToken = default)
    {
        if (userId == Guid.Empty)
        {
            return Result.Failure<ChatNicknameResponse>(
                ErrorCodes.CommonUnauthorizedError,
                "A signed-in user is required.");
        }

        var validation = await validator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid)
        {
            return Result.Failure<ChatNicknameResponse>(
                ErrorCodes.CommonValidationError,
                validation.Errors[0].ErrorMessage);
        }

        var member = await context.ActiveChatMembershipsOf(userId)
            .Include(item => item.ChatGroup)
            .FirstOrDefaultAsync(item => item.ChatGroupId == chatGroupId, cancellationToken);

        if (member is null)
        {
            return Result.Failure<ChatNicknameResponse>(
                ErrorCodes.ClassAccessDenied,
                "You are not an active member of this chat group.");
        }

        if (member.ChatGroup.IsReadOnly)
        {
            return Result.Failure<ChatNicknameResponse>(
                ErrorCodes.ClassArchived,
                "This chat group is read-only.");
        }

        var nickname = request.Nickname?.Trim();
        member.Nickname = string.IsNullOrEmpty(nickname) ? null : nickname;
        member.UpdatedBy = userId;
        await context.SaveChangesAsync(cancellationToken);

        return Result.Success(new ChatNicknameResponse { MemberId = member.Id, Nickname = member.Nickname });
    }
}
