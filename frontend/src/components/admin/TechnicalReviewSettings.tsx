import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, Plus, Trash2, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import { checkpointApi } from '../../api/checkpointApi';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import ErrorState from '../ui/ErrorState';
import LoadingSkeleton from '../ui/LoadingSkeleton';
import Modal from '../ui/Modal';
import { localizeTechnicalReview, updateTechnicalReviewField, type ReviewText } from '../../utils/technicalReviewLanguage';
import { FeedbackImportError, mergeFeedbackImport, NEW_CRITERION, readFeedbackReviewFile, suggestFeedbackMatches, type FeedbackImportPreview } from '../../utils/feedbackReviewImport';

type Criterion = ReviewText;
type Template = { criteria: Criterion[]; version: number | null };

export default function TechnicalReviewSettings() {
  const { t, i18n } = useTranslation('checkpoint');
  const [template, setTemplate] = useState<Template | null>(null);
  const [draft, setDraft] = useState<Criterion[]>([]);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [importError, setImportError] = useState<{ code: string; rowNumber?: number } | null>(null);
  const [preview, setPreview] = useState<FeedbackImportPreview | null>(null);
  const [matches, setMatches] = useState<string[]>([]);
  const load = () => {
    setError(false);
    void checkpointApi.getTechnicalReviewTemplate().then(response => {
      const received = response.data as Template;
      const value = { ...received, criteria: received.criteria.map(item => ({ ...localizeTechnicalReview(item, i18n.resolvedLanguage ?? i18n.language), isLiteral: true })) };
      setTemplate(value); setDraft(value.criteria.map(item => ({ ...item })));
    }).catch(() => setError(true));
  };
  useEffect(load, []);
  const update = (index: number, field: 'label' | 'description' | 'evidence', value: string) => {
    setDraft(items => items.map((item, position) => position === index ? updateTechnicalReviewField(item, field, i18n.resolvedLanguage ?? i18n.language, value) : item));
  };
  const valid = draft.length > 0 && draft.every(item => item.label.trim() && item.description.trim() && item.evidence.trim() && [item.labelEn, item.labelVi, item.descriptionEn, item.descriptionVi, item.evidenceEn, item.evidenceVi].every(value => value == null || value.trim())) && new Set(draft.map(item => item.label.trim().toLowerCase())).size === draft.length;
  const save = async () => {
    if (!template || !valid || saving) return;
    setSaving(true);
    try {
      const response = await checkpointApi.saveTechnicalReviewTemplate({ criteria: draft, version: template.version });
      setTemplate(response.data); setDraft(response.data.criteria.map((item: Criterion) => ({ ...item }))); setEditing(false); toast.success(t('feedbackReview.saved'));
    } catch { toast.error(t('feedbackReview.saveFailed')); }
    finally { setSaving(false); }
  };
  const readImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportOpen(true); setReading(true); setPreview(null); setImportError(null); setMatches([]);
    try {
      const result = await readFeedbackReviewFile(file);
      setPreview(result);
      setMatches(suggestFeedbackMatches(result.rows, draft, result.language).map(key => key || NEW_CRITERION));
    } catch (caught) {
      setImportError(caught instanceof FeedbackImportError ? { code: caught.code, rowNumber: caught.rowNumber } : { code: 'file' });
    } finally { setReading(false); }
  };
  const assigned = matches.filter(key => key && key !== NEW_CRITERION);
  const mappingValid = preview !== null && matches.length === preview.rows.length && matches.every(Boolean) && new Set(assigned).size === assigned.length && preview.rows.length <= 50;
  const applyImport = () => {
    if (!preview || !mappingValid) return;
    try {
      const merged = mergeFeedbackImport(preview.rows, draft, preview.language, matches, () => `criterion_${crypto.randomUUID().replaceAll('-', '')}`);
      if (merged.changed === 0 && merged.added === 0 && merged.removed === 0 && !merged.reordered) { toast(t('feedbackImport.noChanges')); setImportOpen(false); return; }
      setDraft(merged.criteria); setEditing(true); setImportOpen(false);
      toast.success(t('feedbackImport.applied', { changed: merged.changed, added: merged.added, removed: merged.removed }));
    } catch (caught) {
      setImportError(caught instanceof FeedbackImportError ? { code: caught.code, rowNumber: caught.rowNumber } : { code: 'mapping' });
    }
  };
  if (error) return <ErrorState title={t('feedbackReview.loadFailed')} onRetry={load} />;
  if (!template) return <LoadingSkeleton variant="card" />;
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-subheading text-secondary">{t('feedbackReview.title')}</h2><p className="mt-1 text-body-sm text-slate-600">{t('feedbackReview.help')}</p></div>{!editing && <div className="flex flex-wrap gap-2"><input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={event => { void readImport(event); }} aria-label={t('feedbackImport.chooseFile')} /><Button variant="outline" icon={Upload} onClick={() => fileRef.current?.click()}>{t('feedbackImport.import')}</Button><Button variant="outline" icon={Pencil} onClick={() => setEditing(true)}>{t('feedbackReview.edit')}</Button></div>}</div>
    {editing && <p className="mt-4 text-body-sm text-slate-600">{t('feedbackReview.languageHelp')}</p>}
    <div className="mt-5 divide-y divide-slate-200">{draft.map((item, index) => <div key={item.key} className={`grid gap-3 py-4 ${editing ? 'md:grid-cols-[repeat(3,minmax(0,1fr))_auto]' : 'md:grid-cols-3'}`}>
      {(['label', 'description', 'evidence'] as const).map(field => <label key={field} className="text-body-sm font-semibold text-secondary">{t(`feedbackReview.${field}`)}{editing ? <textarea value={item[field]} maxLength={field === 'label' ? 200 : 1000} onChange={event => update(index, field, event.target.value)} rows={3} className="mt-2 h-24 w-full resize-y rounded-lg border border-slate-300 bg-white p-2 text-body-sm font-normal" /> : <span className="mt-2 block whitespace-pre-wrap font-normal text-slate-600">{item[field]}</span>}</label>)}
      {editing && <Button variant="ghost" icon={Trash2} className="h-9 w-9 justify-self-end px-0 text-danger-dark hover:bg-danger-50 hover:text-danger-dark md:mt-7" aria-label={t('feedbackReview.remove')} title={t('feedbackReview.remove')} disabled={draft.length <= 1} onClick={() => setDeleting(index)} />}
    </div>)}</div>
    {editing && <div className="mt-4 flex flex-wrap gap-2"><Button variant="outline" icon={Plus} onClick={() => setDraft(items => [...items, { key: `criterion_${crypto.randomUUID().replaceAll('-', '')}`, label: '', description: '', evidence: '' }])}>{t('feedbackReview.add')}</Button><Button variant="outline" onClick={() => { setDraft(template.criteria.map(item => ({ ...item }))); setEditing(false); }}>{t('feedbackReview.cancel')}</Button><Button disabled={!valid} isLoading={saving} onClick={() => void save()}>{t('feedbackReview.save')}</Button></div>}
    <Modal isOpen={importOpen} onClose={() => setImportOpen(false)} title={t('feedbackImport.preview')} size="2xl" submitText={t('feedbackImport.apply')} onSubmit={applyImport} submitDisabled={!mappingValid || !!importError || reading}>
      {reading && <p role="status" className="text-body-sm text-slate-600">{t('feedbackImport.reading')}</p>}
      {importError && <p role="alert" className="text-body-sm text-danger-dark">{t(`feedbackImport.errors.${importError.code}`, { row: importError.rowNumber })}</p>}
      {preview && <div className="space-y-4">
        <p className="text-body-sm text-slate-600">{t('feedbackImport.summary', { file: preview.fileName, sheet: preview.sheetName, language: t(`feedbackImport.languages.${preview.language}`) })}</p>
        <p className="text-body-sm text-slate-600">{t('feedbackImport.instructions')}</p>
        {draft.filter(item => !assigned.includes(item.key)).length > 0 && <div role="status" className="rounded-lg border border-slate-200 bg-warning-50 p-3 text-body-sm text-warning-dark"><p className="font-semibold">{t('feedbackImport.removedTitle')}</p><ul className="mt-2 list-disc pl-5">{draft.filter(item => !assigned.includes(item.key)).map(item => <li key={item.key}>{item.label}</li>)}</ul></div>}
        {preview.rows.map((row, index) => {
          const selected = draft.find(item => item.key === matches[index]);
          const previous = selected ?? null;
          return <div key={row.rowNumber} className="rounded-xl border border-slate-200 p-4">
            <label className="block text-body-sm font-semibold text-secondary">{t('feedbackImport.match', { row: row.rowNumber })}
              <select value={matches[index] ?? ''} onChange={event => { setImportError(null); setMatches(current => current.map((key, position) => position === index ? event.target.value : key)); }} className="mt-2 block w-full rounded-lg border border-slate-300 bg-white p-2 text-body-sm font-normal">
                <option value="">{t('feedbackImport.chooseMatch')}</option>
                {draft.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
                <option value={NEW_CRITERION}>{t('feedbackImport.addNew')}</option>
              </select>
            </label>
            <div className="mt-3 grid gap-3 md:grid-cols-3">{(['label', 'description', 'evidence'] as const).map(field => <div key={field}><p className="text-caption font-semibold text-secondary">{t(`feedbackReview.${field}`)}</p>{previous && previous[field].trim() !== row[field].trim() && <p className="mt-1 whitespace-pre-wrap break-words text-caption text-slate-500">{t('feedbackImport.current', { value: previous[field] })}</p>}<p className="mt-1 whitespace-pre-wrap break-words text-body-sm text-slate-700">{row[field]}</p></div>)}</div>
          </div>;
        })}
        {!mappingValid && <p role="status" className="text-body-sm text-warning-dark">{t('feedbackImport.mappingHelp')}</p>}
      </div>}
    </Modal>
    <ConfirmDialog isOpen={deleting !== null} onClose={() => setDeleting(null)} onConfirm={() => { setDraft(items => items.filter((_, index) => index !== deleting)); setDeleting(null); }} title={t('feedbackReview.remove')} description={t('feedbackReview.removeConfirm')} confirmText={t('feedbackReview.remove')} confirmVariant="danger" />
  </section>;
}
