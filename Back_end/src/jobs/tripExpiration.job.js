import cron from 'node-cron';
import { prisma } from '../db.js';
import { sendNotification } from '../services/notification.service.js';
import { recalculateUserReputation } from '../services/reputation.service.js';
import { emitToOnlineDrivers, emitToUser } from '../socket/index.js';

export async function cancelPendingTrip(trip, message = 'لم يتم قبول أي عرض قبل انتهاء مهلة الطلب، لذلك أُلغيت الرحلة تلقائيًا.') {
	const cancelledAt = new Date();
	const cancelledOffers = await prisma.$transaction(async tx => {
		const result = await tx.trip.updateMany({
			where: { id: trip.id, status: 'PENDING', scheduledTime: trip.scheduledTime, expiresAt: trip.expiresAt },
			data: { status: 'CANCELLED', cancelledAt },
		});
		if (result.count !== 1) return null;
		const pendingOffers = await tx.offer.findMany({
			where: { tripId: trip.id, status: 'PENDING' },
			select: { id: true, driverId: true },
		});
		await tx.offer.updateMany({
			where: { tripId: trip.id, status: { in: ['PENDING', 'ACCEPTED'] } },
			data: { status: 'CANCELLED' },
		});
		return pendingOffers;
	});
	if (!cancelledOffers) return false;

	cancelledOffers.forEach(offer => emitToUser(offer.driverId, 'offer:closed', { tripId: trip.id, offerId: offer.id }));
	await Promise.allSettled([sendNotification({
		userId: trip.clientId,
		title: 'انتهت صلاحية طلب الرحلة',
		body: message,
		type: 'TRIP_STATUS',
		data: { tripId: trip.id, status: 'CANCELLED' },
	})]);
	emitToOnlineDrivers('ride:cancelled', { tripId: trip.id });
	return true;
}

export async function cancelMissedScheduledTrip(trip) {
	if (!trip.driverId) return false;
	const cancelledAt = new Date();
	const cancelled = await prisma.$transaction(async tx => {
		const result = await tx.trip.updateMany({
			where: {
				id: trip.id,
				status: 'BOOKED',
				scheduledTime: trip.scheduledTime,
				expiresAt: trip.expiresAt,
				driverId: trip.driverId,
			},
			data: {
				status: 'CANCELLED',
				cancelledAt,
				driverCancelledAt: cancelledAt,
				cancelledByDriverId: trip.driverId,
			},
		});
		if (result.count !== 1) return false;
		await tx.offer.updateMany({ where: { tripId: trip.id, status: 'ACCEPTED' }, data: { status: 'CANCELLED' } });
		return true;
	});
	if (!cancelled) return false;

	await Promise.allSettled([
		sendNotification({
			userId: trip.clientId,
			title: 'أُلغي موعد الرحلة',
			body: 'لم يبدأ السائق الرحلة خلال 20 دقيقة من موعدها، لذلك أُلغيت تلقائيًا.',
			type: 'TRIP_STATUS',
			data: { tripId: trip.id, status: 'CANCELLED' },
		}),
		sendNotification({
			userId: trip.driverId,
			title: 'أُلغي موعد الرحلة',
			body: 'لم تبدأ الرحلة خلال 20 دقيقة من موعدها، لذلك أُلغيت وسُجلت كإلغاء من السائق.',
			type: 'TRIP_STATUS',
			data: { tripId: trip.id, status: 'CANCELLED' },
		}),
		recalculateUserReputation(trip.driverId, cancelledAt),
	]);
	emitToOnlineDrivers('ride:cancelled', { tripId: trip.id });
	return true;
}

cron.schedule('0 * * * *', async () => {
	const { rehydrateTripTimers } = await import('../services/tripLifecycle.service.js');
	await rehydrateTripTimers();
}, { timezone: 'Africa/Cairo' });
