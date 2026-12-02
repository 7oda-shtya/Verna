import { Router } from 'express';
import { requestOtp, resetPassword, verifyOtp } from '../../controllers/shared/otp.controller.js';
import { otpRequestLimiter, otpSensitiveLimiter } from '../../middlewares/rateLimit.middleware.js';

const router = Router();
router.post('/auth/otp/request', otpRequestLimiter, requestOtp);
router.post('/auth/otp/verify', otpSensitiveLimiter, verifyOtp);
router.post('/auth/password/reset', otpSensitiveLimiter, resetPassword);
export default router;
