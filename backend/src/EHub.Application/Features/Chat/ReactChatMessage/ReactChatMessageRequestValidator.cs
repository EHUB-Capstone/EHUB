using EHub.Contracts.Chat;
using FluentValidation;

namespace EHub.Application.Features.Chat.ReactChatMessage;

public sealed class ReactChatMessageRequestValidator : AbstractValidator<ReactChatMessageRequest>
{
    public ReactChatMessageRequestValidator()
    {
        RuleFor(request => request.Emoji)
            .Must(emoji => emoji is not null && ChatMessageRules.AllowedReactions.Contains(emoji))
            .WithMessage("This reaction is not supported.");
    }
}
