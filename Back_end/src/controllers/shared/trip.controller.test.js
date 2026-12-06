import { jest } from '@jest/globals';

const prisma = { trip: { findUnique: jest.fn() } };
jest.unstable_mockModule('../../db.js', () => ({ prisma }));

const { getTripSummary } = await import('./trip.controller.js');

const invoke = async (userId, tripId = 'trip-1') => {
	let response;
	let caughtError;
	let resolveDone;
	const done = new Promise(resolve => {
		resolveDone = resolve;
	});
	const res = {
		status: jest.fn(() => res),
		json: jest.fn(value => {
			response = value;
			resolveDone();
			return res;
		}),
	};
	await getTripSummary({ params: { tripId }, user: { id: userId } }, res, error => {
		caughtError = error;
		resolveDone();
	});
	await done;
	return { response, caughtError, res };
};

describe('shared trip summary', () => {
	beforeEach(() => prisma.trip.findUnique.mockReset());

	const makeTrip = (status = 'STARTED') => ({
			id: 'trip-1',
			status,
			price: 125,
			paymentMethod: 'CASH',
			startName: 'Start',
			endName: 'End',
			completedAt: status === 'COMPLETED' ? new Date('2026-12-01T10:00:00Z') : null,
			clientId: 'client-1',
			driverId: 'driver-1',
			client: {
				id: 'client-1', name: 'Client', username: 'client', avatar: 'client.png',
				avgRating: 4.5, role: 'CLIENT', phone: '111',
			},
			driver: {
				id: 'driver-1', name: 'Driver', username: 'driver', avatar: 'driver.png',
				avgRating: 4.8, role: 'DRIVER', phone: '222',
			},
			rate: {
				id: 'rate-1', raterId: 'client-1', rateStars: 5,
				comment: 'Great', createdAt: new Date('2026-12-01T10:30:00Z'),
			},
			report: {
				id: 'report-1', reporterId: 'driver-1', status: 'PENDING',
				createdAt: new Date('2026-12-01T10:45:00Z'),
			},
		});

	test.each([
		['client-1', 'driver', '222'],
		['driver-1', 'client', '111'],
	])('returns summary from participant %s perspective', async (userId, otherRole, otherPhone) => {
		prisma.trip.findUnique.mockResolvedValue(makeTrip());

		const { response } = await invoke(userId);
		const expectedOtherParty = otherRole === 'driver'
			? {
				id: 'driver-1', name: 'Driver', username: 'driver', avatar: 'driver.png',
				avgRating: 4.8, role: 'DRIVER', phone: otherPhone,
			}
			: {
				id: 'client-1', name: 'Client', username: 'client', avatar: 'client.png',
				avgRating: 4.5, role: 'CLIENT', phone: otherPhone,
			};
		expect(response.data).toEqual({
			trip: {
				id: 'trip-1',
				status: 'STARTED',
				price: 125,
				paymentMethod: 'CASH',
				startName: 'Start',
				endName: 'End',
				completedAt: null,
			},
			otherParty: expectedOtherParty,
			myRating: userId === 'client-1'
				? {
					id: 'rate-1', rateStars: 5, comment: 'Great',
					createdAt: new Date('2026-12-01T10:30:00Z'),
				}
				: null,
			myReport: userId === 'driver-1'
				? {
					id: 'report-1', status: 'PENDING',
					createdAt: new Date('2026-12-01T10:45:00Z'),
				}
				: null,
		});
	});

	test('does not expose a trip summary to a nonparticipant', async () => {
		prisma.trip.findUnique.mockResolvedValue(makeTrip());

		const { caughtError } = await invoke('stranger');

		expect(caughtError.statusCode).toBe(403);
	});

	test('omits the other party phone after the trip is completed', async () => {
		prisma.trip.findUnique.mockResolvedValue(makeTrip('COMPLETED'));

		const { response } = await invoke('client-1');

		expect(response.data.otherParty).not.toHaveProperty('phone');
	});
});
