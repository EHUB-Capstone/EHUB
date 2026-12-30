import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { chatApi } from '../../api/chatApi';
import type {
  ChatAttachmentInput,
  ChatConnectionStatus,
  ChatGroup,
  ChatMember,
  ChatMessage,
  EditChatMessageInput,
  SendChatMessageInput,
} from '../../types/chat';
import { parseApiError } from '../../utils/apiError';
import {
  applyMessageToGroups,
  applyMessageUpdateToGroups,
  clearUnread,
  mergeMessage,
  mergeMessages,
  sortGroups,
  validateAttachmentFile,
} from './chatUtils';
import { useChatRealtime } from './useChatRealtime';

export type ChatLoadState = 'loading' | 'ready' | 'error';

const PAGE_SIZE = 50;
const POLL_INTERVAL_MS = 10_000;
const MARK_READ_DELAY_MS = 600;

const isVisible = (): boolean => typeof document === 'undefined' || document.visibilityState === 'visible';

export interface ChatController {
  currentUserId: string;
  connection: ChatConnectionStatus;
  groups: ChatGroup[];
  groupsState: ChatLoadState;
  reloadGroups: () => void;
  selectedGroup: ChatGroup | null;
  selectGroup: (chatGroupId: string) => void;
  messages: ChatMessage[];
  messagesState: ChatLoadState;
  reloadMessages: () => void;
  hasMore: boolean;
  loadingOlder: boolean;
  loadOlder: () => void;
  members: ChatMember[];
  membersLoaded: boolean;
  /** Group is writable and the caller is (or may be) an active member; the server still enforces it. */
  canWrite: boolean;
  sendMessage: (input: SendChatMessageInput) => Promise<boolean>;
  editMessage: (messageId: string, input: EditChatMessageInput) => Promise<boolean>;
  revokeMessage: (messageId: string) => Promise<boolean>;
  reactToMessage: (messageId: string, emoji: string) => Promise<boolean>;
  uploadAttachment: (file: File) => Promise<ChatAttachmentInput | null>;
  saveNickname: (nickname: string | null) => Promise<boolean>;
}

/**
 * Owns all chat state for the page. Data arrives from the REST API; SignalR only adds live events on top,
 * and while it is not connected the page polls so it stays usable in environments without realtime.
 */
export function useChatController(initialGroupId: string | null, currentUserId: string): ChatController {
  const { t } = useTranslation('community');
  const [groups, setGroups] = useState<ChatGroup[]>([]);
  const [groupsState, setGroupsState] = useState<ChatLoadState>('loading');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesState, setMessagesState] = useState<ChatLoadState>('loading');
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [membersLoaded, setMembersLoaded] = useState(false);

  // Refs let long-lived callbacks (realtime, timers) read the latest values without being re-created.
  const groupsRef = useRef<ChatGroup[]>([]);
  const selectedIdRef = useRef<string | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const readTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const readUpToRef = useRef<string | undefined>(undefined);
  const lastMarkedRef = useRef<number>(0);

  const commitGroups = useCallback((next: ChatGroup[]) => {
    groupsRef.current = next;
    setGroups(next);
  }, []);

  const commitMessages = useCallback((update: (previous: ChatMessage[]) => ChatMessage[]) => {
    messagesRef.current = update(messagesRef.current);
    setMessages(messagesRef.current);
  }, []);

  const failure = useCallback(
    (error: unknown, fallbackKey: string): void => {
      toast.error(parseApiError(error, t(fallbackKey)).message);
    },
    [t],
  );

  // ─── Read pointer ─────────────────────────────────────────────────────────

  const markReadNow = useCallback((chatGroupId: string, upTo: string | undefined) => {
    if (upTo && Date.parse(upTo) <= lastMarkedRef.current) return;
    if (upTo) lastMarkedRef.current = Date.parse(upTo);
    // Best effort: the unread badge simply stays until the next successful call.
    chatApi.markRead(chatGroupId, upTo).catch(() => undefined);
  }, []);

  const markReadSoon = useCallback(
    (createdAt: string) => {
      readUpToRef.current = createdAt;
      if (readTimerRef.current) clearTimeout(readTimerRef.current);
      readTimerRef.current = setTimeout(() => {
        const id = selectedIdRef.current;
        if (id && isVisible()) markReadNow(id, readUpToRef.current);
      }, MARK_READ_DELAY_MS);
    },
    [markReadNow],
  );

  // ─── Loading ──────────────────────────────────────────────────────────────

  const loadConversation = useCallback(
    async (chatGroupId: string) => {
      const [messagePage, memberList] = await Promise.allSettled([
        chatApi.getMessages(chatGroupId, { limit: PAGE_SIZE }),
        chatApi.getMembers(chatGroupId),
      ]);
      if (selectedIdRef.current !== chatGroupId) return; // the user already moved to another group

      if (messagePage.status === 'fulfilled' && messagePage.value.data) {
        const page = messagePage.value.data;
        // Keep events that arrived while the page was loading.
        commitMessages((previous) => mergeMessages(page.items, previous));
        setHasMore(page.hasMore);
        setMessagesState('ready');
        markReadNow(chatGroupId, page.items.at(-1)?.createdAt);
      } else {
        setMessagesState('error');
      }

      if (memberList.status === 'fulfilled') {
        setMembers(memberList.value.data?.members ?? []);
        setMembersLoaded(true);
      }
    },
    [commitMessages, markReadNow],
  );

  const selectGroup = useCallback(
    (chatGroupId: string) => {
      if (selectedIdRef.current === chatGroupId) return;
      selectedIdRef.current = chatGroupId;
      lastMarkedRef.current = 0;
      setSelectedId(chatGroupId);
      commitMessages(() => []);
      setMessagesState('loading');
      setHasMore(false);
      setMembers([]);
      setMembersLoaded(false);
      commitGroups(clearUnread(groupsRef.current, chatGroupId));
      void loadConversation(chatGroupId);
    },
    [commitGroups, commitMessages, loadConversation],
  );

  const loadGroups = useCallback(
    async (silent: boolean) => {
      if (!silent) setGroupsState('loading');
      try {
        const response = await chatApi.getChannels();
        const open = selectedIdRef.current;
        // The open group is being read; do not let a slightly older server count bring its badge back.
        const loaded = sortGroups(response.data ?? []).map((group) =>
          group.id === open && isVisible() ? { ...group, unreadCount: 0 } : group);
        commitGroups(loaded);
        setGroupsState('ready');

        if (!selectedIdRef.current && loaded.length > 0) {
          selectGroup((loaded.find((group) => group.id === initialGroupId) ?? loaded[0]).id);
        }
      } catch {
        // A failed background refresh keeps what is on screen; only the first load shows an error.
        if (!silent) setGroupsState('error');
      }
    },
    [commitGroups, initialGroupId, selectGroup],
  );

  const refreshLatest = useCallback(async () => {
    const id = selectedIdRef.current;
    void loadGroups(true);
    if (!id) return;
    try {
      const response = await chatApi.getMessages(id, { limit: PAGE_SIZE });
      if (selectedIdRef.current !== id || !response.data) return;
      const page = response.data;
      commitMessages((previous) => mergeMessages(previous, page.items));
      const newest = page.items.at(-1);
      if (newest && isVisible()) markReadSoon(newest.createdAt);
    } catch {
      // Still polling; the next tick tries again.
    }
  }, [commitMessages, loadGroups, markReadSoon]);

  useEffect(() => {
    void loadGroups(false);
    // Load once on mount; later refreshes are explicit (retry, realtime resync, polling).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (initialGroupId && groupsRef.current.some((group) => group.id === initialGroupId)) {
      selectGroup(initialGroupId);
    }
  }, [initialGroupId, selectGroup]);

  // ─── Realtime ─────────────────────────────────────────────────────────────

  const connection = useChatRealtime({
    onCreated: (message) => {
      const isOpen = message.chatGroupId === selectedIdRef.current;
      if (isOpen) {
        commitMessages((previous) => mergeMessage(previous, message));
        if (message.senderId !== currentUserId && isVisible()) markReadSoon(message.createdAt);
      }
      const result = applyMessageToGroups(groupsRef.current, message, currentUserId, isOpen && isVisible());
      if (result.known) commitGroups(result.groups);
      else void loadGroups(true); // a group created after this page loaded
    },
    onUpdated: (message) => {
      if (message.chatGroupId === selectedIdRef.current) {
        commitMessages((previous) => mergeMessage(previous, message));
      }
      commitGroups(applyMessageUpdateToGroups(groupsRef.current, message));
    },
    onResync: () => void refreshLatest(),
  });

  // Without a live connection the page polls, but only while it is on screen.
  useEffect(() => {
    if (connection === 'connected') return undefined;
    const timer = setInterval(() => {
      if (isVisible()) void refreshLatest();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [connection, refreshLatest]);

  // Coming back to the tab: the open group counts as read and the data is refreshed.
  useEffect(() => {
    const onVisible = () => {
      if (!isVisible()) return;
      const id = selectedIdRef.current;
      if (id) {
        commitGroups(clearUnread(groupsRef.current, id));
        markReadNow(id, messagesRef.current.at(-1)?.createdAt);
      }
      void refreshLatest();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [commitGroups, markReadNow, refreshLatest]);

  useEffect(() => () => {
    if (readTimerRef.current) clearTimeout(readTimerRef.current);
  }, []);

  // ─── Actions ──────────────────────────────────────────────────────────────

  const loadOlder = useCallback(() => {
    const id = selectedIdRef.current;
    const oldest = messagesRef.current[0];
    if (!id || !oldest || loadingOlder || !hasMore) return;
    setLoadingOlder(true);
    chatApi
      .getMessages(id, { before: oldest.createdAt, limit: PAGE_SIZE })
      .then((response) => {
        if (selectedIdRef.current !== id || !response.data) return;
        const page = response.data;
        commitMessages((previous) => mergeMessages(previous, page.items));
        setHasMore(page.hasMore);
      })
      .catch((error: unknown) => failure(error, 'groupChat.couldNotLoadMessageHistory'))
      .finally(() => setLoadingOlder(false));
  }, [commitMessages, failure, hasMore, loadingOlder]);

  /** Runs one command; on success the returned message is merged at once (the realtime copy dedupes by id). */
  const runMessageCommand = useCallback(
    async (call: (chatGroupId: string) => Promise<{ data: ChatMessage | null }>, fallbackKey: string, isNew: boolean) => {
      const id = selectedIdRef.current;
      if (!id) return false;
      try {
        const message = (await call(id)).data;
        if (!message) return false;
        if (selectedIdRef.current === id) commitMessages((previous) => mergeMessage(previous, message));
        commitGroups(isNew
          ? applyMessageToGroups(groupsRef.current, message, currentUserId, true).groups
          : applyMessageUpdateToGroups(groupsRef.current, message));
        return true;
      } catch (error) {
        failure(error, fallbackKey);
        return false;
      }
    },
    [commitGroups, commitMessages, currentUserId, failure],
  );

  const sendMessage = useCallback(
    (input: SendChatMessageInput) =>
      runMessageCommand((id) => chatApi.sendMessage(id, input), 'groupChat.sendFailed', true),
    [runMessageCommand],
  );
  const editMessage = useCallback(
    (messageId: string, input: EditChatMessageInput) =>
      runMessageCommand((id) => chatApi.editMessage(id, messageId, input), 'groupChat.editFailed', false),
    [runMessageCommand],
  );
  const revokeMessage = useCallback(
    (messageId: string) =>
      runMessageCommand((id) => chatApi.revokeMessage(id, messageId), 'groupChat.revokeFailed', false),
    [runMessageCommand],
  );
  const reactToMessage = useCallback(
    (messageId: string, emoji: string) =>
      runMessageCommand((id) => chatApi.reactToMessage(id, messageId, emoji), 'groupChat.reactFailed', false),
    [runMessageCommand],
  );

  const uploadAttachment = useCallback(
    async (file: File): Promise<ChatAttachmentInput | null> => {
      const id = selectedIdRef.current;
      if (!id) return null;
      const problem = validateAttachmentFile(file);
      if (problem) {
        toast.error(t(problem === 'type' ? 'groupChat.fileTypeNotAllowed' : 'groupChat.fileMustNotExceed10mb'));
        return null;
      }
      try {
        const attachment = (await chatApi.uploadAttachment(id, file)).data;
        if (!attachment) return null;
        return { url: attachment.url, name: attachment.name, fileType: attachment.fileType === 'image' ? 'image' : 'file' };
      } catch (error) {
        failure(error, 'groupChat.uploadFailed');
        return null;
      }
    },
    [failure, t],
  );

  const saveNickname = useCallback(
    async (nickname: string | null) => {
      const id = selectedIdRef.current;
      if (!id) return false;
      try {
        const saved = (await chatApi.updateNickname(id, nickname)).data;
        setMembers((previous) =>
          previous.map((member) => (member.isCurrentUser ? { ...member, nickname: saved?.nickname ?? null } : member)));
        toast.success(t('groupChat.nicknameUpdated'));
        return true;
      } catch (error) {
        failure(error, 'groupChat.couldNotSaveNickname');
        return false;
      }
    },
    [failure, t],
  );

  const selectedGroup = useMemo(() => groups.find((group) => group.id === selectedId) ?? null, [groups, selectedId]);
  const canWrite = Boolean(selectedGroup)
    && !selectedGroup?.isReadOnly
    && (!membersLoaded || members.some((member) => member.isCurrentUser));

  return {
    currentUserId,
    connection,
    groups,
    groupsState,
    reloadGroups: () => void loadGroups(false),
    selectedGroup,
    selectGroup,
    messages,
    messagesState,
    reloadMessages: () => {
      const id = selectedIdRef.current;
      if (!id) return;
      setMessagesState('loading');
      void loadConversation(id);
    },
    hasMore,
    loadingOlder,
    loadOlder,
    members,
    membersLoaded,
    canWrite,
    sendMessage,
    editMessage,
    revokeMessage,
    reactToMessage,
    uploadAttachment,
    saveNickname,
  };
}
