import client from './client';

export const getChatsRequest = () => client.get('/chats');
export const getUnreadChatCountRequest = () => client.get('/chats/unread-count');
export const getTripMessagesRequest = tripId => client.get(`/trips/${tripId}/messages`);
export const getTripSummaryRequest = tripId => client.get(`/shared/trips/${tripId}/summary`);
export const markTripMessagesAsReadRequest = tripId => client.post(`/trips/${tripId}/messages/read`);
