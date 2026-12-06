import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import publicProfileRoutes from './getPublicProfile.routes.js';
import leaderboardRoutes from './leaderboard.routes.js';
import feedbackRoutes from './feedback.routes.js';
import notificationRoutes from './notification.routes.js';
import tripRoutes from './trip.routes.js';

const router = Router();

router.use(authenticate, publicProfileRoutes);
router.use(authenticate, leaderboardRoutes);
router.use(authenticate, feedbackRoutes);
router.use(authenticate, notificationRoutes);
router.use(authenticate, tripRoutes);

export default router;