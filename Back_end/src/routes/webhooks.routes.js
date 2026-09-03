import { Router } from 'express';
import { handleWalletPaymentWebhook } from '../controllers/webhooks/walletPayment.controller.js';

const router = Router();
router.post('/wallet-payment', handleWalletPaymentWebhook);
export default router;
