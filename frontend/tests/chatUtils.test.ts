import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyMessageToGroups,
  applyMessageUpdateToGroups,
  clearUnread,
  extractMentions,
  filterMentionCandidates,
  findMentionQuery,
  getAttachmentKind,
  groupReactions,
  insertMention,
  isEmojiOnly,
  isSafeAttachmentUrl,
  mentionToken,
  mergeMessage,
  sortGroups,
  splitMentions,
  validateAttachmentFile,
} from '../src/features/chat/chatUtils.ts';
import type { ChatGroup, ChatMember, ChatMessage } from '../src/types/chat.ts';

const message = (id: string, createdAt: string, overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  chatGroupId: 'g1',
  senderId: 'u-other',
  senderName: 'Other',
  senderRole: 'STUDENT',
  messageType: 'Text',
  text: id,
  sticker: null,
  attachment: null,
  reactions: [],
  mentions: [],
  isEdited: false,
  isRevoked: false,
  createdAt,
  editedAt: null,
  ...overrides,
});

const group = (id: string, overrides: Partial<ChatGroup> = {}): ChatGroup => ({
  id,
  groupName: id,
  groupType: 'TeamGroup',
  classId: 'c1',
  classCode: 'EXE101',
  teamId: null,
  teamName: null,
  isReadOnly: false,
  memberCount: 3,
  unreadCount: 0,
  lastMessageAt: null,
  lastMessage: null,
  ...overrides,
});

const member = (userId: string | null, displayName: string, nickname: string | null = null): ChatMember => ({
  id: `m-${displayName}`,
  userId,
  studentId: null,
  studentCode: null,
  displayName,
  email: null,
  role: 'STUDENT',
  nickname,
  isCurrentUser: false,
});

test('mergeMessage inserts in time order and replaces by id without duplicating', () => {
  let list: ChatMessage[] = [];
  list = mergeMessage(list, message('b', '2026-12-09T10:02:00Z'));
  list = mergeMessage(list, message('a', '2026-12-09T10:01:00Z'));
  list = mergeMessage(list, message('c', '2026-12-09T10:03:00Z'));
  assert.deepEqual(list.map((item) => item.id), ['a', 'b', 'c']);

  // The REST response and the realtime push carry the same message: it must not appear twice.
  const edited = message('b', '2026-12-09T10:02:00Z', { text: 'edited', isEdited: true });
  list = mergeMessage(list, edited);
  assert.equal(list.length, 3);
  assert.equal(list[1].text, 'edited');
});

test('isEmojiOnly accepts emoji and rejects text', () => {
  assert.equal(isEmojiOnly('👍'), true);
  assert.equal(isEmojiOnly(' 👍🏽 ❤️ '), true);
  assert.equal(isEmojiOnly('ok 👍'), false);
  assert.equal(isEmojiOnly('1'), false);
  assert.equal(isEmojiOnly(null), false);
  assert.equal(isEmojiOnly(''), false);
});

test('groupReactions counts per emoji and flags the current user', () => {
  const result = groupReactions([
    { emoji: '👍', userId: 'me', userName: 'Me' },
    { emoji: '👍', userId: 'u2', userName: 'Bob' },
    { emoji: '❤️', userId: 'u2', userName: 'Bob' },
  ], 'me');
  assert.deepEqual(result.map((item) => [item.emoji, item.count, item.reactedByMe]), [['👍', 2, true], ['❤️', 1, false]]);
  assert.deepEqual(result[0].names, ['Me', 'Bob']);
});

test('attachment validation mirrors the server allow-list and size limit', () => {
  assert.equal(getAttachmentKind('Photo.PNG'), 'image');
  assert.equal(getAttachmentKind('report.pdf'), 'file');
  for (const name of ['tool.exe', 'page.html', 'vector.svg', 'archive.zip', 'legacy.doc', 'noextension']) {
    assert.equal(getAttachmentKind(name), null, name);
  }
  assert.equal(validateAttachmentFile({ name: 'a.png', size: 1024 }), null);
  assert.equal(validateAttachmentFile({ name: 'a.exe', size: 1024 }), 'type');
  assert.equal(validateAttachmentFile({ name: 'a.png', size: 10 * 1024 * 1024 + 1 }), 'size');
  assert.equal(validateAttachmentFile({ name: 'a.png', size: 0 }), 'size');
});

test('isSafeAttachmentUrl only allows https links', () => {
  assert.equal(isSafeAttachmentUrl('https://res.cloudinary.com/x/a.png'), true);
  for (const url of ['javascript:alert(1)', 'http://x.com/a.png', 'data:text/html,hi', '//x.com/a.png', '', null, undefined]) {
    assert.equal(isSafeAttachmentUrl(url as string), false, String(url));
  }
});

test('mention helpers: token, query, suggestions and insertion', () => {
  const bob = member('u-bob', 'Bob Tran', 'Bobby');
  const lan = member('u-lan', 'Nguyễn Thị Lan');
  const noAccount = member(null, 'Nobody');
  const me = member('me', 'Me');

  assert.equal(mentionToken(bob), '@Bobby');
  assert.equal(mentionToken(lan), '@Nguyễn_Thị_Lan');
  assert.equal(findMentionQuery('hello @bo'), 'bo');
  assert.equal(findMentionQuery('hello @'), '');
  assert.equal(findMentionQuery('hello @bo and'), null);
  assert.equal(findMentionQuery('mail a@b'), null, 'an @ inside a word is not a mention');

  const members = [bob, lan, noAccount, me];
  assert.deepEqual(filterMentionCandidates(members, 'ngu', 'me').map((item) => item.userId), ['u-lan'], 'diacritics-insensitive');
  assert.deepEqual(filterMentionCandidates(members, '', 'me').map((item) => item.userId), ['u-bob', 'u-lan'], 'no self, no accountless');
  assert.equal(insertMention('hi @bo', bob), 'hi @Bobby ');
});

test('extractMentions keeps only tokens that are really in the text', () => {
  const bob = member('u-bob', 'Bob Tran', 'Bobby');
  const lan = member('u-lan', 'Nguyễn Thị Lan');
  const noAccount = member(null, 'Nobody');
  const members = [bob, lan, noAccount];

  assert.deepEqual(extractMentions('hi @Bobby, and @Nguyễn_Thị_Lan!', members), [
    { userId: 'u-bob', name: 'Bobby' },
    { userId: 'u-lan', name: 'Nguyễn Thị Lan' },
  ]);
  assert.deepEqual(extractMentions('hi @Bobbyx and @Nobody', members), [], 'longer token or no account');
  assert.deepEqual(extractMentions('mail me@Bobby', members), [], 'not at a word boundary');
});

test('splitMentions highlights verified mentions only', () => {
  const segments = splitMentions('hey @Bobby, see @Nguyễn_Thị_Lan.', [
    { userId: 'u-bob', name: 'Bobby' },
    { userId: 'u-lan', name: 'Nguyễn Thị Lan' },
  ]);
  assert.deepEqual(segments.filter((item) => item.mention).map((item) => [item.text, item.userId]), [
    ['@Bobby', 'u-bob'],
    ['@Nguyễn_Thị_Lan', 'u-lan'],
  ]);
  assert.equal(segments.map((item) => item.text).join(''), 'hey @Bobby, see @Nguyễn_Thị_Lan.');
  assert.deepEqual(splitMentions('hey @Stranger', []).map((item) => item.mention), [false]);
  assert.equal(splitMentions('a@Bobby', [{ userId: 'u', name: 'Bobby' }]).some((item) => item.mention), false);
});

test('sortGroups: newest activity first, empty groups last', () => {
  const sorted = sortGroups([
    group('empty-b'),
    group('old', { lastMessageAt: '2026-12-01T00:00:00Z' }),
    group('empty-a'),
    group('new', { lastMessageAt: '2026-12-09T00:00:00Z' }),
  ]);
  assert.deepEqual(sorted.map((item) => item.id), ['new', 'old', 'empty-a', 'empty-b']);
});

test('applyMessageToGroups updates preview, unread and order; ignores stale and unknown groups', () => {
  const groups = [
    group('g1', { lastMessageAt: '2026-12-01T00:00:00Z' }),
    group('g2', { lastMessageAt: '2026-12-05T00:00:00Z' }),
  ];

  const incoming = message('m1', '2026-12-09T10:00:00Z', { text: 'hello' });
  const closed = applyMessageToGroups(groups, incoming, 'me', false);
  assert.equal(closed.known, true);
  assert.deepEqual(closed.groups.map((item) => item.id), ['g1', 'g2'], 'g1 now has the newest activity');
  assert.equal(closed.groups[0].unreadCount, 1);
  assert.equal(closed.groups[0].lastMessage?.text, 'hello');

  const open = applyMessageToGroups(groups, incoming, 'me', true);
  assert.equal(open.groups[0].unreadCount, 0, 'an open group is being read');

  const mine = applyMessageToGroups(groups, { ...incoming, senderId: 'me' }, 'me', false);
  assert.equal(mine.groups[0].unreadCount, 0, 'own messages are never unread');

  const stale = applyMessageToGroups(groups, message('old', '2026-11-01T00:00:00Z'), 'me', false);
  const staleTarget = stale.groups.find((item) => item.id === 'g1');
  assert.equal(staleTarget?.lastMessageAt, '2026-12-01T00:00:00Z', 'a message older than the preview must not replace it');
  assert.equal(staleTarget?.lastMessage, null);
  assert.equal(staleTarget?.unreadCount, 0);

  assert.equal(applyMessageToGroups(groups, message('x', '2026-12-09T10:00:00Z', { chatGroupId: 'unknown' }), 'me', false).known, false);
});

test('sticker and revoked previews', () => {
  const groups = [group('g1')];
  const sticker = message('s', '2026-12-09T10:00:00Z', { messageType: 'Sticker', text: null, sticker: { emoji: '🎉' } });
  assert.equal(applyMessageToGroups(groups, sticker, 'me', false).groups[0].lastMessage?.text, '🎉');

  const revoked = message('r', '2026-12-09T10:00:00Z', { isRevoked: true, text: null });
  const result = applyMessageToGroups(groups, revoked, 'me', false).groups[0];
  assert.equal(result.lastMessage?.text, null);
  assert.equal(result.unreadCount, 0, 'a revoked message is not worth a badge');
});

test('applyMessageUpdateToGroups only touches the preview of the newest message', () => {
  const groups = [group('g1', {
    lastMessageAt: '2026-12-09T10:00:00Z',
    lastMessage: { text: 'old text', senderName: 'Other', messageType: 'Text', isRevoked: false, createdAt: '2026-12-09T10:00:00Z' },
  })];

  const newest = applyMessageUpdateToGroups(groups, message('m', '2026-12-09T10:00:00Z', { text: 'edited' }));
  assert.equal(newest[0].lastMessage?.text, 'edited');
  const older = applyMessageUpdateToGroups(groups, message('m', '2026-12-09T09:00:00Z', { text: 'edited' }));
  assert.equal(older[0].lastMessage?.text, 'old text');
});

test('clearUnread resets one group only', () => {
  const groups = [group('g1', { unreadCount: 4 }), group('g2', { unreadCount: 2 })];
  assert.deepEqual(clearUnread(groups, 'g1').map((item) => item.unreadCount), [0, 2]);
});
