import { jest } from '@jest/globals';

const prisma = {
	trip: {
		findUnique: jest.fn(),
		updateMany: jest.fn(),
		count: jest.fn(),
	},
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

jest.unstable_mockModule('../../db.js', () => ({ prisma }));
jest.unstable_mockModule('../../services/notification.service.js', () => ({ sendNotification }));
jest.unstable_mockModule('../../services/reputation.service.js', () => ({ recalculateUserReputation }));
jest.unstable_mockModule('../../socket/index.js', () => ({ emitToOnlineDrivers, emitToUser }));
jest.unstable_mockModule('../../services/coupon.service.js', () => ({ issueCoupon }));
jest.unstable_mockModule('../../services/tripLifecycle.service.js', () => ({ clearTripTimers, scheduleTripTimers }));
jest.unstable_mockModule('../../services/driverCapacity.js', () => ({ getDriverSeatCapacity: jest.fn() }));
jest.unstable_mockModule('../../services/tripDeadlines.js', () => ({ computeExpiresAt: jest.fn() }));

const { startTrip, endTrip } = await import('./trip.controller.js');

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
		prisma.$transaction.mockImplementation(async callback => callback({
			trip: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
		}));
		prisma.trip.count.mockResolvedValue(1);
		prisma.user.findUnique.mockResolvedValue({});
		const { res, next, done } = response();

		endTrip({ params: { tripId: trip.id }, user: { id: trip.driverId }, body: {} }, res, next);
		await done;

		expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({
			userId: trip.clientId,
			data: { tripId: trip.id, status: 'COMPLETED' },
		}));
		expect(emitToUser).toHaveBeenCalledWith(trip.clientId, 'trip:status', {
			tripId: trip.id,
			status: 'COMPLETED',
		});
	});
});
