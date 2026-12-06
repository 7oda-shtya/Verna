import { jest } from '@jest/globals';

const prisma = {
	trip: { groupBy: jest.fn() },
	user: { findMany: jest.fn() },
	weeklyLeaderboard: { findMany: jest.fn(), findUnique: jest.fn() },
};
jest.unstable_mockModule('../../db.js', () => ({ prisma }));
jest.unstable_mockModule('../../utils/date.js', () => ({
	getCurrentWeekStart: () => new Date('2026-12-01T00:00:00.000Z'),
}));

const { getMyLeaderboardStatus } = await import('./leaderboard.controller.js');

describe('leaderboard response normalization', () => {
	beforeEach(() => {
		prisma.trip.groupBy.mockReset();
		prisma.user.findMany.mockReset();
		prisma.weeklyLeaderboard.findMany.mockReset();
		prisma.weeklyLeaderboard.findUnique.mockReset();
	});

	test('returns nested and legacy user keys for both weeks and handles missing users', async () => {
		prisma.trip.groupBy.mockResolvedValue([
			{ driverId: 'current-user', _count: { id: 3 } },
			{ driverId: 'missing-user', _count: { id: 2 } },
		]);
		prisma.user.findMany.mockResolvedValue([
			{ id: 'current-user', name: 'Current User', username: 'current', avatar: 'current.png' },
		]);
		prisma.weeklyLeaderboard.findMany.mockResolvedValue([
			{
				userId: 'last-user',
				rank: 1,
				tripCount: 4,
				user: { id: 'last-user', name: 'Last User', username: 'last', avatar: 'last.png' },
			},
			{ userId: 'deleted-user', rank: 2, tripCount: 2, user: null },
		]);
		prisma.weeklyLeaderboard.findUnique.mockResolvedValue({ rank: 1, tripCount: 4 });

		let response;
		let resolveDone;
		let rejectDone;
		const done = new Promise((resolve, reject) => {
			resolveDone = resolve;
			rejectDone = reject;
		});
		const res = {
			status: jest.fn(() => res),
			json: jest.fn(value => {
				response = value;
				resolveDone();
				return res;
			}),
		};
		getMyLeaderboardStatus({ user: { id: 'current-user', role: 'DRIVER' } }, res, error => {
			rejectDone(error);
		});
		await done;

		const { lastWeek, currentWeek } = response.data;
		expect(currentWeek.top10[0]).toEqual({
			user: { id: 'current-user', name: 'Current User', username: 'current', avatar: 'current.png' },
			id: 'current-user',
			name: 'Current User',
			username: 'current',
			avatar: 'current.png',
			tripCount: 3,
			rank: 1,
		});
		expect(currentWeek.top10[1]).toEqual({
			user: null,
			id: 'missing-user',
			name: null,
			username: null,
			avatar: null,
			tripCount: 2,
			rank: 2,
		});
		expect(lastWeek.top10[0]).toEqual({
			user: { id: 'last-user', name: 'Last User', username: 'last', avatar: 'last.png' },
			id: 'last-user',
			name: 'Last User',
			username: 'last',
			avatar: 'last.png',
			tripCount: 4,
			rank: 1,
		});
		expect(lastWeek.top10[1]).toEqual({
			user: null,
			id: 'deleted-user',
			name: null,
			username: null,
			avatar: null,
			tripCount: 2,
			rank: 2,
		});
	});
});
