import { jest } from '@jest/globals';

const tx = {
	withdrawalRequest: {
		findUnique: jest.fn(),
		updateMany: jest.fn(),
	},
	user: { update: jest.fn() },
};
const transaction = jest.fn();
const sendNotification = jest.fn();

jest.unstable_mockModule('../../db.js', () => ({
	prisma: { $transaction: transaction },
}));
jest.unstable_mockModule('../../services/notification.service.js', () => ({
	sendNotification,
}));

const { reviewWalletRequest } = await import('./wallet.controller.js');

function invoke(req) {
	return new Promise(resolve => {
		const res = {
			status: jest.fn().mockReturnThis(),
			json: jest.fn(body => resolve({ body })),
		};
		reviewWalletRequest(req, res, error => resolve({ error }));
	});
}

describe('admin wallet review', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		transaction.mockImplementation(async operation => operation(tx));
	});

	test('rejects an invalid status before starting a transaction', async () => {
		const result = await invoke({
			params: { type: 'withdrawal', id: 'withdrawal-1' },
			body: { status: 'PENDING' },
		});

		expect(result.error).toMatchObject({ statusCode: 400 });
		expect(transaction).not.toHaveBeenCalled();
	});

	test('refunds exactly the reserved amount when rejecting a withdrawal', async () => {
		tx.withdrawalRequest.findUnique.mockResolvedValue({
			id: 'withdrawal-1',
			userId: 'user-1',
			amount: 100,
			reserved: true,
			reservedAmount: 65,
			status: 'PENDING',
		});
		tx.withdrawalRequest.updateMany.mockResolvedValue({ count: 1 });
		tx.withdrawalRequest.findUnique.mockResolvedValueOnce({
			id: 'withdrawal-1',
			userId: 'user-1',
			amount: 100,
			reserved: true,
			reservedAmount: 65,
			status: 'PENDING',
		}).mockResolvedValueOnce({ id: 'withdrawal-1', userId: 'user-1', amount: 100 });

		const result = await invoke({
			params: { type: 'withdrawal', id: 'withdrawal-1' },
			body: { status: 'REJECTED' },
		});

		expect(result.body.success).toBe(true);
		expect(tx.user.update).toHaveBeenCalledWith({
			where: { id: 'user-1' },
			data: { wallet: { increment: 65 } },
		});
	});
});
