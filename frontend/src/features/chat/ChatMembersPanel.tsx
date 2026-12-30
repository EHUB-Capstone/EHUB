import { useState } from 'react';
import { Pencil, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../../components/ui/Button';
import type { ChatMember } from '../../types/chat';

interface ChatMembersPanelProps {
  members: ChatMember[];
  loaded: boolean;
  onClose: () => void;
  onSaveNickname: (nickname: string | null) => Promise<boolean>;
}

const NICKNAME_MAX = 50;

const ROLE_KEYS: Record<string, string> = {
  ADMIN: 'groupChat.admin',
  LECTURER: 'groupChat.lecturer',
  MENTOR: 'groupChat.mentor',
  STUDENT: 'groupChat.student',
};

const ChatMembersPanel = ({ members, loaded, onClose, onSaveNickname }: ChatMembersPanelProps) => {
  const { t } = useTranslation('community');
  const me = members.find((member) => member.isCurrentUser) ?? null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const startEdit = () => {
    setDraft(me?.nickname ?? '');
    setEditing(true);
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    const ok = await onSaveNickname(draft.trim() || null);
    setSaving(false);
    if (ok) setEditing(false); // on failure the draft stays so it can be retried
  };

  return (
    <aside className="flex w-full shrink-0 flex-col border-l border-slate-100 bg-white md:w-64" aria-label={t('groupChat.members')}>
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <h3 className="text-body font-bold text-slate-900">{t('groupChat.members')}</h3>
        <button
          type="button"
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label={t('groupChat.closeMembersPanel')}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {me && (
        <div className="border-b border-slate-100 px-4 py-3">
          <p className="text-overline font-semibold uppercase tracking-wider text-slate-500">{t('groupChat.yourNickname')}</p>
          {editing ? (
            <form
              className="mt-2 space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                maxLength={NICKNAME_MAX}
                placeholder={t('groupChat.enterNickname')}
                aria-label={t('groupChat.yourNickname')}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-body-sm focus:border-primary focus:outline-none"
              />
              <div className="flex gap-2">
                <Button type="submit" size="sm" isLoading={saving}>{t('groupChat.save')}</Button>
                <Button size="sm" variant="ghost" disabled={saving} onClick={() => setEditing(false)}>
                  {t('groupChat.cancel')}
                </Button>
              </div>
            </form>
          ) : (
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="truncate text-body-sm text-slate-700">{me.nickname ?? t('groupChat.noNicknameSet')}</span>
              <button
                type="button"
                onClick={startEdit}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-primary-700"
                aria-label={t('groupChat.editNickname')}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      <ul className="flex-1 space-y-1 overflow-y-auto p-2">
        {!loaded ? (
          <li className="py-6 text-center text-caption text-slate-500" role="status">{t('groupChat.loadingMembers')}</li>
        ) : members.length === 0 ? (
          <li className="py-6 text-center text-caption text-slate-500">{t('groupChat.noMembersFound')}</li>
        ) : (
          members.map((member) => {
            const roleKey = ROLE_KEYS[member.role.toUpperCase()];
            return (
              <li key={member.id} className="rounded-lg px-3 py-2 hover:bg-slate-50">
                <p className="truncate text-body-sm font-semibold text-slate-800">
                  {member.nickname || member.displayName}
                  {member.isCurrentUser && <span className="ml-1 text-caption font-normal text-slate-500">({t('groupChat.you')})</span>}
                </p>
                <p className="truncate text-caption text-slate-500">
                  {member.nickname ? `${member.displayName} · ` : ''}{roleKey ? t(roleKey) : member.role}
                </p>
                {member.email && <p className="truncate text-caption text-slate-500">{member.email}</p>}
              </li>
            );
          })
        )}
      </ul>
    </aside>
  );
};

export default ChatMembersPanel;
