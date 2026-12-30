// Mirrors backend/src/EHub.Contracts/Chat/ChatContracts.cs. All timestamps are UTC ISO strings.

export interface ChatLastMessage {
  /** Null when the message was revoked. */
  text: string | null;
  senderName: string;
  messageType: string;
  isRevoked: boolean;
  createdAt: string;
}

export interface ChatGroup {
  id: string;
  groupName: string;
  groupType: 'ClassGroup' | 'TeamGroup' | 'MentorGroup' | 'CustomGroup';
  classId: string;
  classCode: string;
  teamId: string | null;
  teamName: string | null;
  isReadOnly: boolean;
  memberCount: number;
  unreadCount: number;
  lastMessageAt: string | null;
  lastMessage: ChatLastMessage | null;
}

export interface ChatAttachment {
  url: string;
  name: string;
  fileType: string;
}

export interface ChatReaction {
  emoji: string;
  userId: string;
  userName: string;
}

export interface ChatSticker {
  emoji: string;
}

export interface ChatMention {
  /** The group member row; account ids of other people are never sent to the client. */
  memberId: string | null;
  name: string;
}

export interface ChatMessage {
  id: string;
  chatGroupId: string;
  senderId: string;
  /** The sender's member row in this group; null once they are no longer an active member. */
  senderMemberId: string | null;
  /** The sender's nickname in this group, if set. */
  senderNickname: string | null;
  senderName: string;
  senderRole: string;
  messageType: string;
  /** Null for revoked messages and stickers. */
  text: string | null;
  /** Set only when messageType is Sticker. */
  sticker: ChatSticker | null;
  attachment: ChatAttachment | null;
  reactions: ChatReaction[];
  mentions: ChatMention[];
  isEdited: boolean;
  isRevoked: boolean;
  createdAt: string;
  editedAt: string | null;
}

/** Items are oldest-first. `hasMore` means an older page exists. */
export interface ChatMessagePage {
  items: ChatMessage[];
  hasMore: boolean;
}

export interface ChatMember {
  id: string;
  /** Only present for the current user and for Admin/Lecturer callers. */
  userId: string | null;
  studentId: string | null;
  studentCode: string | null;
  displayName: string;
  /** Only present for Admin and Lecturer callers. */
  email: string | null;
  role: string;
  nickname: string | null;
  isCurrentUser: boolean;
}

export interface ChatMembers {
  members: ChatMember[];
}

export interface ChatNickname {
  memberId: string;
  nickname: string | null;
}

export interface ChatReadState {
  lastReadAt: string | null;
}

export interface ChatMessagesQuery {
  /** createdAt of the oldest loaded message; returns the page older than it. */
  before?: string;
  /** 1-100, server default 50. */
  limit?: number;
}

export interface ChatMentionInput {
  /** `ChatMember.id` of the person being mentioned. */
  memberId: string;
  name: string;
}

export interface ChatAttachmentInput {
  url: string;
  name: string;
  fileType: 'image' | 'file';
}

/** Exactly one shape: text (optionally with attachment/mentions), sticker, or attachment alone. */
export interface SendChatMessageInput {
  text?: string;
  sticker?: { emoji: string };
  attachment?: ChatAttachmentInput;
  mentions?: ChatMentionInput[];
}

export interface EditChatMessageInput {
  text: string;
  mentions?: ChatMentionInput[];
}

export type ChatConnectionStatus = 'disabled' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
