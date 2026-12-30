// One file of the checkpoint: its row (status, select, retry) and, when opened, what the reviewer reads about it: the overview, strengths and
// weaknesses, then the rubric details (closed), and at the end a comment and suggested improvements that can be put into the feedback box.
import { useContext, useId, useState } from 'react';
import { ChevronDown, Loader2, MessageSquarePlus, RefreshCw } from 'lucide-react';
import Badge from '../../../ui/Badge';
import Button from '../../../ui/Button';
import {
  buildReviewFeedback, canOpenFile, fileStatusView, formatSummaryTime, isFileInProgress, isFileSelectable, isSearchable,
  reviewFindingViews, summaryErrorMessage,
} from '../../../../utils/checkpointSummary';
import type { ReviewFindingView } from '../../../../utils/checkpointSummary';
import { summaryText } from '../../../../utils/summaryText';
import type { FileRequirementFinding, FileSummary } from '../../../../types/checkpointSummary';
import { RequirementEvidence } from './RequirementEvidence';
import { ReviewSections, type Strength } from './ReviewSections';
import { SummaryActionsContext } from './summaryContext';
import { ActionChip, IgnoredInstructionsNote, InputCutNote, LittleTextNote, Quoted } from './SummaryParts';
import { useTranslation } from 'react-i18next';

interface DetailsProps {
  requirements: FileRequirementFinding[];
  fileId: string;
  fileName: string;
}

/** The rubric criteria and checkpoint requirements with where each is found in the file, closed until a reviewer wants it. */
function ReviewDetails({ requirements, fileId, fileName }: DetailsProps) {
  const searchable = requirements.filter(isSearchable);
  if (requirements.length === 0) return null;
  return (
    <details className="text-body-sm text-slate-700">
      <summary className="cursor-pointer py-2 font-medium">
        {summaryText.review.details}
        {searchable.length > 0 && <span className="ml-2 text-caption font-normal text-slate-500">
          {summaryText.file.evidenceByRequirement(searchable.filter((item) => item.finding === 'Related').length, searchable.length)}
        </span>}
      </summary>
      <div className="pt-1">
        <RequirementEvidence items={requirements} scope="file" fileId={fileId} fileName={fileName} />
      </div>
    </details>
  );
}

/**
 * The end of a summary: the suggested improvements, one for each weakness, with one button that puts them into the feedback box of the
 * checkpoint to be edited and sent.
 */
function ReviewConclusion({ weaknesses, caption }: { weaknesses: ReviewFindingView[]; caption?: string }) {
  const { onQuote } = useContext(SummaryActionsContext);
  const text = summaryText.review;
  const suggestions = weaknesses.map((item) => item.suggestion);
  return (
    <div className="space-y-4">
      {suggestions.length > 0 && (
        <section className="space-y-1.5" aria-label={text.suggestions}>
          <h4 className="text-body-sm font-semibold text-slate-900">{text.suggestions}</h4>
          <ol className="list-decimal space-y-1 pl-5 text-body-sm text-slate-700">
            {suggestions.map((item, position) => <li key={`${position}-${item}`}>{item}</li>)}
          </ol>
          {onQuote && (
            <ActionChip icon={MessageSquarePlus} onClick={() => onQuote(buildReviewFeedback(suggestions))} label={summaryText.common.addToFeedback}>
              {summaryText.common.feedback}
            </ActionChip>
          )}
        </section>
      )}
      <p className="text-caption text-slate-500">{caption ?? text.caption}</p>
    </div>
  );
}

// How many of the file's key sentences stand in for the overview while the AI is still writing it.
const QUICK_VIEW_SENTENCES = 3;

/**
 * The sentences the rules took from the file as the most informative, with their page, shown in the place of the overview while the AI
 * is still writing it. They are not a summary; the finished summary replaces them and does not repeat them.
 */
function QuickViewSentences({ highlights, pages, fileId, fileName }: { highlights: string[]; pages?: number[]; fileId: string; fileName: string }) {
  const shown = highlights.slice(0, QUICK_VIEW_SENTENCES);
  if (shown.length === 0) return null;
  return (
    <section className="space-y-1.5" aria-label={summaryText.file.keySentences}>
      <h4 className="text-body-sm font-semibold text-slate-900">{summaryText.file.keySentences}</h4>
      <div className="space-y-1.5">
        {shown.map((sentence, position) => (
          <Quoted key={`${position}-${sentence}`} text={sentence} fileId={fileId} fileName={fileName} page={pages?.[position] || null} />
        ))}
      </div>
    </section>
  );
}

/** The summary of one file, shown when its row is opened. While the AI is still writing, what the rules found is shown. */
function FileSummaryDetails({ file, maxCharacters }: { file: FileSummary; maxCharacters: number }) {
  const text = summaryText.file;
  if (file.status === 'Failed') return <p className="text-body-sm text-danger-dark">{summaryErrorMessage(file.errorCode)}</p>;
  const content = file.content;
  if (!content) {
    if (!file.preview) return null;
    const preview = file.preview;
    const quickWeaknesses = reviewFindingViews(preview.weaknesses);
    return (
      <div className="space-y-3">
        <p className="flex items-center gap-2 text-caption text-slate-500" role="status">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
          {text.quickViewWaiting}
        </p>
        <IgnoredInstructionsNote count={file.preview.ignoredInstructions} items={file.preview.ignoredInstructionItems}
          fileId={file.fileId} fileName={file.name} />
        <InputCutNote show={preview.inputCut} />
        {preview.littleText && <LittleTextNote />}
        <QuickViewSentences highlights={preview.highlights} pages={preview.highlightPages} fileId={file.fileId} fileName={file.name} />
        <ReviewSections strengths={[]} weaknesses={quickWeaknesses} fileId={file.fileId}
          fileName={file.name} complete={false} />
        <ReviewDetails requirements={preview.requirements} fileId={file.fileId} fileName={file.name} />
        <ReviewConclusion weaknesses={quickWeaknesses} caption={summaryText.review.quickCaption} />
      </div>
    );
  }
  // What the AI wrote, in Vietnamese when the document is English and the translation was kept.
  const strengths: Strength[] = content.keyPoints.map((point) => {
    const evidence = content.keyPointEvidence?.find((item) => item.text === point);
    const vietnamese = content.keyPointTranslations?.find((item) => item.text === point)?.vietnamese;
    return { text: vietnamese ?? point, quote: evidence?.quote ?? null, page: evidence?.page ?? null };
  });
  const weaknesses = reviewFindingViews(content.weaknesses);
  return (
    <div className="space-y-4">
      <IgnoredInstructionsNote count={content.ignoredInstructions} items={content.ignoredInstructionItems}
        fileId={file.fileId} fileName={file.name} />
      <InputCutNote show={content.inputCut} />
      {content.littleText && <LittleTextNote />}
      {content.overviewFromSource && <p className="text-caption text-slate-500">{text.overviewFromSource}</p>}
      {/* What the AI wrote about the submission stays in the language of the submission. */}
      <p className="whitespace-pre-line text-body text-slate-700">{content.overview}</p>
      {(content.overviewEvidence?.length ?? 0) > 0 && (
        <details className="text-body-sm text-slate-600">
          <summary className="cursor-pointer py-2 font-medium">{text.overviewSources}</summary>
          <div className="space-y-2">{content.overviewEvidence?.map((evidence) => (
            <Quoted key={evidence.quote} text={evidence.quote} fileId={file.fileId} fileName={file.name} page={evidence.page} />
          ))}</div>
        </details>
      )}
      <ReviewSections strengths={strengths} weaknesses={weaknesses} fileId={file.fileId} fileName={file.name} complete />
      <ReviewDetails requirements={content.requirements} fileId={file.fileId} fileName={file.name} />
      <ReviewConclusion weaknesses={weaknesses} />
      <p className="text-caption text-slate-500">
        {file.inputTruncated && text.longFile(maxCharacters)}
        {file.generatedAt && text.summarisedAt(formatSummaryTime(file.generatedAt))}
      </p>
    </div>
  );
}

interface FileRowProps {
  file: FileSummary;
  selected: boolean;
  onToggleSelected: () => void;
  onRetry: () => void;
  maxCharacters: number;
  disabled: boolean;
  /** The only file of the checkpoint: its summary is shown without a click once it is ready. */
  autoOpen: boolean;
}

export function FileRow({ file, selected, onToggleSelected, onRetry, maxCharacters, disabled, autoOpen }: FileRowProps) {
  const { t } = useTranslation('checkpoint');
  // null until the reviewer opens or closes the row: then the automatic choice applies.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const regionId = useId();
  const text = summaryText.file;
  const status = fileStatusView(file);
  const canOpen = canOpenFile(file);
  const selectable = isFileSelectable(file);
  const open = canOpen && (chosen ?? (autoOpen && file.status === 'Ready'));
  const refresh = file.status === 'Ready' && file.needsRefresh;
  return (
    <li className="rounded-lg border border-slate-200">
      <div className="flex items-center gap-2 px-3 py-2">
        <input
          type="checkbox"
          className="h-4 w-4 shrink-0 accent-primary disabled:opacity-40"
          checked={selected}
          disabled={!selectable || disabled}
          onChange={onToggleSelected}
          aria-label={selectable ? text.tickAria(file.name) : `${file.name}: ${status.label}`}
        />
        <button
          type="button"
          onClick={() => setChosen(!open)}
          disabled={!canOpen}
          aria-expanded={canOpen ? open : undefined}
          aria-controls={canOpen ? regionId : undefined}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-2 rounded-md px-1 py-1 text-left text-body-sm transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-600 disabled:cursor-default disabled:hover:bg-transparent"
        >
          <span className="min-w-0 flex-1 truncate font-medium text-slate-900">{file.name}</span>
          <span className="text-caption text-slate-500">{t('fileSummaryRow.v', { versionNumber: file.versionNumber })}</span>
          {isFileInProgress(file.status) && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />}
          <Badge variant={status.tone}>{status.label}</Badge>
          {canOpen && <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />}
        </button>
        {(file.status === 'Failed' || refresh) && (
          <Button variant="outline" size="sm" icon={RefreshCw} disabled={disabled} onClick={onRetry}
            aria-label={refresh ? text.regenerateAria(file.name) : text.retryAria(file.name)}>
            {refresh ? text.regenerate : summaryText.common.retry}
          </Button>
        )}
      </div>
      {open && (
        <div id={regionId} className="border-t border-slate-200 px-4 py-3">
          {refresh && <p className="mb-3 text-body-sm text-slate-600">{text.needsRefresh}</p>}
          <FileSummaryDetails file={file} maxCharacters={maxCharacters} />
        </div>
      )}
    </li>
  );
}
