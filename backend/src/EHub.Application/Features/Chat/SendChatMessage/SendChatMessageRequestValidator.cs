using EHub.Contracts.Chat;
using FluentValidation;

namespace EHub.Application.Features.Chat.SendChatMessage;

public sealed class SendChatMessageRequestValidator : AbstractValidator<SendChatMessageRequest>
{
    public SendChatMessageRequestValidator()
    {
        RuleFor(request => request.Text)
            .MaximumLength(ChatMessageRules.MaxTextLength)
            .WithMessage($"Message must not exceed {ChatMessageRules.MaxTextLength} characters.");

        RuleFor(request => request)
            .Must(request =>
                ChatMessageRules.NormalizeText(request.Text) is not null ||
                request.Sticker is not null ||
                request.Attachment is not null)
            .WithName("Message")
            .WithMessage("A message needs text, a sticker or an attachment.");

        When(request => request.Sticker is not null, () =>
        {
            RuleFor(request => request.Sticker!.Emoji)
                .Must(ChatMessageRules.IsValidSticker)
                .WithMessage("Sticker must be a single emoji.");

            RuleFor(request => request)
                .Must(request => ChatMessageRules.NormalizeText(request.Text) is null && request.Attachment is null)
                .WithName("Sticker")
                .WithMessage("A sticker cannot be combined with text or an attachment.");
        });

        When(request => request.Attachment is not null, () =>
        {
            RuleFor(request => request.Attachment!.Url)
                .NotEmpty().MaximumLength(ChatMessageRules.MaxAttachmentUrlLength)
                .WithMessage("Attachment URL is required.");
            RuleFor(request => request.Attachment!.Name)
                .NotEmpty().MaximumLength(ChatMessageRules.MaxAttachmentNameLength)
                .WithMessage("Attachment name is required.");
            RuleFor(request => request.Attachment!.FileType)
                .Must(type => type is ChatMessageRules.ImageFileType or ChatMessageRules.DocumentFileType)
                .WithMessage("Attachment type must be image or file.");
        });

        RuleFor(request => request.Mentions)
            .Must(mentions => mentions is null || mentions.Count <= ChatMessageRules.MaxMentions)
            .WithMessage($"A message can mention at most {ChatMessageRules.MaxMentions} people.");
    }
}
