import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';
import ApiError from '../../utils/ApiError.js';

export const getTripSummary = catchAsync(async (req, res) => {
	const { tripId } = req.params;
	const userId = req.user.id;
	const trip = await prisma.trip.findUnique({
		where: { id: tripId },
		select: {
			id: true,
			status: true,
			price: true,
			paymentMethod: true,
			startName: true,
			endName: true,
			completedAt: true,
			clientId: true,
			driverId: true,
			client: {
				select: {
					id: true,
					name: true,
					username: true,
					avatar: true,
					avgRating: true,
					role: true,
					phone: true,
				},
			},
			driver: {
				select: {
					id: true,
					name: true,
					username: true,
					avatar: true,
					avgRating: true,
					role: true,
					phone: true,
				},
			},
			rate: { select: { id: true, raterId: true, rateStars: true, comment: true, createdAt: true } },
			report: { select: { id: true, reporterId: true, status: true, createdAt: true } },
		},
	});

	if (!trip) throw new ApiError(404, 'الرحلة مش موجودة');
	if (trip.clientId !== userId && trip.driverId !== userId) {
		throw new ApiError(403, 'مش مسموحلك تشوف ملخص الرحلة دي');
	}

	const otherParty = trip.clientId === userId ? trip.driver : trip.client;
	const isActive = ['BOOKED', 'STARTED'].includes(trip.status);

	res.status(200).json({
		success: true,
		data: {
			trip: {
				id: trip.id,
				status: trip.status,
				price: trip.price,
				paymentMethod: trip.paymentMethod,
				startName: trip.startName,
				endName: trip.endName,
				completedAt: trip.completedAt,
			},
			otherParty: otherParty
				? {
					id: otherParty.id,
					name: otherParty.name,
					username: otherParty.username,
					avatar: otherParty.avatar,
					avgRating: otherParty.avgRating,
					role: otherParty.role,
					...(isActive ? { phone: otherParty.phone } : {}),
				}
				: null,
			myRating: trip.rate?.raterId === userId
				? {
					id: trip.rate.id,
					rateStars: trip.rate.rateStars,
					comment: trip.rate.comment,
					createdAt: trip.rate.createdAt,
				}
				: null,
			myReport: trip.report?.reporterId === userId
				? {
					id: trip.report.id,
					status: trip.report.status,
					createdAt: trip.report.createdAt,
				}
				: null,
		},
	});
});
