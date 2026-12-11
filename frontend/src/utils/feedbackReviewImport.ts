import * as XLSX from 'xlsx';
import { hasSupportedRubricWorkbookSignature, RUBRIC_IMPORT_MAX_SIZE } from './rubricImport.ts';
import { updateTechnicalReviewField, type ReviewText } from './technicalReviewLanguage.ts';

export type FeedbackImportLanguage = 'en' | 'vi';
export type FeedbackImportRow = { rowNumber: number; label: string; description: string; evidence: string };
export type FeedbackImportPreview = { fileName: string; sheetName: string; language: FeedbackImportLanguage; rows: FeedbackImportRow[] };
export const NEW_CRITERION = '__new__';
export class FeedbackImportError extends Error {
  readonly code: string;
  readonly rowNumber?: number;
  constructor(code: string, rowNumber?: number) { super(code); this.code = code; this.rowNumber = rowNumber; }
}
const text = (value: unknown) => String(value ?? '').trim();
const header = (value: unknown) => text(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/[^a-z0-9]/gi, '').toLowerCase();
const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();

export function parseFeedbackReviewRows(rows: unknown[][]): { language: FeedbackImportLanguage; rows: FeedbackImportRow[] } {
  let columns: { row: number; criterion: number; description: number; evidence: number; language: FeedbackImportLanguage } | undefined;
  for (let index = 0; index < Math.min(rows.length, 30); index++) {
    const fields = (rows[index] ?? []).map(header);
    const criterion = fields.findIndex(item => ['tieuchi', 'criterion', 'criteria'].includes(item));
    const description = fields.findIndex(item => ['noidungdanhgia', 'assessmentcontent', 'reviewcontent'].includes(item));
    const evidence = fields.findIndex(item => ['minhchung', 'evidence'].includes(item));
    if (criterion >= 0 && description >= 0 && evidence >= 0) {
      columns = { row: index, criterion, description, evidence, language: fields[criterion] === 'tieuchi' ? 'vi' : 'en' };
      break;
    }
  }
  if (!columns) throw new FeedbackImportError('headers');
  const result: FeedbackImportRow[] = [];
  const used = new Set<string>();
  for (let index = columns.row + 1; index < rows.length; index++) {
    const row = rows[index] ?? [];
    const label = text(row[columns.criterion]);
    const description = text(row[columns.description]);
    const evidence = text(row[columns.evidence]);
    if (!label && !description && !evidence) continue;
    if (!label || !description || !evidence || label.length > 200 || description.length > 1000 || evidence.length > 1000) throw new FeedbackImportError('invalidRow', index + 1);
    if (used.has(normalize(label))) throw new FeedbackImportError('duplicate', index + 1);
    used.add(normalize(label));
    result.push({ rowNumber: index + 1, label, description, evidence });
    if (result.length > 50) throw new FeedbackImportError('tooMany');
  }
  if (!result.length) throw new FeedbackImportError('empty');
  return { language: columns.language, rows: result };
}

export async function readFeedbackReviewFile(file: File): Promise<FeedbackImportPreview> {
  const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  if (!['.xlsx', '.xls'].includes(extension) || !file.size || file.size > RUBRIC_IMPORT_MAX_SIZE) throw new FeedbackImportError('file');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasSupportedRubricWorkbookSignature(bytes, extension)) throw new FeedbackImportError('signature');
  let workbook: XLSX.WorkBook;
  try { workbook = XLSX.read(bytes, { type: 'array', cellDates: false }); }
  catch { throw new FeedbackImportError('file'); }
  const candidates: Array<{ sheetName: string; language: FeedbackImportLanguage; rows: FeedbackImportRow[] }> = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: true, range: { s: { r: 0, c: 0 }, e: { r: 499, c: 49 } } });
    try {
      const parsed = parseFeedbackReviewRows(rows);
      if (Object.entries(sheet).some(([address, cell]) => !address.startsWith('!') && XLSX.utils.decode_cell(address).r >= 500 && cell && typeof cell === 'object' && (('v' in cell && text(cell.v)) || ('f' in cell && text(cell.f))))) throw new FeedbackImportError('tooManyRows');
      candidates.push({ sheetName, ...parsed });
    }
    catch (error) { if (!(error instanceof FeedbackImportError) || error.code !== 'headers') throw error; }
  }
  if (!candidates.length) throw new FeedbackImportError('headers');
  if (candidates.length > 1) throw new FeedbackImportError('sheets');
  return { fileName: file.name, ...candidates[0] };
}

export function suggestFeedbackMatches(rows: FeedbackImportRow[], existing: ReviewText[], language: FeedbackImportLanguage): string[] {
  void language;
  return rows.map(row => {
    const matches = existing.filter(item => normalize(item.label) === normalize(row.label));
    return matches.length === 1 ? matches[0].key : '';
  });
}

export function mergeFeedbackImport(rows: FeedbackImportRow[], existing: ReviewText[], language: FeedbackImportLanguage, matches: string[], makeKey: () => string): { criteria: ReviewText[]; changed: number; added: number; removed: number; reordered: boolean } {
  const existingKeys = new Set(existing.map(item => item.key));
  const assigned = matches.filter(key => key && key !== NEW_CRITERION);
  if (rows.length !== matches.length || matches.some(key => !key || (key !== NEW_CRITERION && !existingKeys.has(key))) || new Set(assigned).size !== assigned.length) throw new FeedbackImportError('mapping');
  const criteria: ReviewText[] = [];
  let changed = 0;
  let added = 0;
  rows.forEach((row, index) => {
    const key = matches[index];
    if (key === NEW_CRITERION) {
      const newKey = makeKey();
      if (!/^[A-Za-z][A-Za-z0-9_-]{0,99}$/.test(newKey) || existingKeys.has(newKey)) throw new FeedbackImportError('mapping');
      existingKeys.add(newKey);
      let item: ReviewText = { key: newKey, label: '', description: '', evidence: '' };
      for (const field of ['label', 'description', 'evidence'] as const) item = updateTechnicalReviewField(item, field, language, row[field]);
      criteria.push(item);
      added++;
      return;
    }
    let item = { ...existing.find(item => item.key === key)! };
    const before = item;
    let modified = false;
    for (const field of ['label', 'description', 'evidence'] as const) {
      if (before[field].trim() !== row[field].trim()) {
        item = updateTechnicalReviewField(item, field, language, row[field]);
        modified = true;
      }
    }
    if (modified) changed++;
    criteria.push(item);
  });
  if (criteria.length > 50) throw new FeedbackImportError('tooMany');
  if (new Set(criteria.map(item => normalize(item.label))).size !== criteria.length) throw new FeedbackImportError('duplicate');
  const removed = existing.length - assigned.length;
  const reordered = added === 0 && removed === 0 && criteria.some((item, index) => item.key !== existing[index].key);
  return { criteria, changed, added, removed, reordered };
}
