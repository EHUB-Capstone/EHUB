using EHub.Contracts.Chat;
using EHub.Domain.Entities;
using EHub.Domain.Enums;

namespace EHub.Application.Features.Chat;

internal static class ChatMessageMapper
{
    public static ChatMessageResponse ToResponse(ChatMessage message, ChatMemberDirectory directory)
    {
        // A revoked message keeps its slot in the timeline but never exposes its content.
        var revoked = message.IsRevoked;
        var isSticker = !revoked && message.MessageType == ChatMessageType.Sticker;
        var sender = directory.Find(message.SenderUserId);

        return new ChatMessageResponse
        {
            Id = message.Id,
            ChatGroupId = message.ChatGroupId,
            SenderId = message.SenderUserId,
            SenderMemberId = sender?.MemberId,
            SenderNickname = sender?.Nickname,
            SenderName = message.SenderName,
            SenderRole = message.SenderRole,
            MessageType = message.MessageType.ToString(),
            Text = revoked || isSticker ? null : message.Text,
            Sticker = isSticker && !string.IsNullOrEmpty(message.Text)
                ? new ChatStickerResponse { Emoji = message.Text }
                : null,
            Attachment = revoked ? null : ChatMessageJson.ReadAttachment(message.AttachmentJson),
            Reactions = revoked ? [] : ChatMessageJson.ReadReactions(message.ReactionsJson),
            Mentions = revoked ? [] : ChatMessageJson.ReadMentions(message.MentionsJson),
            IsEdited = message.IsEdited,
            IsRevoked = revoked,
            CreatedAt = message.CreatedAt,
            EditedAt = message.EditedAt
        };
    }
}
