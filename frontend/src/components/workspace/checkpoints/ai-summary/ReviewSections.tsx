// What a reviewer reads first about a file: its strengths and weaknesses, as plain text. Strengths are what the AI wrote and the file backs;
// weaknesses are found by rules that read the file. Colour is kept out of the list so that the words are what is
// read; the sentence a point rests on, with its page, is one click away.
import { Quoted } from './SummaryParts';
import { summaryText } from '../../../../utils/summaryText';
import type { ReviewFindingView } from '../../../../utils/checkpointSummary';

export interface Strength {
  text: string;
  quote?: string | null;
  page?: number | null;
}

interface ReviewSectionsProps {
  strengths: Strength[];
  weaknesses: ReviewFindingView[];
  fileId: string;
  fileName: string;
  /** True once the summary is finished: only then can "nothing found" be said. */
  complete: boolean;
}

function Heading({ children }: { children: string }) {
  return <h4 className="text-body-sm font-semibold text-slate-900">{children}</h4>;
}

interface Quote {
  quote: string;
  page?: number | null;
}

/** The sentences of the file a point rests on, closed until a reviewer asks for them. */
function QuoteToggle({ quotes, fileId, fileName }: { quotes: Quote[]; fileId: string; fileName: string }) {
  if (quotes.length === 0) return null;
  return (
    <details className="mt-1 text-caption text-slate-600">
      <summary className="cursor-pointer py-1 font-medium">{summaryText.file.showEvidence}</summary>
      <div className="space-y-2">
        {quotes.map((item) => <Quoted key={item.quote} text={item.quote} fileId={fileId} fileName={fileName} page={item.page} />)}
      </div>
    </details>
  );
}

/** What a weakness rests on: the lines it lists, or the one sentence it quotes. */
const quotesOf = (item: ReviewFindingView): Quote[] =>
  item.evidence.length > 0 ? item.evidence : item.quote ? [{ quote: item.quote, page: item.page }] : [];

export function ReviewSections({ strengths, weaknesses, fileId, fileName, complete }: ReviewSectionsProps) {
  const text = summaryText.review;
  if (strengths.length === 0 && weaknesses.length === 0 && !complete) return null;
  return (
    <div className="space-y-4">
      {strengths.length > 0 && (
        <section className="space-y-1.5" aria-label={text.strengths}>
          <Heading>{text.strengths}</Heading>
          <ul className="list-disc space-y-2 pl-5 text-body-sm text-slate-700">
            {strengths.map((item) => (
              <li key={item.text}>
                {item.text}
                {item.quote && <QuoteToggle quotes={[{ quote: item.quote, page: item.page }]} fileId={fileId} fileName={fileName} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-1.5" aria-label={text.weaknesses}>
        <Heading>{text.weaknesses}</Heading>
        {weaknesses.length > 0 ? (
          <ul className="list-disc space-y-2 pl-5 text-body-sm text-slate-700">
            {weaknesses.map((item, position) => (
              <li key={`${item.code}-${position}`}>
                <span className="font-semibold text-slate-900">{item.title}.</span> {item.detail}
                <QuoteToggle quotes={quotesOf(item)} fileId={fileId} fileName={fileName} />
              </li>
            ))}
          </ul>
        ) : complete && <p className="text-body-sm text-slate-600">{text.noWeaknesses}</p>}
      </section>
    </div>
  );
}
