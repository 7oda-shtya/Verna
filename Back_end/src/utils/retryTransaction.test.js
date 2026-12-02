import { jest } from '@jest/globals';
import { retryTransaction } from './retryTransaction.js';

describe('retryTransaction', () => {
	test('retries serialization conflicts and returns a successful result', async () => {
		const operation = jest.fn()
			.mockRejectedValueOnce({ code: 'P2034' })
			.mockResolvedValue('committed');

		await expect(retryTransaction(operation)).resolves.toBe('committed');
		expect(operation).toHaveBeenCalledTimes(2);
	});

	test('returns a conflict after three serialization failures', async () => {
		const operation = jest.fn().mockRejectedValue({ code: 'P2034' });

		await expect(retryTransaction(operation)).rejects.toMatchObject({ statusCode: 409 });
		expect(operation).toHaveBeenCalledTimes(3);
	});

	test('does not retry non-serialization errors', async () => {
		const error = new Error('failure');
		const operation = jest.fn().mockRejectedValue(error);

		await expect(retryTransaction(operation)).rejects.toBe(error);
		expect(operation).toHaveBeenCalledTimes(1);
	});
});
