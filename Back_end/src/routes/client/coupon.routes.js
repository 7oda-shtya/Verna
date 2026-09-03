import { Router } from 'express';
import { getAvailableCoupons } from '../../controllers/client/coupon.controller.js';

const router = Router();

router.get('/coupons/available', getAvailableCoupons);

export default router;
