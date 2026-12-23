import { jest } from '@jest/globals';

const prisma = {
	trip: { updateMany: jest.fn() },
	offer: { findMany: jest.fn(), updateMany: jest.fn() },
	coupon: { update: jest.fn() },
	$transaction: jest.fn(),
};
const sendNotification = jest.fn();
const recalculateUserReputation = jest.fn();
const emitToOnlineDrivers = jest.fn();
const emitToUser = jest.fn();

jest.unstable_mockModule('../db.js', () => ({ prisma }));
jest.unstable_mockModule('../services/notification.service.js', () => ({ sendNotification }));
jest.unstable_mockModule('../services/reputation.service.js', () => ({ recalculateUserReputation }));
jest.unstable_mockModule('../socket/index.js', () => ({ emitToOnlineDrivers, emitToUser }));

const { cancelMissedAsapTrip, cancelPendingTrip } = await import('./tripExpiration.job.js');

describe('trip expiration lifecycle', () => {
	beforeEach(() => {
		prisma.trip.updateMany.mockReset();
		prisma.offer.findMany.mockReset();
		prisma.offer.updateMany.mockReset();
		prisma.coupon.update.mockReset();
		prisma.$transaction.mockReset();
		[sendNotification, recalculateUserReputation, emitToOnlineDrivers, emitToUser]
			.forEach(mock => mock.mockReset().mockResolvedValue(undefined));
	});

	test('reopens an ASAP booking when its driver does not start it', async () => {
		const trip = {
			id: 'trip-asap',
			clientId: 'client-1',
			driverId: 'driver-1',
			status: 'BOOKED',
			scheduledTime: null,
			expiresAt: new Date(Date.now() - 1000),
			appliedCouponId: 'coupon-1',
			startName: 'البداية',
			endName: 'الوجهة',
			ridersCount: 1,
		};
		const updateTrip = jest.fn().mockResolvedValue({ count: 1 });
		const updateOffers = jest.fn().mockResolvedValue({ count: 1 });
		const releaseCoupon = jest.fn().mockResolvedValue({});
		prisma.$transaction.mockImplementation(callback => callback({
			trip: { updateMany: updateTrip },
			offer: {
				findMany: jest.fn().mockResolvedValue([{ id: 'offer-1', driverId: 'driver-1' }]),
				updateMany: updateOffers,
			},
			coupon: { update: releaseCoupon },
		}));

		expect(await cancelMissedAsapTrip(trip)).toBe(true);
		expect(updateTrip).toHaveBeenCalledWith(expect.objectContaining({
			where: expect.objectContaining({ id: 'trip-asap', status: 'BOOKED', driverId: 'driver-1' }),
			data: expect.objectContaining({
				status: 'PENDING',
				driverId: null,
				price: 0,
				cancelledByDriverId: 'driver-1',
				acceptedAt: null,
			}),
		}));
		expect(releaseCoupon).toHaveBeenCalledWith({ where: { id: 'coupon-1' }, data: { usedAt: null, tripId: null } });
		expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({
			userId: 'client-1',
			body: 'السائق لم يبدأ الرحلة، أعدنا طلبك',
		}));
		expect(recalculateUserReputation).toHaveBeenCalledWith('driver-1', expect.any(Date));
		expect(emitToOnlineDrivers).toHaveBeenCalledWith('ride:new', expect.objectContaining({ id: 'trip-asap' }), 'driver-1');
	});

	test('cancels expired pending requests and closes their outstanding offers', async () => {
		const trip = {
			id: 'trip-pending',
			clientId: 'client-1',
			status: 'PENDING',
			scheduledTime: null,
			expiresAt: new Date(Date.now() - 1000),
		};
		prisma.$transaction.mockImplementation(callback => callback({
			trip: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
			offer: {
				findMany: jest.fn().mockResolvedValue([{ id: 'offer-1', driverId: 'driver-1' }]),
				updateMany: jest.fn().mockResolvedValue({ count: 1 }),
			},
		}));

		expect(await cancelPendingTrip(trip)).toBe(true);
		expect(emitToUser).toHaveBeenCalledWith('driver-1', 'offer:closed', expect.objectContaining({
			tripId: 'trip-pending',
			offerId: 'offer-1',
		}));
		expect(emitToOnlineDrivers).toHaveBeenCalledWith('ride:cancelled', { tripId: 'trip-pending' });
	});
});
