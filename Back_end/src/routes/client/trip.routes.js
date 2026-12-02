import { Router } from 'express';
import { RequestTrip, updateTrip, cancelTrip, acceptOffer, counterOffer, getPendingTripOffers, getMyTrips, getClientTrip } from '../../controllers/client/trip.controller.js';
import { checkPendingFine } from '../../middlewares/fine.middleware.js';
import { requireAccountStatus } from '../../middlewares/accountStatus.middleware.js';
import { requirePhoneVerified } from '../../middlewares/phoneVerified.middleware.js';
import { requireRole } from '../../middlewares/role.middleware.js';
import { clientTripRequestLimiter } from '../../middlewares/rateLimit.middleware.js';

const router = Router();
router.use(requireRole('CLIENT'));

router.post('/trips', clientTripRequestLimiter, checkPendingFine, requireAccountStatus, requirePhoneVerified, RequestTrip);
router.patch('/trips/:tripId', requireAccountStatus, requirePhoneVerified, updateTrip);
router.patch('/trips/:tripId/cancel', cancelTrip);
router.patch('/offers/:offerId/accept', acceptOffer);
router.patch('/offers/:offerId/counter', counterOffer);
router.get('/trips', getMyTrips);
router.get('/trips/:tripId', getClientTrip);
router.get('/trips/:tripId/offers', getPendingTripOffers);

export default router;
