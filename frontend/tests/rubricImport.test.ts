import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import type { SubjectCheckpointDraft } from '../src/types/subjects.ts';
import {
  hasSupportedRubricWorkbookSignature,
  mergeRubricImport,
  parseRubricSheetRows,
} from '../src/utils/rubricImport.ts';
import { FeedbackImportError, mergeFeedbackImport, NEW_CRITERION, parseFeedbackReviewRows, readFeedbackReviewFile, suggestFeedbackMatches } from '../src/utils/feedbackReviewImport.ts';

const templateRows = [
  ['EXE101 Rubric', '', '', '', '', '', ''],
  ['Checkpoint', 'Standards', 'Levels', '', '', '', 'Weight'],
  ['', '', 'Excellent (8.5–10)', 'Good (7.0–8.4)', 'Fair (5.0–6.9)', 'Poor (<5.0)', ''],
  [1, 'Startup Idea Clarity', 'Excellent idea', 'Clear idea', 'Vague idea', 'Unclear idea', 0.6],
  ['', 'Problem Identification', 'Strong evidence', 'Some evidence', 'Weak evidence', 'No evidence', 0.4],
  ['', '', '', '', '', '', 1],
];

test('feedback review import recognizes Vietnamese workbook columns and ignores comments', () => {
  const parsed = parseFeedbackReviewRows([
    ['PHIẾU ĐÁNH GIÁ NHÓM KHỞI NGHIỆP'], [], ['Tên dự án / Nhóm', 'Example'], [], [], [],
    ['Tiêu chí', 'Nội dung đánh giá', 'Minh chứng', 'Nhận xét/Lỗi cần sửa'],
    ['Chức năng chính', 'Nội dung mới', 'Demo trực tiếp', 'Private comment is ignored'],
  ]);
  assert.equal(parsed.language, 'vi');
  assert.deepEqual(parsed.rows, [{ rowNumber: 8, label: 'Chức năng chính', description: 'Nội dung mới', evidence: 'Demo trực tiếp' }]);
});

test('feedback review reads a real Excel workbook and checks file signatures', async () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Form'], ['Tiêu chí', 'Nội dung đánh giá', 'Minh chứng'], ['Tiêu chí A', 'Nội dung', 'Minh chứng']]), 'Review');
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const parsed = await readFeedbackReviewFile(new File([bytes], 'review.xlsx'));
  assert.equal(parsed.sheetName, 'Review');
  assert.equal(parsed.language, 'vi');
  assert.equal(parsed.rows[0].label, 'Tiêu chí A');
  await assert.rejects(readFeedbackReviewFile(new File(['not excel'], 'review.xlsx')), (error: unknown) => error instanceof FeedbackImportError && error.code === 'signature');
});

test('feedback review refuses ambiguous worksheets and data beyond the import boundary', async () => {
  const headers = [['Criterion', 'Assessment content', 'Evidence'], ['Name', 'Description', 'Evidence']];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(headers), 'First');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(headers), 'Second');
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  await assert.rejects(readFeedbackReviewFile(new File([bytes], 'ambiguous.xlsx')), (error: unknown) => error instanceof FeedbackImportError && error.code === 'sheets');
  const longBook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(headers);
  XLSX.utils.sheet_add_aoa(sheet, [['Not safely imported']], { origin: 'A501' });
  XLSX.utils.book_append_sheet(longBook, sheet, 'Review');
  const longBytes = XLSX.write(longBook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  await assert.rejects(readFeedbackReviewFile(new File([longBytes], 'long.xlsx')), (error: unknown) => error instanceof FeedbackImportError && error.code === 'tooManyRows');
});

test('feedback review import validates headers, missing fields and duplicate names', () => {
  assert.throws(() => parseFeedbackReviewRows([['Unrelated']]), (error: unknown) => error instanceof FeedbackImportError && error.code === 'headers');
  assert.throws(() => parseFeedbackReviewRows([['Criterion', 'Assessment content', 'Evidence'], ['Name', '', 'Evidence']]), (error: unknown) => error instanceof FeedbackImportError && error.code === 'invalidRow' && error.rowNumber === 2);
  assert.throws(() => parseFeedbackReviewRows([['Criterion', 'Assessment content', 'Evidence'], ['Name', 'Description', 'Evidence'], [' name ', 'Other', 'Evidence']]), (error: unknown) => error instanceof FeedbackImportError && error.code === 'duplicate');
});

test('feedback import changes only mapped fields in the file language and removes rows not in the file', () => {
  const existing = [
    { key: 'custom', label: 'Tiêu chí', description: 'Nội dung cũ', evidence: 'Minh chứng cũ', labelVi: 'Tiêu chí', descriptionVi: 'Nội dung cũ', evidenceVi: 'Minh chứng cũ', descriptionEn: 'English text' },
    { key: 'other', label: 'Other', description: 'Keep', evidence: 'Keep' },
  ];
  const rows = [{ rowNumber: 8, label: 'Tiêu chí', description: 'Nội dung mới', evidence: 'Minh chứng cũ' }];
  assert.deepEqual(suggestFeedbackMatches(rows, existing, 'vi'), ['custom']);
  const merged = mergeFeedbackImport(rows, existing, 'vi', ['custom'], () => 'new_key');
  assert.equal(merged.changed, 1);
  assert.equal(merged.added, 0);
  assert.equal(merged.criteria[0].description, 'Nội dung mới');
  assert.equal(merged.criteria[0].descriptionEn, 'English text');
  assert.equal(merged.criteria[0].evidenceVi, 'Minh chứng cũ');
  assert.equal(merged.removed, 1);
  assert.equal(merged.criteria.length, 1);
  assert.equal(existing[0].descriptionVi, 'Nội dung cũ');
  const unchanged = mergeFeedbackImport(rows, merged.criteria, 'vi', ['custom'], () => 'new_key');
  assert.equal(unchanged.changed, 0);
});

test('feedback import requires explicit mapping, supports renamed or new criteria and rejects duplicate targets', () => {
  const existing = [{ key: 'stable', label: 'Old', description: 'Desc', evidence: 'Proof' }];
  const rows = [{ rowNumber: 8, label: 'Renamed', description: 'Desc', evidence: 'Proof' }];
  assert.deepEqual(suggestFeedbackMatches(rows, existing, 'en'), ['']);
  assert.throws(() => mergeFeedbackImport(rows, existing, 'en', [''], () => 'new_key'), FeedbackImportError);
  const renamed = mergeFeedbackImport(rows, existing, 'en', ['stable'], () => 'new_key');
  assert.equal(renamed.criteria[0].key, 'stable');
  assert.equal(renamed.criteria[0].label, 'Renamed');
  const added = mergeFeedbackImport(rows, existing, 'en', [NEW_CRITERION], () => 'new_key');
  assert.equal(added.criteria.length, 1);
  assert.equal(added.criteria[0].label, 'Renamed');
  assert.equal(added.removed, 1);
  assert.throws(() => mergeFeedbackImport([...rows, { ...rows[0], rowNumber: 9 }], existing, 'en', ['stable', 'stable'], () => 'new_key'), FeedbackImportError);
});

test('feedback import retains stable data when unchanged and follows the order in the file', () => {
  const existing = [{ key: 'a', label: 'A', description: 'First', evidence: 'One', labelVi: 'Một' }, { key: 'b', label: 'B', description: 'Second', evidence: 'Two' }];
  const rows = [{ rowNumber: 8, label: 'B', description: 'Second', evidence: 'Two' }, { rowNumber: 9, label: 'A', description: 'First', evidence: 'One' }];
  const merged = mergeFeedbackImport(rows, existing, 'en', ['b', 'a'], () => 'unused');
  assert.equal(merged.changed, 0);
  assert.equal(merged.removed, 0);
  assert.equal(merged.reordered, true);
  assert.deepEqual(merged.criteria.map(item => item.key), ['b', 'a']);
  assert.equal(merged.criteria[1].labelVi, 'Một');
});

test('feedback import keeps every literal field and multiline changes for later criteria', () => {
  const rows = parseFeedbackReviewRows([
    ['Tiêu chí', 'Nội dung đánh giá', 'Minh chứng'],
    ['First', 'First description', 'First evidence'],
    ['Tiêu chí mới', 'Dòng một\nDòng hai', 'Minh chứng mới'],
  ]).rows;
  const existing = [
    { key: 'a', label: 'First', description: 'First description', evidence: 'First evidence', isLiteral: true },
    { key: 'b', label: 'Tiêu chí mới', description: 'Dòng một Dòng hai', evidence: 'Old evidence', descriptionVi: 'Mô tả cũ', isLiteral: true },
  ];
  const merged = mergeFeedbackImport(rows, existing, 'vi', ['a', 'b'], () => 'unused');
  assert.equal(merged.changed, 1);
  assert.equal(merged.criteria[1].description, 'Dòng một\nDòng hai');
  assert.equal(merged.criteria[1].evidence, 'Minh chứng mới');
  assert.equal(merged.criteria[1].descriptionVi, 'Mô tả cũ');
});

test('parses the attached multi-level rubric layout and normalizes fractional weights', () => {
  const result = parseRubricSheetRows(templateRows);

  assert.deepEqual(result.errors, []);
  assert.equal(result.checkpoints.length, 1);
  assert.equal(result.checkpoints[0].number, 1);
  assert.deepEqual(result.checkpoints[0].criteria.map(item => item.weight), [60, 40]);
  assert.deepEqual(result.checkpoints[0].criteria[0].levels[0], {
    key: 'excellent',
    label: 'Excellent',
    range: '8.5–10',
    description: 'Excellent idea',
  });
});

test('accepts the Stardards typo used by the EXE201 worksheet', () => {
  const rows = templateRows.map(row => [...row]);
  rows[1][1] = 'Stardards';

  assert.deepEqual(parseRubricSheetRows(rows).errors, []);
});

test('reports invalid checkpoint totals before the draft is changed', () => {
  const rows = templateRows.map(row => [...row]);
  rows[4][6] = 0.3;

  const result = parseRubricSheetRows(rows);

  assert.match(result.errors[0], /total 90\.0%, not 100\.0%/);
});

test('merges imported criteria while preserving current checkpoint metadata and stable keys', () => {
  const existing: SubjectCheckpointDraft[] = [{
    number: 1,
    title: 'Problem validation',
    shortDescription: 'Keep this description',
    courseWeight: 85,
    requirements: ['Keep this requirement'],
    rubrics: [{
      key: 'stable-problem-key',
      label: 'Problem Identification',
      description: 'Keep this criterion description',
      weight: 100,
      levels: [],
    }],
  }];
  const parsed = parseRubricSheetRows(templateRows);

  const result = mergeRubricImport(existing, parsed.checkpoints);

  assert.equal(result.checkpoints[0].title, 'Problem validation');
  assert.equal(result.checkpoints[0].courseWeight, 85);
  assert.deepEqual(result.checkpoints[0].requirements, ['Keep this requirement']);
  assert.equal(result.checkpoints[0].rubrics[1].key, 'stable-problem-key');
  assert.equal(result.checkpoints[0].rubrics[1].description, 'Keep this criterion description');
});

test('adds missing checkpoints without guessing their course weight', () => {
  const parsed = parseRubricSheetRows(templateRows);
  parsed.checkpoints[0].number = 2;

  const result = mergeRubricImport([], parsed.checkpoints);

  assert.deepEqual(result.createdCheckpointNumbers, [2]);
  assert.equal(result.checkpoints[0].courseWeight, 0);
  assert.equal(result.checkpoints[0].title, 'Checkpoint 2');
});

test('checks workbook signatures against the selected Excel extension', () => {
  assert.equal(hasSupportedRubricWorkbookSignature(new Uint8Array([0x50, 0x4B, 0x03, 0x04]), '.xlsx'), true);
  assert.equal(hasSupportedRubricWorkbookSignature(new Uint8Array([0x50, 0x4B, 0x03, 0x04]), '.xls'), false);
  assert.equal(hasSupportedRubricWorkbookSignature(
    new Uint8Array([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]),
    '.xls',
  ), true);
});
