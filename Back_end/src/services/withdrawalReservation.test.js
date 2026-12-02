import { jest } from '@jest/globals';
import { refundWithdrawalReservation, reserveWithdrawalAmount } from './withdrawalReservation.js';

describe('withdrawal reservations', () => {
  test('reserves the amount only when the wallet can cover it', async () => {
    const tx = { user: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) } };

    await reserveWithdrawalAmount(tx, 'user-1', 120);

    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'user-1', wallet: { gte: 120 } },
      data: { wallet: { decrement: 120 } },
    });
  });

  test('does not reserve more than the wallet balance', async () => {
    const tx = { user: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) } };

    await expect(reserveWithdrawalAmount(tx, 'user-1', 120)).rejects.toThrow('الرصيد غير كافي');
  });

  test('refunds only the amount actually reserved', async () => {
    const tx = { user: { update: jest.fn() } };

    await expect(refundWithdrawalReservation(tx, {
      userId: 'user-1', amount: 120, reserved: true, reservedAmount: 75,
    })).resolves.toBe(true);
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { wallet: { increment: 75 } },
    });

    await expect(refundWithdrawalReservation(tx, {
      userId: 'user-1', amount: 120, reserved: false, reservedAmount: 0,
    })).resolves.toBe(false);
    expect(tx.user.update).toHaveBeenCalledTimes(1);
  });
});
