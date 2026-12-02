import { jest } from '@jest/globals';
import { assertOfferFitsDriverCapacity, getDriverSeatCapacity } from './driverCapacity.js';

describe('driver trip capacity', () => {
  test('sums riders in BOOKED and STARTED trips for used seats', async () => {
    const prisma = {
      car: { findUnique: jest.fn().mockResolvedValue({ seats: 5 }) },
      trip: { aggregate: jest.fn().mockResolvedValue({ _sum: { ridersCount: 3 } }) },
    };

    await expect(getDriverSeatCapacity(prisma, 'driver-1')).resolves.toEqual({ seats: 5, usedSeats: 3 });
    expect(prisma.trip.aggregate).toHaveBeenCalledWith({
      where: { driverId: 'driver-1', status: { in: ['BOOKED', 'STARTED'] } },
      _sum: { ridersCount: true },
    });
  });

  test('offer acceptance is rejected when remaining seats are insufficient', () => {
    expect(() => assertOfferFitsDriverCapacity(4, 3, 2)).toThrow(
      expect.objectContaining({ statusCode: 409, message: 'لم تعد هناك أماكن كافية في سيارة السائق لقبول هذه الرحلة' }),
    );
  });
});
