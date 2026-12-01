import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { hasLanguageLevels, type MentorExperienceRow, type MentorLanguageRow } from '../../utils/mentorCvTables';

function CellValue({ value, className }: { value: string; className?: string }) {
  const { t } = useTranslation('mentoring');
  return value
    ? <span className={className}>{value}</span>
    : <><span aria-hidden="true" className="text-slate-400">—</span><span className="sr-only">{t('mentorCvTables.notProvided')}</span></>;
}

/** Narrow screens stack each row as label/value pairs; empty values are left out rather than guessed. */
function StackedRows({ items }: { items: Array<{ key: string; title?: ReactNode; fields: Array<[string, string]> }> }) {
  return <ul className="space-y-2 sm:hidden">{items.map(item => <li key={item.key} className="rounded-lg border border-slate-200 p-3">
    {item.title}
    <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-body-sm">
      {item.fields.filter(([, value]) => value).map(([label, value]) => <div key={label} className="contents">
        <dt className="text-caption text-slate-500">{label}</dt>
        <dd className="min-w-0 break-words text-slate-700">{value}</dd>
      </div>)}
    </dl>
  </li>)}</ul>;
}

const headerCell = 'px-3 py-2 text-caption font-semibold';
const bodyCell = 'px-3 py-2 align-top break-words';

export function MentorExperienceTable({ rows }: { rows: MentorExperienceRow[] }) {
  const { t } = useTranslation('mentoring');
  const label = (key: string) => t(`mentorCvTables.${key}`);
  return <>
    <div className="hidden overflow-hidden rounded-lg border border-slate-200 sm:block">
      <table className="w-full table-fixed text-left text-body-sm text-slate-700">
        <caption className="sr-only">{label('experienceCaption')}</caption>
        <thead className="bg-slate-50 text-slate-600"><tr>
          <th scope="col" className={`w-36 ${headerCell}`}>{label('period')}</th>
          <th scope="col" className={headerCell}>{label('organization')}</th>
          <th scope="col" className={headerCell}>{label('position')}</th>
          <th scope="col" className={headerCell}>{label('description')}</th>
        </tr></thead>
        <tbody className="divide-y divide-slate-200">{rows.map((row, index) => <tr key={`${row.period}-${index}`}>
          <th scope="row" className={`${bodyCell} whitespace-nowrap text-caption font-semibold text-primary-700`}><CellValue value={row.period} /></th>
          <td className={bodyCell}><CellValue value={row.organization} className="font-medium text-secondary" /></td>
          <td className={bodyCell}><CellValue value={row.position} /></td>
          <td className={bodyCell}><CellValue value={row.description} /></td>
        </tr>)}</tbody>
      </table>
    </div>
    <StackedRows items={rows.map((row, index) => ({
      key: `${row.period}-${index}`,
      title: row.period ? <p className="mb-1 text-caption font-semibold text-primary-700">{row.period}</p> : null,
      fields: [[label('organization'), row.organization], [label('position'), row.position], [label('description'), row.description]],
    }))} />
  </>;
}

export function MentorLanguageTable({ rows }: { rows: MentorLanguageRow[] }) {
  const { t } = useTranslation('mentoring');
  const label = (key: string) => t(`mentorCvTables.${key}`);
  const showLevels = hasLanguageLevels(rows);
  const levelCell = `${headerCell} w-16 text-center`;
  return <>
    <div className="hidden overflow-hidden rounded-lg border border-slate-200 sm:block">
      <table className="w-full table-fixed text-left text-body-sm text-slate-700">
        <caption className="sr-only">{label('languageCaption')}</caption>
        <thead className="bg-slate-50 text-slate-600"><tr>
          <th scope="col" className={headerCell}>{label('language')}</th>
          <th scope="col" className={headerCell}>{label('certificate')}</th>
          <th scope="col" className={headerCell}>{label('score')}</th>
          <th scope="col" className={`${headerCell} w-24`}>{label('issuedDate')}</th>
          {showLevels && (['listening', 'speaking', 'reading', 'writing'] as const).map(key =>
            <th key={key} scope="col" className={levelCell}>{label(key)}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-slate-200">{rows.map((row, index) => <tr key={`${row.language}-${row.certificate}-${index}`}>
          <th scope="row" className={`${bodyCell} font-medium text-secondary`}><CellValue value={row.language} /></th>
          <td className={bodyCell}><CellValue value={row.certificate} /></td>
          <td className={bodyCell}><CellValue value={row.score} /></td>
          <td className={`${bodyCell} whitespace-nowrap`}><CellValue value={row.issuedDate} /></td>
          {showLevels && ([row.listening, row.speaking, row.reading, row.writing]).map((value, level) =>
            <td key={level} className={`${bodyCell} text-center`}><CellValue value={value} /></td>)}
        </tr>)}</tbody>
      </table>
    </div>
    <StackedRows items={rows.map((row, index) => ({
      key: `${row.language}-${row.certificate}-${index}`,
      fields: [
        [label('language'), row.language], [label('certificate'), row.certificate], [label('score'), row.score],
        [label('issuedDate'), row.issuedDate],
        ...(showLevels ? [
          [label('listening'), row.listening], [label('speaking'), row.speaking],
          [label('reading'), row.reading], [label('writing'), row.writing],
        ] as Array<[string, string]> : []),
      ],
    }))} />
    {showLevels && <p className="mt-2 text-caption text-slate-500">{label('levelLegend')}</p>}
  </>;
}
