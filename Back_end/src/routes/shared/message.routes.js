import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import {
  getChats,
  getTripMessages,
  getUnreadChatCount,
  markTripMessagesAsRead,
} from '../../controllers/shared/message.controller.js';

const router = Router();
router.get('/chats', authenticate, getChats);
router.get('/chats/unread-count', authenticate, getUnreadChatCount);
router.get('/trips/:tripId/messages', authenticate, getTripMessages);
router.post('/trips/:tripId/messages/read', authenticate, markTripMessagesAsRead);
export default router;
