import axiosClient from './axiosClient';
import type { MentorProfile, MentorProfileDraft, SaveAdminMentorProfile, MentorRecommendation, MentoringActionItem, MentoringFeedback, MentoringSession, MentoringSessionPage, MentoringSessionQuery, SaveMentoringSession, MentorCvMatchResponse } from '../types/mentoring';

interface Envelope<T> { data: T }
const data = <T>(value: Envelope<T>): T => value.data;

export const mentorSupportApi = {
  getProfile: async (signal?: AbortSignal): Promise<MentorProfile> => data(await axiosClient.get('/mentoring/profile', { signal })),
  updateProfile: async (profile: MentorProfileDraft): Promise<MentorProfile> =>
    data(await axiosClient.put('/mentoring/profile', profile)),
  createManagedProfile: async (profile: SaveAdminMentorProfile, signal?: AbortSignal): Promise<MentorProfile> =>
    data(await axiosClient.post('/mentoring/profiles', profile, { signal })),
  updateManagedProfile: async (id: string, profile: SaveAdminMentorProfile, signal?: AbortSignal): Promise<MentorProfile> =>
    data(await axiosClient.put(`/mentoring/profiles/${id}`, profile, { signal })),
  uploadDocument: async (kind: 'cv' | 'portfolio', file: File, signal?: AbortSignal): Promise<MentorProfile> => {
    const form = new FormData();
    form.append('file', file);
    return data(await axiosClient.post(`/mentoring/profile/documents/${kind}`, form, {
      headers: { 'Content-Type': 'multipart/form-data' }, timeout: 90_000, signal,
    }));
  },
  uploadManagedCv: async (mentorId: string, file: File, replaceExisting = false, signal?: AbortSignal): Promise<MentorProfile> => {
    const form = new FormData();
    form.append('file', file);
    form.append('replaceExisting', String(replaceExisting));
    return data(await axiosClient.post(`/mentoring/profiles/${mentorId}/documents/cv`, form, {
      headers: { 'Content-Type': 'multipart/form-data' }, timeout: 90_000, signal,
    }));
  },
  matchCvMentor: async (file: File, signal?: AbortSignal): Promise<MentorCvMatchResponse> => {
    const form = new FormData();
    form.append('file', file);
    return data(await axiosClient.post('/mentoring/profiles/cv-match', form, {
      headers: { 'Content-Type': 'multipart/form-data' }, timeout: 90_000, signal,
    }));
  },
  getDocument: async (mentorId: string, kind: 'cv' | 'portfolio'): Promise<Blob> =>
    axiosClient.get(`/mentoring/profiles/${mentorId}/documents/${kind}`, { responseType: 'blob' }),
  previewMyCv: async (): Promise<Blob> => axiosClient.get('/mentoring/profile/cv/preview', { responseType: 'blob' }),
  getDirectory: async (signal?: AbortSignal): Promise<MentorProfile[]> => data(await axiosClient.get('/mentoring/directory', { signal })),
  getRecommendations: async (teamId: string, signal?: AbortSignal): Promise<MentorRecommendation[]> =>
    data(await axiosClient.get(`/mentoring/teams/${teamId}/recommendations`, { timeout: 200_000, signal })),
  getSessions: async (query: MentoringSessionQuery = {}, signal?: AbortSignal): Promise<MentoringSessionPage> =>
    data(await axiosClient.get('/mentoring/sessions', { params: { ...query, teamId: query.teamId || undefined }, signal })),
  createSession: async (session: SaveMentoringSession): Promise<MentoringSession> =>
    data(await axiosClient.post('/mentoring/sessions', session)),
  updateSession: async (id: string, session: SaveMentoringSession): Promise<MentoringSession> =>
    data(await axiosClient.put(`/mentoring/sessions/${id}`, session)),
  completeSession: async (id: string, notes: string): Promise<MentoringSession> =>
    data(await axiosClient.post(`/mentoring/sessions/${id}/complete`, { notes })),
  cancelSession: async (id: string): Promise<MentoringSession> =>
    data(await axiosClient.post(`/mentoring/sessions/${id}/cancel`)),
  addActionItem: async (id: string, content: string): Promise<MentoringActionItem> =>
    data(await axiosClient.post(`/mentoring/sessions/${id}/action-items`, { content })),
  saveFeedback: async (id: string, rating: number, comment: string): Promise<MentoringFeedback> =>
    data(await axiosClient.put(`/mentoring/sessions/${id}/feedback`, { rating, comment })),
  getFeedback: async (id: string): Promise<MentoringFeedback[]> =>
    data(await axiosClient.get(`/mentoring/sessions/${id}/feedback`)),
};
