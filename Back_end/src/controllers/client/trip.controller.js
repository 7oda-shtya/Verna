import { Prisma } from '@prisma/client';
import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';
import ApiError from '../../utils/ApiError.js';
import { sendNotification } from '../../services/notification.service.js';
import { applyClientCancellationConsequences, assertUserCanRequestTrip, toBanDto } from '../../services/reputation.service.js';
import { emitToOnlineDrivers, emitToUser } from '../../socket/index.js';
import { BOOKED_ASAP_NO_START_MS, computeExpiresAt, validateScheduledTime } from '../../services/tripDeadlines.js';
import { clearTripTimers, scheduleTripTimers } from '../../services/tripLifecycle.service.js';
import { assertOfferFitsDriverCapacity, getDriverSeatCapacity } from '../../services/driverCapacity.js';
import { retryTransaction } from '../../utils/retryTransaction.js';
import { validateTripInput, validateTripPrice } from '../../utils/tripValidation.js';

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

export const RequestTrip = catchAsync(async (req, res) => {
	const clientId = req.user.id;
	await assertUserCanRequestTrip(clientId);
	const { startLocation, endLocation, ridersCount, customerNote, scheduledTime, pickupDistanceM, farFromPickupNote, waypoints, route, vehicleCategory } = req.body;
	const { paymentMethod: validatedPaymentMethod } = validateTripInput(req.body);
	if (!Number.isInteger(ridersCount) || ridersCount < 1 || ridersCount > 8) {
		throw new ApiError(400, 'عدد الركاب يجب أن يكون رقمًا صحيحًا من 1 إلى 8');
	}
	const requestTime = new Date();
	let validatedScheduledTime;
	try {
		validatedScheduledTime = validateScheduledTime(scheduledTime, requestTime);
	} catch (error) {
		throw new ApiError(400, error.message);
	}
	const paymentMethod = validatedPaymentMethod || 'CASH';
	const latestTrip = await prisma.trip.findFirst({
		where: { clientId },
		orderBy: { createdAt: 'desc' },
	});
	if (latestTrip && ['PENDING', 'BOOKED', 'STARTED'].includes(latestTrip.status)) {
		throw new ApiError(409, 'لديك رحلة نشطة بالفعل. يمكنك تعديلها أو إلغاؤها من الصفحة الرئيسية');
	}

	// تنظيف أي طلبات معلقة قديمة ناتجة عن إعادة إرسال الطلب قبل إضافة قفل الإرسال.
	await prisma.$transaction([
		prisma.offer.updateMany({
			where: { trip: { is: { clientId, status: 'PENDING' } }, status: { in: ['PENDING', 'ACCEPTED'] } },
			data: { status: 'CANCELLED' },
		}),
		prisma.trip.updateMany({
			where: { clientId, status: 'PENDING' },
			data: { status: 'CANCELLED' },
		}),
	]);

	const trip = await prisma.trip.create({
		data: {
			clientId,
			startLat: startLocation.lat,
			startLng: startLocation.lng,
			startName: startLocation.name,
			endLat: endLocation.lat,
			endLng: endLocation.lng,
			endName: endLocation.name,
			ridersCount,
			customerNote,
			scheduledTime: validatedScheduledTime,
			expiresAt: computeExpiresAt({ status: 'PENDING', scheduledTime: validatedScheduledTime, baseTime: requestTime }),
			pickupDistanceM,
			farFromPickupNote,
			waypoints,
			route,
			paymentMethod,
			vehicleCategory,
		},
	});
	scheduleTripTimers(trip);

	const onlineDrivers = await prisma.user.findMany({
		where: { role: 'DRIVER', isOnline: true, accountStatus: 'ACTIVE', isBanned: false },
		select: { id: true },
	});
	emitToOnlineDrivers('ride:new', rideFeedPayload(trip));
	await Promise.allSettled(onlineDrivers.map(driver => sendNotification({
		userId: driver.id,
		title: 'طلب رحلة جديد',
		body: `${trip.startName || 'نقطة البداية'} إلى ${trip.endName || 'الوجهة'}`,
		type: 'NEW_RIDE_REQUEST',
		data: { tripId: trip.id },
		channelId: 'ride-requests',
	})));
	res.status(200).json({ success: true, data: trip });
})

export const updateTrip = catchAsync(async (req, res) => {
	const { tripId } = req.params;
	const clientId = req.user.id;
	const { startLocation, endLocation, ridersCount, customerNote, scheduledTime, pickupDistanceM, farFromPickupNote, waypoints, route, vehicleCategory } = req.body;
	const { paymentMethod } = validateTripInput(req.body, { requireLocations: false });

	const trip = await prisma.trip.findUnique({ where: { id: tripId } });
	if (!trip) throw new ApiError(404, 'الرحلة مش موجودة');
	if (trip.clientId !== clientId) throw new ApiError(403, 'مش مسموحلك تعدّل الرحلة دي');
	if (trip.status !== 'PENDING') throw new ApiError(400, 'لا يمكن تعديل الرحلة بعد قبول سائق');
	if (ridersCount !== undefined && (!Number.isInteger(ridersCount) || ridersCount < 1 || ridersCount > 8)) {
		throw new ApiError(400, 'عدد الركاب يجب أن يكون رقمًا صحيحًا من 1 إلى 8');
	}
	const updateTime = new Date();
	let validatedScheduledTime;
	try {
		validatedScheduledTime = scheduledTime === undefined
			? trip.scheduledTime
			: validateScheduledTime(scheduledTime, updateTime);
	} catch (error) {
		throw new ApiError(400, error.message);
	}
	const cancelledOffers = await prisma.offer.findMany({
		where: { tripId, status: { in: ['PENDING', 'ACCEPTED'] } },
		select: { id: true, driverId: true },
	});

	const updatedTrip = await prisma.$transaction(async tx => {
		await tx.offer.updateMany({
			where: { tripId, status: { in: ['PENDING', 'ACCEPTED'] } },
			data: { status: 'CANCELLED' },
		});

		const updated = await tx.trip.updateMany({
			where: { id: tripId, status: 'PENDING' },
			data: {
				...(startLocation ? { startLat: startLocation.lat, startLng: startLocation.lng, startName: startLocation.name } : {}),
				...(endLocation ? { endLat: endLocation.lat, endLng: endLocation.lng, endName: endLocation.name } : {}),
				...(ridersCount !== undefined ? { ridersCount } : {}),
				...(customerNote !== undefined ? { customerNote } : {}),
				scheduledTime: validatedScheduledTime,
				expiresAt: computeExpiresAt({ status: 'PENDING', scheduledTime: validatedScheduledTime, baseTime: updateTime }),
				pickupDistanceM,
				farFromPickupNote,
				...(waypoints !== undefined ? { waypoints } : {}),
				...(route !== undefined ? { route } : {}),
				...(paymentMethod ? { paymentMethod } : {}),
				...(vehicleCategory !== undefined ? { vehicleCategory } : {}),
				price: 0,
				driverId: null,
				status: 'PENDING',
			},
		});
		if (updated.count !== 1) throw new ApiError(409, 'انتهت مهلة الرحلة أو لم تعد قابلة للتعديل');
		return tx.trip.findUnique({ where: { id: tripId } });
	});

	scheduleTripTimers(updatedTrip);
	emitToOnlineDrivers('ride:new', rideFeedPayload(updatedTrip));
	cancelledOffers.forEach(offer => emitToUser(offer.driverId, 'offer:closed', {
		tripId,
		offerId: offer.id,
		status: 'CANCELLED',
	}));
	res.status(200).json({ success: true, data: updatedTrip, message: 'تم تعديل الرحلة وإلغاء العروض القديمة' });
})

export const cancelTrip = catchAsync(async (req, res) => {
	const { tripId } = req.params;
	const clientId = req.user.id;

	const trip = await prisma.trip.findUnique({
		where: { id: tripId },
	});
	if (!trip) throw new ApiError(404, 'الرحلة مش موجودة');
	if (trip.clientId !== clientId) {
		throw new ApiError(403, 'مش مسموحلك تلغي الرحلة ده');
	}
	if (trip.status === 'PENDING') {
		const cancelledAt = new Date();
		const cancelledOffers = await prisma.$transaction(async tx => {
			const offers = await tx.offer.findMany({
				where: { tripId, status: { in: ['PENDING', 'ACCEPTED'] } },
				select: { id: true, driverId: true },
			});
			const updated = await tx.trip.updateMany({
				where: { id: tripId, clientId, status: 'PENDING' },
				data: { status: 'CANCELLED', cancelledAt },
			});
			if (updated.count !== 1) throw new ApiError(409, 'تغيرت حالة الرحلة، حدّث الشاشة وحاول مرة أخرى');
			await tx.offer.updateMany({
				where: { tripId, status: { in: ['PENDING', 'ACCEPTED'] } },
				data: { status: 'CANCELLED' },
			});
			return offers;
		});
		clearTripTimers(tripId);
		const user = await applyClientCancellationConsequences(clientId, cancelledAt);
		cancelledOffers.forEach(offer => emitToUser(offer.driverId, 'offer:closed', { tripId, offerId: offer.id, status: 'CANCELLED' }));
		emitToOnlineDrivers('ride:cancelled', { tripId });
		res.status(200).json({
			success: true,
			message: 'تم إلغاء الرحلة بنجاح',
			data: { ban: toBanDto(user) },
		});
	} else if (trip.status === 'BOOKED') {
		if (trip.startedAt || trip.status === 'STARTED') throw new ApiError(400, 'لا يمكن إلغاء رحلة بدأت بالفعل');
		const cancelledAt = new Date();
		const claimed = await prisma.$transaction(async tx => {
			const updated = await tx.trip.updateMany({
				where: { id: tripId, clientId, status: 'BOOKED' },
				data: { status: 'CANCELLED', cancelledAt, ...(trip.appliedCouponId ? { appliedCouponId: null, originalPrice: null } : {}) },
			});
			if (updated.count !== 1) throw new ApiError(409, 'تغيرت حالة الرحلة، حدّث الشاشة وحاول مرة أخرى');
			if (trip.appliedCouponId) {
				await tx.coupon.update({ where: { id: trip.appliedCouponId }, data: { usedAt: null, tripId: null } });
			}
			return true;
		});
		if (!claimed) throw new ApiError(409, 'تغيرت حالة الرحلة، حدّث الشاشة وحاول مرة أخرى');
		clearTripTimers(tripId);
		const bookingStartedAt = trip.acceptedAt || trip.createdAt;
		const shouldApplyPenalty = !bookingStartedAt || cancelledAt.getTime() - new Date(bookingStartedAt).getTime() < BOOKED_ASAP_NO_START_MS;
		const user = shouldApplyPenalty ? await applyClientCancellationConsequences(clientId, cancelledAt) : null;
		if (trip.driverId) {
			await sendNotification({
				userId: trip.driverId,
				title: 'تم إلغاء الرحلة',
				body: 'قام العميل بإلغاء الرحلة المحجوزة.',
				type: 'TRIP_STATUS',
				data: { tripId, status: 'CANCELLED_BY_CLIENT' },
			});
			emitToUser(trip.driverId, 'trip:status', { tripId, status: 'CANCELLED_BY_CLIENT' });
		}
		res.status(200).json({ success: true, message: 'تم إلغاء الرحلة بنجاح', data: { ban: toBanDto(user) } });
	} else if (trip.status === 'STARTED') {
		throw new ApiError(400, 'لا يمكن إلغاء رحلة بدأت بالفعل');
	} else {
		throw new ApiError(400, 'لا يمكن إلغاء الرحلة في حالتها الحالية');
	}
})

export const getMyTrips = catchAsync(async (req, res) => {
	const clientId = req.user.id;
	const limit = 20;
	const cursor = req.query.cursor;
	if (cursor && !await prisma.trip.findFirst({ where: { id: cursor, clientId }, select: { id: true } })) {
		throw new ApiError(400, 'مؤشر الصفحة غير صالح');
	}
	const records = await prisma.trip.findMany({
		where: { clientId },
		orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
		take: limit + 1,
		...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
		include: {
			appliedCoupon: { select: { type: true } },
			driver: {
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
	const hasMore = records.length > limit;
	const trips = records.slice(0, limit).map(trip => ({
		...trip,
		driver: trip.driver ? { ...trip.driver, phone: ['BOOKED', 'STARTED'].includes(trip.status) ? trip.driver.phone : null } : null,
	}));
	res.status(200).json({ success: true, data: trips, nextCursor: hasMore ? trips[trips.length - 1].id : null });
})

export const getClientTrip = catchAsync(async (req, res) => {
	const trip = await prisma.trip.findFirst({
		where: { id: req.params.tripId, clientId: req.user.id },
		include: {
			appliedCoupon: { select: { type: true } },
			driver: {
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
	if (!trip) throw new ApiError(404, 'الرحلة مش موجودة');
	if (trip.driver) trip.driver.phone = ['BOOKED', 'STARTED'].includes(trip.status) ? trip.driver.phone : null;
	res.status(200).json({ success: true, data: trip });
});

export const getPendingTripOffers = catchAsync(async (req, res) => {
	const clientId = req.user.id;
	const { tripId } = req.params;

	const offers = await prisma.offer.findMany({
		where: { tripId, trip: { clientId }, status: 'PENDING' },
		orderBy: { createdAt: 'desc' },
		include: {
			driver: {
				select: { id: true, name: true, avatar: true, avgRating: true, car: { select: { model: true, plateNumber: true, picture: true } } },
			},
		},
	});
	res.status(200).json({ success: true, data: offers });
})

export const counterOffer = catchAsync(async (req, res) => {
	const { offerId } = req.params;
	const clientId = req.user.id;
	const { price } = req.body;
	validateTripPrice(price);

	const offer = await prisma.offer.findUnique({ where: { id: offerId }, include: { trip: true } });
	if (!offer) throw new ApiError(404, 'العرض مش موجود');
	if (offer.trip.clientId !== clientId) throw new ApiError(403, 'مش مسموحلك تفاوض على العرض ده');
	if (offer.status !== 'PENDING' || offer.trip.status !== 'PENDING') throw new ApiError(400, 'العرض أو الرحلة لم يعد متاحًا للتفاوض');

	const updated = await prisma.offer.updateMany({
		where: { id: offerId, status: 'PENDING', trip: { is: { status: 'PENDING' } } },
		data: { counterPrice: price },
	});
	if (updated.count !== 1) throw new ApiError(409, 'العرض أو الرحلة اتغيرت حالتهما، حاول تحديث الشاشة');

	emitToUser(offer.driverId, 'offer:counter', { tripId: offer.tripId, offerId, counterPrice: price });
	await sendNotification({
		userId: offer.driverId,
		title: 'اقتراح سعر جديد',
		body: `العميل يقترح ${price} ج.م للرحلة`,
		type: 'OFFER_COUNTER',
		data: { tripId: offer.tripId, offerId, counterPrice: price },
	});
	res.status(200).json({ success: true, data: { offerId, counterPrice: price } });
});

export const acceptOffer = catchAsync(async (req, res) => {
  const clientId = req.user.id;
  const { offerId } = req.params;
  const paymentResolution = req.body?.paymentResolution; // 'CASH' | 'SPLIT', only relevant for WALLET trips
  const couponId = req.body?.couponId;

  const offer = await prisma.offer.findUnique({
    where: { id: offerId },
    include: { trip: true },
  });

  if (!offer) throw new ApiError(404, 'العرض مش موجود');
  if (offer.trip.clientId !== clientId) {
    throw new ApiError(403, 'مش مسموحلك تقبل العرض ده');
  }
  if (offer.status !== 'PENDING') {
    throw new ApiError(400, 'العرض ده لم يعد متاحًا للقبول');
  }
  if (offer.trip.status !== 'PENDING') {
    throw new ApiError(400, 'الرحلة دي اتقفلت أو اتقبل فيها عرض قبل كده');
  }

  const rejectedOffers = await prisma.offer.findMany({
    where: { tripId: offer.tripId, id: { not: offerId }, status: 'PENDING' },
    select: { id: true, driverId: true },
  });
  const acceptOfferTransaction = () => prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${offer.driverId} FOR UPDATE`;
    const { seats, usedSeats } = await getDriverSeatCapacity(tx, offer.driverId);
    assertOfferFitsDriverCapacity(seats, usedSeats, offer.trip.ridersCount);

    let finalPrice = offer.price;
    let finalPaymentMethod = offer.trip.paymentMethod;

    if (couponId) {
      const coupon = await tx.coupon.findUnique({ where: { id: couponId } });
      if (!coupon) throw new ApiError(404, 'الكوبون مش موجود');
      if (coupon.userId !== clientId) throw new ApiError(403, 'الكوبون ده مش تابع ليك');
      if (!['FREE_RIDE', 'FIXED_AMOUNT'].includes(coupon.type)) throw new ApiError(400, 'الكوبون ده غير صالح لهذه الرحلة');
      if (coupon.usedAt) throw new ApiError(400, 'الكوبون ده اتستخدم قبل كده');
      if (coupon.validUntil && coupon.validUntil <= new Date()) throw new ApiError(400, 'الكوبون منتهي');

      finalPrice = coupon.type === 'FREE_RIDE'
        ? 0
        : Math.max(offer.price - coupon.value, 0);

      const couponUpdate = await tx.coupon.updateMany({
        where: { id: coupon.id, usedAt: null },
        data: { usedAt: new Date(), tripId: offer.tripId },
      });
      if (couponUpdate.count !== 1) throw new ApiError(400, 'الكوبون ده اتستخدم قبل كده');
    }

    // Checked here (not just at endTrip) so the client picks a fallback before the trip is even
    // booked, instead of a driver discovering the shortfall only once the ride is already over.
    if (finalPrice === 0) {
      finalPaymentMethod = 'CASH';
    } else if (offer.trip.paymentMethod === 'WALLET') {
      if (paymentResolution === 'SPLIT') {
        throw new ApiError(400, 'الدفع الجزئي (محفظة + نقدي) غير متاح حاليًا', 'SPLIT_NOT_AVAILABLE');
      }
      if (paymentResolution === 'CASH') {
        finalPaymentMethod = 'CASH';
      } else {
        const client = await tx.user.findUnique({ where: { id: clientId }, select: { wallet: true } });
        const walletBalance = client?.wallet ?? 0;
        if (walletBalance < finalPrice) {
          throw new ApiError(409, 'رصيدك في المحفظة غير كافٍ لتغطية سعر هذا العرض', 'INSUFFICIENT_WALLET_BALANCE', {
            walletBalance,
            price: finalPrice,
            shortfall: finalPrice - walletBalance,
          });
        }
      }
    }

    const acceptedAt = new Date();
    const claimedTrip = await tx.trip.updateMany({
      where: { id: offer.tripId, status: 'PENDING' },
      data: {
        driverId: offer.driverId,
        price: finalPrice,
        status: 'BOOKED',
        acceptedAt,
        expiresAt: computeExpiresAt({ status: 'BOOKED', scheduledTime: offer.trip.scheduledTime, baseTime: acceptedAt }),
        paymentMethod: finalPaymentMethod,
        ...(couponId ? { originalPrice: offer.price, appliedCouponId: couponId } : {}),
      },
    });
    if (claimedTrip.count !== 1) throw new ApiError(409, 'الرحلة اتقبل فيها عرض بالفعل');
    await tx.offer.update({ where: { id: offerId }, data: { status: 'ACCEPTED' } });
    await tx.offer.updateMany({
      where: { tripId: offer.tripId, id: { not: offerId }, status: 'PENDING' },
      data: { status: 'REJECTED' },
    });
    return tx.trip.findUnique({
      where: { id: offer.tripId },
      include: {
        appliedCoupon: { select: { type: true } },
        driver: { select: { id: true, name: true, phone: true, avatar: true, avgRating: true, car: { select: { model: true, plateNumber: true, picture: true } } } },
      },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  const updatedTrip = await retryTransaction(acceptOfferTransaction);
  scheduleTripTimers(updatedTrip);
  await sendNotification({
    userId: offer.driverId,
    title: 'تم قبول عرضك',
    body: 'العميل وافق على عرض الرحلة',
    type: 'OFFER_ACCEPTED',
    data: { tripId: updatedTrip.id },
  });
  emitToOnlineDrivers('ride:taken', { tripId: updatedTrip.id });
  emitToUser(offer.driverId, 'offer:accepted', { tripId: updatedTrip.id, offerId });
  rejectedOffers.forEach(rejectedOffer => emitToUser(rejectedOffer.driverId, 'offer:closed', {
    tripId: updatedTrip.id,
    offerId: rejectedOffer.id,
    status: 'REJECTED',
  }));

  res.status(200).json({ success: true, data: updatedTrip });
});
