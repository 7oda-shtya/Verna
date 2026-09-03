import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';
import ApiError from '../../utils/ApiError.js';
import { sendNotification } from '../../services/notification.service.js';
import { applyClientCancellationConsequences, assertUserCanRequestTrip } from '../../services/reputation.service.js';
import { emitToOnlineDrivers, emitToUser } from '../../socket/index.js';

const rideFeedPayload = trip => ({
	id: trip.id,
	startName: trip.startName,
	endName: trip.endName,
	ridersCount: trip.ridersCount,
	customerNote: trip.customerNote,
	price: trip.price,
	scheduledTime: trip.scheduledTime,
});

export const RequestTrip = catchAsync(async (req, res) => {
	const clientId = req.user.id;
	await assertUserCanRequestTrip(clientId);
	const { startLocation, endLocation, ridersCount, customerNote, scheduledTime, pickupDistanceM, farFromPickupNote, waypoints, route } = req.body;
	const paymentMethod = String(req.body.paymentMethod || 'CASH').toUpperCase();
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
			scheduledTime,
			pickupDistanceM,
			farFromPickupNote,
			waypoints,
			route,
			paymentMethod,
		},
	});

	const onlineDrivers = await prisma.user.findMany({
		where: { role: 'DRIVER', isOnline: true, accountStatus: 'ACTIVE', isBanned: false },
		select: { id: true },
	});
	await Promise.allSettled(onlineDrivers.map(driver => sendNotification({
		userId: driver.id,
		title: 'طلب رحلة جديد',
		body: `${trip.startName || 'نقطة البداية'} إلى ${trip.endName || 'الوجهة'}`,
		type: 'NEW_RIDE_REQUEST',
		data: { tripId: trip.id },
		channelId: 'ride-requests',
	})));
	emitToOnlineDrivers('ride:new', rideFeedPayload(trip));

	res.status(200).json({ success: true, data: trip });
})

export const updateTrip = catchAsync(async (req, res) => {
	const { tripId } = req.params;
	const clientId = req.user.id;
	const { startLocation, endLocation, ridersCount, customerNote, scheduledTime, pickupDistanceM, farFromPickupNote, waypoints, route } = req.body;

	const trip = await prisma.trip.findUnique({ where: { id: tripId } });
	if (!trip) throw new ApiError(404, 'الرحلة مش موجودة');
	if (trip.clientId !== clientId) throw new ApiError(403, 'مش مسموحلك تعدّل الرحلة دي');
	if (trip.status !== 'PENDING') throw new ApiError(400, 'لا يمكن تعديل الرحلة بعد قبول سائق');
	if (!startLocation || !endLocation) throw new ApiError(400, 'نقطة البداية والوجهة مطلوبين');

	const updatedTrip = await prisma.$transaction(async tx => {
		await tx.offer.updateMany({
			where: { tripId, status: { in: ['PENDING', 'ACCEPTED'] } },
			data: { status: 'CANCELLED' },
		});

		return tx.trip.update({
			where: { id: tripId },
			data: {
				startLat: startLocation.lat,
				startLng: startLocation.lng,
				startName: startLocation.name,
				endLat: endLocation.lat,
				endLng: endLocation.lng,
				endName: endLocation.name,
				ridersCount,
				customerNote,
				scheduledTime,
				pickupDistanceM,
				farFromPickupNote,
				waypoints,
				route,
				price: 0,
				driverId: null,
				status: 'PENDING',
			},
		});
	});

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
		await prisma.$transaction([
			prisma.offer.updateMany({
				where: { trip: { is: { clientId, status: 'PENDING' } }, status: { in: ['PENDING', 'ACCEPTED'] } },
				data: { status: 'CANCELLED' },
			}),
			prisma.trip.updateMany({
				where: { clientId, status: 'PENDING' },
				data: { status: 'CANCELLED', cancelledAt },
			}),
		]);
		const user = await applyClientCancellationConsequences(clientId, cancelledAt);
		emitToOnlineDrivers('ride:cancelled', { tripId });
		res.status(200).json({
			success: true,
			message: 'Trip canceled successfully',
			data: {
				ban: {
					isBanned: user.isBanned,
					banReason: user.banReason,
					banStartAt: user.banStartAt,
					banEndAt: user.banEndAt,
					reputationBanEndAt: user.reputationBanEndAt,
					rapidCancelBanEndAt: user.rapidCancelBanEndAt,
					reputationScore: user.reputationScore,
					reputationLabel: user.reputationLabel,
					reputationUpdatedAt: user.reputationUpdatedAt,
					reputationCompletedTrips: user.reputationCompletedTrips,
					reputationCancelledTrips: user.reputationCancelledTrips,
					reputationAcceptedReports: user.reputationAcceptedReports,
				},
			},
		});
	} else if (trip.status === 'BOOKED') {
		const cancelledAt = new Date();
		if (trip.appliedCouponId) {
			await prisma.$transaction([
				prisma.coupon.update({ where: { id: trip.appliedCouponId }, data: { usedAt: null, tripId: null } }),
				prisma.trip.update({ where: { id: tripId }, data: { status: 'CANCELLED', cancelledAt, appliedCouponId: null, originalPrice: null } }),
			]);
		} else {
			await prisma.trip.update({ where: { id: tripId }, data: { status: 'CANCELLED', cancelledAt } });
		}
		const user = await applyClientCancellationConsequences(clientId, cancelledAt);
		if (trip.driverId) {
			await sendNotification({
				userId: trip.driverId,
				title: 'تم إلغاء الرحلة',
				body: 'قام العميل بإلغاء الرحلة المحجوزة.',
				type: 'TRIP_STATUS',
				data: { tripId, status: 'CANCELLED_BY_CLIENT' },
			});
		}
		res.status(200).json({ success: true, message: 'Trip canceled successfully', data: { ban: user } });
	} else {
		res.status(400).json({ success: false, message: 'Trip cannot be canceled' });
	}
})

export const getMyTrips = catchAsync(async (req, res) => {
	const clientId = req.user.id;
	const trips = await prisma.trip.findMany({
		where: { clientId },
		orderBy: { createdAt: 'desc' },
		include: {
			appliedCoupon: { select: { type: true } },
			driver: {
				select: {
					name: true,
					avatar: true,
					avgRating: true,
					car: { select: { model: true, plateNumber: true, picture: true } },
				},
			},
		},
	});
	res.status(200).json({ success: true, data: trips });
})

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
  if (offer.trip.status !== 'PENDING') {
    throw new ApiError(400, 'الرحلة دي اتقفلت أو اتقبل فيها عرض قبل كده');
  }

  const rejectedOffers = await prisma.offer.findMany({
    where: { tripId: offer.tripId, id: { not: offerId }, status: 'PENDING' },
    select: { id: true, driverId: true },
  });
  const updatedTrip = await prisma.$transaction(async (tx) => {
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

    await tx.offer.updateMany({
      where: { tripId: offer.tripId, id: { not: offerId } },
      data: { status: 'REJECTED' },
    });
    return tx.trip.update({
      where: { id: offer.tripId },
      data: {
        driverId: offer.driverId,
        price: finalPrice,
        status: 'BOOKED',
        paymentMethod: finalPaymentMethod,
        ...(couponId ? { originalPrice: offer.price, appliedCouponId: couponId } : {}),
      },
      include: {
        appliedCoupon: { select: { type: true } },
        driver: { select: { id: true, name: true, phone: true, avatar: true, avgRating: true, car: { select: { model: true, plateNumber: true, picture: true } } } },
      },
    });
  });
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
