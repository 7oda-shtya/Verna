import { Router } from 'express';
import reportsRoutes from './reports.routes.js';
import driverRoutes from './driver.routes.js';
import suggestedLocationsRoutes from './suggestedLocations.routes.js';
import walletRoutes from './wallet.routes.js';
import couponRoutes from './coupon.routes.js';
import settingsRoutes from './settings.routes.js';

const router = Router();
router.use('/drivers', driverRoutes);
router.use('/reports', reportsRoutes);
router.use('/suggested-locations', suggestedLocationsRoutes);
router.use('/wallet', walletRoutes);
router.use('/coupons', couponRoutes);
router.use('/settings', settingsRoutes);

export default router;
