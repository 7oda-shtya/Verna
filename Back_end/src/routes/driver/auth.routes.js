import { Router } from 'express';
import { register, login, me, updateKyc, updateDriverProfile, toggleDriverStatus } from '../../controllers/driver/auth.controller.js';
// changePassword/deleteAccount are fully generic (operate on req.user.id, no role-specific
// logic) so they're reused directly from the client controller rather than duplicated —
// the driver app previously had no routes for these at all.
import { changePassword, deleteAccount } from '../../controllers/client/auth.controller.js';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/role.middleware.js';
import { requireAccountStatus } from '../../middlewares/accountStatus.middleware.js';
import { uploadDriverKyc, uploadAvatar } from '../../middlewares/upload.middleware.js';

const router = Router();

const kycFields = uploadDriverKyc.fields([
	{ name: 'carPicture', maxCount: 1 },
	{ name: 'license', maxCount: 1 },
	{ name: 'carLicense', maxCount: 1 },
	{ name: 'nationalIdFront', maxCount: 1 },
	{ name: 'nationalIdBack', maxCount: 1 },
]);

router.post('/auth/register', kycFields, register);
router.post('/auth/login', login);
router.get('/auth/me', authenticate, requireRole('DRIVER'), me);
router.patch('/auth/status', authenticate, requireRole('DRIVER'), requireAccountStatus, toggleDriverStatus);
router.put('/auth/kyc', authenticate, requireRole('DRIVER'), kycFields, updateKyc);
// New: personal-info editing + change password + delete account, mirroring what the
// client app already had. Drivers previously had no way to do any of this.
router.put('/auth/profile', authenticate, requireRole('DRIVER'), uploadAvatar.single('avatar'), updateDriverProfile);
router.patch('/auth/password', authenticate, requireRole('DRIVER'), changePassword);
router.delete('/auth/account', authenticate, requireRole('DRIVER'), deleteAccount);

export default router;