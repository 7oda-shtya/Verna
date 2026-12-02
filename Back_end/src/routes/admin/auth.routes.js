import { Router } from 'express';
import { loginAdmin } from '../../controllers/admin/auth.controller.js';
import { adminLoginLimiter } from '../../middlewares/rateLimit.middleware.js';

const router = Router();

router.post('/login', adminLoginLimiter, loginAdmin);

export default router;
