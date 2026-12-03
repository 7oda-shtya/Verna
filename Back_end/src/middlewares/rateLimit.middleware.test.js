import { jest } from '@jest/globals';
import { rateLimitHandler } from './rateLimit.middleware.js';

describe('rate limit response', () => {
	test('returns the remaining wait as a countdown and retry detail', () => {
		const json = jest.fn();
		const res = { status: jest.fn(() => ({ json })) };
		const req = { rateLimit: { resetTime: new Date(Date.now() + 65_000) } };

		rateLimitHandler(req, res);

		expect(res.status).toHaveBeenCalledWith(429);
		expect(json).toHaveBeenCalledWith(expect.objectContaining({
			success: false,
			field: 'RATE_LIMITED',
			message: expect.stringMatching(/^حاول بعد 01:0[45]$/),
			details: { retryAfterSeconds: expect.any(Number) },
		}));
	});
});
