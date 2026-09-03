import { Router } from 'express';
import { createSpecialCoupon, getAllSpecialCoupons } from '../../controllers/admin/coupon.controller.js';

const router = Router();

router.post('/', createSpecialCoupon);
router.get('/', getAllSpecialCoupons);

export default router;
