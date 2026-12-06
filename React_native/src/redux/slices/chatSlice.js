import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import {
  getChatsRequest,
  getTripMessagesRequest,
  getTripSummaryRequest,
  getUnreadChatCountRequest,
  markTripMessagesAsReadRequest,
} from '../../api/chat.api';

export const fetchChats = createAsyncThunk('chat/fetchChats', async (_, { rejectWithValue }) => {
  try {
    const response = await getChatsRequest();
    return response.data?.data?.chats || [];
  } catch (error) {
    return rejectWithValue(error.response?.data?.message || error.message);
  }
});

export const fetchUnreadChatCount = createAsyncThunk('chat/fetchUnreadChatCount', async (_, { rejectWithValue }) => {
  try {
    const response = await getUnreadChatCountRequest();
    return response.data?.data?.count ?? response.data?.data?.unreadCount ?? 0;
  } catch (error) {
    return rejectWithValue(error.response?.data?.message || error.message);
  }
});

export const fetchTripMessages = createAsyncThunk('chat/fetchTripMessages', async (tripId, { rejectWithValue }) => {
  try {
    const [messagesResponse, summaryResponse] = await Promise.all([
      getTripMessagesRequest(tripId),
      getTripSummaryRequest(tripId),
    ]);
    const messagesData = messagesResponse.data?.data || {};
    const summaryData = summaryResponse.data?.data || {};
    return {
      tripId,
      messages: messagesData.messages || [],
      otherParty: messagesData.otherParty || summaryData.otherParty || null,
      canSend: messagesData.canSend === true,
      tripStatus: summaryData.trip?.status || 'COMPLETED',
      myRating: summaryData.myRating ?? null,
      myReport: summaryData.myReport ?? null,
    };
  } catch (error) {
    return rejectWithValue(error.response?.data?.message || error.message);
  }
});

export const markTripMessagesRead = createAsyncThunk('chat/markTripMessagesRead', async (tripId, { rejectWithValue }) => {
  try {
    await markTripMessagesAsReadRequest(tripId);
    return tripId;
  } catch (error) {
    return rejectWithValue(error.response?.data?.message || error.message);
  }
});

const initialState = {
  chats: [],
  unreadCount: 0,
  messagesByTripId: {},
  tripStatuses: {},
  otherParties: {},
  canSendByTrip: {},
  feedbackByTrip: {},
  loadingChats: false,
  loadingMessages: false,
  error: null,
};

const chatSlice = createSlice({
  name: 'chat',
  initialState,
  reducers: {
    receiveChatMessage(state, action) {
      const { message, userId } = action.payload;
      if (!message?.tripId || !message?.id) return;
      const messages = state.messagesByTripId[message.tripId] || (state.messagesByTripId[message.tripId] = []);
      if (messages.some(item => item.id === message.id)) return;
      messages.push(message);
      const chat = state.chats.find(item => item.tripId === message.tripId);
      if (chat) chat.lastMessage = message;
      if (message.senderId !== userId) {
        state.unreadCount += 1;
        if (chat) chat.unreadCount = (chat.unreadCount || 0) + 1;
      }
    },
    replaceTripMessages(state, action) {
      const { tripId, messages } = action.payload;
      state.messagesByTripId[tripId] = messages;
    },
    setTripStatus(state, action) {
      const { tripId, status } = action.payload;
      state.tripStatuses[tripId] = status;
    },
    setUnreadCount(state, action) {
      state.unreadCount = Math.max(0, Number(action.payload) || 0);
    },
    clearChatError(state) {
      state.error = null;
    },
  },
  extraReducers: builder => {
    builder
      .addCase(fetchChats.pending, state => { state.loadingChats = true; state.error = null; })
      .addCase(fetchChats.fulfilled, (state, action) => {
        state.loadingChats = false;
        state.chats = action.payload;
        state.unreadCount = action.payload.reduce((total, chat) => total + (chat.unreadCount || 0), 0);
      })
      .addCase(fetchChats.rejected, (state, action) => { state.loadingChats = false; state.error = action.payload; })
      .addCase(fetchUnreadChatCount.fulfilled, (state, action) => { state.unreadCount = action.payload; })
      .addCase(fetchTripMessages.pending, state => { state.loadingMessages = true; state.error = null; })
      .addCase(fetchTripMessages.fulfilled, (state, action) => {
        state.loadingMessages = false;
        const existing = state.messagesByTripId[action.payload.tripId] || [];
        state.messagesByTripId[action.payload.tripId] = [
          ...action.payload.messages,
          ...existing.filter(message => !action.payload.messages.some(item => item.id === message.id)),
        ].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        state.tripStatuses[action.payload.tripId] = action.payload.tripStatus;
        state.otherParties[action.payload.tripId] = action.payload.otherParty;
        state.canSendByTrip[action.payload.tripId] = action.payload.canSend;
        state.feedbackByTrip[action.payload.tripId] = {
          myRating: action.payload.myRating,
          myReport: action.payload.myReport,
        };
      })
      .addCase(fetchTripMessages.rejected, (state, action) => { state.loadingMessages = false; state.error = action.payload; })
      .addCase(markTripMessagesRead.fulfilled, (state, action) => {
        const chat = state.chats.find(item => item.tripId === action.payload);
        if (chat) {
          state.unreadCount = Math.max(0, state.unreadCount - (chat.unreadCount || 0));
          chat.unreadCount = 0;
        }
      });
  },
});

export const { receiveChatMessage, replaceTripMessages, setTripStatus, setUnreadCount, clearChatError } = chatSlice.actions;
export default chatSlice.reducer;
