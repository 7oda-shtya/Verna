import { jest } from '@jest/globals';

const findUnique = jest.fn();
const verify = jest.fn();

jest.unstable_mockModule('../db.js', () => ({
	prisma: { user: { findUnique } },
}));
jest.unstable_mockModule('jsonwebtoken', () => ({
	default: { verify },
}));

const { authenticate } = await import('./auth.middleware.js');

function callAuthenticate() {
	return new Promise(resolve => {
		authenticate(
			{ headers: { authorization: 'Bearer test-token' } },
			{},
			error => resolve(error || null),
		);
	});
}

describe('authenticate account status', () => {
	beforeEach(() => {
		findUnique.mockReset();
		verify.mockReset().mockReturnValue({ userId: 'user-1' });
	});

	test('rejects banned accounts with 403', async () => {
		findUnique.mockResolvedValue({ id: 'user-1', accountStatus: 'BANNED' });

		await expect(callAuthenticate()).resolves.toMatchObject({
			statusCode: 403,
			message: 'تم إيقاف هذا الحساب',
		});
	});

	test('allows pending accounts through authentication', async () => {
		findUnique.mockResolvedValue({ id: 'user-1', accountStatus: 'PENDING' });

		await expect(callAuthenticate()).resolves.toBeNull();
	});
});
