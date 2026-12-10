import { jest } from '@jest/globals';

const prisma = {
	trip: {
		findUnique: jest.fn(),
		findFirst: jest.fn(),
		findMany: jest.fn(),
		updateMany: jest.fn(),
	},
	offer: { findMany: jest.fn(), updateMany: jest.fn() },
	coupon: { update: jest.fn() },
	$transaction: jest.fn(),
};
const applyClientCancellationConsequences = jest.fn();
const assertUserCanRequestTrip = jest.fn();
const sendNotification = jest.fn();
const emitToOnlineDrivers = jest.fn();
const emitToUser = jest.fn();
const clearTripTimers = jest.fn();
const scheduleTripTimers = jest.fn();
const getDriverSeatCapacity = jest.fn();

jest.unstable_mockModule('../../db.js', () => ({ prisma }));
jest.unstable_mockModule('../../services/reputation.service.js', () => ({
	applyClientCancellationConsequences,
	assertUserCanRequestTrip,
	toBanDto: user => user && ({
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
	}),
}));
jest.unstable_mockModule('../../services/notification.service.js', () => ({ sendNotification }));
jest.unstable_mockModule('../../socket/index.js', () => ({ emitToOnlineDrivers, emitToUser }));
jest.unstable_mockModule('../../services/tripLifecycle.service.js', () => ({ clearTripTimers, scheduleTripTimers }));
jest.unstable_mockModule('../../services/driverCapacity.js', () => ({
	assertOfferFitsDriverCapacity: jest.fn(),
	getDriverSeatCapacity,
}));
jest.unstable_mockModule('../../utils/retryTransaction.js', () => ({ retryTransaction: callback => callback() }));

const { cancelTrip, getClientTrip, getMyTrips } = await import('./trip.controller.js');

const invoke = async (handler, req) => {
	let response;
	let caughtError;
	const res = {
		status: jest.fn(() => res),
		json: jest.fn(value => { response = value; return res; }),
	};
	await handler(req, res, error => { caughtError = error; });
	return { response, caughtError, res };
};

describe('client trip privacy and cancellation', () => {
	beforeEach(() => {
		Object.values(prisma.trip).forEach(mock => mock.mockReset());
		Object.values(prisma.offer).forEach(mock => mock.mockReset());
		prisma.coupon.update.mockReset();
		prisma.$transaction.mockReset();
		[applyClientCancellationConsequences, assertUserCanRequestTrip, sendNotification, emitToOnlineDrivers, emitToUser, clearTripTimers, scheduleTripTimers, getDriverSeatCapacity]
			.forEach(mock => mock.mockReset().mockResolvedValue(undefined));
	});

	test('client cancellation never returns the full user record', async () => {
		prisma.trip.findUnique.mockResolvedValue({
			id: 'trip-booked',
			clientId: 'client-1',
			driverId: 'driver-1',
			status: 'BOOKED',
			createdAt: new Date(),
			acceptedAt: new Date(),
			appliedCouponId: null,
		});
		prisma.$transaction.mockImplementation(callback => callback({
			trip: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
			coupon: { update: jest.fn() },
		}));
		applyClientCancellationConsequences.mockResolvedValue({
			password: 'secret-hash',
			phone: '01000000000',
			wallet: 900,
			isBanned: false,
			reputationScore: 100,
			reputationLabel: 'سمعة ممتازة',
		});

		const { response, caughtError } = await invoke(cancelTrip, {
			params: { tripId: 'trip-booked' },
			user: { id: 'client-1' },
		});

		expect(caughtError).toBeUndefined();
		expect(response.data.ban).not.toHaveProperty('password');
		expect(response.data.ban).not.toHaveProperty('phone');
		expect(response.data.ban).not.toHaveProperty('wallet');
	});

	test('booked cancellation uses a conditional update and reports a race as 409', async () => {
		prisma.trip.findUnique.mockResolvedValue({
			id: 'trip-booked',
			clientId: 'client-1',
			status: 'BOOKED',
			createdAt: new Date(),
			acceptedAt: new Date(),
		});
		prisma.$transaction.mockImplementation(callback => callback({
			trip: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
			coupon: { update: jest.fn() },
		}));

		const { caughtError } = await invoke(cancelTrip, {
			params: { tripId: 'trip-booked' },
			user: { id: 'client-1' },
		});

		expect(caughtError.statusCode).toBe(409);
	});

	test('started trips cannot be cancelled', async () => {
		prisma.trip.findUnique.mockResolvedValue({ id: 'trip-started', clientId: 'client-1', status: 'STARTED' });

		const { caughtError } = await invoke(cancelTrip, {
			params: { tripId: 'trip-started' },
			user: { id: 'client-1' },
		});

		expect(caughtError.statusCode).toBe(400);
		expect(caughtError.message).toBe('لا يمكن إلغاء رحلة بدأت بالفعل');
	});

	test.each([
		['PENDING', null],
		['COMPLETED', null],
		['CANCELLED', null],
	])('hides the driver phone for %s trips', async status => {
		prisma.trip.findFirst.mockResolvedValue({
			id: 'trip-1',
			status,
			driver: { id: 'driver-1', phone: '01000000000' },
		});

		const { response } = await invoke(getClientTrip, {
			params: { tripId: 'trip-1' },
			user: { id: 'client-1' },
		});

		expect(response.data.driver.phone).toBeNull();
	});

	test('keeps the driver phone only for booked and started trips', async () => {
		prisma.trip.findFirst.mockResolvedValue({
			id: 'trip-1',
			status: 'BOOKED',
			driver: { id: 'driver-1', phone: '01000000000' },
		});

		const { response } = await invoke(getClientTrip, {
			params: { tripId: 'trip-1' },
			user: { id: 'client-1' },
		});

		expect(response.data.driver.phone).toBe('01000000000');
	});

	test('requests cursor pagination with a fixed page size', async () => {
		prisma.trip.findMany.mockResolvedValue([]);

		await invoke(getMyTrips, { query: {}, user: { id: 'client-1' } });

		expect(prisma.trip.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 21 }));
	});
});
