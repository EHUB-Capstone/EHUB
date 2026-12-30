import { useCallback, useEffect, useRef, useState } from 'react';
import { mentorSupportApi } from '../../api/mentorSupportApi';
import type { MentorAssignment } from '../../types/teamManagement';
import { normalizeManagedTeam } from '../../utils/teamManagement';
import { teamApi } from '../../api/teamApi';
import { useAuth } from '../../hooks/useAuth';
import type { MentoringFeedback, MentoringSession, MentoringSessionScope, SaveMentoringSession } from '../../types/mentoring';
import { parseApiError } from '../../utils/apiError';
import { unwrapApiData } from '../../utils/classMappers';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Input from '../../components/ui/Input';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import { cn } from '../../utils/cn';
import { useTranslation } from 'react-i18next';
import { formatDateTime as fmtDateTime } from '../../i18n/format';
import CheckpointDateTimeField from '../../components/class/CheckpointDateTimeField';
import { parseCheckpointLocalDateTime } from '../../utils/checkpointDateTime';

const fieldLabelClass = 'mb-1.5 block text-body-sm font-semibold text-secondary';
const fieldControlClass = 'w-full rounded-lg border border-slate-300 bg-white px-3.5 text-body text-slate-900 hover:border-slate-400 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-60';
const selectClass = `h-10 ${fieldControlClass}`;
const textareaClass = `py-2 ${fieldControlClass}`;

const todayValue = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const SESSION_PAGE_SIZE = 20;

interface PageInfo { pageIndex: number; totalItems: number; totalPages: number }
interface TeamOption { id: string; teamName: string; teamCode?: string; assignments: MentorAssignment[] }
const emptyForm: SaveMentoringSession = { teamId: '', title: '', description: '', startAt: '', endAt: '', location: '', meetingUrl: '' };

export default function MentoringSessionsPage() {
  const { t } = useTranslation('mentoring');
  const { user } = useAuth();
  const { confirm, confirmDialog } = useConfirmDialog();
  const canManage = ['ADMIN', 'LECTURER', 'MENTOR'].includes(user?.role ?? '');
  const [sessions, setSessions] = useState<MentoringSession[]>([]);
  const [teams, setTeams] = useState<TeamOption[]>([]);
  const [teamId, setTeamId] = useState('');
  const [form, setForm] = useState<SaveMentoringSession>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  // `loading` covers only the first paint; later refreshes keep the list on screen and set `refreshing`.
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingTeams, setLoadingTeams] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [scope, setScope] = useState<Exclude<MentoringSessionScope, 'all'>>('upcoming');
  const [pageInfo, setPageInfo] = useState<PageInfo>({ pageIndex: 1, totalItems: 0, totalPages: 0 });
  // The tab the cards on screen belong to; it lags behind `scope` while the other tab is loading.
  const [loadedScope, setLoadedScope] = useState<Exclude<MentoringSessionScope, 'all'>>('upcoming');
  const latestSessionRequest = useRef(0);
  const loading = loadingSessions || loadingTeams;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [actionText, setActionText] = useState<Record<string, string>>({});
  const [feedbackText, setFeedbackText] = useState<Record<string, string>>({});
  const [feedbackRating, setFeedbackRating] = useState<Record<string, number>>({});
  const [feedbackBySession, setFeedbackBySession] = useState<Record<string, MentoringFeedback[]>>({});

  const loadTeams = useCallback(async () => {
    try {
      const raw = unwrapApiData<unknown>(await teamApi.getAll({}));
      const list = Array.isArray(raw) ? raw : [];
      setTeams(list.map(normalizeManagedTeam).filter(item => (item.currentMentorAssignments?.length || 0) > 0 && ['approved', 'active'].includes(item.status?.trim().toLowerCase()))
        .map(item => ({ id: item._id, teamName: item.teamName, teamCode: item.teamCode ?? '',
          assignments: (item.currentMentorAssignments ?? []).filter(a => user?.role !== 'MENTOR' || a.mentor.userId === user.id) })));
    } catch (cause) { setError(parseApiError(cause, t('mentoringSessionsPage.couldNotLoadMentoringSessions')).message); }
    finally { setLoadingTeams(false); }
  }, [t, user?.role, user?.id]);

  // The newest request wins, so quickly switching the team filter or tab never shows an older answer.
  // This always loads the first page; "Load more" appends the following pages.
  const loadSessions = useCallback(async (filterTeamId: string, filterScope: MentoringSessionScope) => {
    const request = ++latestSessionRequest.current;
    setRefreshing(true); setLoadingMore(false); setError('');
    try {
      const page = await mentorSupportApi.getSessions({ teamId: filterTeamId, scope: filterScope, pageIndex: 1, pageSize: SESSION_PAGE_SIZE });
      if (request !== latestSessionRequest.current) return;
      setSessions(page.items);
      setPageInfo({ pageIndex: page.pageIndex, totalItems: page.totalItems, totalPages: page.totalPages });
      setLoadedScope(filterScope as Exclude<MentoringSessionScope, 'all'>);
    } catch (cause) {
      if (request === latestSessionRequest.current) setError(parseApiError(cause, t('mentoringSessionsPage.couldNotLoadMentoringSessions')).message);
    } finally {
      if (request === latestSessionRequest.current) { setRefreshing(false); setLoadingSessions(false); }
    }
  }, [t]);

  const loadMore = async () => {
    if (loadingMore || refreshing || pageInfo.pageIndex >= pageInfo.totalPages) return;
    const request = ++latestSessionRequest.current;
    setLoadingMore(true); setError('');
    try {
      const page = await mentorSupportApi.getSessions({ teamId, scope, pageIndex: pageInfo.pageIndex + 1, pageSize: SESSION_PAGE_SIZE });
      if (request !== latestSessionRequest.current) return;
      setSessions(current => [...current, ...page.items.filter(item => !current.some(existing => existing.id === item.id))]);
      setPageInfo({ pageIndex: page.pageIndex, totalItems: page.totalItems, totalPages: page.totalPages });
    } catch (cause) {
      if (request === latestSessionRequest.current) setError(parseApiError(cause, t('mentoringSessionsPage.couldNotLoadMentoringSessions')).message);
    } finally {
      if (request === latestSessionRequest.current) setLoadingMore(false);
    }
  };

  // The current cards stay in place (dimmed and not clickable) until the other tab's first page arrives,
  // so switching tabs swaps content in one step instead of collapsing the list to a loading line first.
  const selectScope = (next: Exclude<MentoringSessionScope, 'all'>) => {
    if (next !== scope) setScope(next);
  };

  useEffect(() => { void Promise.resolve().then(loadTeams); }, [loadTeams]);
  useEffect(() => { void Promise.resolve().then(() => loadSessions(teamId, scope)); }, [loadSessions, teamId, scope]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const start = parseCheckpointLocalDateTime(form.startAt);
    const end = parseCheckpointLocalDateTime(form.endAt);
    if (!form.teamId || !form.title.trim() || !start || !end || end <= start ||
      start <= new Date() || (form.meetingUrl && !form.meetingUrl.startsWith('https://'))) {
      setError(t('mentoringSessionsPage.chooseATeamTitleAndValid')); return;
    }
    setSaving(true); setError(''); setNotice('');
    try {
      const payload = { ...form, startAt: new Date(form.startAt).toISOString(), endAt: new Date(form.endAt).toISOString() };
      if (editingId) await mentorSupportApi.updateSession(editingId, payload);
      else await mentorSupportApi.createSession(payload);
      setForm(emptyForm); setEditingId(null); setNotice(editingId ? t('mentoringSessionsPage.sessionUpdated') : t('mentoringSessionsPage.sessionScheduled'));
      // A new or rescheduled session belongs in the upcoming list, so show that tab.
      if (scope === 'upcoming') await loadSessions(teamId, scope); else selectScope('upcoming');
    } catch (cause) { setError(parseApiError(cause, t('mentoringSessionsPage.couldNotSaveSession')).message); }
    finally { setSaving(false); }
  };

  const changeStatus = async (session: MentoringSession, action: 'complete' | 'cancel') => {
    if (action === 'cancel' && !await confirm({ title: t('common:dialog.cancelSession'), description: t('mentoringSessionsPage.cancel', { title: session.title }),
      confirmText: t('common:dialog.cancelSession'), cancelText: t('common:dialog.keepSession') })) return;
    if (action === 'complete' && !notes[session.id]?.trim()) { setError(t('mentoringSessionsPage.addSessionNotesBeforeCompleting')); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      if (action === 'cancel') await mentorSupportApi.cancelSession(session.id);
      else await mentorSupportApi.completeSession(session.id, notes[session.id]);
      setNotice(action === 'cancel' ? t('mentoringSessionsPage.sessionCancelled') : t('mentoringSessionsPage.sessionCompleted')); await loadSessions(teamId, scope);
    } catch (cause) { setError(parseApiError(cause, t('mentoringSessionsPage.couldNotUpdateSession')).message); }
    finally { setSaving(false); }
  };

  const addAction = async (session: MentoringSession) => {
    const content = actionText[session.id]?.trim();
    if (!content) return;
    setSaving(true); setError('');
    try { await mentorSupportApi.addActionItem(session.id, content); setActionText(current => ({ ...current, [session.id]: '' })); await loadSessions(teamId, scope); }
    catch (cause) { setError(parseApiError(cause, t('mentoringSessionsPage.couldNotAddActionItem')).message); }
    finally { setSaving(false); }
  };

  const saveFeedback = async (session: MentoringSession) => {
    const comment = feedbackText[session.id]?.trim();
    if (!comment) { setError(t('mentoringSessionsPage.addACommentWithYourRating')); return; }
    setSaving(true); setError(''); setNotice('');
    try { await mentorSupportApi.saveFeedback(session.id, feedbackRating[session.id] ?? 5, comment); setNotice(t('mentoringSessionsPage.feedbackSaved')); }
    catch (cause) { setError(parseApiError(cause, t('mentoringSessionsPage.couldNotSaveFeedback')).message); }
    finally { setSaving(false); }
  };

  const viewFeedback = async (session: MentoringSession) => {
    try { const feedback = await mentorSupportApi.getFeedback(session.id);
      setFeedbackBySession(current => ({ ...current, [session.id]: feedback })); }
    catch (cause) { setError(parseApiError(cause, t('mentoringSessionsPage.couldNotLoadFeedback')).message); }
  };

  const edit = (session: MentoringSession) => {
    setEditingId(session.id);
    const local = (value: string) => {
      const date = new Date(value);
      return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    };
    setForm({ mentorAssignmentId: session.mentorAssignmentId, teamId: session.teamId, title: session.title, description: session.description ?? '',
      startAt: local(session.startAt), endAt: local(session.endAt), location: session.location ?? '', meetingUrl: session.meetingUrl ?? '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return <main className="mx-auto max-w-5xl space-y-6 p-4 text-body text-slate-700 sm:p-8">
    <header><h1 className="text-display text-secondary">{t('mentoringSessionsPage.mentoringSessions')}</h1>
      <p className="mt-1 text-body text-slate-600">{t('mentoringSessionsPage.scheduleSupportRecordOutcomesAndTrack')}</p></header>
    {error && <p role="alert" className="rounded-lg bg-danger-50 p-3 text-body text-danger-dark">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-success-50 p-3 text-body text-success-dark">{notice}</p>}
    {canManage && <form onSubmit={save} className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-card sm:p-6">
      <h2 className="text-heading text-secondary">{editingId ? t('mentoringSessions.editSession') : t('mentoringSessionsPage.scheduleSession')}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label htmlFor="session-team" className={fieldLabelClass}>{t('mentoringSessionsPage.team')}</label>
          <select id="session-team" required value={form.teamId} onChange={event => setForm({ ...form, teamId: event.target.value, mentorAssignmentId: undefined })} className={selectClass}>
            <option value="">{t('mentoringSessionsPage.chooseTeam')}</option>{teams.map(team => <option key={team.id} value={team.id}>{team.teamName} {team.teamCode}</option>)}</select></div>
        <div><label htmlFor="session-mentor" className={fieldLabelClass}>{t('mentoringSessionsPage.mentor')}</label>
          <select id="session-mentor" required disabled={Boolean(editingId)} value={form.mentorAssignmentId ?? ''} onChange={event => setForm({ ...form, mentorAssignmentId: event.target.value })} className={selectClass}>
            <option value="">{t('mentoringSessionsPage.chooseMentor')}</option>{teams.find(team => team.id === form.teamId)?.assignments.map(a => <option key={a.assignmentId} value={a.assignmentId}>{a.mentor.fullName} · {a.slot}</option>)}</select></div>
      </div>
      <Input label={t('mentoringSessionsPage.title')} required maxLength={200} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} />
      <div className="flex flex-wrap items-start gap-x-6 gap-y-4 border-t border-slate-200 pt-6">
        <div className="min-w-0 flex-1 basis-72">
          <CheckpointDateTimeField label={t('mentoringSessionsPage.starts')} value={form.startAt} defaultTime="09:00" minDate={todayValue()}
            onChange={startAt => setForm(current => ({ ...current, startAt, endAt: `${startAt.split('T')[0]}T${current.endAt.split('T')[1] || '10:00'}` }))} />
        </div>
        <CheckpointDateTimeField timeOnly label={t('mentoringSessionsPage.ends')} value={form.endAt} defaultTime="10:00"
          onChange={endAt => setForm(current => ({ ...current, endAt: `${current.startAt.split('T')[0]}T${endAt.split('T')[1] ?? ''}` }))} />
      </div>
      <div className="grid gap-4 border-t border-slate-200 pt-6 sm:grid-cols-2">
        <Input label={t('mentoringSessions.location')} maxLength={300} value={form.location} onChange={event => setForm({ ...form, location: event.target.value })} />
        <Input label={t('mentoringSessionsPage.meetingHttpsUrl')} type="url" inputMode="url" placeholder="https://" value={form.meetingUrl} onChange={event => setForm({ ...form, meetingUrl: event.target.value })} />
        <div className="sm:col-span-2"><label htmlFor="session-description" className={fieldLabelClass}>{t('mentoringSessionsPage.description')}</label>
          <textarea id="session-description" rows={3} maxLength={2000} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} className={textareaClass} /></div>
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
        {editingId && <Button variant="outline" onClick={() => { setEditingId(null); setForm(emptyForm); }}>{t('mentoringSessionsPage.discard')}</Button>}
        <Button type="submit" disabled={saving}>{saving ? t('mentoringSessionsPage.saving') : editingId ? t('mentoringSessionsPage.saveChanges') : t('mentoringSessions.schedule')}</Button>
      </div>
    </form>}
    <section className="space-y-3"><div className="flex items-center justify-between gap-3"><h2 className="text-heading text-secondary">{t('mentoringSessionsPage.historyAndUpcoming')}</h2>
      <select aria-label={t('mentoringSessionsPage.filterByTeam')} value={teamId} onChange={event => setTeamId(event.target.value)} className="rounded-lg border p-2 text-body"><option value="">{t('mentoringSessionsPage.allAccessibleTeams')}</option>{teams.map(team => <option key={team.id} value={team.id}>{team.teamName}</option>)}</select></div>
      <div role="tablist" aria-label={t('mentoringSessionsPage.sessionTabs')} className="flex gap-1">
        {(['upcoming', 'history'] as const).map(tab => <button key={tab} type="button" role="tab" aria-selected={scope === tab} onClick={() => selectScope(tab)}
          className={cn('h-9 rounded-lg px-3 text-body-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
            scope === tab ? 'bg-primary-50 text-primary-700' : 'text-slate-600 hover:bg-slate-100')}>
          {t(tab === 'upcoming' ? 'mentoringSessionsPage.upcomingTab' : 'mentoringSessionsPage.historyTab')}{scope === tab && loadedScope === tab && !loading ? ` (${pageInfo.totalItems})` : ''}</button>)}
      </div>
      <div role="tabpanel" aria-busy={refreshing} className={cn('space-y-3 transition-opacity duration-200', refreshing && !loading && 'pointer-events-none opacity-60')}>{loading ? <p role="status">{t('mentoringSessionsPage.loadingSessions')}</p> : sessions.length === 0 ? <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600 shadow-card">{t(loadedScope === 'upcoming' ? 'mentoringSessionsPage.noUpcomingSessions' : 'mentoringSessionsPage.noHistorySessions')}</div> : sessions.map(session =>
        <article key={session.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-card"><div className="flex flex-wrap justify-between gap-3"><div><h3 className="text-subheading text-secondary">{session.title}</h3>
          <p className="text-body text-slate-600">{teams.find(team => team.id === session.teamId)?.teamName ?? t('mentoringSessionsPage.team')} · {fmtDateTime(session.startAt)} – {fmtDateTime(session.endAt)}</p></div>
          <Badge variant={session.status === 'Scheduled' ? 'info' : session.status === 'Completed' ? 'success' : session.status === 'Cancelled' ? 'neutral' : 'danger'}>{session.status}</Badge></div>
          {session.description && <p className="text-body">{session.description}</p>}
          {session.location && <p className="text-body text-slate-600">{t('mentoringSessionsPage.location', { location: session.location })}</p>}
          {session.meetingUrl && <a className="text-body text-primary-700 underline" href={session.meetingUrl} target="_blank" rel="noopener noreferrer">{t('mentoringSessionsPage.joinMeeting')}</a>}
          {session.notes && <Card tone="inset" padding="p-3" className="text-body"><p><strong>{t('mentoringSessionsPage.notes')}</strong> {session.notes}</p></Card>}
          {session.actionItems.length > 0 && <ul className="list-inside list-disc text-body">{session.actionItems.map(item => <li key={item.id}>{item.content}</li>)}</ul>}
          {canManage && session.status === 'Scheduled' && <div className="space-y-2"><textarea aria-label={t('mentoringSessionsPage.notesFor', { title: session.title })} maxLength={10000} placeholder={t('mentoringSessionsPage.sessionOutcomesAndFeedback')} value={notes[session.id] ?? ''} onChange={event => setNotes(current => ({ ...current, [session.id]: event.target.value }))} className="w-full rounded-lg border p-2" />
            <div className="flex gap-2"><Button variant="outline" size="sm" disabled={saving} onClick={() => edit(session)}>{t('common:actions.edit')}</Button>
              <Button variant="outline" size="sm" disabled={saving || new Date(session.endAt) > new Date()} onClick={() => void changeStatus(session, 'complete')}>{t('mentoringSessionsPage.complete')}</Button>
              <Button variant="danger-outline" size="sm" disabled={saving} onClick={() => void changeStatus(session, 'cancel')}>{t('common:actions.cancel')}</Button></div></div>}
          {canManage && session.status === 'Completed' && <div className="flex gap-2"><input aria-label={t('mentoringSessionsPage.followUpActionFor', { title: session.title })} maxLength={2000} placeholder={t('mentoringSessionsPage.newFollowUpAction')} value={actionText[session.id] ?? ''} onChange={event => setActionText(current => ({ ...current, [session.id]: event.target.value }))} className="min-w-0 flex-1 rounded-lg border p-2 text-body" />
            <Button variant="outline" size="sm" disabled={saving} onClick={() => void addAction(session)}>{t('common:actions.add')}</Button></div>}
          {!canManage && session.status === 'Completed' && <div className="space-y-2 border-t pt-3"><h4 className="text-subheading text-secondary">{t('mentoringSessionsPage.feedbackForYourMentor')}</h4>
            <label className="block text-body">{t('mentoringSessionsPage.rating')}<select value={feedbackRating[session.id] ?? 5} onChange={event => setFeedbackRating(current => ({ ...current, [session.id]: Number(event.target.value) }))} className="ml-2 rounded-lg border p-1">
              {[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value}/5</option>)}</select></label>
            <textarea aria-label={t('mentoringSessionsPage.mentorFeedbackComment')} maxLength={2000} value={feedbackText[session.id] ?? ''} onChange={event => setFeedbackText(current => ({ ...current, [session.id]: event.target.value }))} className="w-full rounded-lg border p-2" placeholder={t('mentoringSessionsPage.whatWasUsefulWhatCouldImprove')} />
            <Button variant="outline" size="sm" disabled={saving} onClick={() => void saveFeedback(session)}>{t('mentoringSessionsPage.saveFeedback')}</Button></div>}
          {canManage && session.status === 'Completed' && <div className="border-t pt-3"><button type="button" onClick={() => void viewFeedback(session)} className="text-body text-primary-700 underline">{t('mentoringSessionsPage.viewStudentFeedback')}</button>
            {feedbackBySession[session.id] && <div className="mt-2 space-y-2">{feedbackBySession[session.id].length === 0 ? <p className="text-body text-slate-600">{t('mentoringSessionsPage.noFeedbackYet')}</p> : feedbackBySession[session.id].map(item =>
              <Card key={item.id} tone="inset" padding="p-2" className="text-body"><p>{item.rating}/5 · {item.comment}</p></Card>)}</div>}</div>}
        </article>)}
        {!loading && sessions.length > 0 && <div className="flex flex-col items-center gap-2 pt-1">
          <p className="text-caption text-slate-600" role="status">{t('mentoringSessionsPage.showingOfTotal', { shown: sessions.length, total: pageInfo.totalItems })}</p>
          {pageInfo.pageIndex < pageInfo.totalPages && <Button variant="outline" onClick={() => void loadMore()} isLoading={loadingMore} disabled={loadingMore || refreshing}>{t('mentoringSessionsPage.loadMore')}</Button>}
        </div>}
      </div>
    </section>
    {confirmDialog}
  </main>;
}
