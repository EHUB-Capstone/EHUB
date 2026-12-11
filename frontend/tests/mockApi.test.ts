import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { adminApprovalApi } from '../src/api/adminApprovalApi.ts';
import axiosClient from '../src/api/axiosClient.ts';
import { checkpointApi } from '../src/api/checkpointApi.ts';
import { startupIndustryApi } from '../src/api/startupIndustryApi.ts';
import { enableApiMocks } from '../src/mocks/mockApi.ts';
import { getMockState, resetMockState } from '../src/mocks/mockHelpers.ts';
import { getApprovalStats, registrationToApprovalRequest } from '../src/utils/accountApproval.ts';
import { generateCriterionKey, resolveCriterionKey } from '../src/utils/rubricKey.ts';

resetMockState();
enableApiMocks();

test('submission analytics mock counts files and links, includes teams without workspaces, and uses the current deadline', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'giang.lecturer@ehub.local', password: 'Mock123!' });
  const overview = await axiosClient.get('/lecturer/checkpoints', { params: { semester: 'FA', year: 2026 } });
  const cls = overview.data.classes[0];
  const definition = overview.data.checkpoints[0];
  const state = getMockState();
  const teams = state.teams.filter(team => team.classId === cls.id && team.status === 'Active');
  assert.ok(teams.length >= 2);
  for (const team of teams) {
    state.checkpointFiles[`${team.id}:${definition.number}`] = [];
    state.checkpointLinks[`${team.id}:${definition.number}`] = [];
  }
  const uploadedAt = new Date(Date.now() - 2 * 86400000).toISOString();
  const file = { _id: 'analytics-file-1', originalName: 'submission.pdf', fileType: 'pdf', fileSize: 100,
    uploadedAt, uploadedBy: { _id: state.sessionUserId || '', name: 'Mock submitter' } };
  state.checkpointFiles[`${teams[0].id}:${definition.number}`] = [file, { ...file, _id: 'analytics-file-2' }];
  state.checkpointSchedules[`${cls.id}:${definition.id}`] = {
    id: 'analytics-schedule', classId: cls.id, checkpointId: definition.id, startDateUtc: uploadedAt,
    endDateUtc: new Date(Date.now() - 86400000).toISOString(), reopenCount: 0,
  };
  const params = { semester: 'FA', year: 2026, classId: cls.id, checkpointNumber: definition.number };
  const response = await axiosClient.get('/dashboard/submission-analytics', { params });
  assert.equal(response.data.expectedCount, teams.length);
  assert.equal(response.data.submittedCount, 1);
  assert.equal(response.data.notSubmittedCount, teams.length - 1);
  assert.equal(response.data.missingCount, teams.length - 1);
  assert.ok(response.data.items.some((item: { hasWorkspace: boolean }) => !item.hasWorkspace));
  const links = [{ _id: 'analytics-link', versionNumber: 1, name: 'Submission', url: 'https://example.test/submission',
    submittedAt: uploadedAt, submittedBy: { _id: state.sessionUserId || '', name: 'Mock submitter' } }];
  state.checkpointFiles[`${teams[0].id}:${definition.number}`] = [];
  state.checkpointLinks[`${teams[0].id}:${definition.number}`] = links;
  const linkOnly = await axiosClient.get('/dashboard/submission-analytics', { params: { ...params, teamId: teams[0].id } });
  assert.equal(linkOnly.data.expectedCount, 1);
  assert.equal(linkOnly.data.submittedCount, 1);
  state.checkpointSchedules[`${cls.id}:${definition.id}`].endDateUtc = new Date(Date.now() + 86400000).toISOString();
  const reopened = await axiosClient.get('/dashboard/submission-analytics', { params });
  assert.equal(reopened.data.missingCount, 0);
  assert.equal(reopened.data.notSubmittedCount, teams.length - 1);
  const otherYear = await axiosClient.get('/dashboard/submission-analytics', { params: { ...params, year: 2025 } });
  assert.equal(otherYear.data.expectedCount, 0);
  resetMockState();
});

test('submission analytics mock enforces authentication, roles, validation, and lecturer resource access', async () => {
  resetMockState();
  const hasStatus = (status: number) => (error: unknown) => (error as { response?: { status?: number } }).response?.status === status;
  await assert.rejects(axiosClient.get('/dashboard/submission-analytics', { _retry: true }), hasStatus(401));
  await axiosClient.post('/auth/login', { email: 'se200001@fpt.edu.vn', password: 'Mock123!' });
  await assert.rejects(axiosClient.get('/dashboard/submission-analytics'), hasStatus(403));
  await axiosClient.post('/auth/login', { email: 'giang.lecturer@ehub.local', password: 'Mock123!' });
  await assert.rejects(axiosClient.get('/dashboard/submission-analytics', { params: { checkpointNumber: 0 } }), hasStatus(400));
  await assert.rejects(axiosClient.get('/dashboard/submission-analytics', { params: { classId: 'unknown-class' } }), hasStatus(403));
  await assert.rejects(axiosClient.get('/dashboard/submission-analytics', { params: { teamId: 'unknown-team' } }), hasStatus(403));
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const admin = await axiosClient.get('/dashboard/submission-analytics');
  assert.ok(admin.data.expectedCount > 0);
  resetMockState();
});

test('criterion key follows label changes until the key is manually customized', () => {
  assert.equal(generateCriterionKey('Problem clarity'), 'problemClarity');
  assert.equal(generateCriterionKey('Độ phù hợp giải pháp'), 'doPhuHopGiaiPhap');
  assert.equal(generateCriterionKey('360 degree feedback'), 'criterion360DegreeFeedback');
  assert.equal(resolveCriterionKey('p', 'P', 'Problem'), 'problem');
  assert.equal(resolveCriterionKey('custom-key', 'Problem', 'Problem clarity'), 'custom-key');
});

test('mock authentication opens an admin session for protected UI testing', async () => {
  const login = await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  assert.deepEqual(login.data.user.roles, ['Admin']);
  const me = await axiosClient.get('/auth/me');
  assert.equal(me.data.email, 'admin@ehub.local');
});

test('mentor skills mock saves manual edits, trims values, and allows clearing the list', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'khoa.mentor@ehub.local', password: 'Mock123!' });
  const draft = { mentorType: 'Business', expertise: ['Product'], startupDomains: [], technologySkills: ['  Problem solving  ', 'TypeScript'],
    tags: [], experiences: [], bio: 'Startup advisor', experience: '', organization: '', linkedInUrl: '', portfolioUrl: '' };
  const saved = await axiosClient.put('/mentoring/profile', draft);
  assert.deepEqual(saved.data.technologySkills, ['Problem solving', 'TypeScript']);
  assert.deepEqual((await axiosClient.get('/mentoring/profile')).data.technologySkills, ['Problem solving', 'TypeScript']);
  const edited = await axiosClient.put('/mentoring/profile', { ...draft, technologySkills: ['Communication', '  Data analysis  '] });
  assert.deepEqual(edited.data.technologySkills, ['Communication', 'Data analysis']);
  assert.deepEqual((await axiosClient.get('/mentoring/profile')).data.technologySkills, ['Communication', 'Data analysis']);
  const cleared = await axiosClient.put('/mentoring/profile', { ...draft, technologySkills: [] });
  assert.deepEqual(cleared.data.technologySkills, []);
  assert.deepEqual((await axiosClient.get('/mentoring/profile')).data.technologySkills, []);
  resetMockState();
});

test('mentor skills mock rejects duplicate, blank, long, or excessive entries without changing saved skills', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'khoa.mentor@ehub.local', password: 'Mock123!' });
  const skills = Array.from({ length: 20 }, (_, index) => `${index}`.padEnd(80, 'a'));
  const draft = { mentorType: 'Business', expertise: ['Product'], startupDomains: [], technologySkills: skills,
    tags: [], experiences: [], bio: 'Startup advisor', experience: '', organization: '', linkedInUrl: '', portfolioUrl: '' };
  const saved = await axiosClient.put('/mentoring/profile', draft);
  assert.deepEqual(saved.data.technologySkills, skills);
  for (const technologySkills of [['React', '  react  '], [''], ['   '], ['x'.repeat(81)], Array.from({ length: 21 }, (_, index) => `Skill ${index}`)]) {
    await assert.rejects(axiosClient.put('/mentoring/profile', { ...draft, technologySkills }),
      (error: unknown) => {
        const response = (error as { response?: { status?: number; data?: { code?: string; message?: string } } }).response;
        return response?.status === 400 && response.data?.code === 'COMMON_VALIDATION_ERROR' && response.data?.message?.startsWith('Technology skills:');
      });
  }
  assert.deepEqual((await axiosClient.get('/mentoring/profile')).data.technologySkills, skills);
  resetMockState();
});

test('mentor CV upload mock preserves manual skills across document uploads and validation errors', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'khoa.mentor@ehub.local', password: 'Mock123!' });
  const skills = ['Communication', 'TypeScript'];
  await axiosClient.put('/mentoring/profile', { mentorType: 'Business', expertise: ['Product'], startupDomains: [], technologySkills: skills,
    tags: [], experiences: [], bio: 'Startup advisor', experience: '', organization: '', linkedInUrl: '', portfolioUrl: '' });
  const form = new FormData();
  form.append('file', new File(['Synthetic mock CV\nSkills: Python, Docker, React'], 'cv.docx'));
  const uploaded = await axiosClient.post('/mentoring/profile/documents/cv', form, { headers: { 'Content-Type': 'multipart/form-data' } });
  assert.equal(uploaded.data.cvFileName, 'cv.docx');
  assert.match(uploaded.data.bio, /Mock CV/);
  assert.match(uploaded.data.experience, /marketing/);
  assert.ok(uploaded.data.expertise.includes('Marketing'));
  assert.deepEqual(uploaded.data.technologySkills, skills);
  const portfolioForm = new FormData();
  portfolioForm.append('file', new File(['Synthetic mock portfolio'], 'portfolio.pdf'));
  const portfolio = await axiosClient.post('/mentoring/profile/documents/portfolio', portfolioForm, { headers: { 'Content-Type': 'multipart/form-data' } });
  assert.equal(portfolio.data.portfolioFileName, 'portfolio.pdf');
  assert.deepEqual(portfolio.data.technologySkills, skills);
  for (const file of [new File([], 'empty.pdf'), new File(['invalid'], 'cv.exe')]) {
    const invalid = new FormData();
    invalid.append('file', file);
    await assert.rejects(axiosClient.post('/mentoring/profile/documents/cv', invalid, { headers: { 'Content-Type': 'multipart/form-data' } }),
      (error: unknown) => (error as { response?: { status?: number } }).response?.status === 400);
  }
  const stored = await axiosClient.get('/mentoring/profile');
  assert.equal(stored.data.cvFileName, 'cv.docx');
  assert.equal(stored.data.portfolioFileName, 'portfolio.pdf');
  assert.deepEqual(stored.data.technologySkills, skills);
  resetMockState();
});

test('mentor profile mock ignores stale response fields when saving after document uploads', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'khoa.mentor@ehub.local', password: 'Mock123!' });
  const initial = (await axiosClient.get('/mentoring/profile')).data;
  assert.equal(initial.cvFileName, null);
  assert.equal(initial.portfolioFileName, null);
  for (const kind of ['cv', 'portfolio']) {
    const form = new FormData();
    form.append('file', new File([`Synthetic ${kind}`], `${kind}.pdf`));
    await axiosClient.post(`/mentoring/profile/documents/${kind}`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
  }
  const skills = ['Communication', 'TypeScript'];
  const saved = await axiosClient.put('/mentoring/profile', { ...initial, expertise: ['Product'], technologySkills: skills,
    bio: 'Manually edited background', id: 'stale-profile', userId: 'another-user', fullName: 'Stale name', email: 'stale@example.test',
    status: 'Inactive', maxTeams: 999, activeTeamCount: 999, totalAssignments: 999, totalSessions: 999, averageFeedbackRating: 1,
    cvStorageUrl: 'https://example.test/stale-cv', portfolioStorageUrl: 'https://example.test/stale-portfolio' });
  assert.equal(saved.data.cvFileName, 'cv.pdf');
  assert.equal(saved.data.portfolioFileName, 'portfolio.pdf');
  assert.deepEqual(saved.data.technologySkills, skills);
  assert.equal(saved.data.bio, 'Manually edited background');
  const stored = (await axiosClient.get('/mentoring/profile')).data;
  for (const key of ['id', 'userId', 'fullName', 'email', 'mentorType', 'status', 'maxTeams', 'activeTeamCount', 'totalAssignments', 'totalSessions', 'averageFeedbackRating']) {
    assert.equal(stored[key], initial[key], `Response-only ${key} stays unchanged`);
  }
  assert.equal(stored.cvFileName, 'cv.pdf');
  assert.equal(stored.portfolioFileName, 'portfolio.pdf');
  assert.deepEqual(stored.technologySkills, skills);
  assert.equal('cvStorageUrl' in stored, false);
  assert.equal('portfolioStorageUrl' in stored, false);
  resetMockState();
});

test('admin mentor management mock creates and updates structured metadata and rejects duplicates', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const profile = { mentorType: 'Business', expertise: ['Product'], bio: 'Startup advisor',
    startupDomains: ['Education'], technologySkills: ['  Cloud  '], tags: ['Founder'],
    experiences: [{ kind: 'Technology', area: 'AI', years: 4, level: 'Advanced', notes: 'Products' }] };
  const payload = { fullName: 'Demo Mentor', email: 'profile-test@example.test', temporaryPassword: 'Mock123!', profile };
  const created = await axiosClient.post('/mentoring/profiles', payload);
  assert.equal(created.data.email, payload.email);
  assert.equal(created.data.experiences[0].area, 'AI');
  assert.deepEqual(created.data.technologySkills, ['Cloud']);
  const updated = await axiosClient.put(`/mentoring/profiles/${created.data.id}`, { ...payload, profile: { ...profile, tags: ['Advisor'], technologySkills: ['Cloud', '  Data analysis  '] } });
  assert.deepEqual(updated.data.tags, ['Advisor']);
  assert.deepEqual(updated.data.technologySkills, ['Cloud', 'Data analysis']);
  await assert.rejects(axiosClient.post('/mentoring/profiles', payload),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 400);
  await assert.rejects(axiosClient.put(`/mentoring/profiles/${created.data.id}`, { ...payload, profile: { ...profile, tags: ['AI', ' ai '] } }),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 400);
  const directory = await axiosClient.get('/mentoring/directory');
  assert.ok(directory.data.some((item: { id: string; tags: string[] }) => item.id === created.data.id && item.tags.includes('Advisor')));
  resetMockState();
});

test('lecturer cannot manage mentor profiles in the mock', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'giang.lecturer@ehub.local', password: 'Mock123!' });
  await assert.rejects(axiosClient.post('/mentoring/profiles', {}),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 403);
  await assert.rejects(axiosClient.put('/mentoring/profiles/unknown', {}),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 403);
  resetMockState();
});

test('mentor semester availability mock respects lifecycle, role and rowVersion', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const state = getMockState();
  const mentor = state.users.find(x => x.email === 'yen.mentor@ehub.local')!;
  mentor.status = 'APPROVED';
  const params = { semester: 'FA', year: 2026 };
  const added = await axiosClient.post('/subjects/teaching-staff', { ...params, userId: mentor.id, role: 'MENTOR' });
  assert.equal(added.data.status, 'Active');
  assert.equal(added.data.userId, mentor.id);
  const listed = await axiosClient.get('/subjects/teaching-staff', { params });
  assert.ok(listed.data.staff.some((x: { userId: string; rowVersion: string }) => x.userId === mentor.id && x.rowVersion === added.data.rowVersion));
  const hasStatus = (status: number) => (error: unknown) => (error as { response?: { status?: number } }).response?.status === status;
  await assert.rejects(axiosClient.put(`/subjects/teaching-staff/${added.data._id}`, { status: 'Inactive', rowVersion: 'stale' }), hasStatus(409));
  const inactive = await axiosClient.put(`/subjects/teaching-staff/${added.data._id}`, { status: 'Inactive', rowVersion: added.data.rowVersion });
  assert.equal(inactive.data.status, 'Inactive');
  const active = await axiosClient.put(`/subjects/teaching-staff/${added.data._id}`, { status: 'Active', rowVersion: inactive.data.rowVersion });
  assert.equal(active.data.status, 'Active');
  await assert.rejects(axiosClient.post('/subjects/teaching-staff', { semester: 'SP', year: 2026, userId: mentor.id, role: 'MENTOR' }), hasStatus(400));
  const assigned = state.users.find(x => x.email === 'khoa.mentor@ehub.local')!;
  const assignedEntry = (await axiosClient.get('/subjects/teaching-staff', { params })).data.staff
    .find((item: { userId: string }) => item.userId === assigned.id);
  assert.ok(assignedEntry);
  await assert.rejects(axiosClient.put(`/subjects/teaching-staff/${assignedEntry._id}`, { status: 'Inactive', rowVersion: assignedEntry.rowVersion }), hasStatus(400));
  await axiosClient.post('/auth/login', { email: 'giang.lecturer@ehub.local', password: 'Mock123!' });
  await assert.rejects(axiosClient.put(`/subjects/teaching-staff/${added.data._id}`, { status: 'Inactive', rowVersion: active.data.rowVersion }), hasStatus(403));
  resetMockState();
});

test('mentor matching mock returns ranked candidates for an accessible team', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const team = getMockState().teams[0];
  const response = await axiosClient.get(`/mentoring/teams/${team.id}/recommendations`);
  assert.equal(response.success, true);
  assert.ok(Array.isArray(response.data));
  assert.ok(response.data.every((item: { reasons: string[]; fitScore: number }) =>
    item.reasons.length > 0 && item.fitScore >= 0));
});

test('mentor history mock counts completed past sessions, keeps notes private, and resets its history', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'khoa.mentor@ehub.local', password: 'Mock123!' });
  const state = getMockState();
  const team = state.teams.find(item => item.currentMentorAssignment?.mentor.userId === state.sessionUserId);
  assert.ok(team?.currentMentorAssignment);
  const initial = (await axiosClient.get('/mentoring/profile')).data;
  await axiosClient.put('/mentoring/profile', { ...initial, experience: 'Declared professional experience' });
  const emptyHistory = { completedSessionCount: 0, mentoredTeamCount: 0, achievementCount: 0 };
  assert.deepEqual(initial.history, emptyHistory);

  const now = Date.now();
  const create = async (offset: number) => (await axiosClient.post('/mentoring/sessions', {
    teamId: team.id, mentorAssignmentId: team.currentMentorAssignment?.assignmentId, title: 'Coaching review',
    description: '', startAt: new Date(now + offset).toISOString(), endAt: new Date(now + offset + 3600000).toISOString(),
    location: '', meetingUrl: '',
  })).data;
  const scheduled = await create(-86400000);
  const future = await create(86400000);
  await axiosClient.post(`/mentoring/sessions/${future.id}/complete`, { notes: 'FUTURE_MARKER' });
  const cancelled = await create(-172800000);
  await axiosClient.post(`/mentoring/sessions/${cancelled.id}/cancel`);
  assert.deepEqual((await axiosClient.get('/mentoring/profile')).data.history, emptyHistory);

  await axiosClient.post(`/mentoring/sessions/${scheduled.id}/complete`, { notes: 'Marketing skills PRIVATE_TEAM_NOTES' });
  const profile = (await axiosClient.get('/mentoring/profile')).data;
  assert.deepEqual(profile.history, { completedSessionCount: 1, mentoredTeamCount: 1, achievementCount: 0 });
  assert.equal(profile.experience, 'Declared professional experience');
  assert.equal(JSON.stringify(profile).includes('PRIVATE_TEAM_NOTES'), false);
  // Attribution belongs to the original session assignment, even when the team later changes mentor.
  team.currentMentorAssignment = null;
  team.currentMentorAssignments = [];
  assert.equal((await axiosClient.get('/mentoring/profile')).data.history.completedSessionCount, 1);

  resetMockState();
  await axiosClient.post('/auth/login', { email: 'khoa.mentor@ehub.local', password: 'Mock123!' });
  assert.deepEqual((await axiosClient.get('/mentoring/profile')).data.history, emptyHistory);
  assert.deepEqual((await axiosClient.get('/mentoring/sessions')).data.items, []);
});

test('mentoring sessions mock splits upcoming from history, pages the list, and rejects bad paging', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'khoa.mentor@ehub.local', password: 'Mock123!' });
  const state = getMockState();
  const team = state.teams.find(item => item.currentMentorAssignment?.mentor.userId === state.sessionUserId);
  assert.ok(team?.currentMentorAssignment);
  const now = Date.now();
  const hour = 3600000;
  const create = async (title: string, offset: number) => (await axiosClient.post('/mentoring/sessions', {
    teamId: team.id, mentorAssignmentId: team.currentMentorAssignment?.assignmentId, title, description: '',
    startAt: new Date(now + offset).toISOString(), endAt: new Date(now + offset + hour).toISOString(), location: '', meetingUrl: '',
  })).data;
  await create('past-a', -5 * 24 * hour);
  const cancelled = await create('past-cancelled', 3 * 24 * hour);
  await axiosClient.post(`/mentoring/sessions/${cancelled.id}/cancel`);
  await create('next', 24 * hour);
  await create('later', 48 * hour);
  await create('latest', 72 * hour);

  const titles = async (params: Record<string, unknown>) =>
    (await axiosClient.get('/mentoring/sessions', { params })).data.items.map((item: { title: string }) => item.title);
  assert.deepEqual(await titles({ scope: 'upcoming' }), ['next', 'later', 'latest']);
  assert.deepEqual(await titles({ scope: 'history' }), ['past-cancelled', 'past-a']);
  const firstPage = (await axiosClient.get('/mentoring/sessions', { params: { scope: 'upcoming', pageIndex: 1, pageSize: 2 } })).data;
  assert.deepEqual(firstPage.items.map((item: { title: string }) => item.title), ['next', 'later']);
  assert.equal(firstPage.totalItems, 3);
  assert.equal(firstPage.totalPages, 2);
  assert.deepEqual(await titles({ scope: 'upcoming', pageIndex: 2, pageSize: 2 }), ['latest']);
  assert.deepEqual(await titles({ scope: 'upcoming', pageIndex: 3, pageSize: 2 }), []);

  for (const params of [{ scope: 'weekly' }, { pageIndex: 0 }, { pageSize: 0 }, { pageSize: 51 }])
    await assert.rejects(axiosClient.get('/mentoring/sessions', { params }), (error: { response?: { status?: number } }) => error.response?.status === 400);
});

test('student cannot open the mentor directory mock', async () => {
  resetMockState();
  const student = getMockState().users.find(user => user.role === 'STUDENT' && user.status === 'APPROVED');
  assert.ok(student);
  await axiosClient.post('/auth/login', { email: student.email, password: 'Mock123!' });
  await assert.rejects(axiosClient.get('/mentoring/directory'),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 403);
});

test('admin class export accepts selected classes from one semester and returns one Excel blob', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const selected = getMockState().classes.filter((cls) => cls.semesterCode === 'FA2026').slice(0, 2);

  const response = await axiosClient.post('/classes/bulk/export-excel', {
    semester: 'FA',
    year: 2026,
    classIds: selected.map((cls) => cls.id).reverse(),
  }, { responseType: 'blob' });

  assert.ok(response instanceof Blob);
  assert.ok(response.size > 0);
});

test('admin class export mock rejects a selected class outside the requested semester', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const outOfScopeClass = getMockState().classes.find((cls) => cls.semesterCode === 'SP2026');
  assert.ok(outOfScopeClass);

  await assert.rejects(
    axiosClient.post(
      '/classes/bulk/export-excel',
      { semester: 'FA', year: 2026, classIds: [outOfScopeClass.id] },
      { responseType: 'blob' },
    ),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 400 && response.data?.code === 'VALIDATION_ERROR';
    },
  );
});

test('workspace active semester is available to mentors but not students or anonymous users', async () => {
  resetMockState();
  // Inspect the endpoint's 401 directly; the shared browser client otherwise tries to refresh a session.
  await assert.rejects(axiosClient.get('/workspace/active-semester', { _retry: true }),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 401);

  await axiosClient.post('/auth/login', { email: 'khoa.mentor@ehub.local', password: 'Mock123!' });
  const response = await axiosClient.get('/workspace/active-semester');
  assert.equal(response.data.currentSemester?.id, getMockState().semesters.find(item => item.status === 'Active')?.id);

  await axiosClient.post('/auth/login', { email: 'se200001@fpt.edu.vn', password: 'Mock123!' });
  await assert.rejects(axiosClient.get('/workspace/active-semester'),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 403);
});

test('mock official major synchronization updates class enrollment and profile without team changes', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const cls = getMockState().classes.find((item) =>
    (getMockState().rosters[item.id] || []).some((student) => student.enrollmentStatus === 'Active'));
  assert.ok(cls);
  const beforeTeams = getMockState().teams.filter((team) => team.classId === cls.id).length;
  const formData = new FormData();
  formData.append('file', new Blob(['mock']), 'official-majors.xlsx');

  const beforeMajors = (getMockState().rosters[cls.id] || []).map((student) => ({
    major: student.majorCode,
    profileMajor: student.profileMajorCode,
    status: student.majorVerificationStatus,
  }));
  const preview = await axiosClient.post(`/classes/${cls.id}/major-verification/preview`, formData);
  assert.ok(preview.data.matched.length + preview.data.mismatched.length > 0);
  assert.ok(preview.data.matched[0]?.majorInProfile !== undefined);
  assert.deepEqual((getMockState().rosters[cls.id] || []).map((student) => ({
    major: student.majorCode,
    profileMajor: student.profileMajorCode,
    status: student.majorVerificationStatus,
  })), beforeMajors);

  const response = await axiosClient.post(`/classes/${cls.id}/major-verification/synchronize`, formData);
  assert.ok(response.data.matched.length > 0);
  assert.equal(getMockState().teams.filter((team) => team.classId === cls.id).length, beforeTeams);
  assert.ok((getMockState().rosters[cls.id] || []).every((student) =>
    student.enrollmentStatus !== 'Active' ||
    (student.majorCode === student.profileMajorCode && student.majorVerificationStatus === 'Matched')));

  const linkedStudent = (getMockState().rosters[cls.id] || []).find((student) =>
    student.enrollmentStatus === 'Active' && student.userId);
  assert.ok(linkedStudent);
  const studentUser = getMockState().users.find((user) => user.id === linkedStudent.userId);
  assert.ok(studentUser);
  await axiosClient.post('/auth/login', { email: studentUser.email, password: 'Mock123!' });
  const studentDetail = await axiosClient.get(`/classes/my-class-detail/${cls.slug}`);
  assert.ok(studentDetail.data.students.length > 0);
  assert.ok(studentDetail.data.students.every((student: { studentId: string; majorVerificationStatus: string }) =>
    student.majorVerificationStatus === (student.studentId === linkedStudent.studentId ? 'Matched' : '')));
});

test('mock teams expose majorComposition and verification reports team major warnings', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const state = getMockState();
  const team = state.teams.find((item) => item.status === 'Active' && item.members.length >= 2);
  assert.ok(team);
  const roster = state.rosters[team.classId];
  const rosterByStudent = new Map(roster.map((student) => [student.studentId, student]));

  // Make the team valid, then break it by moving every member to GROUP_1.
  team.members.forEach((member, index) => {
    const student = rosterByStudent.get(member.studentId);
    if (student) student.majorCode = index === 0 ? 'BBA_MKT' : 'BIT_SE';
  });
  const valid = await axiosClient.get(`/teams/${team.id}`);
  assert.equal(valid.data.majorComposition.isValid, true);

  team.members.forEach((member) => {
    const student = rosterByStudent.get(member.studentId);
    if (student) student.majorCode = 'BBA_MKT';
  });
  const invalid = await axiosClient.get(`/classes/${team.classId}/teams`);
  const listed = invalid.data.find((item: { id: string }) => item.id === team.id);
  assert.equal(listed.majorComposition.isValid, false);
  assert.deepEqual(listed.majorComposition.missingGroups, ['GROUP_2']);
  assert.equal(team.members.length, listed.members.length);
});

test('mock group-project consistency endpoint reports groups that break the one-to-one rule', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const state = getMockState();
  const team = state.teams.find((item) => item.status === 'Active' && item.members.length >= 2 && item.projectName);
  assert.ok(team);
  const roster = state.rosters[team.classId];
  const members = team.members.map((member) => roster.find((student) => student.studentId === member.studentId));
  assert.ok(members.every(Boolean));

  members.forEach((student) => { student!.semesterGroupName = 'G01'; });
  const consistent = await axiosClient.get(`/classes/${team.classId}/group-project-consistency`);
  assert.equal(consistent.data.isConsistent, true);

  members[1]!.semesterGroupName = 'G02';
  const broken = await axiosClient.get(`/classes/${team.classId}/group-project-consistency`);
  assert.equal(broken.data.isConsistent, false);
  const warning = broken.data.warnings.find((item: { type: string }) => item.type === 'PROJECT_HAS_MULTIPLE_GROUPS');
  assert.deepEqual(warning.related, ['G01', 'G02']);
});

test('managed users include class and group data from the active semester', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });

  const response = await axiosClient.get('/users', {
    params: { page: 1, limit: 100 },
  });
  const lecturer = response.data.users.find((user: { email: string }) =>
    user.email === 'giang.lecturer@ehub.local');
  const mentor = response.data.users.find((user: { email: string }) =>
    user.email === 'khoa.mentor@ehub.local');
  const student = response.data.users.find((user: { studentId: string | null }) =>
    user.studentId === 'SE200001');

  assert.equal(lecturer.semester, 'FA2026');
  assert.equal(lecturer.class, 'EXE101-FA26-01');
  assert.equal(lecturer.groupName, null);
  assert.equal(mentor.semester, 'FA2026');
  assert.equal(mentor.class, 'EXE101-FA26-01');
  assert.equal(mentor.groupName, 'Phoenix Founders');
  assert.equal(student.semester, 'FA2026');
  assert.equal(student.class, 'EXE101-FA26-01');
  assert.equal(student.groupName, 'Phoenix Founders');
});

test('mock change password rejects an incorrect current password and updates valid credentials', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });

  await assert.rejects(
    axiosClient.put('/auth/change-password', {
      currentPassword: 'Wrong123!',
      newPassword: 'NewMock123!',
      confirmPassword: 'NewMock123!',
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 400 && response.data?.code === 'AUTH_CURRENT_PASSWORD_INVALID';
    },
  );

  await axiosClient.put('/auth/change-password', {
    currentPassword: 'Mock123!',
    newPassword: 'NewMock123!',
    confirmPassword: 'NewMock123!',
  });
  await axiosClient.post('/auth/logout');

  await assert.rejects(
    axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' }),
  );
  const login = await axiosClient.post('/auth/login', {
    email: 'admin@ehub.local',
    password: 'NewMock123!',
  });
  assert.equal(login.data.user.email, 'admin@ehub.local');
  resetMockState();
});

test('account approval API loads persisted Lecturer and Mentor statistics', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const response = await adminApprovalApi.getAll();
  const requests = response.data
    .map(registrationToApprovalRequest)
    .filter((request) => request !== null);

  assert.deepEqual(getApprovalStats(requests), {
    total: 5,
    pending: 1,
    lecturers: 2,
    mentors: 3,
    approved: 3,
    rejected: 1,
  });

  const pendingMentor = requests.find((request) => request.status === 'PENDING');
  assert.ok(pendingMentor);
  await adminApprovalApi.approve(pendingMentor.id);

  const refreshed = await adminApprovalApi.getAll();
  const refreshedRequests = refreshed.data
    .map(registrationToApprovalRequest)
    .filter((request) => request !== null);
  assert.equal(getApprovalStats(refreshedRequests).pending, 0);
  assert.equal(getApprovalStats(refreshedRequests).approved, 4);
  resetMockState();
});

test('mock auth validation returns the backend field-error envelope in validator order', async () => {
  await assert.rejects(
    axiosClient.post('/auth/register', {
      fullName: '',
      email: '',
      password: '',
      confirmPassword: '',
      role: '',
    }),
    (error: unknown) => {
      const response = (error as {
        response?: {
          status?: number;
          data?: {
            success?: boolean;
            message?: string;
            code?: string;
            data?: unknown;
            errors?: Array<{ field: string; message: string; code: string }>;
          };
        };
      }).response;

      assert.equal(response?.status, 400);
      assert.equal(response?.data?.success, false);
      assert.equal(response?.data?.message, 'Validation failed');
      assert.equal(response?.data?.code, 'COMMON_VALIDATION_ERROR');
      assert.equal(response?.data?.data, null);
      assert.deepEqual(response?.data?.errors, [
        { field: 'fullName', message: 'Full name is required.', code: 'NotEmptyValidator' },
        { field: 'fullName', message: 'Full name must not consist of only whitespace.', code: 'PredicateValidator' },
        { field: 'fullName', message: 'Full name must be at least 2 characters.', code: 'MinimumLengthValidator' },
        { field: 'email', message: 'Email is required.', code: 'NotEmptyValidator' },
        { field: 'email', message: 'Email is not in a valid format.', code: 'EmailValidator' },
        { field: 'password', message: 'Password is required.', code: 'NotEmptyValidator' },
        { field: 'password', message: 'Password must be at least 6 characters.', code: 'MinimumLengthValidator' },
        { field: 'confirmPassword', message: 'Confirm password is required.', code: 'NotEmptyValidator' },
        { field: 'role', message: 'Role is required.', code: 'NotEmptyValidator' },
        {
          field: 'role',
          message: 'Role is invalid. Only Lecturer, Student, Mentor roles are allowed for public registration.',
          code: 'AUTH_INVALID_ROLE',
        },
      ]);
      return true;
    },
  );

  await assert.rejects(
    axiosClient.post('/auth/login', { email: '', password: '' }),
    (error: unknown) => {
      const response = (error as {
        response?: { status?: number; data?: { code?: string; errors?: Array<{ field: string; code: string }> } };
      }).response;
      assert.equal(response?.status, 400);
      assert.equal(response?.data?.code, 'COMMON_VALIDATION_ERROR');
      assert.deepEqual(response?.data?.errors?.map(({ field, code }) => ({ field, code })), [
        { field: 'email', code: 'NotEmptyValidator' },
        { field: 'email', code: 'EmailValidator' },
        { field: 'password', code: 'NotEmptyValidator' },
        { field: 'password', code: 'MinimumLengthValidator' },
      ]);
      return true;
    },
  );
});

test('mock register enforces exact backend role and major values', async () => {
  const validBase = {
    fullName: 'Backend Contract User',
    email: 'contract-role@ehub.local',
    password: 'Secret123!',
    confirmPassword: 'Secret123!',
  };

  await assert.rejects(
    axiosClient.post('/auth/register', { ...validBase, role: 'student', majorCode: 'BIT_SE' }),
    (error: unknown) => {
      const response = (error as {
        response?: { status?: number; data?: { errors?: Array<{ field: string; code: string }> } };
      }).response;
      return response?.status === 400
        && response.data?.errors?.some((item) => item.field === 'role' && item.code === 'AUTH_INVALID_ROLE') === true;
    },
  );

  await assert.rejects(
    axiosClient.post('/auth/register', { ...validBase, role: 'Student', majorCode: 'UNDECLARED' }),
    (error: unknown) => {
      const response = (error as {
        response?: { status?: number; data?: { errors?: Array<{ field: string; code: string }> } };
      }).response;
      return response?.status === 400
        && response.data?.errors?.some((item) => item.field === 'majorCode' && item.code === 'AUTH_INVALID_MAJOR') === true;
    },
  );
});

test('mock register verifies OTP before storing normalized user state', async () => {
  const email = 'new-bba-student@ehub.local';
  const registration = await axiosClient.post('/auth/register', {
    fullName: '  New BBA Student  ',
    email: `  ${email.toUpperCase()}  `,
    password: 'Secret123!',
    confirmPassword: 'Secret123!',
    role: 'Student',
    majorCode: 'bba_mc',
  });

  assert.equal(registration.success, true);
  assert.equal(registration.data.status, 'PendingEmailVerification');
  assert.equal(registration.data.requiresEmailVerification, true);
  assert.equal(registration.data.requiresApproval, false);
  assert.equal(registration.data.user, null);
  assert.equal(getMockState().users.some((user) => user.email === email), false);

  const verification = await axiosClient.post('/auth/register/verify-otp', {
    registrationId: registration.data.registrationId,
    otp: '123456',
  });
  assert.equal(verification.data.status, 'Active');
  assert.equal(verification.data.requiresEmailVerification, false);
  assert.deepEqual(verification.data.user.roles, ['Student']);
  assert.equal(verification.data.user.majorCode, 'BBA_MC');
  assert.ok(verification.data.accessToken);
  assert.ok(verification.data.expiresAt);

  const stored = getMockState().users.find((user) => user.email === email);
  assert.equal(stored?.name, 'New BBA Student');
  assert.equal(stored?.role, 'STUDENT');
  assert.equal(stored?.programGroup, 'BBA');
  assert.equal(stored?.major, 'BBA_MC');
  assert.equal(getMockState().authPasswords[stored?.id ?? ''], 'Secret123!');

  const login = await axiosClient.post('/auth/login', { email, password: 'Secret123!' });
  assert.deepEqual(login.data.user.roles, ['Student']);
});

test('mock staff registration creates an admin notification linked to account approvals', async () => {
  resetMockState();
  const registration = await axiosClient.post('/auth/register', {
    fullName: 'New Mentor Applicant',
    email: 'new-mentor-applicant@ehub.local',
    password: 'Secret123!',
    confirmPassword: 'Secret123!',
    role: 'Mentor',
    mentorType: 'Enterprise',
  });

  await axiosClient.post('/auth/register/verify-otp', {
    registrationId: registration.data.registrationId,
    otp: '123456',
  });
  await axiosClient.post('/auth/login', {
    email: 'admin@ehub.local',
    password: 'Mock123!',
  });

  const notificationResponse = await axiosClient.get('/notifications');
  const notification = notificationResponse.data.find((item: { type: string }) =>
    item.type === 'AccountApprovalRequested');
  assert.equal(notification.title, 'Mentor account awaiting approval');
  assert.equal(notification.message, 'New Mentor Applicant registered as a Mentor and is ready for review.');
  assert.equal(notification.link, '/admin/account-approvals');
  assert.equal(notification.isRead, false);

  const countResponse = await axiosClient.get('/notifications/unread-count');
  assert.equal(countResponse.data.count, 2);
});

test('mock register hides whether an email already belongs to an account', async () => {
  await assert.rejects(
    axiosClient.post('/auth/register', {
      fullName: 'Duplicate Admin',
      email: 'ADMIN@EHUB.LOCAL',
      password: 'Secret123!',
      confirmPassword: 'Secret123!',
      role: 'Mentor',
      mentorType: 'Academic',
    }),
    (error: unknown) => {
      const response = (error as {
        response?: { status?: number; data?: { code?: string; message?: string; errors?: unknown } };
      }).response;
      assert.equal(response?.status, 400);
      assert.equal(response?.data?.code, 'AUTH_REGISTRATION_FAILED');
      assert.equal(response?.data?.message, 'Unable to create account. Please try signing in or resetting your password.');
      assert.equal(response?.data?.message?.includes('admin@ehub.local'), false);
      assert.equal(response?.data?.errors, null);
      return true;
    },
  );
});

test('mock login preserves backend credential and approval business errors', async () => {
  await assert.rejects(
    axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Wrong123!' }),
    (error: unknown) => {
      const response = (error as {
        response?: { status?: number; data?: { code?: string; message?: string; errors?: unknown } };
      }).response;
      return response?.status === 401
        && response.data?.code === 'AUTH_INVALID_CREDENTIALS'
        && response.data.message === 'Invalid email or password.'
        && response.data.errors === null;
    },
  );

  await assert.rejects(
    axiosClient.post('/auth/login', { email: 'yen.mentor@ehub.local', password: 'Mock123!' }),
    (error: unknown) => {
      const response = (error as {
        response?: { status?: number; data?: { code?: string; message?: string; errors?: unknown } };
      }).response;
      return response?.status === 403
        && response.data?.code === 'AUTH_ACCOUNT_PENDING_APPROVAL'
        && response.data.message === 'Your account is pending admin approval.'
        && response.data.errors === null;
    },
  );
});

test('mock auth mirrors backend blocked and inactive account failures', async () => {
  for (const [email, code, message] of [
    ['rejected.mentor@ehub.local', 'AUTH_ACCOUNT_REJECTED', 'Your account registration has been rejected.'],
    ['blocked.mentor@ehub.local', 'AUTH_USER_BLOCKED', 'Your account has been blocked.'],
    ['inactive.lecturer@ehub.local', 'AUTH_USER_INACTIVE', 'Your account is inactive.'],
  ] as const) {
    await assert.rejects(
      axiosClient.post('/auth/login', { email, password: 'Mock123!' }),
      (error: unknown) => {
        const response = (error as {
          response?: { status?: number; data?: { code?: string; message?: string; errors?: unknown } };
        }).response;
        return response?.status === 403
          && response.data?.code === code
          && response.data.message === message
          && response.data.errors === null;
      },
    );
  }
});

test('mock me and refresh re-check account status like the backend', async () => {
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const admin = getMockState().users.find((user) => user.email === 'admin@ehub.local');
  assert.ok(admin);
  admin.status = 'BLOCKED';

  await assert.rejects(
    axiosClient.get('/auth/me'),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 403 && response.data?.code === 'AUTH_USER_BLOCKED';
    },
  );
  await assert.rejects(
    axiosClient.post('/auth/refresh-token'),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 403 && response.data?.code === 'AUTH_USER_BLOCKED';
    },
  );

  assert.equal(getMockState().sessionUserId, null);
  admin.status = 'APPROVED';
});

test('mock Google auth validates the request and mirrors backend business errors', async () => {
  await assert.rejects(
    axiosClient.post('/auth/google', { idToken: '' }),
    (error: unknown) => {
      const response = (error as {
        response?: { status?: number; data?: { code?: string; errors?: Array<{ field: string; code: string }> } };
      }).response;
      return response?.status === 400
        && response.data?.code === 'COMMON_VALIDATION_ERROR'
        && response.data.errors?.[0]?.field === 'idToken'
        && response.data.errors[0].code === 'NotEmptyValidator';
    },
  );
  await assert.rejects(
    axiosClient.post('/auth/google', { idToken: 'x'.repeat(5_001) }),
    (error: unknown) => {
      const response = (error as {
        response?: { status?: number; data?: { code?: string; errors?: Array<{ field: string; code: string }> } };
      }).response;
      return response?.status === 400
        && response.data?.code === 'COMMON_VALIDATION_ERROR'
        && response.data.errors?.[0]?.code === 'MaximumLengthValidator';
    },
  );
  await assert.rejects(
    axiosClient.post('/auth/google', { idToken: 'not-a-google-jwt' }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 401 && response.data?.code === 'AUTH_INVALID_GOOGLE_TOKEN';
    },
  );
  await assert.rejects(
    axiosClient.post('/auth/google', { idToken: 'mock-google-unverified:admin@ehub.local' }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 401 && response.data?.code === 'AUTH_GOOGLE_EMAIL_NOT_VERIFIED';
    },
  );
  const newGoogleUser = await axiosClient.post('/auth/google', { idToken: 'mock-google:not-registered@ehub.local' });
  assert.deepEqual(newGoogleUser.data.user.roles, ['Student']);
  assert.equal(newGoogleUser.data.user.majorCode, null);
  const profileForm = new FormData();
  profileForm.append('fullName', 'Google Student');
  profileForm.append('major', 'BIT_SE');
  const savedProfile = await axiosClient.put('/auth/update-profile', profileForm, { headers: { 'Content-Type': undefined } });
  assert.equal(savedProfile.data.majorCode, 'BIT_SE');
  const currentGoogleUser = await axiosClient.get('/auth/me');
  assert.equal(currentGoogleUser.data.majorCode, 'BIT_SE');
  const updatedMajor = await axiosClient.put('/auth/update-major', { majorCode: 'BIT_GD' });
  assert.equal(updatedMajor.data.majorCode, 'BIT_GD');
  assert.equal(updatedMajor.data.updatedEnrollmentCount, 0);
  assert.deepEqual(updatedMajor.data.updatedClassIds, []);
  assert.equal((await axiosClient.get('/auth/me')).data.majorCode, 'BIT_GD');
  await assert.rejects(
    axiosClient.post('/auth/google', { idToken: 'mock-google:blocked.mentor@ehub.local' }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 403 && response.data?.code === 'AUTH_USER_BLOCKED';
    },
  );

  const login = await axiosClient.post('/auth/google', { idToken: 'mock-google:admin@ehub.local' });
  assert.deepEqual(login.data.user.roles, ['Admin']);
  assert.equal(login.data.user.status, 'Active');
  assert.equal(login.message, 'Google login successfully');
});

test('reset restores pristine mock fixtures after mutable auth operations', async () => {
  resetMockState();
  const fixtureCount = getMockState().users.length;
  const fixtureRoom = getMockState().classes[0].room;
  const email = 'reset-proof@ehub.local';

  const registration = await axiosClient.post('/auth/register', {
    fullName: 'Reset Proof',
    email,
    password: 'Secret123!',
    confirmPassword: 'Secret123!',
    role: 'Student',
    majorCode: 'BIT_SE',
  });
  await axiosClient.post('/auth/register/verify-otp', {
    registrationId: registration.data.registrationId,
    otp: '123456',
  });
  getMockState().classes[0].room = 'MUTATED';
  assert.ok(getMockState().users.some((user) => user.email === email));

  resetMockState();
  assert.equal(getMockState().users.length, fixtureCount);
  assert.equal(getMockState().users.some((user) => user.email === email), false);
  assert.equal(getMockState().classes[0].room, fixtureRoom);
  assert.deepEqual(getMockState().authPasswords, {});
  assert.deepEqual(getMockState().pendingRegistrations, []);
  assert.equal(getMockState().sessionUserId, null);
});

test('mock API returns ApiResponse envelopes and applies class filters', async () => {
  const defaultResponse = await axiosClient.get('/classes', { params: { page: 1, pageSize: 20 } });
  assert.equal(defaultResponse.success, true);
  assert.ok(defaultResponse.data.items.length >= 2);
  assert.ok(defaultResponse.data.items.every((item: { status: string }) => item.status !== 'Archived'));

  const archivedResponse = await axiosClient.get('/classes', { params: { status: 'Archived' } });
  assert.equal(archivedResponse.data.items.length, 1);
  assert.equal(archivedResponse.data.items[0].status, 'Archived');

  const unassignedResponse = await axiosClient.get('/classes', { params: { assignmentStatus: 'Unassigned' } });
  assert.ok(unassignedResponse.data.items.every((item: { primaryLecturerId: string | null }) => item.primaryLecturerId === null));
});

test('mock API enforces admin-only class creation', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'giang.lecturer@ehub.local', password: 'Mock123!' });

  await assert.rejects(
    axiosClient.post('/classes/bulk/preview', {
      subjectCode: 'EXE101',
      semesterId: 'mock-semester-FA2026',
      startClassIndex: 20,
      quantity: 1,
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 403 && response.data?.code === 'CLASS_ACCESS_DENIED';
    },
  );

  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const preview = await axiosClient.post('/classes/bulk/preview', {
    subjectCode: 'EXE101',
    semesterId: 'mock-semester-FA2026',
    startClassIndex: 20,
    quantity: 1,
  });
  assert.equal(preview.data.validCount, 1);
});

test('mock API keeps static spreadsheet downloads ahead of class detail routes', async () => {
  const template = await axiosClient.get('/classes/import-template', { responseType: 'blob' });
  assert.ok(template instanceof Blob);
});

test('mock class detail supports the canonical class slug used by the UI', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const targetClass = getMockState().classes.find((item) => item.slug === 'fa2026-ssg104-2');
  assert.ok(targetClass);

  const detail = await axiosClient.get(`/classes/${targetClass.slug}`);
  assert.equal(detail.data.id, targetClass.id);
  assert.equal(detail.data.slug, targetClass.slug);
});

test('mock API persists subject CRUD mutations for later queries', async () => {
  const code = 'MOCK101';
  await axiosClient.post('/subjects', { subjectCode: code, subjectName: 'Mock Contract Testing', status: 'active' });
  const response = await axiosClient.get('/subjects', { params: { search: code } });
  assert.equal(response.data.subjects.length, 1);
  assert.equal(response.data.subjects[0].subjectName, 'Mock Contract Testing');
});

test('mock roadmap API rejects blank and duplicate title or description on create and update', async () => {
  resetMockState();
  const payload = {
    title: 'New roadmap title',
    description: 'New roadmap description',
    taskType: 'COURSE_TEMPLATE',
    courseCode: 'EXE101',
    weekNumber: 1,
    priority: 'MEDIUM',
    estimatedHours: null,
    tags: [],
  };

  for (const invalid of [
    { ...payload, title: '   ' },
    { ...payload, description: '   ' },
    { ...payload, title: ' problem DISCOVERY ' },
    { ...payload, description: ' Interview target users and validate the problem. ' },
  ]) {
    await assert.rejects(
      axiosClient.post('/subjects/EXE101/roadmap', invalid),
      (error: unknown) => (error as { response?: { status?: number } }).response?.status === 400,
    );
  }

  const created = await axiosClient.post('/subjects/EXE101/roadmap', payload);
  const existing = getMockState().curricula.EXE101.roadmapItems[0];
  await assert.rejects(
    axiosClient.put(`/subjects/EXE101/roadmap/${created.data._id}`, {
      ...payload,
      title: existing.title.toUpperCase(),
    }),
    (error: unknown) => (error as { response?: { data?: { code?: string } } }).response?.data?.code === 'WEEKLY_TASK_DUPLICATED',
  );

  const updated = await axiosClient.put(`/subjects/EXE101/roadmap/${created.data._id}`, {
    ...payload,
    title: 'Updated roadmap title',
  });
  assert.equal(updated.data.title, 'Updated roadmap title');
});

test('mock API persists startup industry CRUD and status mutations', async () => {
  resetMockState();
  const created = await axiosClient.post('/startup-industries', {
    name: 'Logistics & Supply Chain',
    description: 'Solutions for logistics networks and supply chain operations.',
    status: 'active',
  });
  assert.equal(created.data.name, 'Logistics & Supply Chain');
  assert.equal(created.data.description, 'Solutions for logistics networks and supply chain operations.');

  const updated = await axiosClient.put(`/startup-industries/${created.data.id}`, {
    name: 'Logistics Operations',
    description: 'Operational solutions for modern logistics providers.',
    status: 'active',
  });
  assert.equal(updated.data.name, 'Logistics Operations');
  assert.equal(updated.data.description, 'Operational solutions for modern logistics providers.');

  await axiosClient.put(`/startup-industries/${created.data.id}/status`, { status: 'inactive' });
  const filtered = await axiosClient.get('/startup-industries', {
    params: { search: 'Logistics', status: 'inactive', sort: 'name-asc' },
  });
  assert.equal(filtered.data.industries.length, 1);
  assert.equal(filtered.data.industries[0].status, 'inactive');
});

test('mock API imports startup industries from Excel as active', async () => {
  resetMockState();
  const worksheet = XLSX.utils.aoa_to_sheet([
    ['Industry', 'Description'],
    ['Clean Energy Import', 'Renewable energy solutions.'],
    ['Community Import', 'Community-focused products and services.'],
  ]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Sheet1');
  const bytes = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const file = new File([bytes], 'Industry.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const preview = await startupIndustryApi.previewImport(file);

  assert.equal(preview.data.totalRows, 2);
  assert.equal(preview.data.validRowsCount, 2);
  assert.equal(preview.data.errorRowsCount, 0);
  assert.ok(!getMockState().startupIndustries.some((industry) => industry.name === 'Clean Energy Import'));

  const imported = await startupIndustryApi.import(file);

  assert.equal(imported.data.importedCount, 2);
  assert.ok(imported.data.industries.every((industry: { status: string }) => industry.status === 'active'));
  assert.ok(getMockState().startupIndustries.some((industry) => industry.name === 'Clean Energy Import'));
});

test('mock API enforces archived class read-only behavior', async () => {
  const list = await axiosClient.get('/classes', { params: { pageSize: 20 } });
  const active = list.data.items.find((item: { status: string }) => item.status === 'Active');
  assert.ok(active);

  await axiosClient.post(`/classes/${active.id}/archive`, { rowVersion: active.rowVersion, reason: 'Mock archive test' });
  await assert.rejects(
    axiosClient.post(`/classes/${active.id}/students`, {
      studentCode: 'MOCK999',
      fullName: 'Blocked Student',
      email: 'blocked@fpt.edu.vn',
      majorCode: 'BIT_SE',
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 409 && response.data?.code === 'CLASS_ARCHIVED';
    },
  );
});

test('mock bulk roster removal requires a class without active team links', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const state = getMockState();
  const targetClass = state.classes.find((item) => item.status === 'Active');
  assert.ok(targetClass);

  await assert.rejects(
    axiosClient.post(`/classes/${targetClass.id}/students/drop-all`),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 409 && response.data?.code === 'STUDENT_IN_ACTIVE_TEAM';
    },
  );

  state.teams.splice(0, state.teams.length, ...state.teams.filter((team) => team.classId !== targetClass.id));
  state.proposals.splice(0, state.proposals.length, ...state.proposals.filter((proposal) => proposal.classId !== targetClass.id));
  const response = await axiosClient.post(`/classes/${targetClass.id}/students/drop-all`);
  assert.ok(response.data.droppedCount > 0);
  assert.ok(state.rosters[targetClass.id].every((student) => student.enrollmentStatus !== 'Active'));

  const preview = await axiosClient.post(`/classes/${targetClass.id}/import-students/preview`, new FormData());
  assert.equal(preview.data.validRowsCount, 1);
  assert.equal(preview.data.rows[0].status, 'ReEnroll');

  const commit = await axiosClient.post(`/classes/${targetClass.id}/import-students/commit`, {
    sessionId: preview.data.sessionId,
  });
  assert.equal(commit.data.insertedCount, 0);
  assert.equal(commit.data.updatedCount, 1);
  assert.equal(commit.data.errorCount, 0);
  assert.equal(state.rosters[targetClass.id].filter((student) => student.enrollmentStatus === 'Active').length, 1);
});

test('mock API mirrors class completion, read-only state, and audit side effects', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const list = await axiosClient.get('/classes', { params: { status: 'Active', pageSize: 20 } });
  const active = list.data.items[0];
  assert.ok(active);

  const preview = await axiosClient.get(`/classes/${active.id}/completion-preview`);
  assert.equal(preview.data.rowVersion, active.rowVersion);
  assert.equal(preview.data.blockers.length, 0);
  assert.ok(preview.data.warnings.length > 0);

  const completed = await axiosClient.post(`/classes/${active.id}/complete`, {
    rowVersion: preview.data.rowVersion,
    reason: 'Finished all academic work',
  });
  assert.equal(completed.data.status, 'Completed');
  assert.notEqual(completed.data.rowVersion, active.rowVersion);

  const detail = await axiosClient.get(`/classes/${active.id}`);
  assert.equal(detail.data.status, 'Completed');
  assert.equal(detail.data.completionReason, 'Finished all academic work');
  assert.ok(detail.data.completedAtUtc);
  assert.ok(getMockState().rosters[active.id].every((student) => student.enrollmentStatus === 'Completed'));
  assert.ok(getMockState().proposals.filter((proposal) => proposal.classId === active.id)
    .every((proposal) => proposal.status === 'Cancelled'));
  assert.ok(getMockState().teams.filter((team) => team.classId === active.id)
    .every((team) => team.currentMentorAssignment?.status !== 'Active'));

  await assert.rejects(
    axiosClient.post(`/classes/${active.id}/students`, {
      studentCode: 'MOCK999', fullName: 'Read Only Student',
      email: 'readonly@fpt.edu.vn', majorCode: 'BIT_SE',
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 409 && response.data?.code === 'CLASS_COMPLETED';
    },
  );
});

test('mock student self-service separates current classes from completed history', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'se200001@fpt.edu.vn', password: 'Mock123!' });

  const current = await axiosClient.get('/classes/my-classes', { params: { scope: 'Current' } });
  assert.ok(current.data.classes.some((cls: { classStatus: string; enrollmentStatus: string }) =>
    cls.classStatus === 'Active' && cls.enrollmentStatus === 'Active'));

  const history = await axiosClient.get('/classes/my-classes', { params: { scope: 'History' } });
  assert.ok(history.data.classes.some((cls: { classStatus: string; enrollmentStatus: string }) =>
    cls.classStatus === 'Archived' && cls.enrollmentStatus === 'Completed'));
});

test('mock student class detail resolves the canonical slug before loading its roster', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'se200001@fpt.edu.vn', password: 'Mock123!' });
  const targetClass = getMockState().classes.find((cls) => cls.slug === 'fa2026-exe101-1');
  assert.ok(targetClass);

  const detail = await axiosClient.get(`/classes/my-class-detail/${targetClass.slug}`);
  assert.equal(detail.data.class.id, targetClass.id);
  assert.ok(detail.data.students.length > 0);
  assert.ok(detail.data.students.some((student: { email: string; canEditMajor: boolean }) =>
    student.email === 'se200001@fpt.edu.vn' && student.canEditMajor));
});

test('mock team management supports proposal creation, update, duplicate prevention, project detail and delete', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const state = getMockState();
  const targetClass = state.classes.find((cls) => cls.subjectCode === 'SSG104');
  assert.ok(targetClass);
  const roster = state.rosters[targetClass.id];
  assert.equal(roster.length, 4);
  const memberIds = roster.map((student) => student.studentId);

  const submitted = await axiosClient.post(`/classes/${targetClass.id}/teams/student-proposal`, {
    studentIds: memberIds,
    leaderStudentId: memberIds[0],
    groupName: 'Launch Lab',
    projectName: 'Launch Lab Project',
    isProjectNameSameAsGroup: false,
    description: 'A balanced mock startup project proposal.',
  });
  assert.equal(submitted.data.status, 'Pending');
  const createdTeam = state.teams.find((team) => team.id === submitted.data.approvedTeamId);
  assert.ok(createdTeam);
  assert.equal(createdTeam.teamName, 'Launch Lab');
  assert.equal(createdTeam.members.length, 4);
  assert.ok(roster.every((student) => student.teamId === createdTeam.id));

  const outsideSemesterMentor = state.users.find((user) => user.email === 'yen.mentor@ehub.local');
  assert.ok(outsideSemesterMentor);
  outsideSemesterMentor.status = 'APPROVED';

  const mentorCandidates = await axiosClient.get(`/classes/${targetClass.id}/mentor-candidates`);
  assert.deepEqual(
    mentorCandidates.data.map((candidate: { mentor: { userId: string } }) => candidate.mentor.userId),
    state.semesterStaffAssignments
      .filter((assignment) => assignment.semesterId === targetClass.semesterId && assignment.role === 'MENTOR' && assignment.status === 'ACTIVE')
      .map((assignment) => assignment.userId),
  );

  const mentorId = mentorCandidates.data[0].mentor.mentorProfileId;
  const mentorAssignment = await axiosClient.post(`/teams/${createdTeam.id}/mentor-assignments`, {
    mentorProfileId: mentorId,
  });
  assert.equal(mentorAssignment.data.mentor.mentorProfileId, mentorId);

  await assert.rejects(
    axiosClient.post(`/teams/${createdTeam.id}/mentor-assignments`, {
      mentorProfileId: outsideSemesterMentor.id,
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 400 && response.data?.code === 'MENTOR_NOT_AVAILABLE';
    },
  );

  state.semesterStaffAssignments.push({
    id: 'test-second-semester-mentor',
    semesterId: targetClass.semesterId,
    userId: outsideSemesterMentor.id,
    role: 'MENTOR',
    status: 'ACTIVE',
  });
  await assert.rejects(
    axiosClient.post(`/teams/${createdTeam.id}/mentor-assignments`, {
      mentorProfileId: outsideSemesterMentor.id,
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 409 && response.data?.code === 'MENTOR_ASSIGNMENT_CONFLICT';
    },
  );
  assert.equal(createdTeam.currentMentorAssignments.length, 1);
  assert.equal(createdTeam.currentMentorAssignments[0].mentor.mentorProfileId, mentorId);

  const updated = await axiosClient.put(`/teams/${createdTeam.id}/members`, {
    teamName: 'Launch Lab Updated',
    description: 'Latest team information.',
    memberIds,
    leaderStudentId: memberIds[1],
    rowVersion: createdTeam.rowVersion,
  });
  assert.equal(updated.data.teamName, 'Launch Lab Updated');
  assert.equal(updated.data.description, 'Latest team information.');
  assert.equal(updated.data.leaderId, memberIds[1]);

  await assert.rejects(
    axiosClient.post(`/classes/${targetClass.id}/teams/student-proposal`, {
      studentIds: memberIds,
      leaderStudentId: memberIds[0],
      groupName: 'Duplicate Assignment',
      projectName: 'Duplicate Project',
      isProjectNameSameAsGroup: false,
      description: 'This proposal reuses members from an active team.',
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 409 && response.data?.code === 'TEAM_MEMBERSHIP_CONFLICT';
    },
  );

  const projectTeam = state.teams.find((team) => Boolean(team.projectName));
  assert.ok(projectTeam);
  const detail = await axiosClient.get(`/teams/${projectTeam.id}`);
  assert.equal(detail.data.projectName, 'Campus Connect');
  assert.ok(detail.data.projectDescription);

  await assert.rejects(axiosClient.delete(`/teams/${createdTeam.id}`),
    (error: unknown) => (error as { response?: { status: number } }).response?.status === 403);
  const assignedLecturer = state.users.find((user) => user.role === 'LECTURER');
  assert.ok(assignedLecturer);
  targetClass.primaryLecturerId = assignedLecturer.id;
  await axiosClient.post('/auth/login', { email: assignedLecturer.email, password: 'Mock123!' });
  await axiosClient.delete(`/teams/${createdTeam.id}`);
  assert.equal(state.teams.some((team) => team.id === createdTeam.id), false);
  assert.ok(roster.every((student) => student.teamId === null));
});

test('mock student formation creates a team only when the creator finalizes accepted members', async () => {
  resetMockState();
  const state = getMockState();
  const targetClass = state.classes.find((item) => item.status === 'Draft');
  assert.ok(targetClass);
  const roster = state.rosters[targetClass.id];
  assert.equal(roster.length, 4);
  const proposingStudent = state.users.find((user) => user.id === roster[0].userId);
  assert.ok(proposingStudent);

  await axiosClient.post('/auth/login', { email: proposingStudent.email, password: 'Mock123!' });
  roster[0].majorCode = 'UNDECLARED';
  const memberIds = roster.map((student) => student.studentId);
  const response = await axiosClient.post(`/classes/${targetClass.id}/team-formations`, {
    inviteeStudentIds: memberIds.slice(1),
    leaderStudentId: memberIds[1],
    teamName: 'Student Venture Team',
  });

  assert.equal(response.data.status, 'Pending');
  assert.equal(response.data.invitations.length, 4);
  assert.equal(response.data.invitations.find((member: { isProposedLeader: boolean }) => member.isProposedLeader)?.studentId, memberIds[1]);
  assert.equal(response.data.invitations.find((member: { isCreator: boolean }) => member.isCreator)?.status, 'Accepted');
  assert.ok(response.data.invitations.filter((member: { isCreator: boolean }) => !member.isCreator)
    .every((member: { status: string; expiresAtUtc: string }) => member.status === 'Pending' && Boolean(member.expiresAtUtc)));
  assert.equal(state.teams.some((team) => team.teamName === 'Student Venture Team'), false);

  const classDetail = await axiosClient.get(`/classes/my-class-detail/${targetClass.slug}`);
  assert.ok(classDetail.data.students.every((student: { hasPendingTeamInvitation: boolean }) =>
    student.hasPendingTeamInvitation));
  assert.ok(classDetail.data.students.every((student: {
    isPendingTeamFormationMember: boolean;
    pendingTeamName: string;
  }) => student.isPendingTeamFormationMember && student.pendingTeamName === 'Student Venture Team'));
  assert.equal(classDetail.data.students[0].pendingTeamInvitationStatus, 'Accepted');
  assert.ok(classDetail.data.students.slice(1).every((student: { pendingTeamInvitationStatus: string }) =>
    student.pendingTeamInvitationStatus === 'Pending'));

  await assert.rejects(
    axiosClient.post(`/classes/${targetClass.id}/team-formations`, {
      inviteeStudentIds: memberIds.slice(1),
      leaderStudentId: memberIds[0],
      teamName: 'Second Open Formation',
    }),
    (error: unknown) => {
      const apiError = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return apiError?.status === 409 && apiError.data?.code === 'TEAM_FORMATION_RESERVATION_CONFLICT';
    },
  );

  for (const memberId of memberIds.slice(1)) {
    const member = state.users.find((user) => user.id === memberId);
    assert.ok(member);
    await axiosClient.post('/auth/login', { email: member.email, password: 'Mock123!' });
    const invitations = await axiosClient.get('/team-formations/invitations/pending');
    assert.ok(invitations.data.some((formation: { id: string }) => formation.id === response.data.id));
    await axiosClient.post(`/team-formations/${response.data.id}/accept`);
    // Accepting never creates the team, even when everyone has accepted.
    assert.equal(state.teams.some((team) => team.teamName === 'Student Venture Team'), false);
  }

  await axiosClient.post('/auth/login', { email: proposingStudent.email, password: 'Mock123!' });
  const ready = await axiosClient.get(`/team-formations/${response.data.id}`);
  assert.equal(ready.data.canFinalize, true);
  assert.equal(ready.data.acceptedCount, 4);
  assert.equal(ready.data.requiresLeaderSelection, false);
  const finalized = await axiosClient.post(`/team-formations/${response.data.id}/finalize`, { confirmPendingInvitations: false });
  assert.equal(finalized.data.status, 'Completed');

  const createdTeam = state.teams.find((team) => team.teamName === 'Student Venture Team');
  assert.ok(createdTeam);
  assert.equal(createdTeam.projectName, null);
  assert.equal(createdTeam.leaderId, memberIds[1]);
  assert.ok(roster.every((student) => student.teamId === createdTeam.id));
  assert.equal(state.formations.find((formation) => formation.id === response.data.id)?.status, 'Completed');

  await assert.rejects(
    axiosClient.post(`/team-formations/${response.data.id}/finalize`, { confirmPendingInvitations: false }),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 409,
  );
  assert.equal(state.teams.filter((team) => team.teamName === 'Student Venture Team').length, 1);
});

test('mock formation: declined and expired invitations keep it open, re-invites add history, finalize needs enough accepted members', async () => {
  resetMockState();
  const state = getMockState();
  const targetClass = state.classes.find((item) => item.status === 'Draft');
  assert.ok(targetClass);
  const roster = state.rosters[targetClass.id];
  const memberIds = roster.map((student) => student.studentId);
  const userOf = (studentId: string) => {
    const user = state.users.find((item) => item.id === studentId);
    assert.ok(user);
    return user;
  };
  const login = (studentId: string) => axiosClient.post('/auth/login', { email: userOf(studentId).email, password: 'Mock123!' });
  const statusOf = (studentId: string, formationId: string) => {
    const formation = state.formations.find((item) => item.id === formationId);
    assert.ok(formation);
    return formation.invitations.filter((item) => item.studentId === studentId).map((item) => item.status);
  };

  await login(memberIds[0]);
  const created = await axiosClient.post(`/classes/${targetClass.id}/team-formations`, {
    inviteeStudentIds: memberIds.slice(1),
    leaderStudentId: memberIds[1],
    teamName: 'Resilient Team',
  });
  const formationId = created.data.id as string;

  // Decline does not cancel the formation.
  await login(memberIds[1]);
  await axiosClient.post(`/team-formations/${formationId}/decline`);
  assert.equal(state.formations[0].status, 'Pending');
  assert.deepEqual(statusOf(memberIds[1], formationId), ['Declined']);

  // An overdue pending invitation expires without cancelling anything either.
  state.formations[0].invitations.find((item) => item.studentId === memberIds[3])!.expiresAtUtc =
    new Date(Date.now() - 1000).toISOString();
  await login(memberIds[0]);
  const afterExpiry = await axiosClient.get(`/team-formations/${formationId}`);
  assert.equal(afterExpiry.data.status, 'Pending');
  assert.deepEqual(statusOf(memberIds[3], formationId), ['Expired']);
  assert.equal(afterExpiry.data.canFinalize, false);
  assert.ok(afterExpiry.data.finalizeBlockers.length > 0);
  await assert.rejects(
    axiosClient.post(`/team-formations/${formationId}/finalize`, { confirmPendingInvitations: true }),
    (error: unknown) => (error as { response?: { data?: { code?: string } } }).response?.data?.code === 'TEAM_FORMATION_NOT_READY',
  );

  // Pending and accepted students cannot be re-invited; declined and expired can, as new records.
  await assert.rejects(
    axiosClient.post(`/team-formations/${formationId}/invitations`, { studentIds: [memberIds[2]] }),
    (error: unknown) => (error as { response?: { data?: { code?: string } } }).response?.data?.code === 'TEAM_INVITATION_CONFLICT',
  );
  await assert.rejects(
    axiosClient.post(`/team-formations/${formationId}/invitations`, { studentIds: [memberIds[0]] }),
    (error: unknown) => (error as { response?: { data?: { code?: string } } }).response?.data?.code === 'TEAM_INVITATION_CONFLICT',
  );
  await axiosClient.post(`/team-formations/${formationId}/invitations`, { studentIds: [memberIds[1], memberIds[3]] });
  assert.deepEqual(statusOf(memberIds[1], formationId), ['Declined', 'Pending']);
  assert.deepEqual(statusOf(memberIds[3], formationId), ['Expired', 'Pending']);

  // Everyone accepts again and the creator may only finalize explicitly.
  for (const studentId of memberIds.slice(1)) {
    await login(studentId);
    await axiosClient.post(`/team-formations/${formationId}/accept`);
  }
  await login(memberIds[0]);
  assert.equal(state.teams.some((team) => team.teamName === 'Resilient Team'), false);
  const finalized = await axiosClient.post(`/team-formations/${formationId}/finalize`, { confirmPendingInvitations: false });
  assert.equal(finalized.data.status, 'Completed');
  assert.equal(state.teams.find((team) => team.teamName === 'Resilient Team')?.members.length, 4);
});

test('mock formation: a leader who leaves must be replaced or re-accept, and the creator cannot leave', async () => {
  resetMockState();
  const state = getMockState();
  const targetClass = state.classes.find((item) => item.status === 'Draft');
  assert.ok(targetClass);
  const roster = state.rosters[targetClass.id];
  const memberIds = roster.map((student) => student.studentId);
  const login = (studentId: string) => axiosClient.post('/auth/login', {
    email: state.users.find((item) => item.id === studentId)!.email,
    password: 'Mock123!',
  });
  const errorCode = (error: unknown) => (error as { response?: { data?: { code?: string } } }).response?.data?.code;

  await login(memberIds[0]);
  const created = await axiosClient.post(`/classes/${targetClass.id}/team-formations`, {
    inviteeStudentIds: memberIds.slice(1),
    leaderStudentId: memberIds[1],
    teamName: 'Leader Change Team',
  });
  const formationId = created.data.id as string;
  for (const studentId of memberIds.slice(1)) {
    await login(studentId);
    await axiosClient.post(`/team-formations/${formationId}/accept`);
  }

  // The creator cannot leave, only cancel.
  await login(memberIds[0]);
  await assert.rejects(
    axiosClient.post(`/team-formations/${formationId}/leave`),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 403,
  );

  // The proposed leader leaves: the creator now has to choose a leader among the accepted members.
  await login(memberIds[1]);
  await axiosClient.post(`/team-formations/${formationId}/leave`);
  await login(memberIds[0]);
  const afterLeave = await axiosClient.get(`/team-formations/${formationId}`);
  assert.equal(afterLeave.data.acceptedCount, 3);
  assert.equal(afterLeave.data.requiresLeaderSelection, true);
  assert.equal(afterLeave.data.canFinalize, false);

  // Re-invited and accepted again, the proposed leader keeps the role and cannot be replaced.
  await axiosClient.post(`/team-formations/${formationId}/invitations`, { studentIds: [memberIds[1]] });
  assert.deepEqual(state.formations[0].invitations.filter((item) => item.studentId === memberIds[1]).map((item) => item.status),
    ['Left', 'Pending']);
  await login(memberIds[1]);
  await axiosClient.post(`/team-formations/${formationId}/accept`);
  await login(memberIds[0]);
  await assert.rejects(
    axiosClient.post(`/team-formations/${formationId}/finalize`, {
      confirmPendingInvitations: false, leaderStudentId: memberIds[0],
    }),
    (error: unknown) => errorCode(error) === 'CLASS_VALIDATION_ERROR',
  );
  const finalized = await axiosClient.post(`/team-formations/${formationId}/finalize`, { confirmPendingInvitations: false });
  assert.equal(finalized.data.status, 'Completed');
  const team = state.teams.find((item) => item.teamName === 'Leader Change Team');
  assert.equal(team?.members.length, 4);
  assert.equal(team?.leaderId, memberIds[1]);
});

test('mock class managers create active teams directly without formations or proposals', async () => {
  for (const role of ['ADMIN', 'LECTURER'] as const) {
    resetMockState();
    const state = getMockState();
    const targetClass = state.classes.find((item) => item.status === 'Draft');
    assert.ok(targetClass);
    const roster = state.rosters[targetClass.id];
    const actor = state.users.find((user) => user.role === role);
    assert.ok(actor);
    if (role === 'LECTURER') targetClass.primaryLecturerId = actor.id;

    await axiosClient.post('/auth/login', { email: actor.email, password: 'Mock123!' });
    const memberIds = roster.map((student) => student.studentId);
    const leaderId = memberIds[1];
    const proposalCount = state.proposals.length;
    const formationCount = state.formations.length;
    const response = await axiosClient.post(`/classes/${targetClass.id}/teams`, {
      teamName: `Direct Manager ${role}`,
      memberStudentIds: memberIds,
      leaderStudentId: leaderId,
    });

    assert.equal(response.data.status, 'Active');
    assert.equal(response.data.leaderId, leaderId);
    assert.equal(response.data.members.length, 4);
    assert.equal(state.proposals.length, proposalCount);
    assert.equal(state.formations.length, formationCount);
    assert.ok(roster.every((student) => student.teamId === response.data.id));
  }
});

test('mock direct class-manager team endpoint rejects student accounts', async () => {
  resetMockState();
  const state = getMockState();
  const targetClass = state.classes.find((item) => item.status === 'Draft');
  assert.ok(targetClass);
  const roster = state.rosters[targetClass.id];
  const student = state.users.find((user) => user.id === roster[0].userId);
  assert.ok(student);
  await axiosClient.post('/auth/login', { email: student.email, password: 'Mock123!' });

  await assert.rejects(
    axiosClient.post(`/classes/${targetClass.id}/teams`, {
      teamName: 'Student Bypass Attempt',
      memberStudentIds: roster.map((item) => item.studentId),
      leaderStudentId: roster[0].studentId,
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 403 && response.data?.code === 'CLASS_ACCESS_DENIED';
    },
  );
  assert.equal(state.teams.some((team) => team.teamName === 'Student Bypass Attempt'), false);
});

test('mock legacy class-manager proposal endpoint still creates its pending project proposal', async () => {
  for (const role of ['ADMIN', 'LECTURER'] as const) {
    resetMockState();
    const state = getMockState();
    const targetClass = state.classes.find((item) => item.status === 'Draft');
    assert.ok(targetClass);
    const roster = state.rosters[targetClass.id];
    const actor = state.users.find((user) => user.role === role);
    assert.ok(actor);
    if (role === 'LECTURER') targetClass.primaryLecturerId = actor.id;

    await axiosClient.post('/auth/login', { email: actor.email, password: 'Mock123!' });
    const memberIds = roster.map((student) => student.studentId);
    const leaderId = memberIds[1];
    const response = await axiosClient.post(`/classes/${targetClass.id}/teams/student-proposal`, {
      studentIds: memberIds,
      leaderStudentId: leaderId,
      groupName: `Manager Assisted ${role}`,
      projectName: `Manager Project ${role}`,
      isProjectNameSameAsGroup: false,
      description: 'A manager-entered proposal that still belongs to the selected team leader.',
    });

    assert.equal(response.data.status, 'Pending');
    assert.equal(response.data.proposedByStudentId, leaderId);
    const createdTeam = state.teams.find((team) => team.id === response.data.approvedTeamId);
    assert.ok(createdTeam);
    assert.equal(createdTeam.status, 'Active');
    assert.equal(createdTeam.currentMentorAssignment, null);
    assert.equal(createdTeam.projectName, null);
  }
});

test('mock imported draft requires leader creation, saves edits and submits exactly once', async () => {
  resetMockState();
  const state = getMockState();
  const team = state.teams.find((item) => !item.projectName);
  assert.ok(team?.leaderId);
  const leader = state.users.find((user) => user.id === team.leaderId);
  assert.ok(leader);
  team.projectName = 'Imported Project';
  team.projectDescription = 'A project description imported by the lecturer.';
  team.projectZaloGroupUrl = 'https://zalo.me/g/imported';
  team.projectActivities = [{
    id: 'imported-draft-activity', action: 'IMPORTED_FROM_CLASS_FILE', summary: 'Imported draft',
    actorUserId: leader.id, actorName: leader.name, changedFields: ['projectName'],
    occurredAtUtc: new Date().toISOString(),
  }];
  state.directions.push({
    id: 'imported-draft-direction', teamId: team.id, title: team.projectName,
    summary: team.projectDescription, status: 'Draft', startupIndustries: [],
    submittedAtUtc: null, reviewedAtUtc: null, rowVersion: 'imported-v1', reviews: [],
  });
  const members = team.members.map((member) => member.studentId);
  await axiosClient.post('/auth/login', { email: leader.email, password: 'Mock123!' });
  const before = await axiosClient.get(`/workspace/teams/${team.id}`);
  assert.equal(before.data.requiresWorkspaceCreation, true);
  assert.equal(before.data.canUseWorkspace, false);
  assert.equal(before.data.project.zaloGroupUrl, 'https://zalo.me/g/imported');
  const body = {
    teamName: 'Updated Import Team', projectName: 'Updated Import Project',
    description: 'The final project description entered by the team leader.',
    zaloGroupUrl: 'https://zalo.me/g/updated-import',
    startupIndustryIds: state.startupIndustries.filter((industry) => industry.status === 'active').slice(0, 1).map((industry) => industry.id),
  };
  await axiosClient.post(`/workspace/teams/${team.id}`, body);
  const after = await axiosClient.get(`/workspace/teams/${team.id}`);
  assert.equal(after.data.requiresWorkspaceCreation, false);
  assert.equal(after.data.canUseWorkspace, false);
  assert.equal(after.data.projectDirectionStatus, 'Submitted');
  await assert.rejects(axiosClient.get(`/workspace/checkpoints/teams/${team.id}`),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 403);
  assert.equal(after.data.team.teamName, body.teamName);
  assert.equal(after.data.project.projectName, body.projectName);
  assert.equal(after.data.project.description, body.description);
  assert.equal(after.data.project.zaloGroupUrl, body.zaloGroupUrl);
  assert.deepEqual(team.members.map((member) => member.studentId), members);
  const direction = state.directions.find((item) => item.teamId === team.id)!;
  assert.equal(direction.status, 'Submitted');
  assert.equal(direction.title, body.projectName);
  assert.equal(direction.summary, body.description);
  assert.equal(after.data.activities.filter((activity: { action: string }) => activity.action === 'WORKSPACE_CREATED').length, 1);
  await assert.rejects(axiosClient.post(`/workspace/teams/${team.id}`, body),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 409);
  direction.status = 'Approved';
  const approved = await axiosClient.get(`/workspace/teams/${team.id}`);
  assert.equal(approved.data.canUseWorkspace, true);
});

test('mock team leader creates one project workspace linked to its academic context', async () => {
  resetMockState();
  const state = getMockState();
  const team = state.teams.find((item) => !item.projectName);
  assert.ok(team?.leaderId);
  const leader = state.users.find((user) => user.id === team.leaderId);
  assert.ok(leader);
  await axiosClient.post('/auth/login', { email: leader.email, password: 'Mock123!' });

  await assert.rejects(
    axiosClient.post(`/workspace/teams/${team.id}`, {
      projectName: 'Energy Insight Workspace',
      description: 'A project that helps small offices understand their energy usage.',
      zaloGroupUrl: 'https://zalo.me/g/energy-insight',
      startupIndustryIds: [],
    }),
    (error: unknown) => (error as { response?: { status?: number; data?: { code?: string } } }).response?.data?.code === 'WORKSPACE_VALIDATION_ERROR',
  );

  const created = await axiosClient.post(`/workspace/teams/${team.id}`, {
    teamName: 'Energy Insight Team',
    projectName: 'Energy Insight Workspace',
    description: 'A project that helps small offices understand their energy usage.',
    zaloGroupUrl: 'https://zalo.me/g/energy-insight',
    startupIndustryIds: state.startupIndustries.filter((industry) => industry.status === 'active').slice(0, 2).map((industry) => industry.id),
  });
  const cls = state.classes.find((item) => item.id === team.classId);
  assert.equal(created.data.teamId, team.id);
  assert.equal(team.teamName, 'Energy Insight Team');
  assert.equal(created.data.classId, team.classId);
  assert.equal(created.data.subjectId, cls?.courseId);
  assert.equal(created.data.startupIndustries.length, 2);
  assert.equal(created.data.zaloGroupUrl, 'https://zalo.me/g/energy-insight');
  assert.equal(created.data.semesterId, cls?.semesterId);
  const createdWorkspace = await axiosClient.get(`/workspace/teams/${team.id}`);
  assert.equal(createdWorkspace.data.project.zaloGroupUrl, 'https://zalo.me/g/energy-insight');
  const submittedDirection = await axiosClient.get(`/teams/${team.id}/project-direction`);
  assert.equal(submittedDirection.data.status, 'Submitted');
  assert.equal(submittedDirection.data.title, 'Energy Insight Workspace');
  assert.equal(submittedDirection.data.summary, 'A project that helps small offices understand their energy usage.');
  assert.deepEqual(submittedDirection.data.startupIndustries, created.data.startupIndustries);

  const storedDirection = state.directions.find((direction) => direction.teamId === team.id);
  assert.ok(storedDirection);
  storedDirection.status = 'NeedsRevision';
  storedDirection.rowVersion = 'rv-industry-revision';
  const replacementIndustryId = state.startupIndustries.find((industry) => (
    industry.status === 'active' && industry.name === created.data.startupIndustries[0]
  ))?.id;
  assert.ok(replacementIndustryId);
  const revisedDirection = await axiosClient.put(`/teams/${team.id}/project-direction`, {
    title: storedDirection.title,
    summary: storedDirection.summary,
    startupIndustryIds: [replacementIndustryId],
    rowVersion: storedDirection.rowVersion,
  });
  assert.equal(revisedDirection.data.status, 'Draft');
  assert.deepEqual(revisedDirection.data.startupIndustries, [created.data.startupIndustries[0]]);
  assert.deepEqual(team.startupIndustries, [created.data.startupIndustries[0]]);
  const resubmittedDirection = await axiosClient.post(`/teams/${team.id}/project-direction/submit`, {
    rowVersion: revisedDirection.data.rowVersion,
  });
  const initialApproval = await axiosClient.post(`/teams/${team.id}/project-direction/review`, {
    decision: 'Approved',
    rowVersion: resubmittedDirection.data.rowVersion,
  });
  assert.equal(initialApproval.data.status, 'Approved');

  const profileUpdate = await axiosClient.put(`/workspace/teams/${team.id}/profile`, {
    projectName: 'Energy Insight Platform',
    description: 'The latest project profile helps small offices reduce their energy usage.',
    problem: 'Small offices cannot clearly identify the equipment driving energy waste.',
    solution: 'The platform turns usage data into practical recommendations for each office.',
    targetUsers: 'Small office owners and facility managers',
    zaloGroupUrl: 'https://zalo.me/g/greenbyte-team',
    keywords: ['energy', 'efficiency'],
  });
  assert.equal(profileUpdate.data.projectName, 'Energy Insight Workspace');
  const pendingProfileChange = await axiosClient.get(`/teams/${team.id}/project-direction`);
  assert.equal(pendingProfileChange.data.status, 'Submitted');
  assert.equal(pendingProfileChange.data.isProjectProfileChangeProposal, true);
  assert.equal(pendingProfileChange.data.currentTitle, 'Energy Insight Workspace');
  assert.equal(pendingProfileChange.data.title, 'Energy Insight Platform');
  const rejectedProfileChange = await axiosClient.post(`/teams/${team.id}/project-direction/review`, {
    decision: 'Rejected',
    comment: 'Keep the currently approved Project Profile.',
    rowVersion: pendingProfileChange.data.rowVersion,
  });
  assert.equal(rejectedProfileChange.data.status, 'Approved');
  assert.equal(rejectedProfileChange.data.isProjectProfileChangeProposal, false);
  assert.equal(rejectedProfileChange.data.title, 'Energy Insight Workspace');
  assert.equal(rejectedProfileChange.data.summary, 'A project that helps small offices understand their energy usage.');
  assert.equal(rejectedProfileChange.data.reviews[0].toStatus, 'Rejected');
  assert.equal(team.projectName, 'Energy Insight Workspace');
  assert.equal(team.projectDescription, 'A project that helps small offices understand their energy usage.');

  await axiosClient.put(`/workspace/teams/${team.id}/profile`, {
    projectName: 'Energy Insight Platform',
    description: 'The latest project profile helps small offices reduce their energy usage.',
    problem: 'Small offices cannot clearly identify the equipment driving energy waste.',
    solution: 'The platform turns usage data into practical recommendations for each office.',
    targetUsers: 'Small office owners and facility managers',
    zaloGroupUrl: 'https://zalo.me/g/greenbyte-team',
    keywords: ['energy', 'efficiency'],
  });
  const resubmittedProfileChange = await axiosClient.get(`/teams/${team.id}/project-direction`);
  const profileChangeApproval = await axiosClient.post(`/teams/${team.id}/project-direction/review`, {
    decision: 'Approved',
    rowVersion: resubmittedProfileChange.data.rowVersion,
  });
  assert.equal(profileChangeApproval.data.status, 'Approved');
  const latest = await axiosClient.get(`/workspace/teams/${team.id}`);
  assert.equal(latest.data.project.projectName, 'Energy Insight Platform');
  assert.equal(latest.data.project.targetUsers, 'Small office owners and facility managers');
  assert.equal(latest.data.project.zaloGroupUrl, 'https://zalo.me/g/greenbyte-team');
  assert.equal(latest.data.class.subjectCode, cls?.subjectCode);
  assert.equal(latest.data.class.semesterCode, cls?.semesterCode);
  assert.ok(latest.data.members.length > 0);
  assert.equal(latest.data.activities[0].action, 'PROJECT_PROFILE_CHANGE_APPROVED');
  assert.ok(latest.data.activities[0].changedFields.includes('projectName'));

  await assert.rejects(
    axiosClient.post(`/workspace/teams/${team.id}`, {
      projectName: 'Duplicate Workspace',
      description: 'This second project workspace must be rejected by the API.',
      zaloGroupUrl: 'https://zalo.me/g/duplicate-workspace',
      startupIndustryIds: [state.startupIndustries.find((industry) => industry.status === 'active')!.id],
    }),
    (error: unknown) => (error as { response?: { status?: number; data?: { code?: string } } }).response?.data?.code === 'WORKSPACE_ALREADY_EXISTS',
  );

  const outsider = state.users.find((user) =>
    user.role === 'STUDENT' && !team.members.some((member) => member.studentId === user.id));
  assert.ok(outsider);
  await axiosClient.post('/auth/login', { email: outsider.email, password: 'Mock123!' });
  await assert.rejects(
    axiosClient.get(`/workspace/teams/${team.id}`),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 403 && response.data?.code === 'WORKSPACE_ACCESS_DENIED';
    },
  );
});

test('mock student assignment keeps class, team and user detail consistent', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const state = getMockState();
  const activeClass = state.classes.find((item) => item.status === 'Active');
  const draftClass = state.classes.find((item) => item.status === 'Draft');
  const targetTeam = state.teams.find((item) => item.classId === activeClass?.id && item.members.length === 4);
  assert.ok(activeClass);
  assert.ok(draftClass);
  assert.ok(targetTeam);

  const draftOnlyStudent = state.rosters[draftClass.id].find((student) =>
    !state.rosters[activeClass.id].some((candidate) => candidate.studentId === student.studentId));
  const otherDraftOnlyStudent = state.rosters[draftClass.id].find((student) =>
    student.studentId !== draftOnlyStudent?.studentId
    && !state.rosters[activeClass.id].some((candidate) => candidate.studentId === student.studentId));
  assert.ok(draftOnlyStudent);
  assert.ok(otherDraftOnlyStudent);
  draftOnlyStudent.majorCode = 'UNDECLARED';

  await axiosClient.post(`/classes/${activeClass.id}/students/assign`, {
    studentIds: [draftOnlyStudent.studentId],
  });
  assert.ok(getMockState().rosters[activeClass.id].some((student) => student.studentId === draftOnlyStudent.studentId));
  assert.ok(getMockState().rosters[draftClass.id].some((student) => student.studentId === draftOnlyStudent.studentId));

  await assert.rejects(
    axiosClient.post(`/classes/${activeClass.id}/teams/${targetTeam.id}/students/assign`, {
      studentIds: [otherDraftOnlyStudent.studentId],
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 400 && response.data?.code === 'TEAM_MEMBER_NOT_IN_CLASS';
    },
  );

  await axiosClient.post(`/classes/${activeClass.id}/teams/${targetTeam.id}/students/assign`, {
    studentIds: [draftOnlyStudent.studentId],
  });
  const rosterDetail = await axiosClient.get(`/classes/${activeClass.id}/students`, { params: { pageSize: 100, status: 'Active' } });
  const teamDetail = await axiosClient.get(`/teams/${targetTeam.id}`);
  const userDetail = await axiosClient.get(`/users/${draftOnlyStudent.userId}`);
  const assignedRosterStudent = rosterDetail.data.items.find((student: { studentId: string }) => student.studentId === draftOnlyStudent.studentId);

  assert.equal(assignedRosterStudent.teamId, targetTeam.id);
  assert.ok(teamDetail.data.members.some((member: { studentId: string }) => member.studentId === draftOnlyStudent.studentId));
  assert.equal(userDetail.data.classId, activeClass.id);
  assert.equal(userDetail.data.teamId, targetTeam.id);
});

test('mock semester lifecycle returns typed records and backend-style blockers', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });

  const current = await axiosClient.get('/subjects/current-semester');
  assert.equal(current.data.currentSemester.status, 'Active');
  assert.ok(current.data.currentSemester.id);
  assert.ok(current.data.currentSemester.rowVersion);

  const semesters = await axiosClient.get('/subjects/semesters');
  assert.equal(semesters.data.semesters.length, 2);
  const preview = await axiosClient.get(`/subjects/semesters/${current.data.currentSemester.id}/completion-preview`);
  assert.ok(preview.data.blockers.length > 0);
  assert.ok(preview.data.activeClassCount > 0);
  assert.ok(preview.data.blockingClasses.length > 0);
  assert.ok(preview.data.blockingClasses.every((item: { classId?: string; classCode?: string; slug?: string }) =>
    item.classId && item.classCode && item.slug));

  await assert.rejects(
    axiosClient.post(`/subjects/semesters/${current.data.currentSemester.id}/complete`, {
      rowVersion: preview.data.rowVersion,
      reason: 'Close academic semester',
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 409 && response.data?.code === 'SEMESTER_COMPLETION_BLOCKED';
    },
  );
});

test('mock semester transition keeps the expired semester open for closeout', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const state = getMockState();
  const current = state.semesters.find(item => item.status === 'Active');
  assert.ok(current);
  const today = new Date();
  const todayValue = today.toISOString().slice(0, 10);
  const yesterdayValue = new Date(today.getTime() - 86_400_000).toISOString().slice(0, 10);
  current.endDate = yesterdayValue;
  const target = {
    id: '00000000-0000-4000-8000-000000009991',
    semester: current.semester === 'FA' ? 'SP' as const : 'FA' as const,
    year: current.semester === 'FA' ? current.year + 1 : current.year,
    status: 'Planned' as const,
    startDate: todayValue,
    endDate: new Date(today.getTime() + 30 * 86_400_000).toISOString().slice(0, 10),
    completedAtUtc: null,
    completionReason: null,
    rowVersion: 'rv-transition-target',
  };
  state.semesters.push(target);

  const response = await axiosClient.post('/subjects/current-semester/transition', {
    currentSemesterId: current.id,
    currentRowVersion: current.rowVersion,
    targetSemesterId: target.id,
    targetRowVersion: target.rowVersion,
    reason: 'Start the next academic semester while closing prior classes',
  });

  assert.equal(response.data.currentSemester.id, target.id);
  assert.equal(current.status, 'Closing');
  assert.equal(target.status, 'Active');
});

test('mock semester schedule supports admin planning and date correction', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });

  const planned = await axiosClient.post('/subjects/semesters', {
    semester: 'SP', year: 2027, startDate: '2027-01-05', endDate: '2027-04-25',
  });
  assert.equal(planned.data.status, 'Planned');
  assert.equal(planned.data.startDate, '2027-01-05');

  const updated = await axiosClient.put(`/subjects/semesters/${planned.data.id}/dates`, {
    startDate: '2027-01-08', endDate: '2027-04-28',
    rowVersion: planned.data.rowVersion, reason: 'Academic calendar correction',
  });
  assert.equal(updated.data.startDate, '2027-01-08');
  assert.notEqual(updated.data.rowVersion, planned.data.rowVersion);

  await assert.rejects(
    axiosClient.post('/subjects/semesters', {
      semester: 'SU', year: 2027, startDate: '2027-04-20', endDate: '2027-08-20',
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string; message?: string } } }).response;
      return response?.status === 409
        && response.data?.code === 'SEMESTER_DATE_OVERLAP'
        && response.data.message?.includes('SP 2027') === true
        && response.data.message.includes('08/01/2027 – 28/04/2027');
    },
  );

  await assert.rejects(
    axiosClient.post('/subjects/semesters', {
      semester: 'SP', year: 2027, startDate: '2027-05-01', endDate: '2027-08-20',
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string; message?: string } } }).response;
      return response?.status === 409
        && response.data?.code === 'SEMESTER_ALREADY_PLANNED'
        && response.data.message === 'SP 2027 has already been planned. You can edit its dates instead.';
    },
  );
});

test('mock semester planning rejects past years and allows Fall to end the following January', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const currentYear = new Date().getFullYear();

  await assert.rejects(
    axiosClient.post('/subjects/semesters', {
      semester: 'SP', year: currentYear - 1,
      startDate: `${currentYear - 1}-01-05`, endDate: `${currentYear - 1}-04-25`,
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 400 && response.data?.code === 'CLASS_VALIDATION_ERROR';
    },
  );

  const fallYear = currentYear + 2;
  const planned = await axiosClient.post('/subjects/semesters', {
    semester: 'FA', year: fallYear,
    startDate: `${fallYear}-09-01`, endDate: `${fallYear + 1}-01-15`,
  });

  assert.equal(planned.data.status, 'Planned');
  assert.equal(planned.data.endDate, `${fallYear + 1}-01-15`);

  await assert.rejects(
    axiosClient.post('/subjects/semesters', {
      semester: 'SP', year: currentYear + 1,
      startDate: `${currentYear + 1}-04-01`, endDate: `${currentYear + 1}-04-01`,
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string; message?: string } } }).response;
      return response?.status === 400
        && response.data?.code === 'SEMESTER_DATE_INVALID'
        && response.data.message === 'End date must be after the start date.';
    },
  );
});

test('mock manual enrollment preserves backend identity and explicit re-enroll rules', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const list = await axiosClient.get('/classes', { params: { status: 'Active', pageSize: 20 } });
  const active = list.data.items[0];

  await assert.rejects(
    axiosClient.post(`/classes/${active.id}/students`, {
      studentCode: 'NEW200099', fullName: 'Invalid Major',
      email: 'invalid-major@fpt.edu.vn', majorCode: 'UNKNOWN',
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 400 && response.data?.code === 'CLASS_VALIDATION_ERROR';
    },
  );

  const added = await axiosClient.post(`/classes/${active.id}/students`, {
    studentCode: 'SE200011',
    fullName: 'Existing Student',
    email: 'se200011@fpt.edu.vn',
    majorCode: null,
  });
  assert.equal(added.data.majorCode, 'BIT_SE');

  const undeclared = await axiosClient.post(`/classes/${active.id}/students`, {
    studentCode: 'NEW200100',
    fullName: 'Undeclared Student',
    email: 'undeclared@fpt.edu.vn',
    majorCode: null,
  });
  assert.equal(undeclared.data.majorCode, 'UNDECLARED');
  assert.equal(undeclared.data.profileMajorCode, null);

  await assert.rejects(
    axiosClient.post(`/classes/${active.id}/students`, {
      studentCode: 'SE200011',
      fullName: 'Existing Student',
      email: 'mk200012@fpt.edu.vn',
      majorCode: null,
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 409 && response.data?.code === 'STUDENT_IDENTITY_CONFLICT';
    },
  );

  added.data.enrollmentStatus = 'Dropped';
  const stored = getMockState().rosters[active.id].find((student) => student.studentId === added.data.studentId);
  assert.ok(stored);
  stored.enrollmentStatus = 'Dropped';
  await assert.rejects(
    axiosClient.post(`/classes/${active.id}/students`, {
      studentCode: 'SE200011',
      fullName: 'Existing Student',
      email: 'se200011@fpt.edu.vn',
      majorCode: null,
    }),
    (error: unknown) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } }).response;
      return response?.status === 409 && response.data?.code === 'STUDENT_RE_ENROLLMENT_REQUIRED';
    },
  );
});

test('lecturer checkpoint mock follows Admin definitions and shares class schedules with Student Workspace', async () => {
  resetMockState();
  const state = getMockState();
  const cls = state.classes.find((item) => item.status === 'Active' && item.subjectCode === 'EXE101');
  assert.ok(cls);
  const team = state.teams.find((item) => item.classId === cls.id);
  assert.ok(team);
  const direction = state.directions.find((item) => item.teamId === team.id);
  if (direction) direction.status = 'Approved';
  state.curricula[cls.subjectCode].checkpoints.push({
    number: 2,
    title: 'Admin-added checkpoint',
    shortDescription: 'Second milestone',
    requirements: [],
    rubrics: [],
  });
  state.sessionUserId = cls.primaryLecturerId;

  const listed = await axiosClient.get('/lecturer/checkpoints', {
    params: { semester: 'FA', year: 2026, classId: cls.id, checkpointNumber: 2 },
  });
  assert.deepEqual(listed.data.checkpoints.map((item: { number: number }) => item.number), [1, 2]);
  assert.deepEqual(listed.data.schedules.map((item: { checkpointNumber: number }) => item.checkpointNumber), [2]);
  const checkpointId = listed.data.schedules[0].checkpointId;
  const start = new Date(Date.now() - 60_000).toISOString();
  const end = new Date(Date.now() + 60_000).toISOString();
  const saved = await axiosClient.put(`/lecturer/checkpoints/classes/${cls.id}/definitions/${checkpointId}/schedule`, {
    startDateUtc: start,
    endDateUtc: end,
  });
  assert.equal(saved.data.status, 'Open');

  state.sessionUserId = team.leaderId;
  const workspace = await axiosClient.get(`/workspace/checkpoints/teams/${team.id}`);
  const second = workspace.data.checkpoints.find((item: { number: number }) => item.number === 2);
  assert.equal(second.scheduleStatus, 'Open');
  assert.equal(second.canUpload, true);
  assert.equal(second.startDateUtc, start);

  for (const [index, name] of ['first.pdf', 'revised.pdf'].entries()) {
    const file = new File(['%PDF-test'], name, { type: 'application/pdf' });
    const created = await checkpointApi.initiateUpload(team.id, 2, {
      fileName: file.name,
      contentType: file.type,
      size: file.size,
    });
    await checkpointApi.putToPresignedUrl(created.data, file, { onUploadProgress: () => undefined });
    const uploaded = await checkpointApi.completeUpload(team.id, 2, created.data.uploadId);
    assert.equal(uploaded.data.versionNumber, index + 1);
  }
  const submittedLink = await axiosClient.post(
    `/workspace/checkpoints/teams/${team.id}/checkpoints/2/links`,
    { name: 'Prototype', url: 'https://demo.example.com/prototype' },
  );
  assert.equal(submittedLink.data.versionNumber, 3);
  const updatedLink = await axiosClient.put(
    `/workspace/checkpoints/teams/${team.id}/checkpoints/2/links/${submittedLink.data._id}`,
    { name: 'Prototype demo', url: 'https://demo.example.com/v2' },
  );
  assert.equal(updatedLink.data.name, 'Prototype demo');
  const history = await axiosClient.get(`/workspace/checkpoints/teams/${team.id}`);
  assert.deepEqual(history.data.submissions.find((item: { checkpointNumber: number }) =>
    item.checkpointNumber === 2).files.map((file: { versionNumber: number }) => file.versionNumber), [1, 2]);
  assert.equal(history.data.submissions.find((item: { checkpointNumber: number }) =>
    item.checkpointNumber === 2).links[0].url, 'https://demo.example.com/v2');
  const firstPreviewFileId = history.data.submissions.find((item: { checkpointNumber: number }) =>
    item.checkpointNumber === 2).files[0]._id;
  const preview = await axiosClient.get(
    `/workspace/checkpoints/teams/${team.id}/checkpoints/2/files/${firstPreviewFileId}/preview`,
    { responseType: 'blob' },
  );
  assert.equal(preview.type, 'application/pdf');

  state.sessionUserId = cls.primaryLecturerId;
  const lecturerView = await axiosClient.get('/lecturer/checkpoints', {
    params: { classId: cls.id, checkpointNumber: 2 },
  });
  const lecturerSubmission = lecturerView.data.submissions.find((item: { teamId: string }) =>
    item.teamId === team.id);
  assert.equal(lecturerSubmission.submittedLinks[0].name, 'Prototype demo');
  assert.deepEqual(
    lecturerSubmission.submittedFiles.map((file: { originalName: string }) => file.originalName),
    ['first.pdf', 'revised.pdf'],
  );
  state.sessionUserId = team.leaderId;

  const evaluation = await axiosClient.get(
    `/workspace/checkpoints/teams/${team.id}/checkpoints/1/evaluation-summary`,
  );
  assert.equal(evaluation.data.checkpoint.number, 1);
  assert.ok(Array.isArray(evaluation.data.evaluations));
  assert.equal(evaluation.data.evaluations[0]?.status, 'SUBMITTED');
  assert.equal(evaluation.data.evaluations[0]?.checkpointTotal, undefined);
  assert.equal(evaluation.data.evaluations[0]?.memberScores, undefined);
  assert.equal(evaluation.data.evaluations[0]?.rubricScores[0]?.score, undefined);
  assert.ok(evaluation.data.evaluations[0]?.overallFeedback);
  const gradingBatch = await axiosClient.post('/workspace/checkpoints/evaluation-grading', {
    teamIds: [team.id, team.id],
  });
  assert.equal(gradingBatch.data.teams.length, 1);
  assert.equal(gradingBatch.data.teams[0].teamId, team.id);
  assert.equal(gradingBatch.data.teams[0].checkpoints[0].history, undefined);
  assert.equal(gradingBatch.data.teams[0].checkpoints[0].evaluations[0]?.checkpointTotal, undefined);

  state.sessionUserId = cls.primaryLecturerId;
  await axiosClient.put(`/workspace/checkpoints/evaluations/${evaluation.data.evaluations[0]._id}/publish`, {});
  state.sessionUserId = team.leaderId;
  const publishedEvaluation = await axiosClient.get(
    `/workspace/checkpoints/teams/${team.id}/checkpoints/1/evaluation-summary`,
  );
  assert.equal(publishedEvaluation.data.evaluations[0]?.status, 'PUBLISHED');
  assert.equal(publishedEvaluation.data.evaluations[0]?.checkpointTotal, undefined);
  assert.equal(publishedEvaluation.data.evaluations[0]?.memberScores.length, 1);
  assert.equal(publishedEvaluation.data.evaluations[0]?.rubricScores[0]?.score, undefined);
  assert.deepEqual(publishedEvaluation.data.history, []);
  assert.equal(publishedEvaluation.data.summary.averageScore, undefined);
  const publishedBatch = await axiosClient.post('/workspace/checkpoints/evaluation-grading', { teamIds: [team.id] });
  assert.equal(publishedBatch.data.teams[0].checkpoints[0].evaluations[0]?.checkpointTotal, undefined);
  assert.equal(publishedBatch.data.teams[0].members.length, 1);

  state.sessionUserId = cls.primaryLecturerId;
  await axiosClient.put(`/workspace/checkpoints/evaluations/${evaluation.data.evaluations[0]._id}/unpublish`, {});
  state.sessionUserId = team.leaderId;
  const hiddenEvaluation = await axiosClient.get(
    `/workspace/checkpoints/teams/${team.id}/checkpoints/1/evaluation-summary`,
  );
  assert.equal(hiddenEvaluation.data.evaluations[0]?.status, 'SUBMITTED');
  assert.equal(hiddenEvaluation.data.evaluations[0]?.checkpointTotal, undefined);
  assert.equal(hiddenEvaluation.data.evaluations[0]?.memberScores, undefined);
  assert.equal(hiddenEvaluation.data.evaluations[0]?.rubricScores[0]?.score, undefined);

  state.sessionUserId = cls.primaryLecturerId;
  const bulkPublished = await axiosClient.put('/workspace/checkpoints/evaluations/publication/bulk', {
    action: 'PUBLISH',
    evaluationIds: [evaluation.data.evaluations[0]._id, evaluation.data.evaluations[0]._id],
  });
  assert.equal(bulkPublished.data.requestedCount, 1);
  assert.equal(bulkPublished.data.changedCount, 1);
  const bulkPublishRetry = await axiosClient.put('/workspace/checkpoints/evaluations/publication/bulk', {
    action: 'PUBLISH',
    evaluationIds: [evaluation.data.evaluations[0]._id],
  });
  assert.equal(bulkPublishRetry.data.changedCount, 0);
  assert.equal(bulkPublishRetry.data.unchangedCount, 1);
  await axiosClient.put('/workspace/checkpoints/evaluations/publication/bulk', {
    action: 'UNPUBLISH',
    evaluationIds: [evaluation.data.evaluations[0]._id],
  });
  state.sessionUserId = team.leaderId;

  state.checkpointSchedules[`${cls.id}:${checkpointId}`].endDateUtc = new Date(Date.now() - 1_000).toISOString();
  await assert.rejects(
    axiosClient.delete(`/workspace/checkpoints/teams/${team.id}/checkpoints/2/links/${submittedLink.data._id}`),
    (error: unknown) => (error as { response?: { data?: { code?: string } } }).response?.data?.code === 'WORKSPACE_CHECKPOINT_NOT_OPEN',
  );
  const firstFileId = history.data.submissions.find((item: { checkpointNumber: number }) =>
    item.checkpointNumber === 2).files[0]._id;
  await assert.rejects(
    axiosClient.delete(`/workspace/checkpoints/teams/${team.id}/checkpoints/2/files/${firstFileId}`),
    (error: unknown) => (error as { response?: { data?: { code?: string } } }).response?.data?.code === 'WORKSPACE_CHECKPOINT_NOT_OPEN',
  );
});

test('bulk checkpoint scheduling checks the visible class scope and updates all matching classes', async () => {
  resetMockState();
  const state = getMockState();
  const first = state.classes.find((item) => item.status === 'Active' && item.subjectCode === 'EXE101');
  assert.ok(first);
  const second = { ...first, id: '00000000-0000-4000-8000-000000009999', classCode: 'EXE101-FA26-02', classIndex: 2 };
  state.classes.push(second);
  state.sessionUserId = first.primaryLecturerId;
  const listed = await axiosClient.get('/lecturer/checkpoints', { params: { semester: 'FA', year: 2026 } });
  const checkpointNumber = listed.data.schedules[0].checkpointNumber;
  const startDateUtc = new Date(Date.now() - 60_000).toISOString();
  const endDateUtc = new Date(Date.now() + 60_000).toISOString();
  const payload = {
    checkpointNumber, semester: 'FA', year: 2026, startDateUtc, endDateUtc,
    expectedClassIds: [first.id, second.id],
  };

  await assert.rejects(
    axiosClient.put('/lecturer/checkpoints/schedules/bulk', {
      ...payload, expectedClassIds: [...payload.expectedClassIds, '00000000-0000-4000-8000-000000008888'],
    }),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 403,
  );
  assert.equal(Object.keys(state.checkpointSchedules).length, 0);

  const applied = await axiosClient.put('/lecturer/checkpoints/schedules/bulk', payload);
  assert.equal(applied.data.appliedClassCount, 2);
  assert.equal(applied.data.schedules.length, 2);
  assert.deepEqual(new Set(applied.data.schedules.map((item: { startDateUtc: string }) => item.startDateUtc)), new Set([startDateUtc]));
  assert.equal(Object.keys(state.checkpointSchedules).length, 2);
});

test('course assessments expose configured weights and enforce lecturer grading access', async () => {
  resetMockState();
  const state = getMockState();
  for (const direction of state.directions) direction.status = 'Approved';
  const team = state.teams[0];
  const assessment = state.curricula.EXE101.otherAssessments[0];

  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const initial = await axiosClient.get(`/workspace/checkpoints/teams/${team.id}/course-assessments`);
  assert.equal(initial.data.assessments[0].name, 'Constructivism Presentations');
  assert.equal(initial.data.assessments[0].weight, 15);
  assert.equal(initial.data.assessments[0].score, undefined);
  await assert.rejects(
    axiosClient.put(`/workspace/checkpoints/teams/${team.id}/course-assessments/${assessment._id}`, { score: 9 }),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 403,
  );

  await axiosClient.post('/auth/login', { email: 'giang.lecturer@ehub.local', password: 'Mock123!' });
  await assert.rejects(
    axiosClient.put(`/workspace/checkpoints/teams/${team.id}/course-assessments/${assessment._id}`, { score: 11 }),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 400,
  );
  const saved = await axiosClient.put(
    `/workspace/checkpoints/teams/${team.id}/course-assessments/${assessment._id}`,
    {
      score: 9,
      memberScores: team.members.map((member, index) => ({
        studentId: member.studentId,
        score: index === 0 ? 7.5 : 9,
      })),
    },
  );
  assert.equal(saved.data.score, 9);
  assert.equal(saved.data.memberScores.length, team.members.length);
  assert.equal(saved.data.memberScores[0].score, 7.5);
  assert.equal(saved.data.memberScores[0].isOverridden, true);
  const refreshed = await axiosClient.get(`/workspace/checkpoints/teams/${team.id}/course-assessments`);
  assert.equal(refreshed.data.assessments[0].score, 9);
  assert.equal(refreshed.data.assessments[0].memberScores[0].score, 7.5);
  assert.equal(refreshed.data.assessments[0].status, 'SUBMITTED');

  state.sessionUserId = team.leaderId;
  const studentBeforePublish = await axiosClient.get(`/workspace/checkpoints/teams/${team.id}/course-assessments`);
  assert.equal(studentBeforePublish.data.assessments[0].score, undefined);
  assert.equal(studentBeforePublish.data.assessments[0].memberScores, undefined);

  state.sessionUserId = state.classes.find(item => item.id === team.classId)?.primaryLecturerId || null;
  await axiosClient.put(`/workspace/checkpoints/evaluations/${refreshed.data.assessments[0].evaluationId}/publish`, {});
  state.sessionUserId = team.leaderId;
  const studentAfterPublish = await axiosClient.get(`/workspace/checkpoints/teams/${team.id}/course-assessments`);
  assert.equal(studentAfterPublish.data.assessments[0].score, undefined);
  assert.equal(studentAfterPublish.data.assessments[0].memberScores.length, 1);
  assert.equal(studentAfterPublish.data.assessments[0].memberScores[0].score, 7.5);
  assert.equal(studentAfterPublish.data.assessments[0].status, 'PUBLISHED');

  state.sessionUserId = state.classes.find(item => item.id === team.classId)?.primaryLecturerId || null;
  await axiosClient.put(`/workspace/checkpoints/evaluations/${refreshed.data.assessments[0].evaluationId}/unpublish`, {});
  state.sessionUserId = team.leaderId;
  const studentAfterHide = await axiosClient.get(`/workspace/checkpoints/teams/${team.id}/course-assessments`);
  assert.equal(studentAfterHide.data.assessments[0].score, undefined);
  assert.equal(studentAfterHide.data.assessments[0].memberScores, undefined);
  assert.equal(studentAfterHide.data.assessments[0].status, 'SUBMITTED');
});

test('team rankings are staff-only and return ranks without raw scores', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'se200001@fpt.edu.vn', password: 'Mock123!' });
  await assert.rejects(
    axiosClient.get('/rankings'),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 403,
  );

  await axiosClient.post('/auth/login', { email: 'giang.lecturer@ehub.local', password: 'Mock123!' });
  const rankingState = getMockState();
  const rankingClass = rankingState.classes.find(cls => cls.primaryLecturerId === rankingState.sessionUserId)!;
  const rankingTeam = rankingState.teams.find(team => team.classId === rankingClass.id && team.status === 'Active')!;
  const rankingAssessment = rankingState.curricula[rankingClass.subjectCode].otherAssessments[0];
  rankingState.courseAssessmentScores[`${rankingTeam.id}:${rankingAssessment._id}`] = 10;
  const response = await axiosClient.get('/rankings');
  assert.equal(response.data.selectedSemester.semester, 'FA');
  assert.ok(response.data.items.length > 0);
  assert.equal(response.data.items[0].checkpoints[0].score, undefined);
  assert.equal(typeof response.data.items[0].projectDescription, 'string');
  assert.equal(typeof response.data.items[0].semesterGroupName, 'string');
  assert.equal('memberScores' in response.data.items[0], false);
  const rankedTeam = response.data.items.find((item: { teamId: string }) => item.teamId === rankingTeam.id);
  assert.equal(rankedTeam.assessments[0].score, undefined);
  assert.equal(rankedTeam.courseTotal, undefined);
  assert.equal(rankedTeam.rank, null);
  assert.equal(rankedTeam.totalComponentCount, rankedTeam.checkpoints.length);
  assert.equal(response.data.items.every((item: { classId: string }) =>
    getMockState().classes.find(cls => cls.id === item.classId)?.primaryLecturerId === getMockState().sessionUserId), true);
  const evaluationId = `00000000-0000-4000-8000-${String(140000 + Number(rankingTeam.id.slice(-3)) * 10 + 1).padStart(12, '0')}`;
  rankingState.evaluationPublicationStatuses[evaluationId] = 'PUBLISHED';
  const published = await axiosClient.get('/rankings', { params: { classId: rankingClass.id, checkpointNumber: 1 } });
  assert.equal(published.data.items.find((item: { teamId: string }) => item.teamId === rankingTeam.id).rank, 1);
  assert.equal(JSON.stringify(published).includes('"score":'), false);
  rankingState.evaluationPublicationStatuses[evaluationId] = 'SUBMITTED';
  const hidden = await axiosClient.get('/rankings', { params: { classId: rankingClass.id, checkpointNumber: 1 } });
  assert.equal(hidden.data.items.find((item: { teamId: string }) => item.teamId === rankingTeam.id).rank, null);
});

test('student information mock hides peer PII and previous scores recheck the current class scope', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'se200001@fpt.edu.vn', password: 'Mock123!' });
  const state = getMockState();
  const team = state.teams.find(item => item.members.some(member => member.studentId === state.sessionUserId))!;
  const detail = await axiosClient.get(`/classes/my-class-detail/${team.classId}`);
  const own = detail.data.students.find((item: { userId?: string }) => item.userId === state.sessionUserId);
  assert.ok(own);
  for (const peer of detail.data.students.filter((item: { studentId: string }) => item.studentId !== own.studentId)) {
    assert.equal(peer.email, undefined);
    assert.equal(peer.userId, undefined);
    assert.equal(peer.profileMajorCode, null);
  }
  const ownTeam = await axiosClient.get(`/teams/${team.id}`);
  assert.ok(ownTeam.data.members.every((member: { email?: string }) => member.email === undefined));
  const previousUrl = `/workspace/checkpoints/classes/${team.classId}/students/${own.studentId}/previous-scores`;
  await assert.rejects(axiosClient.get(previousUrl),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 403);
  const cls = state.classes.find(item => item.id === team.classId)!;
  state.sessionUserId = cls.primaryLecturerId;
  const previous = await axiosClient.get(previousUrl);
  assert.ok(Array.isArray(previous.data.components));
  assert.equal('teamId' in previous.data, false);
  const directory = await axiosClient.get('/users', { params: { role: 'STUDENT', limit: 100 } });
  assert.ok(directory.data.users.every((user: { _id: string }) => state.classes.some(item =>
    item.primaryLecturerId === cls.primaryLecturerId && state.rosters[item.id]?.some(student =>
      student.userId === user._id && student.enrollmentStatus !== 'Dropped'))));
  const enrollment = state.rosters[cls.id].find(item => item.studentId === own.studentId)!;
  enrollment.enrollmentStatus = 'Dropped';
  await assert.rejects(axiosClient.get(previousUrl),
    (error: unknown) => (error as { response?: { status?: number } }).response?.status === 403);
  resetMockState();
});

test('mock mentor profile saves new values, bumps the version and rejects stale or invalid edits', async () => {
  resetMockState();
  await axiosClient.post('/auth/login', { email: 'admin@ehub.local', password: 'Mock123!' });
  const unwrap = (response) => response.data?.data ?? response.data;
  const users = await axiosClient.get('/users', { params: { role: 'MENTOR', limit: 50 } });
  const mentor = unwrap(users).users.find((user) => user.mentorProfileId);
  assert.ok(mentor, 'mentors expose the id of their profile page');

  const first = unwrap(await axiosClient.get(`/admin/mentor-profiles/${mentor.mentorProfileId}`));
  assert.equal(first.fullName, mentor.name);
  const edit = (changes) => ({
    rowVersion: first.rowVersion, status: first.status, expertise: first.expertise, bio: first.bio, availabilityNote: first.availabilityNote,
    ...changes,
  });

  const saved = unwrap(await axiosClient.put(`/admin/mentor-profiles/${mentor.mentorProfileId}`, edit({ expertise: ['  Product  design ', 'AI'], bio: 'New background', status: 'Unavailable' })));
  assert.deepEqual(saved.expertise, ['Product design', 'AI']);
  assert.equal(saved.status, 'Unavailable');
  assert.notEqual(saved.rowVersion, first.rowVersion);

  await assert.rejects(axiosClient.put(`/admin/mentor-profiles/${mentor.mentorProfileId}`, edit({ bio: 'Stale' })), (error) => error.response.status === 409);
  const fresh = { ...edit({}), rowVersion: saved.rowVersion };
  await assert.rejects(axiosClient.put(`/admin/mentor-profiles/${mentor.mentorProfileId}`, { ...fresh, expertise: ['Sales', 'sales'] }), (error) => error.response.status === 400);
  await assert.rejects(axiosClient.put(`/admin/mentor-profiles/${mentor.mentorProfileId}`, { ...fresh, status: 'Retired' }), (error) => error.response.status === 400);
  await assert.rejects(axiosClient.get('/admin/mentor-profiles/does-not-exist'), (error) => error.response.status === 404);
});
