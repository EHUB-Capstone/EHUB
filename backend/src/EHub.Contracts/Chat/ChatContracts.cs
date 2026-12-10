namespace EHub.Contracts.Chat;

public sealed class ChatLastMessageResponse
{
    public string? Text { get; init; }
    public string SenderName { get; init; } = string.Empty;
    public string MessageType { get; init; } = string.Empty;
    public bool IsRevoked { get; init; }
    public DateTime CreatedAt { get; init; }
}

public sealed class ChatGroupResponse
{
    public Guid Id { get; init; }
    public string GroupName { get; init; } = string.Empty;
    public string GroupType { get; init; } = string.Empty;
    public Guid ClassId { get; init; }
    public string ClassCode { get; init; } = string.Empty;
    public Guid? TeamId { get; init; }
    public string? TeamName { get; init; }
    public bool IsReadOnly { get; init; }
    public int MemberCount { get; init; }
    public int UnreadCount { get; init; }
    public DateTime? LastMessageAt { get; init; }
    public ChatLastMessageResponse? LastMessage { get; init; }
}

public sealed class ChatAttachmentResponse
{
    public string Url { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string FileType { get; init; } = string.Empty;
}

public sealed class ChatReactionResponse
{
    public string Emoji { get; init; } = string.Empty;
    public Guid UserId { get; init; }
    public string UserName { get; init; } = string.Empty;
}

public sealed class ChatStickerResponse
{
    public string Emoji { get; init; } = string.Empty;
}

public sealed class ChatMentionResponse
{
    /// <summary>The group member row (not the account), so peers' account ids stay private.</summary>
    public Guid? MemberId { get; init; }
    public string Name { get; init; } = string.Empty;
}

public sealed class ChatMessageResponse
{
    public Guid Id { get; init; }
    public Guid ChatGroupId { get; init; }
    public Guid SenderId { get; init; }
    /// <summary>The sender's member row in this group; null when they are no longer an active member.</summary>
    public Guid? SenderMemberId { get; init; }
    /// <summary>The sender's nickname in this group, if they set one.</summary>
    public string? SenderNickname { get; init; }
    public string SenderName { get; init; } = string.Empty;
    public string SenderRole { get; init; } = string.Empty;
    public string MessageType { get; init; } = string.Empty;
    public string? Text { get; init; }
    /// <summary>Set only when <c>MessageType</c> is Sticker; <c>Text</c> is then null.</summary>
    public ChatStickerResponse? Sticker { get; init; }
    public ChatAttachmentResponse? Attachment { get; init; }
    public IReadOnlyList<ChatReactionResponse> Reactions { get; init; } = [];
    public IReadOnlyList<ChatMentionResponse> Mentions { get; init; } = [];
    public bool IsEdited { get; init; }
    public bool IsRevoked { get; init; }
    public DateTime CreatedAt { get; init; }
    public DateTime? EditedAt { get; init; }
}

/// <summary>Messages are returned oldest-first within the page; <c>HasMore</c> means older pages exist.</summary>
public sealed class ChatMessagePageResponse
{
    public IReadOnlyList<ChatMessageResponse> Items { get; init; } = [];
    public bool HasMore { get; init; }
}

public sealed class ChatMemberResponse
{
    public Guid Id { get; init; }
    public Guid? UserId { get; init; }
    public Guid? StudentId { get; init; }
    public string? StudentCode { get; init; }
    public string DisplayName { get; init; } = string.Empty;
    /// <summary>Only populated for Admin and Lecturer callers.</summary>
    public string? Email { get; init; }
    public string Role { get; init; } = string.Empty;
    public string? Nickname { get; init; }
    public bool IsCurrentUser { get; init; }
}

public sealed class ChatMembersResponse
{
    public IReadOnlyList<ChatMemberResponse> Members { get; init; } = [];
}

public sealed class UpdateChatNicknameRequest
{
    public string? Nickname { get; init; }
}

public sealed class ChatNicknameResponse
{
    public Guid MemberId { get; init; }
    public string? Nickname { get; init; }
}

public sealed class MarkChatReadRequest
{
    /// <summary>Newest message time the client has displayed (UTC). Omit to mark everything up to now.</summary>
    public DateTime? ReadUpTo { get; init; }
}

public sealed class ChatReadStateResponse
{
    public DateTime? LastReadAt { get; init; }
}

public sealed class ChatStickerRequest
{
    public string? Emoji { get; init; }
}

public sealed class ChatAttachmentRequest
{
    public string? Url { get; init; }
    public string? Name { get; init; }
    public string? FileType { get; init; }
}

public sealed class ChatMentionRequest
{
    /// <summary>Id of the group member being mentioned (<c>ChatMemberResponse.Id</c>).</summary>
    public Guid? MemberId { get; init; }
    public string? Name { get; init; }
}

/// <summary>Exactly one of: text (optionally with an attachment and mentions), sticker, or attachment alone.</summary>
public sealed class SendChatMessageRequest
{
    public string? Text { get; init; }
    public ChatStickerRequest? Sticker { get; init; }
    public ChatAttachmentRequest? Attachment { get; init; }
    public List<ChatMentionRequest>? Mentions { get; init; }
}

public sealed class EditChatMessageRequest
{
    public string? Text { get; init; }
    public List<ChatMentionRequest>? Mentions { get; init; }
}

/// <summary>Toggles the caller's reaction: adds it when absent, removes it when present.</summary>
public sealed class ReactChatMessageRequest
{
    public string? Emoji { get; init; }
}
