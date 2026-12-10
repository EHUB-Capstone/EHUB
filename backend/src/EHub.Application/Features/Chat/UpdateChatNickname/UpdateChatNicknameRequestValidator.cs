using EHub.Contracts.Chat;
using FluentValidation;

namespace EHub.Application.Features.Chat.UpdateChatNickname;

public sealed class UpdateChatNicknameRequestValidator : AbstractValidator<UpdateChatNicknameRequest>
{
    public const int MaxNicknameLength = 50;

    public UpdateChatNicknameRequestValidator()
    {
        RuleFor(request => request.Nickname)
            .MaximumLength(MaxNicknameLength)
            .WithMessage($"Nickname must not exceed {MaxNicknameLength} characters.");
    }
}
