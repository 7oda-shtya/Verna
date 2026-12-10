import { jest } from '@jest/globals';

const prisma = {
	trip: {
		findUnique: jest.fn(),
		findFirst: jest.fn(),
		findMany: jest.fn(),
		updateMany: jest.fn(),
		count: jest.fn(),
	},
	offer: { findUnique: jest.fn(), update: jest.fn() },
	user: { findUnique: jest.fn() },
	$transaction: jest.fn(),
};
const sendNotification = jest.fn();
const recalculateUserReputation = jest.fn();
const emitToUser = jest.fn();
const emitToOnlineDrivers = jest.fn();
const issueCoupon = jest.fn();
const clearTripTimers = jest.fn();
const scheduleTripTimers = jest.fn();
const getDriverSeatCapacity = jest.fn();

jest.unstable_mockModule('../../db.js', () => ({ prisma }));
jest.unstable_mockModule('../../services/notification.service.js', () => ({ sendNotification }));
jest.unstable_mockModule('../../services/reputation.service.js', () => ({ recalculateUserReputation }));
jest.unstable_mockModule('../../socket/index.js', () => ({ emitToOnlineDrivers, emitToUser }));
jest.unstable_mockModule('../../services/coupon.service.js', () => ({ issueCoupon }));
jest.unstable_mockModule('../../services/tripLifecycle.service.js', () => ({ clearTripTimers, scheduleTripTimers }));
jest.unstable_mockModule('../../services/driverCapacity.js', () => ({ getDriverSeatCapacity }));
jest.unstable_mockModule('../../services/tripDeadlines.js', () => ({ computeExpiresAt: jest.fn() }));

const { startTrip, endTrip, getActiveTrip, getTrips, cancelOffer, getDriverHistory } = await import('./trip.controller.js');

const response = () => {
	let resolve;
	let reject;
	const done = new Promise((resolvePromise, rejectPromise) => {
		resolve = resolvePromise;
		reject = rejectPromise;
	});
	const res = {
		status: jest.fn(() => res),
		json: jest.fn(value => {
			resolve(value);
			return res;
		}),
	};
	const next = jest.fn(error => reject(error));
	return { res, next, done };
};

describe('driver trip status events', () => {
	beforeEach(() => {
		Object.values(prisma.trip).forEach(mock => mock.mockReset());
		Object.values(prisma.offer).forEach(mock => mock.mockReset());
		prisma.user.findUnique.mockReset();
		prisma.$transaction.mockReset();
		[
			sendNotification,
			recalculateUserReputation,
			emitToUser,
			emitToOnlineDrivers,
			issueCoupon,
			clearTripTimers,
			scheduleTripTimers,
			getDriverSeatCapacity,
		].forEach(mock => mock.mockReset().mockResolvedValue(undefined));
	});

	test('notifies the client over the socket after starting a trip', async () => {
		const trip = { id: 'trip-1', clientId: 'client-1', driverId: 'driver-1', status: 'BOOKED' };
		prisma.trip.findUnique.mockResolvedValueOnce(trip).mockResolvedValueOnce({ ...trip, status: 'STARTED' });
		prisma.trip.updateMany.mockResolvedValue({ count: 1 });
		const { res, next, done } = response();

		startTrip({ params: { tripId: trip.id }, user: { id: trip.driverId } }, res, next);
		await done;

		expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({
			userId: trip.clientId,
			data: { tripId: trip.id, status: 'STARTED' },
		}));
		expect(emitToUser).toHaveBeenCalledWith(trip.clientId, 'trip:status', {
			tripId: trip.id,
			status: 'STARTED',
		});
	});

	test('notifies the client over the socket after completing a trip', async () => {
		const trip = {
			id: 'trip-2',
			clientId: 'client-2',
			driverId: 'driver-2',
			status: 'STARTED',
			paymentMethod: 'CASH',
			price: 100,
		};
		prisma.trip.findUnique.mockResolvedValue(trip);
		const updateTrip = jest.fn().mockResolvedValue({ count: 1 });
		prisma.$transaction.mockImplementation(async callback => callback({
			trip: { updateMany: updateTrip },
		}));
		prisma.trip.count.mockResolvedValue(1);
		prisma.user.findUnique.mockResolvedValue({});
		const { res, next, done } = response();

		endTrip({ params: { tripId: trip.id }, user: { id: trip.driverId }, body: {} }, res, next);
		await done;

		expect(updateTrip).toHaveBeenCalledWith({
			where: { id: trip.id, status: 'STARTED' },
			data: expect.objectContaining({ status: 'COMPLETED' }),
		});
		expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({
			userId: trip.clientId,
			data: { tripId: trip.id, status: 'COMPLETED' },
		}));
		expect(emitToUser).toHaveBeenCalledWith(trip.clientId, 'trip:status', {
			tripId: trip.id,
			status: 'COMPLETED',
		});
		expect(emitToUser).toHaveBeenCalledWith(trip.driverId, 'trip:status', {
			tripId: trip.id,
			status: 'COMPLETED',
		});
	});

	test('rejects ending a booked trip before it has started', async () => {
		const trip = { id: 'trip-booked', clientId: 'client-1', driverId: 'driver-1', status: 'BOOKED' };
		prisma.trip.findUnique.mockResolvedValue(trip);
		const { res, next } = response();
		const error = new Promise(resolve => next.mockImplementation(resolve));

		endTrip({ params: { tripId: trip.id }, user: { id: trip.driverId }, body: {} }, res, next);
		const caught = await error;

		expect(caught.statusCode).toBe(400);
		expect(caught.message).toBe('لا يمكن إنهاء الرحلة قبل بدء الرحلة');
		expect(prisma.$transaction).not.toHaveBeenCalled();
		expect(sendNotification).not.toHaveBeenCalled();
	});

	test('includes the client car in the active-trip query', async () => {
		prisma.trip.findFirst.mockResolvedValue(null);
		const { res, next, done } = response();

		getActiveTrip({ user: { id: 'driver-1' } }, res, next);
		await done;

		expect(prisma.trip.findFirst).toHaveBeenCalledWith(expect.objectContaining({
			include: {
				client: {
					select: expect.objectContaining({
						id: true,
						name: true,
						phone: true,
						avatar: true,
						avgRating: true,
						car: { select: { model: true, plateNumber: true, picture: true } },
					}),
				},
			},
		}));
	});

	test('returns ASAP trips newest-first before scheduled trips and only excludes active offers', async () => {
		prisma.user.findUnique.mockResolvedValue({ isOnline: true });
		getDriverSeatCapacity.mockResolvedValue({ seats: 4, usedSeats: 0 });
		prisma.trip.findMany
			.mockResolvedValueOnce([{ id: 'asap-new' }, { id: 'asap-old' }])
			.mockResolvedValueOnce([{ id: 'scheduled' }]);
		const { res, next, done } = response();

		getTrips({ user: { id: 'driver-1' } }, res, next);
		await done;

		expect(res.json).toHaveBeenCalledWith({
			success: true,
			data: [{ id: 'asap-new' }, { id: 'asap-old' }, { id: 'scheduled' }],
		});
		const asapQuery = prisma.trip.findMany.mock.calls[0][0];
		expect(asapQuery.where.offers.none).toEqual({
			driverId: 'driver-1',
			status: { in: ['PENDING', 'ACCEPTED'] },
		});
		expect(asapQuery.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
		expect(asapQuery.where.OR).toEqual([
			{ cancelledByDriverId: null },
			{ cancelledByDriverId: { not: 'driver-1' } },
		]);
		expect(prisma.trip.findMany.mock.calls[1][0].orderBy).toEqual([{ scheduledTime: 'asc' }, { id: 'asc' }]);
	});

	test('notifies the client when a driver cancels a pending offer', async () => {
		prisma.offer.findUnique.mockResolvedValue({
			id: 'offer-1',
			tripId: 'trip-1',
			driverId: 'driver-1',
			status: 'PENDING',
			trip: { clientId: 'client-1', status: 'PENDING' },
		});
		prisma.offer.update.mockResolvedValue({});
		const { res, next, done } = response();

		cancelOffer({ params: { offerId: 'offer-1' }, user: { id: 'driver-1' } }, res, next);
		await done;

		expect(emitToUser).toHaveBeenCalledWith('client-1', 'offer:updated', {
			tripId: 'trip-1',
			offerId: 'offer-1',
			status: 'CANCELLED',
		});
	});

	test('paginates completed driver history', async () => {
		prisma.trip.findMany.mockResolvedValue([]);
		const { res, next, done } = response();

		getDriverHistory({ query: {}, user: { id: 'driver-1' } }, res, next);
		await done;

		expect(prisma.trip.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 21 }));
	});
});
