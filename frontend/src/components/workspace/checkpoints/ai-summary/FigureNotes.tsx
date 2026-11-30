// What the quick view finds without the AI that a reviewer may want to ask the team about: figures that disagree.
import { ArrowLeftRight } from 'lucide-react';
import Badge from '../../../ui/Badge';
import { summaryText } from '../../../../utils/summaryText';
import type { FigureConflict } from '../../../../types/checkpointSummary';
import { Quoted, SectionLabel } from './SummaryParts';

/** Figures the file gives twice with different values: worth asking the team which one is right. */
export function FigureConflicts({ conflicts, acrossFiles = false, earlier = false }: { conflicts: FigureConflict[]; acrossFiles?: boolean; earlier?: boolean }) {
  if (conflicts.length === 0) return null;
  const text = summaryText.figures;
  return (
    <div className="space-y-2">
      <SectionLabel icon={ArrowLeftRight}>{earlier ? text.earlierTitle : acrossFiles ? text.acrossFilesTitle : text.insideFileTitle}</SectionLabel>
      <p className="text-caption text-slate-500">{earlier ? text.earlierNote : acrossFiles ? text.acrossFilesNote : text.insideFileNote}</p>
      <ul className="space-y-2">
        {conflicts.map((conflict, position) => (
          <li key={`${conflict.subject}-${position}`} className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-body-sm font-medium text-slate-900">{conflict.subject}</span>
              {conflict.values.map((item) => <Badge key={`${item.value}-${item.source ?? ''}`} variant="warning">{item.value}</Badge>)}
            </div>
            {conflict.values.map((item) => <Quoted key={`${item.source ?? ''}-${item.quote}`} text={item.quote} source={item.source} />)}
          </li>
        ))}
      </ul>
    </div>
  );
}

