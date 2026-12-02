import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { registerDeviceToken, removeDeviceToken } from '../../controllers/shared/device.controller.js';

const router = Router();

router.post('/devices/push-token', authenticate, registerDeviceToken);
router.delete('/devices/push-token', authenticate, removeDeviceToken);

export default router;
