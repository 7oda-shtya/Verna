import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';
import ApiError from '../../utils/ApiError.js';
import { sendNotification } from '../../services/notification.service.js';
import { recalculateUserReputation } from '../../services/reputation.service.js';
import { emitToOnlineDrivers, emitToUser } from '../../socket/index.js';
import { issueCoupon } from '../../services/coupon.service.js';
import { computeExpiresAt } from '../../services/tripDeadlines.js';
import { clearTripTimers, scheduleTripTimers } from '../../services/tripLifecycle.service.js';
import { getDriverSeatCapacity } from '../../services/driverCapacity.js';
import { validateTripPrice } from '../../utils/tripValidation.js';

const rideFeedPayload = trip => ({
	id: trip.id,
	startLat: trip.startLat,
	startLng: trip.startLng,
	startName: trip.startName,
	endLat: trip.endLat,
	endLng: trip.endLng,
	endName: trip.endName,
	ridersCount: trip.ridersCount,
	customerNote: trip.customerNote,
	price: trip.price,
	scheduledTime: trip.scheduledTime,
	route: trip.route,
});

const driverId = (req) => req.user.id;

export const makeOffer = catchAsync(async (req, res) => {
	const { tripId } = req.params;
	const { price, timeToReach, startTime, note } = req.body;
	validateTripPrice(price);

	const trip = await prisma.trip.findUnique({ where: { id: tripId } });
	if (!trip) throw new ApiError(404, 'الرحلة مش موجودة');
	if (trip.status !== 'PENDING') {
		throw new ApiError(400, 'الرحلة دي مش متاحة للعروض');
	}
	const driver = await prisma.user.findUnique({
		where: { id: driverId(req) },
		select: { isBanned: true, reputationBanEndAt: true, rapidCancelBanEndAt: true },
	});
	const now = new Date();
	if (driver?.isBanned || driver?.reputationBanEndAt > now || driver?.rapidCancelBanEndAt > now) {
		throw new ApiError(403, 'لا يمكنك تقديم عروض أثناء إيقاف حسابك مؤقتًا');
	}
	const { seats, usedSeats } = await getDriverSeatCapacity(prisma, driverId(req));
	if (seats == null) throw new ApiError(400, 'يجب إضافة سيارة إلى حسابك قبل تقديم عرض');
	if (usedSeats + trip.ridersCount > seats) throw new ApiError(400, 'مفيش أماكن كافية في العربية');

	const offer = await prisma.$transaction(async tx => {
		await tx.$queryRaw`SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE`;
		const existingOffer = await tx.offer.findFirst({ where: { tripId, driverId: driverId(req), status: 'PENDING' } });
		if (existingOffer) throw new ApiError(409, 'لديك عرض معلق بالفعل على هذه الرحلة');
		return tx.offer.create({
			data: { driverId: driverId(req), tripId, price, timeToReach, startTime, note },
			include: { trip: true },
		});
	});

	// The client has no other way to learn a new offer exists — RequestTrip/Home only show the
	// PENDING trip card, they don't poll for offers, so without this the Offers screen is a dead end.
	await sendNotification({
		userId: trip.clientId,
		title: 'عرض جديد على رحلتك',
		body: `سائق قدّم عرض بسعر ${price} ج.م`,
		type: 'NEW_OFFER',
		data: { tripId, offerId: offer.id },
	});
	emitToUser(trip.clientId, 'offer:new', { tripId, offerId: offer.id });

	res.status(201).json({ success: true, data: { offer } });
});

export const getMyOffers = catchAsync(async (req, res) => {
	const offers = await prisma.offer.findMany({
		where: {
			driverId: driverId(req),
			status: { in: ['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED'] },
		},
		include: {
			trip: true,
		},
		orderBy: { createdAt: 'desc' },
		take: 50,
	});
	res.status(200).json({ success: true, data: offers });
});

export const respondToOffer = catchAsync(async (req, res) => {
	const { offerId } = req.params;
	const { accept } = req.body;
	if (typeof accept !== 'boolean') throw new ApiError(400, 'الرد على السعر مطلوب');

	const offer = await prisma.offer.findUnique({ where: { id: offerId }, include: { trip: true } });
	if (!offer) throw new ApiError(404, 'العرض مش موجود');
	if (offer.driverId !== driverId(req)) throw new ApiError(403, 'مش مسموحلك ترد على العرض ده');
	if (offer.status !== 'PENDING' || offer.trip.status !== 'PENDING' || offer.counterPrice == null) {
		throw new ApiError(400, 'لا يوجد اقتراح سعر متاح للرد عليه');
	}

	const updated = await prisma.offer.updateMany({
		where: { id: offerId, status: 'PENDING', counterPrice: offer.counterPrice, trip: { is: { status: 'PENDING' } } },
		data: accept ? { price: offer.counterPrice, counterPrice: null } : { counterPrice: null },
	});
	if (updated.count !== 1) throw new ApiError(409, 'اقتراح السعر أو الرحلة اتغيرت حالتهما');
	const updatedOffer = await prisma.offer.findUnique({ where: { id: offerId } });
	emitToUser(offer.trip.clientId, 'offer:updated', {
		tripId: offer.tripId,
		offerId,
		price: updatedOffer.price,
		counterPrice: updatedOffer.counterPrice,
	});
	res.status(200).json({ success: true, data: updatedOffer });
});


export const getTrips = catchAsync(async (req, res) => {
	const driver = await prisma.user.findUnique({ where: { id: driverId(req) }, select: { isOnline: true } });
	if (!driver?.isOnline) return res.status(200).json({ success: true, data: [] });
	const { seats, usedSeats } = await getDriverSeatCapacity(prisma, driverId(req));
	if (seats == null) throw new ApiError(400, 'يجب إضافة سيارة إلى حسابك قبل استعراض الرحلات');
	const availableSeats = seats - usedSeats;
	if (availableSeats <= 0) {
		return res.status(200).json({ success: true, data: [] });
	}

	const where = {
			status: 'PENDING',
			ridersCount: { lte: availableSeats },
			offers: { none: { driverId: driverId(req), status: { in: ['PENDING', 'ACCEPTED'] } } },
			OR: [{ cancelledByDriverId: null }, { cancelledByDriverId: { not: driverId(req) } }],
	};
	const [asapTrips, scheduledTrips] = await Promise.all([
		prisma.trip.findMany({
			where: { ...where, scheduledTime: null },
			orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
		}),
		prisma.trip.findMany({
			where: { ...where, scheduledTime: { not: null } },
			orderBy: [{ scheduledTime: 'asc' }, { id: 'asc' }],
		}),
	]);
	const trips = [...asapTrips, ...scheduledTrips];
	res.status(200).json({ success: true, data: trips });
})


export const cancelOffer = catchAsync(async (req, res) => {
	const { offerId } = req.params;

	const offer = await prisma.offer.findUnique({
		where: { id: offerId },
		include: { trip: true },
	});
	if (!offer) throw new ApiError(404, 'العرض مش موجود');
	if (offer.driverId !== driverId(req)) {
		throw new ApiError(403, 'مش مسموحلك تلفي العرض ده');
	}
	if (offer.trip.status !== 'PENDING') {
		throw new ApiError(400, 'الرحلة دي اتقفلت أو اتقبل فيها عرض قبل كده');
	}
	if (offer.status !== 'PENDING') {
		throw new ApiError(400, 'العرض ده اتقبل أو اتلغى قبل كده، مينفعش تلغيه');
	}

	await prisma.offer.update({
		where: { id: offerId },
		data: { status: 'CANCELLED' }
	});
	emitToUser(offer.trip.clientId, 'offer:updated', { tripId: offer.tripId, offerId, status: 'CANCELLED' });
	res.status(200).json({ success: true });
})

export const startTrip = catchAsync(async (req, res) => {
	const { tripId } = req.params;
	const trip = await prisma.trip.findUnique({ where: { id: tripId } });
	if (!trip) throw new ApiError(404, 'الرحلة غير موجودة');
	if (trip.driverId !== driverId(req)) throw new ApiError(403, 'غير مسموح لك ببدء هذه الرحلة');
	if (trip.status !== 'BOOKED') throw new ApiError(400, 'لا يمكن بدء الرحلة في حالتها الحالية');

	const startedAt = new Date();
	const updated = await prisma.trip.updateMany({
		where: { id: tripId, driverId: driverId(req), status: 'BOOKED' },
		data: { status: 'STARTED', startedAt },
	});
	if (updated.count !== 1) throw new ApiError(409, 'الرحلة اتغيرت حالتها، حاول تحديث الشاشة');
	const updatedTrip = await prisma.trip.findUnique({ where: { id: tripId } });
	clearTripTimers(tripId);
	await sendNotification({ userId: trip.clientId, title: 'بدأت الرحلة', body: 'بدأ السائق الرحلة.', type: 'TRIP_STATUS', data: { tripId, status: 'STARTED' } });
	emitToUser(trip.clientId, 'trip:status', { tripId, status: 'STARTED' });
	res.status(200).json({ success: true, data: updatedTrip });
});

export const cancelBookedTrip = catchAsync(async (req, res) => {
	const { tripId } = req.params;
	const currentDriverId = driverId(req);
	const trip = await prisma.trip.findUnique({ where: { id: tripId } });
	if (!trip) throw new ApiError(404, 'الرحلة غير موجودة');
	if (trip.driverId !== currentDriverId) throw new ApiError(403, 'غير مسموح لك بإلغاء هذه الرحلة');
	if (trip.status !== 'BOOKED') throw new ApiError(400, 'يمكن إلغاء الرحلة فقط قبل بدئها');

	const cancelledAt = new Date();
	const updatedTrip = await prisma.$transaction(async tx => {
		await tx.offer.updateMany({ where: { tripId, driverId: currentDriverId }, data: { status: 'CANCELLED' } });
		if (trip.appliedCouponId) {
			await tx.coupon.update({ where: { id: trip.appliedCouponId }, data: { usedAt: null, tripId: null } });
		}
		const updated = await tx.trip.updateMany({
			where: { id: tripId, driverId: currentDriverId, status: 'BOOKED' },
			data: {
				status: 'PENDING',
				expiresAt: computeExpiresAt({ status: 'PENDING', scheduledTime: trip.scheduledTime, baseTime: cancelledAt }),
				driverId: null,
				price: 0,
				driverCancelledAt: cancelledAt,
				cancelledByDriverId: currentDriverId,
				...(trip.appliedCouponId ? { appliedCouponId: null, originalPrice: null } : {}),
			},
		});
		if (updated.count !== 1) throw new ApiError(409, 'الرحلة اتغيرت حالتها، حاول تحديث الشاشة');
		return tx.trip.findUnique({ where: { id: tripId } });
	});
	clearTripTimers(tripId);
	scheduleTripTimers(updatedTrip);
	await recalculateUserReputation(currentDriverId, cancelledAt);
	await sendNotification({ userId: trip.clientId, title: 'تم إلغاء الرحلة', body: 'ألغى السائق الرحلة وستعود طلبات العروض.', type: 'TRIP_STATUS', data: { tripId, status: 'CANCELLED_BY_DRIVER' } });
	emitToUser(trip.clientId, 'trip:status', { tripId, status: 'CANCELLED_BY_DRIVER' });
	emitToOnlineDrivers('ride:new', rideFeedPayload(updatedTrip), currentDriverId);
	res.status(200).json({ success: true, data: updatedTrip });
});

export const endTrip = catchAsync(async (req, res) => {
	const { tripId } = req.params;
	const currentDriverId = driverId(req);
	const trip = await prisma.trip.findUnique({ where: { id: tripId } });
	if (!trip) throw new ApiError(404, 'الرحلة غير موجودة');
	if (trip.driverId !== currentDriverId) throw new ApiError(403, 'غير مسموح لك بإنهاء هذه الرحلة');
	if (trip.status === 'COMPLETED') return res.status(200).json({ success: true, message: 'الرحلة انتهت بالفعل' });
	if (trip.status === 'BOOKED') throw new ApiError(400, 'لا يمكن إنهاء الرحلة قبل بدء الرحلة');
	if (trip.status !== 'STARTED') throw new ApiError(400, 'لا يمكن إنهاء الرحلة في حالتها الحالية');

	const completedAt = new Date();
	const forceCash = req.body?.resolution === 'CASH';
	const subsidyAmount = trip.appliedCouponId && trip.originalPrice != null
		? Math.max(trip.originalPrice - trip.price, 0)
		: 0;

	if (trip.paymentMethod === 'WALLET' && forceCash) {
		// Driver's explicit override after an INSUFFICIENT_WALLET_BALANCE response: collect cash
		// physically instead, no wallet transfer, trip still completes.
		await prisma.$transaction(async tx => {
			const updated = await tx.trip.updateMany({
				where: { id: tripId, status: 'STARTED' },
				data: { status: 'COMPLETED', completedAt, paymentMethod: 'CASH' },
			});
			if (updated.count !== 1) throw new ApiError(409, 'الرحلة دي خلصت أو اتغيرت حالتها بالفعل');
			if (subsidyAmount > 0) {
				await tx.user.update({ where: { id: trip.driverId }, data: { wallet: { increment: subsidyAmount } } });
			}
		});
	} else if (trip.paymentMethod === 'WALLET') {
		// Deduct from the client and credit the driver atomically with the COMPLETED transition,
		// so a payment failure can never leave a trip half-completed or money in limbo.
		await prisma.$transaction(async tx => {
			const debit = await tx.user.updateMany({
				where: { id: trip.clientId, wallet: { gte: trip.price } },
				data: { wallet: { decrement: trip.price } },
			});
			if (debit.count !== 1) {
				const client = await tx.user.findUnique({ where: { id: trip.clientId }, select: { wallet: true } });
				const walletBalance = client?.wallet ?? 0;
				throw new ApiError(409, 'رصيد العميل في المحفظة غير كافٍ لإتمام الدفع. يمكنك تحصيل المبلغ نقدًا بدلاً من ذلك.', 'INSUFFICIENT_WALLET_BALANCE', {
					walletBalance,
					price: trip.price,
					shortfall: Math.max(trip.price - walletBalance, 0),
				});
			}
			const updated = await tx.trip.updateMany({
				where: { id: tripId, status: 'STARTED' },
				data: { status: 'COMPLETED', completedAt },
			});
			if (updated.count !== 1) throw new ApiError(409, 'الرحلة دي خلصت أو اتغيرت حالتها بالفعل');
			await tx.user.update({ where: { id: trip.driverId }, data: { wallet: { increment: trip.price + subsidyAmount } } });
		});
	} else {
		await prisma.$transaction(async tx => {
			const updated = await tx.trip.updateMany({
				where: { id: tripId, status: 'STARTED' },
				data: { status: 'COMPLETED', completedAt },
			});
			if (updated.count !== 1) throw new ApiError(409, 'الرحلة دي خلصت أو اتغيرت حالتها بالفعل');
			if (subsidyAmount > 0) {
				await tx.user.update({ where: { id: trip.driverId }, data: { wallet: { increment: subsidyAmount } } });
			}
		});
	}

	clearTripTimers(tripId);
	await recalculateUserReputation(trip.clientId, completedAt);
	await recalculateUserReputation(trip.driverId, completedAt);

	await sendNotification({ userId: trip.clientId, title: 'انتهت الرحلة', body: 'أنهى السائق الرحلة.', type: 'TRIP_STATUS', data: { tripId, status: 'COMPLETED' } });
	emitToUser(trip.clientId, 'trip:status', { tripId, status: 'COMPLETED' });
	emitToUser(trip.driverId, 'trip:status', { tripId, status: 'COMPLETED' });

	const completedTrips = await prisma.trip.count({ where: { clientId: trip.clientId, status: 'COMPLETED' } });
	const client = await prisma.user.findUnique({ where: { id: trip.clientId } });
	if (completedTrips === 1 && client?.referredById) {
		await issueCoupon({ userId: client.referredById, type: 'REFERRAL', value: 10, validDays: 7 });
	}

	res.status(200).json({ success: true, message: 'تم إنهاء الرحلة بنجاح' });
});

export const getActiveTrip = catchAsync(async (req, res) => {
	const trip = await prisma.trip.findFirst({
		where: { driverId: driverId(req), status: { in: ['BOOKED', 'STARTED'] } },
		orderBy: { createdAt: 'desc' },
		include: {
			client: {
				select: {
					id: true,
					name: true,
					phone: true,
					avatar: true,
					avgRating: true,
					car: { select: { model: true, plateNumber: true, picture: true } },
				},
			},
		},
	});
	res.status(200).json({ success: true, data: trip });
});

export const getDriverHistory = catchAsync(async (req, res) => {
	const limit = 20;
	const cursor = req.query.cursor;
	if (cursor && !await prisma.trip.findFirst({ where: { id: cursor, driverId: driverId(req), status: 'COMPLETED' }, select: { id: true } })) {
		throw new ApiError(400, 'مؤشر الصفحة غير صالح');
	}
	const records = await prisma.trip.findMany({
		where: { driverId: driverId(req), status: 'COMPLETED' },
		orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
		take: limit + 1,
		...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
		include: { client: { select: { id: true, name: true, avatar: true, avgRating: true } } },
	});
	const hasMore = records.length > limit;
	const trips = records.slice(0, limit);
	res.status(200).json({ success: true, data: trips, nextCursor: hasMore ? trips[trips.length - 1].id : null });
});

const startOfDay = date => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const startOfWeek = date => {
	const result = startOfDay(date);
	result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
	return result;
};
const startOfMonth = date => new Date(date.getFullYear(), date.getMonth(), 1);

export const getDriverEarnings = catchAsync(async (req, res) => {
	const now = new Date();
	// Added monthly alongside daily/weekly — the app's earnings card used to show a
	// "digital" breakdown that wasn't meaningful to drivers; it's being replaced with a
	// "this month" total instead, which needs this new query.
	const [driver, dailyTrips, weeklyTrips, monthlyTrips] = await Promise.all([
		prisma.user.findUnique({ where: { id: driverId(req) }, select: { wallet: true } }),
		prisma.trip.findMany({ where: { driverId: driverId(req), status: 'COMPLETED', completedAt: { gte: startOfDay(now) } }, select: { price: true, paymentMethod: true } }),
		prisma.trip.findMany({ where: { driverId: driverId(req), status: 'COMPLETED', completedAt: { gte: startOfWeek(now) } }, select: { price: true, paymentMethod: true } }),
		prisma.trip.findMany({ where: { driverId: driverId(req), status: 'COMPLETED', completedAt: { gte: startOfMonth(now) } }, select: { price: true, paymentMethod: true } }),
	]);
	const summarize = trips => trips.reduce((total, trip) => ({
		cash: total.cash + (trip.paymentMethod === 'CASH' ? trip.price : 0),
		digital: total.digital + (trip.paymentMethod !== 'CASH' ? trip.price : 0),
	}), { cash: 0, digital: 0 });
	res.status(200).json({ success: true, data: { daily: summarize(dailyTrips), weekly: summarize(weeklyTrips), monthly: summarize(monthlyTrips), digitalWalletBalance: driver?.wallet || 0 } });
});
