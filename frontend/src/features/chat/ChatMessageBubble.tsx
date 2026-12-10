import { memo, useState } from 'react';
import { Clock, Paperclip, Pencil, RotateCcw, Smile } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ChatMessage } from '../../types/chat';
import { formatTime } from '../../i18n/format';
import { cn } from '../../utils/cn';
import { MESSAGE_REACTIONS } from './chatEmoji';
import { groupReactions, isEmojiOnly, isSafeAttachmentUrl, splitMentions } from './chatUtils';

interface ChatMessageBubbleProps {
  message: ChatMessage;
  isMine: boolean;
  currentUserId: string;
  /** The sender's nickname in this group, when one is set. */
  nickname: string | null;
  /** False when the group is read-only or the caller is not a member. */
  canInteract: boolean;
  onEdit: (message: ChatMessage) => void;
  onRevoke: (message: ChatMessage) => void;
  onReact: (messageId: string, emoji: string) => void;
}

const ROLE_KEYS: Record<string, string> = {
  ADMIN: 'groupChat.admin',
  LECTURER: 'groupChat.lecturer',
  MENTOR: 'groupChat.mentor',
  STUDENT: 'groupChat.student',
};

const ChatMessageBubble = ({
  message, isMine, currentUserId, nickname, canInteract, onEdit, onRevoke, onReact,
}: ChatMessageBubbleProps) => {
  const { t } = useTranslation('community');
  const [pickerOpen, setPickerOpen] = useState(false);

  const isSticker = !message.isRevoked && message.messageType === 'Sticker' && Boolean(message.sticker?.emoji);
  const emojiOnly = !message.isRevoked && isEmojiOnly(message.text);
  const reactions = groupReactions(message.reactions, currentUserId);
  const attachment = !message.isRevoked && isSafeAttachmentUrl(message.attachment?.url) ? message.attachment : null;
  const canManage = canInteract && isMine && !message.isRevoked;
  const displayName = nickname || message.senderName;
  const roleKey = ROLE_KEYS[message.senderRole.toUpperCase()];

  const react = (emoji: string) => {
    setPickerOpen(false);
    onReact(message.id, emoji);
  };

  return (
    <div className={cn('flex w-full items-start gap-2 sm:gap-3', isMine ? 'justify-end' : 'justify-start')}>
      <div className={cn('min-w-0 max-w-[92%] space-y-1 sm:max-w-[80%]', isSticker && 'w-fit')}>
        <div className={cn('relative flex flex-wrap items-center gap-1.5', isMine && 'justify-end')}>
          {!isMine && (
            <>
              <span className={cn('text-caption font-bold', nickname ? 'text-primary-700' : 'text-slate-800')}>
                {displayName}
              </span>
              {nickname && <span className="text-overline text-slate-500">({message.senderName})</span>}
              {roleKey && <span className="text-overline font-semibold text-slate-500">{t(roleKey)}</span>}
            </>
          )}
          {canInteract && !message.isRevoked && (
            <button
              type="button"
              onClick={() => setPickerOpen((open) => !open)}
              className="flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-warning-dark"
              title={t('groupChat.reactToMessage')}
              aria-label={t('groupChat.reactToMessage')}
              aria-expanded={pickerOpen}
            >
              <Smile className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {canManage && (
            <span className="inline-flex overflow-hidden rounded-lg border border-slate-200">
              {message.text && !message.sticker && (
                <button
                  type="button"
                  onClick={() => onEdit(message)}
                  className="flex h-9 w-9 items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-primary-700"
                  title={t('groupChat.editMessage')}
                  aria-label={t('groupChat.editMessage')}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onRevoke(message)}
                className="flex h-9 w-9 items-center justify-center text-slate-500 hover:bg-danger-50 hover:text-danger-dark"
                title={t('groupChat.revokeMessage')}
                aria-label={t('groupChat.revokeMessage')}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </span>
          )}
          {pickerOpen && (
            <div className={cn(
              'absolute top-full z-30 mt-1 flex items-center gap-1 rounded-full border border-slate-200 bg-white p-1.5 shadow-lg',
              isMine ? 'right-0' : 'left-0',
            )}>
              {MESSAGE_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => react(emoji)}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-lg transition-transform hover:scale-110 hover:bg-slate-100"
                  aria-label={t('groupChat.react', { emoji })}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={cn(
          'break-words text-body-sm leading-relaxed',
          emojiOnly && 'text-center',
          isSticker
            ? 'w-fit bg-transparent p-0'
            : cn(
              'rounded-2xl p-2.5 sm:p-3',
              isMine
                ? 'rounded-tr-none bg-primary text-white'
                : 'rounded-tl-none border border-slate-200 bg-white text-slate-800',
            ),
        )}>
          {message.isRevoked ? (
            <p className={cn('italic', isMine ? 'text-primary-100' : 'text-slate-500')}>
              {t('groupChat.tinNhanDaDuocThuHoi')}
            </p>
          ) : (
            <>
              {isSticker && message.sticker && (
                <div className="inline-flex h-14 min-w-14 items-center justify-center text-5xl leading-none" title={t('groupChat.sticker')}>
                  {message.sticker.emoji}
                </div>
              )}
              {message.text && (
                <p className={cn('whitespace-pre-line', emojiOnly && 'text-2xl leading-none')}>
                  {splitMentions(message.text, message.mentions).map((segment, index) => (
                    segment.mention
                      ? (
                        <span
                          key={index}
                          className={cn('rounded px-0.5 font-semibold', isMine ? 'bg-white/20 text-white' : 'bg-primary-50 text-primary-700')}
                        >
                          {segment.text}
                        </span>
                      )
                      : <span key={index}>{segment.text}</span>
                  ))}
                </p>
              )}
            </>
          )}

          {attachment && (
            <div className="mt-2 max-w-[70vw] sm:max-w-xs">
              {attachment.fileType === 'image' ? (
                <a href={attachment.url} target="_blank" rel="noopener noreferrer">
                  <img
                    src={attachment.url}
                    alt={attachment.name || t('groupChat.attachment')}
                    loading="lazy"
                    className="max-h-48 max-w-full rounded-lg object-cover hover:opacity-90"
                  />
                </a>
              ) : (
                <a
                  href={attachment.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    'flex items-center gap-2 rounded-xl border p-2.5 text-caption font-semibold',
                    isMine
                      ? 'border-primary-200 bg-white/20 text-white hover:bg-white/30'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100',
                  )}
                >
                  <Paperclip className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="max-w-40 truncate">{attachment.name || t('groupChat.downloadFile')}</span>
                </a>
              )}
            </div>
          )}

          <span className={cn(
            'flex items-center gap-1 text-overline',
            isMine ? 'justify-end text-right' : 'justify-start text-left',
            isSticker ? 'mt-0.5 text-slate-500' : cn('mt-1.5', isMine ? 'text-primary-100' : 'text-slate-500'),
          )}>
            <Clock className="h-2.5 w-2.5" aria-hidden="true" />
            {formatTime(message.createdAt, { hour: '2-digit', minute: '2-digit' })}
            {message.isEdited && !message.isRevoked ? t('groupChat.edited') : ''}
          </span>
        </div>

        {reactions.length > 0 && (
          <div className={cn('flex flex-wrap gap-1', isMine && 'justify-end')}>
            {reactions.map((reaction) => (
              <button
                key={reaction.emoji}
                type="button"
                disabled={!canInteract}
                onClick={() => react(reaction.emoji)}
                title={reaction.names.join(', ')}
                aria-pressed={reaction.reactedByMe}
                className={cn(
                  'inline-flex h-7 items-center gap-1 rounded-full border px-2 text-caption transition-colors',
                  reaction.reactedByMe
                    ? 'border-primary-200 bg-primary-50 text-primary-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                )}
              >
                <span>{reaction.emoji}</span>
                <span className="text-overline font-bold">{reaction.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default memo(ChatMessageBubble);
