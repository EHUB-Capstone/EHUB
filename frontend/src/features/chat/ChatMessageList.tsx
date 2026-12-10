import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, Loader2, MessageSquare } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import Button from '../../components/ui/Button';
import type { ChatMember, ChatMessage } from '../../types/chat';
import type { ChatLoadState } from './useChatController';
import ChatMessageBubble from './ChatMessageBubble';

/** Mount with key={chatGroupId}: a different group starts at the bottom with fresh scroll state. */
interface ChatMessageListProps {
  messages: ChatMessage[];
  members: ChatMember[];
  state: ChatLoadState;
  hasMore: boolean;
  loadingOlder: boolean;
  currentUserId: string;
  canInteract: boolean;
  onRetry: () => void;
  onLoadOlder: () => void;
  onEdit: (message: ChatMessage) => void;
  onRevoke: (message: ChatMessage) => void;
  onReact: (messageId: string, emoji: string) => void;
}

const NEAR_BOTTOM_PX = 120;

const ChatMessageList = ({
  messages, members, state, hasMore, loadingOlder, currentUserId, canInteract,
  onRetry, onLoadOlder, onEdit, onRevoke, onReact,
}: ChatMessageListProps) => {
  const { t } = useTranslation('community');
  const containerRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const previousHeightRef = useRef<number | null>(null);
  const lastIdRef = useRef<string | null>(null);
  const [unseenBelow, setUnseenBelow] = useState(0);

  const nicknameById = new Map<string, string>();
  for (const member of members) {
    if (member.userId && member.nickname) nicknameById.set(member.userId, member.nickname);
  }

  const scrollToBottom = () => {
    const element = containerRef.current;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
    stickToBottomRef.current = true;
    setUnseenBelow(0);
  };

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const newestId = messages.at(-1)?.id ?? null;

    if (previousHeightRef.current !== null) {
      // Older messages were prepended: keep the reader where they were.
      element.scrollTop += element.scrollHeight - previousHeightRef.current;
      previousHeightRef.current = null;
    } else if (lastIdRef.current === null || stickToBottomRef.current) {
      element.scrollTop = element.scrollHeight;
    } else if (newestId && newestId !== lastIdRef.current) {
      setUnseenBelow((count) => count + 1);
    }
    lastIdRef.current = newestId;
  }, [messages]);

  const handleScroll = () => {
    const element = containerRef.current;
    if (!element) return;
    const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight < NEAR_BOTTOM_PX;
    stickToBottomRef.current = nearBottom;
    if (nearBottom) setUnseenBelow(0);
  };

  const loadOlder = () => {
    previousHeightRef.current = containerRef.current?.scrollHeight ?? null;
    onLoadOlder();
  };

  if (state === 'loading') {
    return (
      <div className="flex h-full flex-col items-center justify-center" role="status">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
        <p className="mt-1 text-caption font-medium text-slate-500">{t('groupChat.loadingMessages')}</p>
      </div>
    );
  }
  if (state === 'error') {
    return <ErrorState message={t('groupChat.couldNotLoadMessageHistory')} onRetry={onRetry} />;
  }
  if (messages.length === 0) {
    return (
      <EmptyState
        icon={MessageSquare}
        title={t('groupChat.welcomeToTheGroupChat')}
        description={t('groupChat.startTheConversationWithYourGroup')}
      />
    );
  }

  return (
    <div className="relative h-full">
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="h-full space-y-3 overflow-y-auto p-3 sm:space-y-4 sm:p-6"
        role="log"
        aria-live="polite"
        aria-label={t('groupChat.messages')}
      >
        {hasMore && (
          <div className="flex justify-center">
            <Button variant="outline" size="sm" isLoading={loadingOlder} onClick={loadOlder}>
              {t('groupChat.loadOlder')}
            </Button>
          </div>
        )}
        {messages.map((message) => (
          <ChatMessageBubble
            key={message.id}
            message={message}
            isMine={message.senderId === currentUserId}
            currentUserId={currentUserId}
            nickname={nicknameById.get(message.senderId) ?? null}
            canInteract={canInteract}
            onEdit={onEdit}
            onRevoke={onRevoke}
            onReact={onReact}
          />
        ))}
      </div>
      {unseenBelow > 0 && (
        <button
          type="button"
          onClick={scrollToBottom}
          className="absolute bottom-3 left-1/2 flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-caption font-semibold text-slate-700 shadow-lg hover:bg-slate-50"
        >
          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          {t('groupChat.newMessages', { count: unseenBelow })}
        </button>
      )}
    </div>
  );
};

export default ChatMessageList;
