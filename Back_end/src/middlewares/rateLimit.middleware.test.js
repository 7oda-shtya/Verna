import { jest } from '@jest/globals';
import express from 'express';
import { adminLoginLimiter, rateLimitHandler } from './rateLimit.middleware.js';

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

	test('admin login route returns 429 after five failed attempts without throwing', async () => {
		const app = express();
		app.use(express.json());
		app.post('/admin/login', adminLoginLimiter, (req, res) => res.status(401).json({ success: false }));
		const server = app.listen(0);
		await new Promise(resolve => server.once('listening', resolve));

		try {
			const { port } = server.address();
			const request = () => fetch(`http://127.0.0.1:${port}/admin/login`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ phone: '+201012345678' }),
			});

			for (let attempt = 0; attempt < 5; attempt += 1) {
				const response = await request();
				expect(response.status).toBe(401);
			}
			const sixthResponse = await request();
			expect(sixthResponse.status).toBe(429);
			expect((await sixthResponse.json()).field).toBe('RATE_LIMITED');
		} finally {
			await new Promise((resolve, reject) => {
				server.close(error => error ? reject(error) : resolve());
			});
		}
	});
});
