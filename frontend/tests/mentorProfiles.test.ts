import assert from 'node:assert/strict';
import test from 'node:test';
import { mentorSearchText, needsMentorProfileSetup, parseMentorTags, validateMentorMetadata } from '../src/utils/mentorProfiles.ts';
import type { MentorProfile, MentorProfileDraft } from '../src/types/mentoring.ts';
import { resolveProfileTab } from '../src/utils/profileNavigation.ts';
import { hasLanguageLevels, parseMentorExperienceTable, splitCvTableRow } from '../src/utils/mentorCvTables.ts';
import { formatMentorDirectoryBio, isMentorCvFormLabel, parseMentorCvFormBio, parseMentorProfessionalExperience } from '../src/utils/mentorDirectoryBio.ts';

const profile: MentorProfileDraft = { mentorType: 'Business', expertise: ['Product'], startupDomains: ['Education'],
  technologySkills: ['Cloud'], tags: ['Founder'], bio: 'Advisor', experience: null, organization: null,
  linkedInUrl: null, portfolioUrl: null, experiences: [{ kind: 'Technology', area: 'AI', years: 3.5, level: 'Advanced', notes: 'Platform development' }] };

test('mentor metadata accepts structured experience and rejects duplicate and blank tags', () => {
  assert.equal(validateMentorMetadata(profile), null);
  assert.ok(validateMentorMetadata({ ...profile, tags: parseMentorTags('AI, ai') }));
  assert.ok(validateMentorMetadata({ ...profile, tags: parseMentorTags('AI,') }));
  assert.equal(validateMentorMetadata({ ...profile, expertise: [] }), null);
});

test('manual skills accept trimmed values and can be cleared', () => {
  assert.deepEqual(parseMentorTags(' Leadership, Python '), ['Leadership', 'Python']);
  assert.equal(validateMentorMetadata({ ...profile, technologySkills: parseMentorTags(' Leadership, Python ') }), null);
  assert.deepEqual(parseMentorTags('   '), []);
  assert.equal(validateMentorMetadata({ ...profile, technologySkills: [] }), null);
});

test('manual skills reject duplicates, blank entries and values outside the profile limits', () => {
  for (const skills of [
    parseMentorTags('Python, python'), parseMentorTags('Python,'), [' '], ['x'.repeat(81)],
    Array.from({ length: 21 }, (_, index) => `Skill ${index}`),
  ]) assert.match(validateMentorMetadata({ ...profile, technologySkills: skills }) ?? '', /Technology skills/);
  assert.equal(validateMentorMetadata({ ...profile, technologySkills: ['x'.repeat(80)] }), null);
  assert.equal(validateMentorMetadata({ ...profile, technologySkills: Array.from({ length: 20 }, (_, index) => `Skill ${index}`) }), null);
});
test('mentor experience rejects duplicates, invalid years and missing area', () => {
  const entry = profile.experiences[0];
  assert.ok(validateMentorMetadata({ ...profile, experiences: [entry, { ...entry, area: ' ai ' }] }));
  for (const years of [-1, 81, NaN, 2.23]) assert.ok(validateMentorMetadata({ ...profile, experiences: [{ ...entry, years }] }));
  assert.ok(validateMentorMetadata({ ...profile, experiences: [{ ...entry, area: ' ' }] }));
});
test('mentor search includes domains, technology, tags and structured experience', () => {
  const text = mentorSearchText(profile);
  for (const term of ['education', 'cloud', 'founder', 'ai', 'advanced', 'platform']) assert.ok(text.includes(term));
});

test('mentor directory removes CV form instructions but preserves profile details', () => {
  const formatted = formatMentorDirectoryBio('Thời gian (Từ tháng/năm đến tháng/năm) 2012-2015 Tên trường/cơ sở đào tạo, quốc gia Đại học Demo Chuyên ngành đào tạo Thiết kế UX/UI Xếp loại Giỏi Các ngoại ngữ có thể sử dụng Tiếng Anh');
  assert.equal(formatted, '2012-2015 Đại học Demo Thiết kế UX/UI Giỏi Tiếng Anh');
  assert.equal(formatMentorDirectoryBio('Advisor in software product design.'), 'Advisor in software product design.');
  assert.equal(formatMentorDirectoryBio(null), '');
  assert.equal(isMentorCvFormLabel('Thời gian'), true);
  assert.equal(isMentorCvFormLabel('AI'), false);
});

test('mentor profile separates education rows from extra details in the standard CV form', () => {
  const parsed = parseMentorCvFormBio(`Thời gian\n(Từ tháng/năm\nđến tháng/năm)\nTên trường/cơ sở đào tạo, quốc gia\nChuyên ngành đào tạo\nLoại hình đào tạo\nXếp loại\n2009-2012\nTHPT Tri Thức Demo\nPhổ thông\nTHPT\nKhá\n2012-2016\nĐại học Hạ tầng Số Demo\nMạng máy tính\nKỹ sư\nGiỏi\n* Tên chuyên đề luận án tốt nghiệp bậc cao nhất: Giám sát hạ tầng\nCác ngoại ngữ có thể sử dụng\nTiếng Anh\nTOEFL iBT\n100\nBằng/\n(nếu có)\nXếp loại/\nĐiểm\nNgày cấp`);
  assert.equal(parsed?.education.length, 2);
  assert.equal(parsed?.education[1].institution, 'Đại học Hạ tầng Số Demo');
  assert.deepEqual(parsed?.education[1].details, ['Mạng máy tính', 'Kỹ sư', 'Giỏi']);
  assert.deepEqual(parsed?.thesis, ['Giám sát hạ tầng']);
  assert.deepEqual(parsed?.languagesAndCertificates, ['Tiếng Anh', 'TOEFL iBT', '100']);
  assert.equal(parseMentorCvFormBio('Experienced software architect.'), null);
});

test('work experience hides blank date prompts while preserving entered details', () => {
  assert.deepEqual(parseMentorProfessionalExperience('Thời gian\n(Từ tháng/năm\nđến tháng/năm)\n2019-2023\nProduct Manager\nCông ty Demo'),
    ['2019-2023', 'Product Manager', 'Công ty Demo']);
  assert.deepEqual(parseMentorProfessionalExperience('Thời gian (Từ tháng/năm đến tháng/năm)'), []);
});

test('work experience rows keep every cell in its column and drop the header row', () => {
  const table = parseMentorExperienceTable([
    'Thời gian (Từ tháng/năm đến tháng/năm) | Tên công ty/đơn vị, lĩnh vực hoạt động | Chức danh công việc | Mô tả công việc',
    '12/2023-nay | DX Tech | Giám Đốc Marketing | Phụ trách hoạt động kinh doanh & marketing',
    '09/2022-10/2023 | Smartscore Vietnam | Giám đốc Marketing',
    '| GMAT | 680',
    'Ghi chú ngoài bảng',
  ].join('\n'));
  assert.deepEqual(table.rows, [
    { period: '12/2023 – nay', organization: 'DX Tech', position: 'Giám Đốc Marketing', description: 'Phụ trách hoạt động kinh doanh & marketing' },
    { period: '09/2022 – 10/2023', organization: 'Smartscore Vietnam', position: 'Giám đốc Marketing', description: '' },
    { period: '', organization: 'GMAT', position: '680', description: '' },
  ]);
  assert.deepEqual(table.notes, ['Ghi chú ngoài bảng']);
});

test('experience saved one cell per line has no rows, so the plain list is still used', () => {
  const legacy = 'Thời gian\n(Từ tháng/năm\nđến tháng/năm)\n2019-2023\nProduct Manager\nCông ty Demo';
  assert.deepEqual(parseMentorExperienceTable(legacy).rows, []);
  assert.deepEqual(parseMentorExperienceTable(null), { rows: [], notes: [] });
  assert.deepEqual(parseMentorProfessionalExperience(parseMentorExperienceTable(legacy).notes.join('\n')),
    ['2019-2023', 'Product Manager', 'Công ty Demo']);
});

test('table row splitting keeps empty middle cells and ignores a lone separator', () => {
  assert.deepEqual(splitCvTableRow('A |  | C'), ['A', '', 'C']);
  assert.deepEqual(splitCvTableRow(' | GMAT | 680'), ['', 'GMAT', '680']);
  assert.deepEqual(splitCvTableRow('A | B |  | '), ['A', 'B']);
  assert.equal(splitCvTableRow('A |'), null);
  assert.equal(splitCvTableRow('No separator here'), null);
});

const rowBio = [
  'Thời gian (Từ tháng/năm đến tháng/năm) | Tên trường/cơ sở đào tạo, quốc gia | Chuyên ngành đào tạo | Loại hình đào tạo | Xếp loại/Điểm',
  '2009-2012 | THPT Tri Thức Demo | Phổ thông | THPT | Khá',
  '2012-2016 | Đại học Hạ tầng Số Demo | Mạng máy tính | Kỹ sư | Giỏi',
  '* Tên chuyên đề luận án tốt nghiệp bậc cao nhất: Giám sát hạ tầng',
  'Các ngoại ngữ có thể sử dụng | Bằng/ Chứng chỉ (nếu có) | Xếp loại/ Điểm | Ngày cấp | Trình độ sử dụng (5-Xuất sắc; 4-Tốt; 3-Khá; 2-Trung bình; 1-Kém)',
  '| | | | Nghe | Nói | Đọc | Viết',
  'Tiếng Anh | TOEFL iBT | 106 | 2016',
  '| GMAT | 680 | 2016',
  'Tiếng Ý | B1 | Đạt | 2014 | 4 | | 5 |',
  'Giải thưởng chuyên môn Demo',
].join('\n');

test('education, thesis and language rows are read from stored table rows', () => {
  const parsed = parseMentorCvFormBio(rowBio);
  assert.equal(parsed?.education.length, 2);
  assert.equal(parsed?.education[1].period, '2012 – 2016');
  assert.equal(parsed?.education[1].institution, 'Đại học Hạ tầng Số Demo');
  assert.deepEqual(parsed?.education[1].details, ['Mạng máy tính', 'Kỹ sư', 'Giỏi']);
  assert.deepEqual(parsed?.thesis, ['Giám sát hạ tầng']);
  assert.deepEqual(parsed?.languageRows, [
    { language: 'Tiếng Anh', certificate: 'TOEFL iBT', score: '106', issuedDate: '2016', listening: '', speaking: '', reading: '', writing: '' },
    { language: '', certificate: 'GMAT', score: '680', issuedDate: '2016', listening: '', speaking: '', reading: '', writing: '' },
    { language: 'Tiếng Ý', certificate: 'B1', score: 'Đạt', issuedDate: '2014', listening: '4', speaking: '', reading: '5', writing: '' },
  ]);
  assert.deepEqual(parsed?.languagesAndCertificates, ['Giải thưởng chuyên môn Demo']);
});

test('language levels are shown only when the CV filled in at least one of them', () => {
  const rows = parseMentorCvFormBio(rowBio)!.languageRows;
  assert.equal(hasLanguageLevels(rows), true);
  assert.equal(hasLanguageLevels(rows.slice(0, 2)), false);
});

test('stored text without table rows keeps the previous plain language list and has no language rows', () => {
  const parsed = parseMentorCvFormBio('Thời gian\nTên trường/cơ sở đào tạo, quốc gia\n2012-2016\nĐại học Demo\nCác ngoại ngữ có thể sử dụng\nTiếng Anh\n100');
  assert.deepEqual(parsed?.languageRows, []);
  assert.deepEqual(parsed?.languagesAndCertificates, ['Tiếng Anh', '100']);
});

test('the plain-text bio shows a table row as its filled cells and hides header rows', () => {
  assert.equal(formatMentorDirectoryBio(rowBio.split('\n').slice(4, 8).join('\n')),
    'Tiếng Anh · TOEFL iBT · 106 · 2016\nGMAT · 680 · 2016');
});

// Importing the CV again appends the rows after the one-line-per-cell text saved by the earlier import.
const legacyFlatBio = [
  'Thời gian', '(Từ tháng/năm', 'đến tháng/năm)', 'Tên trường/cơ sở đào tạo, quốc gia', 'Chuyên ngành đào tạo', 'Loại hình đào tạo', 'Xếp loại/Điểm',
  '2009-2012', 'THPT Tri Thức Demo', 'Phổ thông', 'THPT', 'Khá',
  '2012-2016', 'Đại học Hạ tầng Số Demo', 'Mạng máy tính', 'Kỹ sư', 'Giỏi',
  '* Tên chuyên đề luận án tốt nghiệp bậc cao nhất: Giám sát hạ tầng',
  'Các ngoại ngữ có thể sử dụng', 'Bằng/', 'Chứng chỉ (nếu có)', 'Xếp loại/', 'Điểm', 'Ngày cấp',
  '(5-Xuất sắc; 4-Tốt; 3-Khá; 2-Trung bình; 1-Kém)', 'Nghe', 'Nói', 'Đọc', 'Viết',
  'Tiếng Anh', 'TOEFL iBT', '106', '2016', 'GMAT', '680',
].join('\n');
const mixedBio = `${legacyFlatBio}\n${rowBio}`;

test('rows added after text saved one cell per line give the same result as rows alone', () => {
  const parsed = parseMentorCvFormBio(mixedBio);
  const clean = parseMentorCvFormBio(rowBio);
  assert.deepEqual(parsed?.education, clean?.education);
  assert.deepEqual(parsed?.thesis, clean?.thesis);
  assert.deepEqual(parsed?.languageRows, clean?.languageRows);
  assert.deepEqual(parsed?.languagesAndCertificates, clean?.languagesAndCertificates);
});

test('education rows that follow a stale language heading are not read as languages', () => {
  // The merge keeps only one copy of an identical line, so a one-cell language heading can stay ahead of the rows.
  const rowsWithoutLanguageHeader = rowBio.split('\n').filter(line => !line.startsWith('Các ngoại ngữ') && !line.startsWith('| | | |'));
  const headingFirst = ['Các ngoại ngữ có thể sử dụng', ...rowsWithoutLanguageHeader].join('\n');
  const parsed = parseMentorCvFormBio(headingFirst);
  assert.equal(parsed?.education.length, 2);
  assert.deepEqual(parsed?.languageRows.map(row => row.language), ['Tiếng Anh', '', 'Tiếng Ý']);
});

test('old one-cell-per-line experience lines are hidden once the same rows are stored, but typed notes stay', () => {
  const table = parseMentorExperienceTable([
    'Thời gian', '(Từ tháng/năm', 'đến tháng/năm)', '12/2023-nay', 'DX Tech', 'Giám Đốc Marketing', 'Phụ trách kinh doanh', 'Lãnh đạo nhóm 12 người',
    'Thời gian (Từ tháng/năm đến tháng/năm) | Tên công ty | Chức danh | Mô tả công việc',
    '12/2023-nay | DX Tech | Giám Đốc Marketing | Phụ trách kinh doanh Lãnh đạo nhóm 12 người',
    'Mentor nhiều năm kinh nghiệm',
  ].join('\n'));
  assert.equal(table.rows.length, 1);
  assert.deepEqual(table.notes, ['Mentor nhiều năm kinh nghiệm']);
});

test('the plain-text bio also hides one-cell lines that a stored row already contains', () => {
  assert.equal(formatMentorDirectoryBio(['Tiếng Anh', 'TOEFL iBT', 'Tiếng Anh | TOEFL iBT | 106'].join('\n')), 'Tiếng Anh · TOEFL iBT · 106');
});

const emptyMentor: MentorProfile = {
  id: 'profile', userId: 'mentor', fullName: 'Synthetic mentor', email: 'mentor@example.test', mentorType: 'Business',
  expertise: [], startupDomains: [], technologySkills: [], tags: [], experiences: [],
  bio: null, experience: null, organization: 'Organization', linkedInUrl: null, portfolioUrl: null,
  cvFileName: null, portfolioFileName: null, maxTeams: null, status: 'Active', activeTeamCount: 0,
  totalAssignments: 0, totalSessions: 0, averageFeedbackRating: null,
};

test('new mentors need profile setup even when the administrator already created their empty record', () => {
  assert.equal(needsMentorProfileSetup(null), true);
  assert.equal(needsMentorProfileSetup(emptyMentor), true);
  assert.equal(needsMentorProfileSetup({ ...emptyMentor, bio: ' ', expertise: [' '], cvFileName: ' ' }), true);
  assert.equal(needsMentorProfileSetup({ ...emptyMentor, portfolioFileName: 'portfolio.pdf' }), true);
});

test('a CV or existing professional information does not require profile setup', () => {
  for (const information of [
    { cvFileName: 'cv.pdf' }, { bio: 'Advisor' }, { experience: 'Marketing director' },
    { expertise: ['Marketing'] }, { technologySkills: ['Python'] }, { startupDomains: ['Education'] },
    { experiences: profile.experiences },
  ]) assert.equal(needsMentorProfileSetup({ ...emptyMentor, ...information }), false);
});

test('shared profile opens mentor expertise by default and keeps personal and security tabs accessible', () => {
  assert.equal(resolveProfileTab('/profile', '', 'MENTOR'), 'mentor');
  assert.equal(resolveProfileTab('/profile', '?tab=personal', 'mentor'), 'profile');
  assert.equal(resolveProfileTab('/settings', '?tab=mentor', 'MENTOR'), 'password');
});

test('other roles cannot select the mentor profile through query parameters', () => {
  for (const role of ['ADMIN', 'LECTURER', 'STUDENT', 'USER', '']) {
    assert.equal(resolveProfileTab('/profile', '', role), 'profile');
    assert.equal(resolveProfileTab('/profile', '?tab=mentor', role), 'profile');
    assert.equal(resolveProfileTab('/settings', '', role), 'password');
  }
});
