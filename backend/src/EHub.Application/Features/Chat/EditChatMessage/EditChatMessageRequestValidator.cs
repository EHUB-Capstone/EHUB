using EHub.Contracts.Chat;
using FluentValidation;

namespace EHub.Application.Features.Chat.EditChatMessage;

public sealed class EditChatMessageRequestValidator : AbstractValidator<EditChatMessageRequest>
{
    public EditChatMessageRequestValidator()
    {
        RuleFor(request => request.Text)
            .Must(text => ChatMessageRules.NormalizeText(text) is not null)
            .WithMessage("Message text is required.")
            .MaximumLength(ChatMessageRules.MaxTextLength)
            .WithMessage($"Message must not exceed {ChatMessageRules.MaxTextLength} characters.");

        RuleFor(request => request.Mentions)
            .Must(mentions => mentions is null || mentions.Count <= ChatMessageRules.MaxMentions)
            .WithMessage($"A message can mention at most {ChatMessageRules.MaxMentions} people.");
    }
}
