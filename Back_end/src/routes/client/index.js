import { Router } from 'express';
import authRoutes from './auth.routes.js';
import tripRoutes from './trip.routes.js';
import savedTripsRoutes from './savedTrips.routes.js';
import suggestedLocationsRoutes from './suggestLocation.route.js';
import couponRoutes from './coupon.routes.js';
import { authenticate } from '../../middlewares/auth.middleware.js';

const router = Router();

router.use(authRoutes);
router.use(authenticate, tripRoutes);
router.use(authenticate, savedTripsRoutes);
router.use(authenticate, suggestedLocationsRoutes);
router.use(authenticate, couponRoutes);

export default router;
