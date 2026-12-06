import { Router } from 'express';
import { getTripSummary } from '../../controllers/shared/trip.controller.js';

const router = Router();

router.get('/trips/:tripId/summary', getTripSummary);

export default router;
