import cron from 'node-cron';
import { prisma } from '../db.js';
import { sendNotification } from '../services/notification.service.js';
import { recalculateUserReputation } from '../services/reputation.service.js';
import { computeExpiresAt } from '../services/tripDeadlines.js';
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

export async function cancelMissedAsapTrip(trip) {
	if (!trip.driverId) return false;
	const cancelledAt = new Date();
	const result = await prisma.$transaction(async tx => {
		const updated = await tx.trip.updateMany({
			where: {
				id: trip.id,
				status: 'BOOKED',
				scheduledTime: null,
				expiresAt: trip.expiresAt,
				driverId: trip.driverId,
			},
			data: {
				status: 'PENDING',
				expiresAt: computeExpiresAt({ status: 'PENDING', baseTime: cancelledAt }),
				driverId: null,
				price: 0,
				acceptedAt: null,
				cancelledAt: null,
				driverCancelledAt: cancelledAt,
				cancelledByDriverId: trip.driverId,
				...(trip.appliedCouponId ? { appliedCouponId: null, originalPrice: null } : {}),
			},
		});
		if (updated.count !== 1) return null;
		const acceptedOffers = await tx.offer.findMany({
			where: { tripId: trip.id, status: 'ACCEPTED' },
			select: { id: true, driverId: true },
		});
		await tx.offer.updateMany({ where: { tripId: trip.id, status: 'ACCEPTED' }, data: { status: 'CANCELLED' } });
		if (trip.appliedCouponId) {
			await tx.coupon.update({ where: { id: trip.appliedCouponId }, data: { usedAt: null, tripId: null } });
		}
		return acceptedOffers;
	});
	if (!result) return false;

	await Promise.allSettled([
		sendNotification({
			userId: trip.clientId,
			title: 'أُعيد طلب الرحلة',
			body: 'السائق لم يبدأ الرحلة، أعدنا طلبك',
			type: 'TRIP_STATUS',
			data: { tripId: trip.id, status: 'PENDING' },
		}),
		sendNotification({
			userId: trip.driverId,
			title: 'أُعيد طلب الرحلة',
			body: 'لم تبدأ الرحلة في الوقت المحدد، أُعيد الطلب للعميل وسُجل الإلغاء على حسابك.',
			type: 'TRIP_STATUS',
			data: { tripId: trip.id, status: 'CANCELLED_BY_DRIVER' },
		}),
		recalculateUserReputation(trip.driverId, cancelledAt),
	]);
	result.forEach(offer => emitToUser(offer.driverId, 'offer:closed', {
		tripId: trip.id,
		offerId: offer.id,
		status: 'CANCELLED',
	}));
	const reopenedTrip = {
		...trip,
		status: 'PENDING',
		expiresAt: computeExpiresAt({ status: 'PENDING', baseTime: cancelledAt }),
		driverId: null,
		price: 0,
	};
	emitToUser(trip.clientId, 'trip:status', { tripId: trip.id, status: 'PENDING' });
	emitToOnlineDrivers('ride:new', {
		id: reopenedTrip.id,
		startLat: reopenedTrip.startLat,
		startLng: reopenedTrip.startLng,
		startName: reopenedTrip.startName,
		endLat: reopenedTrip.endLat,
		endLng: reopenedTrip.endLng,
		endName: reopenedTrip.endName,
		ridersCount: reopenedTrip.ridersCount,
		customerNote: reopenedTrip.customerNote,
		price: reopenedTrip.price,
		scheduledTime: reopenedTrip.scheduledTime,
		route: reopenedTrip.route,
	}, trip.driverId);
	return true;
}

cron.schedule('0 * * * *', async () => {
	const { rehydrateTripTimers } = await import('../services/tripLifecycle.service.js');
	await rehydrateTripTimers();
}, { timezone: 'Africa/Cairo' });
