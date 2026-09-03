import { Router } from 'express';
import { getPendingWalletRequests, reviewWalletRequest, getWithdrawalFeeConfig, updateWithdrawalFeeConfig } from '../../controllers/admin/wallet.controller.js';

const router = Router();
router.get('/requests', getPendingWalletRequests);
router.patch('/requests/:type/:id', reviewWalletRequest);
router.get('/fee-config', getWithdrawalFeeConfig);
router.patch('/fee-config/:method', updateWithdrawalFeeConfig);
export default router;
