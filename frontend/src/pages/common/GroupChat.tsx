import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronRight, Loader2, Lock, Menu, MessageSquare, Users, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import ChatChannelList from '../../features/chat/ChatChannelList';
import ChatComposer from '../../features/chat/ChatComposer';
import ChatMembersPanel from '../../features/chat/ChatMembersPanel';
import ChatMessageList from '../../features/chat/ChatMessageList';
import { useChatController } from '../../features/chat/useChatController';
import { useAuth } from '../../hooks/useAuth';
import type { ChatMessage } from '../../types/chat';
import { cn } from '../../utils/cn';

const GroupChat = () => {
  const { t } = useTranslation('community');
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const chat = useChatController(searchParams.get('groupId'), user?.id ?? '');
  const [showChannels, setShowChannels] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [revoking, setRevoking] = useState<ChatMessage | null>(null);
  const [revokeSubmitting, setRevokeSubmitting] = useState(false);

  const group = chat.selectedGroup;

  const confirmRevoke = async () => {
    if (!revoking || revokeSubmitting) return;
    setRevokeSubmitting(true);
    const ok = await chat.revokeMessage(revoking.id);
    setRevokeSubmitting(false);
    if (ok) {
      if (editing?.id === revoking.id) setEditing(null);
      setRevoking(null);
    }
  };

  const selectGroup = (chatGroupId: string) => {
    setEditing(null);
    setShowChannels(false);
    chat.selectGroup(chatGroupId);
  };

  if (chat.groupsState === 'loading') {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center" role="status">
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
        <p className="mt-2 text-body-sm font-medium text-slate-500">{t('groupChat.loadingChat')}</p>
      </div>
    );
  }
  if (chat.groupsState === 'error') {
    return <ErrorState message={t('groupChat.couldNotLoadChatChannels')} onRetry={chat.reloadGroups} />;
  }
  if (chat.groups.length === 0) {
    return (
      <EmptyState
        icon={MessageSquare}
        title={t('groupChat.noChatGroupsFound')}
        description={t('groupChat.noChatGroupsDescription')}
      />
    );
  }

  const connectionNotice = chat.connection === 'connected' || chat.connection === 'connecting'
    ? null
    : t(chat.connection === 'disabled' ? 'groupChat.realtimeDisabled' : 'groupChat.realtimeOffline');

  return (
    <div className="relative mx-auto flex h-[calc(100dvh-96px)] max-w-7xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs sm:h-[calc(100vh-130px)]">
      {showChannels && (
        <button
          type="button"
          aria-label={t('groupChat.closeChatList')}
          onClick={() => setShowChannels(false)}
          className="fixed inset-0 z-40 bg-slate-900/30 md:hidden"
        />
      )}
      <div className={cn(
        'fixed inset-y-0 left-0 z-50 w-[min(22rem,100vw)] flex-col border-r border-slate-100 bg-slate-50 shadow-2xl md:static md:z-auto md:flex md:w-72 md:shrink-0 md:shadow-none',
        showChannels ? 'flex' : 'hidden',
      )}>
        <ChatChannelList
          groups={chat.groups}
          selectedId={group?.id ?? null}
          onSelect={selectGroup}
          onClose={() => setShowChannels(false)}
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col bg-slate-50">
        {group ? (
          <>
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 bg-white px-3 py-3 sm:px-6 sm:py-4">
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => setShowChannels(true)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 md:hidden"
                  aria-label={t('groupChat.openChatGroups')}
                >
                  <Menu className="h-4 w-4" aria-hidden="true" />
                </button>
                <div className="min-w-0">
                  <h2 className="truncate text-body font-bold leading-tight text-slate-900 sm:text-body-lg">{group.groupName}</h2>
                  <p className="mt-0.5 truncate text-caption text-slate-500">
                    {t('groupChat.channelSummary', {
                      classCode: group.classCode,
                      kind: t(group.teamId ? 'groupChat.teamChat' : 'groupChat.general'),
                      count: chat.members.length || group.memberCount,
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMembers((open) => !open)}
                aria-expanded={showMembers}
                title={t('groupChat.viewMembers')}
                className={cn(
                  'flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-body-sm font-semibold transition-colors',
                  showMembers ? 'bg-primary-50 text-primary-700' : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                )}
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">{t('groupChat.members')}</span>
                <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', showMembers && 'rotate-180')} aria-hidden="true" />
              </button>
            </div>

            {connectionNotice && (
              <p className="flex items-center gap-2 border-b border-warning-light bg-warning-50 px-4 py-1.5 text-caption font-medium text-warning-dark" role="status">
                <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {connectionNotice}
              </p>
            )}

            <div className="flex min-h-0 flex-1">
              <div className="min-w-0 flex-1">
                <ChatMessageList
                  key={group.id}
                  messages={chat.messages}
                  members={chat.members}
                  state={chat.messagesState}
                  hasMore={chat.hasMore}
                  loadingOlder={chat.loadingOlder}
                  currentUserId={chat.currentUserId}
                  canInteract={chat.canWrite}
                  onRetry={chat.reloadMessages}
                  onLoadOlder={chat.loadOlder}
                  onEdit={setEditing}
                  onRevoke={setRevoking}
                  onReact={(messageId, emoji) => void chat.reactToMessage(messageId, emoji)}
                />
              </div>
              {showMembers && (
                <ChatMembersPanel
                  members={chat.members}
                  loaded={chat.membersLoaded}
                  onClose={() => setShowMembers(false)}
                  onSaveNickname={chat.saveNickname}
                />
              )}
            </div>

            {chat.canWrite ? (
              <ChatComposer
                key={`${group.id}:${editing?.id ?? ''}`}
                currentUserId={chat.currentUserId}
                members={chat.members}
                editing={editing}
                onCancelEdit={() => setEditing(null)}
                onSend={chat.sendMessage}
                onEdit={chat.editMessage}
                onUpload={chat.uploadAttachment}
              />
            ) : (
              <p className="flex shrink-0 items-center justify-center gap-2 border-t border-slate-100 bg-white px-4 py-3 text-body-sm text-slate-500">
                <Lock className="h-4 w-4" aria-hidden="true" />
                {t(group.isReadOnly ? 'groupChat.readOnlyNotice' : 'groupChat.notMemberNotice')}
              </p>
            )}
          </>
        ) : (
          <EmptyState icon={MessageSquare} title={t('groupChat.noChatChannelSelected')} />
        )}
      </div>

      <ConfirmDialog
        isOpen={revoking !== null}
        onClose={() => setRevoking(null)}
        onConfirm={confirmRevoke}
        title={t('groupChat.revokeConfirmTitle')}
        description={t('groupChat.revokeConfirmDescription')}
        confirmText={t('groupChat.revokeMessage')}
        isSubmitting={revokeSubmitting}
      />
    </div>
  );
};

export default GroupChat;
