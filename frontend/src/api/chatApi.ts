import axiosClient from './axiosClient';
import type { ApiResponse } from '../types/auth';
import type {
  ChatAttachment,
  ChatGroup,
  ChatMessage,
  EditChatMessageInput,
  SendChatMessageInput,
  ChatMembers,
  ChatMessagePage,
  ChatMessagesQuery,
  ChatNickname,
  ChatReadState,
} from '../types/chat';

export const chatApi = {
  getChannels: (): Promise<ApiResponse<ChatGroup[]>> => axiosClient.get('/chat/groups'),

  getMessages: (
    chatGroupId: string,
    query: ChatMessagesQuery = {},
  ): Promise<ApiResponse<ChatMessagePage>> =>
    axiosClient.get(`/chat/groups/${chatGroupId}/messages`, { params: query }),

  getMembers: (chatGroupId: string): Promise<ApiResponse<ChatMembers>> =>
    axiosClient.get(`/chat/groups/${chatGroupId}/members`),

  updateNickname: (
    chatGroupId: string,
    nickname: string | null,
  ): Promise<ApiResponse<ChatNickname>> =>
    axiosClient.patch(`/chat/groups/${chatGroupId}/nickname`, { nickname }),

  /** Moves the caller's read pointer; pass the createdAt of the newest message displayed. */
  markRead: (chatGroupId: string, readUpTo?: string): Promise<ApiResponse<ChatReadState>> =>
    axiosClient.post(`/chat/groups/${chatGroupId}/read`, { readUpTo: readUpTo ?? null }),

  sendMessage: (chatGroupId: string, input: SendChatMessageInput): Promise<ApiResponse<ChatMessage>> =>
    axiosClient.post(`/chat/groups/${chatGroupId}/messages`, input),

  editMessage: (
    chatGroupId: string,
    messageId: string,
    input: EditChatMessageInput,
  ): Promise<ApiResponse<ChatMessage>> =>
    axiosClient.patch(`/chat/groups/${chatGroupId}/messages/${messageId}`, input),

  revokeMessage: (chatGroupId: string, messageId: string): Promise<ApiResponse<ChatMessage>> =>
    axiosClient.post(`/chat/groups/${chatGroupId}/messages/${messageId}/revoke`),

  /** Toggles the caller's reaction: adds it when absent, removes it when present. */
  reactToMessage: (
    chatGroupId: string,
    messageId: string,
    emoji: string,
  ): Promise<ApiResponse<ChatMessage>> =>
    axiosClient.post(`/chat/groups/${chatGroupId}/messages/${messageId}/reactions`, { emoji }),

  uploadAttachment: (chatGroupId: string, file: File): Promise<ApiResponse<ChatAttachment>> => {
    const form = new FormData();
    form.append('file', file);
    return axiosClient.post(`/chat/groups/${chatGroupId}/attachments`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
};
