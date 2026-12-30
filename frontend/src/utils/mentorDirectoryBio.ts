import { dropLinesCoveredByRows, isLanguageHeaderRow, splitCvTableRow, toMentorLanguageRow, type MentorLanguageRow } from './mentorCvTables.ts';

const cvFormLabels: RegExp[] = [
  /Thời gian(?:\s*\([^)]*\))?/gi,
  /Tên trường\/cơ sở đào tạo, quốc gia/gi,
  /Chuyên ngành đào tạo/gi,
  /Loại hình đào tạo/gi,
  /Các ngoại ngữ có thể sử dụng/gi,
  /Trình độ sử dụng\s*\(5-Xuất sắc;\s*4-Tốt;\s*3-Khá;\s*2-Trung bình;\s*1-Kém\)/gi,
  /Nghe\s+Nói\s+Đọc\s+Viết/gi,
  /Xếp loại\s*\/\s*Điểm/gi,
  /Xếp loại/gi,
  /Bằng\s*\/\s*\(nếu có\)/gi,
  /Ngày cấp/gi,
  /\(nếu có\)/gi,
];

const cvFormLabelOnly = /^(?:thời gian|tên trường\/cơ sở đào tạo, quốc gia|chuyên ngành đào tạo|loại hình đào tạo|xếp loại(?:\s*\/\s*(?:điểm)?)?|điểm|các ngoại ngữ có thể sử dụng|bằng\s*\/?(?:\s*\(nếu có\))?|ngày cấp|trình độ sử dụng|nghe|nói|đọc|viết)$/i;

export function isMentorCvFormLabel(value: string): boolean {
  return cvFormLabelOnly.test(value.trim());
}

export interface ParsedMentorCvBio {
  education: Array<{ period: string; institution: string; details: string[] }>;
  thesis: string[];
  /** Language and certificate lines that are not table rows (CVs saved before rows were kept, or extra notes). */
  languagesAndCertificates: string[];
  languageRows: MentorLanguageRow[];
}

const dateRange = /^(?:(?:0?[1-9]|1[0-2])\/)?(?:19|20)\d{2}\s*[-–—]\s*(?:(?:0?[1-9]|1[0-2])\/)?(?:19|20)\d{2}|^(?:(?:0?[1-9]|1[0-2])\/)?(?:19|20)\d{2}\s*[-–—]\s*(?:nay|hiện tại|present)$/i;
const vietnameseFormNoise = /^(?:\(?từ tháng\/năm\)?|\(?đến tháng\/năm\)?|các ngoại ngữ có thể sử dụng|bằng\s*\/?|\(nếu có\)|xếp loại\s*\/?\s*điểm|ngày cấp|trình độ sử dụng.*|\(?5-xuất sắc.*|nghe|nói|đọc|viết)$/i;

function cleanMentorFormLine(value: string): string {
  const line = value.trim().replace(/^\*\s*/, '');
  if (isMentorCvFormLabel(line) || vietnameseFormNoise.test(line)) return '';
  return line;
}

/** Removes blank work-history form prompts while keeping information entered by the mentor. */
export function parseMentorProfessionalExperience(value: string | null | undefined): string[] {
  return (value ?? '')
    .split(/\r?\n/)
    .map(line => line.trim()
      .replace(/thời gian/gi, '')
      .replace(/\(?từ tháng\/năm/gi, '')
      .replace(/đến tháng\/năm\)?/gi, '')
      .replace(/[()]/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim())
    .filter(line => line && !/^(?:professional experience|kinh nghiệm làm việc)$/i.test(line));
}

const educationHeaderCell = /^(?:thời gian|tên trường\/cơ sở đào tạo, quốc gia|chuyên ngành đào tạo|loại hình đào tạo)/i;
const cellsOf = (line: string): string[] => splitCvTableRow(line) ?? [line];
const languageHeadingLine = /^(?:các ngoại ngữ có thể sử dụng|ngoại ngữ)/i;
const thesisLine = /^\*?\s*Tên chuyên đề luận án tốt nghiệp bậc cao nhất\s*:\s*(.+)$/i;

/** Structures the education table and language rows of the standard mentor form without altering saved CV data. */
export function parseMentorCvFormBio(value: string | null | undefined): ParsedMentorCvBio | null {
  const lines = dropLinesCoveredByRows((value ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean));
  const firstDate = lines.findIndex(line => dateRange.test(cellsOf(line)[0]));
  const hasCell = (pattern: RegExp) => lines.some(line => cellsOf(line).some(cell => pattern.test(cell)));
  const hasFormLabels = hasCell(/^thời gian(?:\s*\([^)]*\))?$/i) && hasCell(/^tên trường\/cơ sở đào tạo, quốc gia$/i);
  if (!hasFormLabels || firstDate < 0) return null;

  // One pass in stored order. The language part starts at the first language heading (a plain line) or header row;
  // education rows are recognised by their own shape, so they are never mistaken for languages even after that point.
  const educationLines: string[] = [];
  const thesis: string[] = [];
  const languagesAndCertificates: string[] = [];
  const languageRows: MentorLanguageRow[] = [];
  // With stored rows, a heading that sits ahead of the first education row is a stale copy kept by an earlier merge.
  const hasRows = lines.some(line => splitCvTableRow(line));
  let inLanguages = hasRows && lines.slice(0, firstDate).some(line => languageHeadingLine.test(line));
  for (const line of lines.slice(firstDate)) {
    const cells = splitCvTableRow(line);
    if (cells) {
      const isEducationRow = dateRange.test(cells[0]) || cells.some(cell => educationHeaderCell.test(cell));
      // A stored table row is read cell by cell, which gives the same sequence as text saved one cell per line.
      if (isEducationRow || (!inLanguages && !isLanguageHeaderRow(cells))) educationLines.push(...cells.filter(Boolean));
      else if (isLanguageHeaderRow(cells)) inLanguages = true;
      else languageRows.push(toMentorLanguageRow(cells));
    } else if (languageHeadingLine.test(line)) inLanguages = true;
    else {
      const thesisTopic = line.match(thesisLine)?.[1]?.trim();
      const cleaned = cleanMentorFormLine(line);
      if (thesisTopic) thesis.push(thesisTopic);
      else if (!inLanguages) educationLines.push(line);
      else if (cleaned) languagesAndCertificates.push(cleaned);
    }
  }
  const entries: ParsedMentorCvBio['education'] = [];
  for (const line of educationLines.map(cleanMentorFormLine).filter(Boolean)) {
    if (dateRange.test(line)) entries.push({ period: line.replace(/\s*[-–—]\s*/, ' – '), institution: '', details: [] });
    else if (entries.length > 0) {
      const entry = entries[entries.length - 1];
      if (!entry.institution) entry.institution = line;
      else entry.details.push(line);
    }
  }
  return { education: entries.filter(entry => entry.institution), thesis, languagesAndCertificates, languageRows };
}

/** Removes field prompts from the sample mentor form when older imports stored them in Bio. */
export function formatMentorDirectoryBio(value: string | null | undefined): string {
  // Without the structured view, a table row reads best as its filled cells on one line; header rows are noise.
  const rows = dropLinesCoveredByRows((value ?? '').split(/\r?\n/)).flatMap(line => {
    const cells = splitCvTableRow(line);
    if (!cells) return [line];
    return isLanguageHeaderRow(cells) || cells.some(cell => educationHeaderCell.test(cell)) ? [] : [cells.filter(Boolean).join(' · ')];
  });
  let formatted = rows.join('\n').trim();
  for (const label of cvFormLabels) formatted = formatted.replace(label, ' ');
  return formatted.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').replace(/\s{2,}/g, ' ').trim();
}
