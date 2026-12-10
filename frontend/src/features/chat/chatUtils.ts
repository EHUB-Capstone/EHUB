import { matchesSearchQuery } from '../../utils/searchText.ts';
import type {
  ChatAttachmentInput,
  ChatGroup,
  ChatLastMessage,
  ChatMember,
  ChatMention,
  ChatMentionInput,
  ChatMessage,
  ChatReaction,
} from '../../types/chat';

// Limits mirror the backend (ChatMessageRules / ChatFileTypes). The server enforces them; these only give early feedback.
export const MAX_TEXT_LENGTH = 2000;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_MENTIONS = 20;

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
const DOCUMENT_EXTENSIONS = ['.pdf', '.docx', '.pptx', '.xlsx', '.txt'];
export const ATTACHMENT_ACCEPT = [...IMAGE_EXTENSIONS, ...DOCUMENT_EXTENSIONS].join(',');

const extensionOf = (fileName: string): string => {
  const dot = fileName.lastIndexOf('.');
  return dot < 0 ? '' : fileName.slice(dot).toLowerCase();
};

export const getAttachmentKind = (fileName: string): ChatAttachmentInput['fileType'] | null => {
  const extension = extensionOf(fileName);
  if (IMAGE_EXTENSIONS.includes(extension)) return 'image';
  if (DOCUMENT_EXTENSIONS.includes(extension)) return 'file';
  return null;
};

export const validateAttachmentFile = (file: { name: string; size: number }): 'type' | 'size' | null => {
  if (!getAttachmentKind(file.name)) return 'type';
  if (file.size <= 0 || file.size > MAX_ATTACHMENT_BYTES) return 'size';
  return null;
};

/** Attachment links come from the server, but a link is only rendered when it is plain https. */
export const isSafeAttachmentUrl = (url: string | null | undefined): url is string => {
  if (!url) return false;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
};

// ─── Messages ────────────────────────────────────────────────────────────────

const time = (value: string): number => Date.parse(value);

/** Inserts or replaces by id, keeping the list oldest-first. A realtime push and its REST response never duplicate. */
export const mergeMessage = (messages: ChatMessage[], incoming: ChatMessage): ChatMessage[] => {
  const existing = messages.findIndex((message) => message.id === incoming.id);
  if (existing >= 0) {
    const next = messages.slice();
    next[existing] = incoming;
    return next;
  }

  let position = messages.length;
  while (position > 0 && time(messages[position - 1].createdAt) > time(incoming.createdAt)) position -= 1;
  const next = messages.slice();
  next.splice(position, 0, incoming);
  return next;
};

export const mergeMessages = (messages: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] =>
  incoming.reduce(mergeMessage, messages);

export const isEmojiOnly = (text: string | null | undefined): boolean => {
  const value = (text ?? '').trim();
  return Boolean(value) && /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|️|‍|\s)+$/u.test(value);
};

export interface ReactionGroup {
  emoji: string;
  count: number;
  reactedByMe: boolean;
  names: string[];
}

export const groupReactions = (reactions: ChatReaction[], currentUserId: string): ReactionGroup[] => {
  const grouped = new Map<string, ReactionGroup>();
  for (const reaction of reactions) {
    const current = grouped.get(reaction.emoji) ?? { emoji: reaction.emoji, count: 0, reactedByMe: false, names: [] };
    current.count += 1;
    current.reactedByMe = current.reactedByMe || reaction.userId === currentUserId;
    current.names.push(reaction.userName);
    grouped.set(reaction.emoji, current);
  }
  return [...grouped.values()];
};

// ─── Mentions ────────────────────────────────────────────────────────────────

export const memberLabel = (member: Pick<ChatMember, 'nickname' | 'displayName' | 'email'>): string =>
  member.nickname || member.displayName || member.email || '';

export const mentionToken = (member: Pick<ChatMember, 'nickname' | 'displayName' | 'email'>): string =>
  `@${memberLabel(member).trim().replace(/\s+/g, '_')}`;

const MENTION_QUERY = /(?:^|\s)@([\p{L}\p{N}_-]*)$/u;

/** The text typed after the last "@" when the caret is at the end of the input, or null. */
export const findMentionQuery = (text: string): string | null => MENTION_QUERY.exec(text)?.[1] ?? null;

export const filterMentionCandidates = (
  members: ChatMember[],
  query: string,
  currentUserId: string,
  limit = 5,
): ChatMember[] => {
  const spaced = query.replace(/_/g, ' ');
  return members
    .filter((member) => member.userId && member.userId !== currentUserId)
    .filter((member) => matchesSearchQuery(spaced, [memberLabel(member), member.displayName, member.email ?? '']))
    .slice(0, limit);
};

export const insertMention = (text: string, member: ChatMember): string =>
  text.replace(/@([\p{L}\p{N}_-]*)$/u, `${mentionToken(member)} `);

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const tokenPattern = (token: string): RegExp => new RegExp(`(^|\\s)${escapeRegExp(token)}(?=$|[\\s.,;:!?])`, 'u');

/** Members whose @token really appears in the text; only people with an account can be mentioned. */
export const extractMentions = (text: string, members: ChatMember[]): ChatMentionInput[] => {
  const found: ChatMentionInput[] = [];
  for (const member of members) {
    if (!member.userId || found.length >= MAX_MENTIONS) continue;
    if (tokenPattern(mentionToken(member)).test(text)) {
      found.push({ userId: member.userId, name: memberLabel(member) });
    }
  }
  return found;
};

export interface TextSegment {
  text: string;
  mention: boolean;
  userId: string | null;
}

/** Splits message text so the server-verified mentions can be highlighted. */
export const splitMentions = (text: string, mentions: ChatMention[]): TextSegment[] => {
  const tokens = mentions
    .filter((mention) => mention.name.trim())
    .map((mention) => ({ token: `@${mention.name.trim().replace(/\s+/g, '_')}`, userId: mention.userId }));
  if (tokens.length === 0) return [{ text, mention: false, userId: null }];

  const pattern = new RegExp(
    `(${tokens.map((item) => escapeRegExp(item.token)).sort((a, b) => b.length - a.length).join('|')})(?=$|[\\s.,;:!?])`,
    'gu',
  );
  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    // A token only counts at the start of the text or after whitespace, like when it was typed.
    if (start > 0 && !/\s/u.test(text[start - 1])) continue;
    if (start > cursor) segments.push({ text: text.slice(cursor, start), mention: false, userId: null });
    segments.push({
      text: match[0],
      mention: true,
      userId: tokens.find((item) => item.token === match[0])?.userId ?? null,
    });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), mention: false, userId: null });
  return segments;
};

// ─── Group list ──────────────────────────────────────────────────────────────

/** Most recent activity first; groups with no messages last, then by type and name. */
export const sortGroups = (groups: ChatGroup[]): ChatGroup[] =>
  groups.slice().sort((a, b) => {
    if (a.lastMessageAt && b.lastMessageAt) return time(b.lastMessageAt) - time(a.lastMessageAt);
    if (a.lastMessageAt) return -1;
    if (b.lastMessageAt) return 1;
    return a.groupType.localeCompare(b.groupType) || a.groupName.localeCompare(b.groupName);
  });

export const lastMessageFrom = (message: ChatMessage): ChatLastMessage => ({
  text: message.isRevoked ? null : (message.sticker?.emoji ?? message.text),
  senderName: message.senderName,
  messageType: message.messageType,
  isRevoked: message.isRevoked,
  createdAt: message.createdAt,
});

/** Applies a newly created message to the list. `known` is false when the group is not in the list yet. */
export const applyMessageToGroups = (
  groups: ChatGroup[],
  message: ChatMessage,
  currentUserId: string,
  isOpen: boolean,
): { groups: ChatGroup[]; known: boolean } => {
  const target = groups.find((group) => group.id === message.chatGroupId);
  if (!target) return { groups, known: false };
  if (target.lastMessageAt && time(message.createdAt) < time(target.lastMessageAt)) return { groups, known: true };

  const countsAsUnread = !isOpen && message.senderId !== currentUserId && !message.isRevoked;
  const updated: ChatGroup = {
    ...target,
    lastMessageAt: message.createdAt,
    lastMessage: lastMessageFrom(message),
    unreadCount: target.unreadCount + (countsAsUnread ? 1 : 0),
  };
  return { groups: sortGroups(groups.map((group) => (group.id === updated.id ? updated : group))), known: true };
};

/** An edit, revoke or reaction only changes the preview when it concerns the group's newest message. */
export const applyMessageUpdateToGroups = (groups: ChatGroup[], message: ChatMessage): ChatGroup[] =>
  groups.map((group) =>
    group.id === message.chatGroupId && group.lastMessage && time(group.lastMessage.createdAt) === time(message.createdAt)
      ? { ...group, lastMessage: lastMessageFrom(message) }
      : group);

export const clearUnread = (groups: ChatGroup[], chatGroupId: string): ChatGroup[] =>
  groups.map((group) => (group.id === chatGroupId && group.unreadCount > 0 ? { ...group, unreadCount: 0 } : group));

export const totalUnread = (groups: ChatGroup[]): number =>
  groups.reduce((sum, group) => sum + group.unreadCount, 0);
