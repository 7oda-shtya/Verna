import ApiError from '../utils/ApiError.js';

export async function getDriverSeatCapacity(prismaClient, driverId) {
	const [car, activeTrips] = await Promise.all([
		prismaClient.car.findUnique({ where: { driverId }, select: { seats: true } }),
		prismaClient.trip.aggregate({
			where: { driverId, status: { in: ['BOOKED', 'STARTED'] } },
			_sum: { ridersCount: true },
		}),
	]);
	return { seats: car?.seats ?? null, usedSeats: activeTrips._sum.ridersCount ?? 0 };
}

export function assertOfferFitsDriverCapacity(seats, usedSeats, ridersCount) {
	if (seats == null) throw new ApiError(400, 'يجب إضافة سيارة إلى حساب السائق قبل قبول العرض');
	if (usedSeats + ridersCount > seats) {
		throw new ApiError(409, 'لم تعد هناك أماكن كافية في سيارة السائق لقبول هذه الرحلة');
	}
}
