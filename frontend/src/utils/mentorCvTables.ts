/**
 * The backend stores each multi-cell row of a CV table as one line with "|" between cells (empty cells are kept,
 * trailing empty cells are dropped). These helpers rebuild the rows. Text saved before that change has one line
 * per cell and no "|", so every parser here reports "no rows" for it and callers fall back to the plain list.
 */
export const CV_CELL_SEPARATOR = '|';

/** Cells of a stored table row, or null when the line is ordinary text. Missing trailing cells are not padded. */
export function splitCvTableRow(line: string): string[] | null {
  if (!line.includes(CV_CELL_SEPARATOR)) return null;
  const cells = line.split(CV_CELL_SEPARATOR).map(cell => cell.replace(/\s+/g, ' ').trim());
  while (cells.length > 0 && cells[cells.length - 1] === '') cells.pop();
  return cells.length > 1 ? cells : null;
}

const normalizeCvText = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * A profile imported before rows were kept holds the same table as one line per cell. Importing the CV again adds the
 * rows after those lines, so both forms can sit in one text. Plain lines whose text already appears inside a row are
 * leftovers of the old import and are dropped; lines that appear in no row (for example text typed by an admin) stay.
 * Text without any row is returned untouched.
 */
export function dropLinesCoveredByRows(lines: readonly string[]): string[] {
  const rowText = lines.filter(line => splitCvTableRow(line)).map(normalizeCvText).join(' ');
  if (!rowText) return [...lines];
  return lines.filter(line => {
    if (splitCvTableRow(line)) return true;
    const plain = normalizeCvText(line);
    return !plain || !rowText.includes(plain);
  });
}

const periodRange =/^(.*?\d)\s*[-–—]\s*(\S.*)$/;
/** "12/2023-nay" becomes "12/2023 – nay"; anything that is not a range is returned unchanged. */
export function formatCvPeriod(value: string): string {
  const match = periodRange.exec(value.trim());
  return match ? `${match[1]} – ${match[2]}` : value.trim();
}

export interface MentorExperienceRow { period: string; organization: string; position: string; description: string }
export interface MentorExperienceTable {
  rows: MentorExperienceRow[];
  /** Lines that were not part of a table, in their original order. */
  notes: string[];
}

const experienceHeaderCell = /^(?:thời gian|tên công ty|chức danh|mô tả công việc|time|company|position|job title|job description)\b/i;

/** Splits saved work experience into table rows and the remaining plain lines. */
export function parseMentorExperienceTable(value: string | null | undefined): MentorExperienceTable {
  const rows: MentorExperienceRow[] = [];
  const notes: string[] = [];
  const lines = dropLinesCoveredByRows((value ?? '').split(/\r?\n/).map(item => item.trim()).filter(Boolean));
  for (const line of lines) {
    const cells = splitCvTableRow(line);
    if (!cells) { notes.push(line); continue; }
    if (cells.some(cell => experienceHeaderCell.test(cell))) continue;
    rows.push({
      period: formatCvPeriod(cells[0] ?? ''), organization: cells[1] ?? '', position: cells[2] ?? '',
      description: cells.slice(3).filter(Boolean).join(' '),
    });
  }
  return { rows, notes };
}

export interface MentorLanguageRow {
  language: string; certificate: string; score: string; issuedDate: string;
  listening: string; speaking: string; reading: string; writing: string;
}

const languageHeaderCell = /^(?:các ngoại ngữ.*|ngoại ngữ|bằng\s*\/?.*|chứng chỉ|xếp loại.*|điểm|ngày cấp|trình độ sử dụng.*|nghe|nói|đọc|viết|nghe\s+nói\s+đọc\s+viết|language|certificate|score|date)$/i;

/** True for the header rows of the language table, which carry no data. */
export function isLanguageHeaderRow(cells: readonly string[]): boolean {
  const values = cells.filter(Boolean);
  return values.length > 0 && values.every(cell => languageHeaderCell.test(cell));
}

export function toMentorLanguageRow(cells: readonly string[]): MentorLanguageRow {
  const at = (index: number) => cells[index] ?? '';
  return {
    language: at(0), certificate: at(1), score: at(2), issuedDate: at(3),
    listening: at(4), speaking: at(5), reading: at(6), writing: at(7),
  };
}

/** The Nghe / Nói / Đọc / Viết columns are shown only when the CV filled in at least one of them. */
export function hasLanguageLevels(rows: readonly MentorLanguageRow[]): boolean {
  return rows.some(row => row.listening || row.speaking || row.reading || row.writing);
}
