import { useMemo, useState } from 'react';
import { MessageSquare, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ChatGroup } from '../../types/chat';
import { formatTime } from '../../i18n/format';
import { cn } from '../../utils/cn';
import { matchesSearchQuery } from '../../utils/searchText';

interface ChatChannelListProps {
  groups: ChatGroup[];
  selectedId: string | null;
  onSelect: (chatGroupId: string) => void;
  /** Set on small screens, where the list is a drawer. */
  onClose?: () => void;
}

const previewOf = (group: ChatGroup, t: (key: string) => string): string => {
  const last = group.lastMessage;
  if (!last) return t('groupChat.noMessagesYet');
  if (last.isRevoked) return t('groupChat.tinNhanDaDuocThuHoi');
  if (last.messageType === 'Sticker') return `${last.text ?? ''} ${t('groupChat.sticker')}`.trim();
  return last.text || t('groupChat.attachment');
};

const ChatChannelList = ({ groups, selectedId, onSelect, onClose }: ChatChannelListProps) => {
  const { t } = useTranslation('community');
  const [query, setQuery] = useState('');
  const filtered = useMemo(
    () => groups.filter((group) => matchesSearchQuery(query, [group.groupName, group.teamName ?? '', group.classCode])),
    [groups, query],
  );

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-slate-100 bg-white p-4">
        {onClose && (
          <div className="mb-3 flex items-center justify-between md:hidden">
            <div>
              <p className="text-body font-bold text-slate-900">{t('groupChat.chatGroups')}</p>
              <p className="text-caption text-slate-500">{t('groupChat.available', { length: filtered.length })}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              aria-label={t('groupChat.closeChatGroups')}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('groupChat.searchChatGroups')}
            aria-label={t('groupChat.searchChatGroups')}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-4 text-body-sm focus:border-primary focus:outline-none"
          />
        </div>
      </div>

      <ul className="flex-1 space-y-1 overflow-y-auto p-2">
        {filtered.length === 0 ? (
          <li className="py-8 text-center text-caption font-medium text-slate-500">{t('groupChat.noChatGroupsFound')}</li>
        ) : (
          filtered.map((group) => {
            const isSelected = group.id === selectedId;
            const sender = group.lastMessage && !group.lastMessage.isRevoked ? `${group.lastMessage.senderName}: ` : '';
            return (
              <li key={group.id}>
                <button
                  type="button"
                  onClick={() => onSelect(group.id)}
                  aria-current={isSelected ? 'true' : undefined}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-xl p-3 text-left transition-colors',
                    isSelected ? 'bg-primary-50 text-primary-700' : 'text-slate-700 hover:bg-slate-100',
                  )}
                >
                  <span className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                    isSelected ? 'bg-primary text-white' : 'bg-slate-200 text-slate-500',
                  )}>
                    <MessageSquare className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn('truncate text-body-sm font-bold', isSelected ? 'text-primary-700' : 'text-slate-800')}>
                        {group.groupName}
                      </span>
                      {group.lastMessageAt && (
                        <span className="shrink-0 text-overline text-slate-500">
                          {formatTime(group.lastMessageAt, { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-overline font-semibold uppercase tracking-wider text-slate-500">
                      {group.classCode} • {t('groupChat.members', { count: group.memberCount })}
                    </span>
                    <span className="mt-1 flex items-center justify-between gap-2">
                      <span className={cn('truncate text-caption', group.unreadCount > 0 ? 'font-semibold text-slate-800' : 'text-slate-500')}>
                        <span className="font-semibold">{sender}</span>{previewOf(group, t)}
                      </span>
                      {group.unreadCount > 0 && (
                        <span
                          className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-overline font-bold text-white"
                          aria-label={t('groupChat.unreadMessages', { count: group.unreadCount })}
                        >
                          {group.unreadCount > 99 ? '99+' : group.unreadCount}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
};

export default ChatChannelList;
