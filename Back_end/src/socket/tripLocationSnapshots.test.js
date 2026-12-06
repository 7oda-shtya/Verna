import { jest } from '@jest/globals';
import {
  clearTerminalTripLocationSnapshots,
  clearTripLocationSnapshot,
  getTripLocationSnapshot,
  storeTripLocationSnapshot,
  LOCATION_SNAPSHOT_TTL_MS,
} from './tripLocationSnapshots.js';

const tripId = 'trip-1';
const clientId = 'client-1';
const driverId = 'driver-1';

describe('trip location snapshots', () => {
  afterEach(() => {
    clearTripLocationSnapshot(tripId);
  });

  test('stores each participant location independently', () => {
    const now = Date.now();
    const clientLocation = { lat: 30.1, lng: 31.2, role: 'CLIENT', timestamp: new Date(now).toISOString() };
    const driverLocation = { lat: 29.9, lng: 31.1, role: 'DRIVER', timestamp: new Date(now + 1).toISOString() };

    storeTripLocationSnapshot(tripId, clientId, clientLocation, now);
    storeTripLocationSnapshot(tripId, driverId, driverLocation, now + 1);

    expect(getTripLocationSnapshot(tripId, clientId, now + 1)).toEqual(clientLocation);
    expect(getTripLocationSnapshot(tripId, driverId, now + 1)).toEqual(driverLocation);
    expect(getTripLocationSnapshot(tripId, undefined, now + 1)).toEqual(driverLocation);
  });

  test('evicts participant locations older than ten minutes', () => {
    const now = Date.now();
    const oldTimestamp = new Date(now).toISOString();
    const freshTimestamp = new Date(now + LOCATION_SNAPSHOT_TTL_MS - 60_000).toISOString();

    storeTripLocationSnapshot(tripId, driverId, {
      lat: 30,
      lng: 31,
      role: 'DRIVER',
      timestamp: oldTimestamp,
    }, now);
    storeTripLocationSnapshot(tripId, clientId, {
      lat: 29,
      lng: 30,
      role: 'CLIENT',
      timestamp: freshTimestamp,
    }, now + LOCATION_SNAPSHOT_TTL_MS - 60_000);

    expect(getTripLocationSnapshot(tripId, driverId, now + LOCATION_SNAPSHOT_TTL_MS + 1)).toBeNull();
    expect(getTripLocationSnapshot(tripId, clientId, now + LOCATION_SNAPSHOT_TTL_MS + 1)).toEqual({
      lat: 29,
      lng: 30,
      role: 'CLIENT',
      timestamp: freshTimestamp,
    });
  });

  test('clears every participant location for completed or cancelled trips', async () => {
    const timestamp = new Date().toISOString();
    storeTripLocationSnapshot(tripId, clientId, { lat: 30, lng: 31, role: 'CLIENT', timestamp });
    storeTripLocationSnapshot(tripId, driverId, { lat: 29, lng: 30, role: 'DRIVER', timestamp });
    const prisma = {
      trip: {
        findMany: jest.fn().mockResolvedValue([{ id: tripId }]),
      },
    };

    await clearTerminalTripLocationSnapshots(prisma);

    expect(prisma.trip.findMany).toHaveBeenCalledWith({
      where: {
        id: { in: [tripId] },
        status: { in: ['COMPLETED', 'CANCELLED', 'CANCELLED_BY_DRIVER', 'CANCELLED_BY_CLIENT'] },
      },
      select: { id: true },
    });
    expect(getTripLocationSnapshot(tripId, clientId)).toBeNull();
    expect(getTripLocationSnapshot(tripId, driverId)).toBeNull();
  });
});
