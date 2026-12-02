import { jest } from '@jest/globals';

const tx = {
	$queryRaw: jest.fn(),
	trip: {
		findFirst: jest.fn(),
		findMany: jest.fn(),
		updateMany: jest.fn(),
	},
	offer: { findMany: jest.fn(), updateMany: jest.fn() },
	deviceToken: { deleteMany: jest.fn() },
	user: { findUnique: jest.fn(), update: jest.fn() },
};
const prismaTransaction = jest.fn();
const prismaUserFindUnique = jest.fn();
const compare = jest.fn();
const hash = jest.fn();
const emitToOnlineDrivers = jest.fn();
const emitToUser = jest.fn();
const disconnectUserSockets = jest.fn();

jest.unstable_mockModule('../../db.js', () => ({
	prisma: {
		$transaction: prismaTransaction,
		user: { findUnique: prismaUserFindUnique },
	},
}));
jest.unstable_mockModule('bcryptjs', () => ({
	default: { compare, hash },
}));
jest.unstable_mockModule('../../socket/index.js', () => ({
	emitToOnlineDrivers,
	emitToUser,
	disconnectUserSockets,
}));
jest.unstable_mockModule('../../services/reputation.service.js', () => ({
	recalculateUserReputation: jest.fn(),
}));

const { deleteAccount } = await import('./auth.controller.js');

function invokeDelete() {
	return new Promise(resolve => {
		const res = {
			status: jest.fn().mockReturnThis(),
			json: jest.fn(body => resolve({ body })),
		};
		deleteAccount(
			{ user: { id: 'user-1' }, body: { password: 'secret' } },
			res,
			error => resolve({ error }),
		);
	});
}

function setTransactionState({ activeTrip = null, wallet = 0, pendingTrips = [], pendingOffers = [] } = {}) {
	tx.trip.findFirst.mockResolvedValue(activeTrip);
	tx.user.findUnique.mockResolvedValue({ wallet });
	tx.trip.findMany.mockResolvedValue(pendingTrips);
	tx.offer.findMany.mockResolvedValue(pendingOffers);
	tx.trip.updateMany.mockResolvedValue({ count: pendingTrips.length });
	tx.offer.updateMany.mockResolvedValue({ count: pendingOffers.length });
	tx.deviceToken.deleteMany.mockResolvedValue({ count: 0 });
	tx.user.update.mockResolvedValue({});
	prismaTransaction.mockImplementation(async operation => operation(tx));
}

describe('deleteAccount', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		prismaUserFindUnique.mockResolvedValue({ password: 'hashed' });
		compare.mockResolvedValue(true);
		hash.mockResolvedValue('disabled');
		setTransactionState();
	});

	test('refuses deletion while the user has an active trip', async () => {
		setTransactionState({ activeTrip: { id: 'trip-active' } });

		const result = await invokeDelete();

		expect(result.error).toMatchObject({ statusCode: 409 });
		expect(tx.user.update).not.toHaveBeenCalled();
	});

	test('refuses deletion while the wallet has a positive balance', async () => {
		setTransactionState({ wallet: 1 });

		const result = await invokeDelete();

		expect(result.error).toMatchObject({ statusCode: 409 });
		expect(tx.user.update).not.toHaveBeenCalled();
	});

	test('cancels pending trips and offers, emits updates, and disconnects the user', async () => {
		setTransactionState({
			pendingTrips: [{ id: 'trip-1' }],
			pendingOffers: [{ id: 'offer-1', tripId: 'trip-1', driverId: 'driver-1' }],
		});

		const result = await invokeDelete();

		expect(result.body.success).toBe(true);
		expect(emitToOnlineDrivers).toHaveBeenCalledWith('ride:cancelled', { tripId: 'trip-1' });
		expect(emitToUser).toHaveBeenCalledWith('driver-1', 'offer:closed', {
			tripId: 'trip-1',
			offerId: 'offer-1',
			status: 'CANCELLED',
		});
		expect(disconnectUserSockets).toHaveBeenCalledWith('user-1');
	});
});
