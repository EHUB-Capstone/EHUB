import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Paperclip, Send, Smile, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import AutoSizeTextarea from '../../components/ui/AutoSizeTextarea';
import Button from '../../components/ui/Button';
import CharacterCounter from '../../components/ui/CharacterCounter';
import type { ChatAttachmentInput, ChatMember, ChatMessage, EditChatMessageInput, SendChatMessageInput } from '../../types/chat';
import { cn } from '../../utils/cn';
import { STICKER_CATEGORIES } from './chatEmoji';
import {
  ATTACHMENT_ACCEPT,
  MAX_TEXT_LENGTH,
  extractMentions,
  filterMentionCandidates,
  findMentionQuery,
  insertMention,
  memberLabel,
} from './chatUtils';

interface ChatComposerProps {
  currentUserId: string;
  members: ChatMember[];
  /** Message being edited, or null for a new message. */
  editing: ChatMessage | null;
  onCancelEdit: () => void;
  onSend: (input: SendChatMessageInput) => Promise<boolean>;
  onEdit: (messageId: string, input: EditChatMessageInput) => Promise<boolean>;
  onUpload: (file: File) => Promise<ChatAttachmentInput | null>;
}

const ChatComposer = ({
  currentUserId, members, editing, onCancelEdit, onSend, onEdit, onUpload,
}: ChatComposerProps) => {
  const { t } = useTranslation('community');
  // The parent re-mounts this component (key) when the group or the edited message changes, so the draft starts fresh.
  const [text, setText] = useState(editing?.text ?? '');
  const [attachment, setAttachment] = useState<ChatAttachmentInput | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [stickerTab, setStickerTab] = useState(STICKER_CATEGORIES[0].key);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // A second click before the first request settles must not send twice; state alone updates too late.
  const busyRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const mentionQuery = findMentionQuery(text);
  const candidates = useMemo(
    () => (mentionQuery === null ? [] : filterMentionCandidates(members, mentionQuery, currentUserId)),
    [members, mentionQuery, currentUserId],
  );

  const trimmed = text.trim();
  const tooLong = text.length > MAX_TEXT_LENGTH;
  const canSubmit = !submitting && !uploading && !tooLong && (editing ? trimmed.length > 0 : trimmed.length > 0 || attachment !== null);

  const run = async (action: () => Promise<boolean>): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setSubmitting(true);
    try {
      return await action();
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setSubmitting(false);
    }
  };

  const submit = async () => {
    if (!canSubmit) return;
    const mentions = extractMentions(text, members);
    // The draft is only cleared once the server accepted it, so a failure keeps what was typed.
    const ok = await run(() => (editing
      ? onEdit(editing.id, { text: trimmed, mentions })
      : onSend({
        ...(trimmed ? { text: trimmed, mentions } : {}),
        ...(attachment ? { attachment } : {}),
      })));
    if (!ok || !mountedRef.current) return;
    setText('');
    setAttachment(null);
    if (editing) onCancelEdit();
  };

  const sendSticker = async (emoji: string) => {
    setStickerOpen(false);
    await run(() => onSend({ sticker: { emoji } }));
  };

  const pickFile = async (file: File | undefined) => {
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file || busyRef.current) return;
    setUploading(true);
    try {
      const uploaded = await onUpload(file);
      if (uploaded && mountedRef.current) setAttachment(uploaded);
    } finally {
      if (mountedRef.current) setUploading(false);
    }
  };

  const activeCategory = STICKER_CATEGORIES.find((category) => category.key === stickerTab) ?? STICKER_CATEGORIES[0];

  return (
    <div className="relative shrink-0 border-t border-slate-100 bg-white p-3 sm:p-4">
      {editing && (
        <div className="mb-2 flex items-center justify-between rounded-lg bg-primary-50 px-3 py-1.5 text-caption font-semibold text-primary-700">
          <span>{t('groupChat.editingMessage')}</span>
          <button
            type="button"
            onClick={onCancelEdit}
            className="flex h-9 w-9 items-center justify-center rounded-md hover:bg-primary-100"
            aria-label={t('groupChat.cancelEdit')}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {attachment && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-caption text-slate-700">
          <span className="flex min-w-0 items-center gap-2">
            <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{attachment.name}</span>
          </span>
          <button
            type="button"
            onClick={() => setAttachment(null)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md hover:bg-slate-200"
            aria-label={t('groupChat.removeAttachment')}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {uploading && (
        <p className="mb-2 flex items-center gap-2 text-caption text-slate-500" role="status">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          {t('groupChat.uploadingFile')}
        </p>
      )}

      {candidates.length > 0 && (
        <ul
          className="absolute inset-x-3 bottom-full z-30 mb-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg sm:inset-x-4"
          aria-label={t('groupChat.mentionSuggestions')}
        >
          {candidates.map((member) => (
            <li key={member.id}>
              <button
                type="button"
                onClick={() => setText((current) => insertMention(current, member))}
                className="flex w-full flex-col rounded-lg px-3 py-2 text-left hover:bg-slate-100"
              >
                <span className="text-body-sm font-semibold text-slate-800">{memberLabel(member)}</span>
                {member.nickname && <span className="text-caption text-slate-500">{member.displayName}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {stickerOpen && !editing && (
        <div className="absolute bottom-full left-3 z-30 mb-1 w-[min(20rem,calc(100vw-1.5rem))] rounded-xl border border-slate-200 bg-white p-2 shadow-lg sm:left-4">
          <div className="mb-2 flex gap-1 overflow-x-auto" role="tablist">
            {STICKER_CATEGORIES.map((category) => (
              <button
                key={category.key}
                type="button"
                role="tab"
                aria-selected={category.key === stickerTab}
                onClick={() => setStickerTab(category.key)}
                className={cn(
                  'h-9 shrink-0 rounded-lg px-3 text-caption font-semibold',
                  category.key === stickerTab ? 'bg-primary-50 text-primary-700' : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                {t(`groupChat.${category.key}`)}
              </button>
            ))}
          </div>
          <div className="grid max-h-48 grid-cols-6 gap-1 overflow-y-auto">
            {activeCategory.stickers.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => void sendSticker(emoji)}
                className="flex h-10 items-center justify-center rounded-lg text-2xl hover:bg-slate-100"
                aria-label={t('groupChat.sendStickerNamed', { emoji })}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-end gap-2">
        {!editing && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept={ATTACHMENT_ACCEPT}
              className="hidden"
              onChange={(event) => void pickFile(event.target.files?.[0])}
              tabIndex={-1}
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || submitting || attachment !== null}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-50"
              aria-label={t('groupChat.uploadImageOrFile')}
              title={t('groupChat.uploadImageOrFile')}
            >
              <Paperclip className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setStickerOpen((open) => !open)}
              disabled={submitting}
              aria-expanded={stickerOpen}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-50"
              aria-label={t('groupChat.sendSticker')}
              title={t('groupChat.sendSticker')}
            >
              <Smile className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        )}
        <AutoSizeTextarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          submitOnEnter={() => void submit()}
          placeholder={editing ? t('groupChat.editYourMessage') : attachment ? t('groupChat.addAMessageOrPressSend') : t('groupChat.typeAMessageUseToTag')}
          aria-label={editing ? t('groupChat.editYourMessage') : t('groupChat.typeAMessageUseToTag')}
          aria-invalid={tooLong}
          maxRows={6}
          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-body-sm focus:border-primary focus:outline-none"
        />
        <Button
          icon={Send}
          isLoading={submitting}
          disabled={!canSubmit}
          onClick={() => void submit()}
          aria-label={t('groupChat.send')}
        >
          <span className="hidden sm:inline">{t('groupChat.send')}</span>
        </Button>
      </div>
      {text.length > MAX_TEXT_LENGTH * 0.8 && (
        <div className="mt-1 flex justify-end">
          <CharacterCounter value={text} max={MAX_TEXT_LENGTH} />
        </div>
      )}
    </div>
  );
};

export default ChatComposer;
