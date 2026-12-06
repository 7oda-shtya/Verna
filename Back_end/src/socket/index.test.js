import { jest } from '@jest/globals';
import { clearTripLocationSnapshot, storeTripLocationSnapshot } from './tripLocationSnapshots.js';

const tripFindFirst = jest.fn();
const prisma = {
  trip: { findFirst: tripFindFirst },
  user: { findUnique: jest.fn(), updateMany: jest.fn() },
  message: { create: jest.fn(), count: jest.fn(), updateMany: jest.fn() },
};
const sendNotification = jest.fn();
const roomEmit = jest.fn();
let connectionHandler;
let socketServer;

class MockServer {
  constructor() {
    socketServer = this;
    this.use = jest.fn();
    this.on = jest.fn((event, handler) => {
      if (event === 'connection') connectionHandler = handler;
    });
    this.to = jest.fn(() => ({ emit: roomEmit }));
    this.in = jest.fn(() => ({ disconnectSockets: jest.fn() }));
  }
}

jest.unstable_mockModule('socket.io', () => ({ Server: MockServer }));
jest.unstable_mockModule('../db.js', () => ({ prisma }));
jest.unstable_mockModule('../services/notification.service.js', () => ({ sendNotification }));

const { initializeSocket } = await import('./index.js');

function createConnectedSocket(userId, role) {
  const handlers = new Map();
  const socket = {
    id: `${userId}-socket`,
    data: { userId, role },
    handshake: { auth: {}, headers: {} },
    join: jest.fn(),
    leave: jest.fn(),
    emit: jest.fn(),
    on: jest.fn((event, handler) => handlers.set(event, handler)),
    to: jest.fn(() => ({ emit: roomEmit })),
  };
  connectionHandler(socket);
  return { socket, handlers };
}

describe('socket trip location snapshots', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearTripLocationSnapshot('trip-1');
    tripFindFirst.mockResolvedValue({
      id: 'trip-1',
      clientId: 'client-1',
      driverId: 'driver-1',
      status: 'BOOKED',
    });
  });

  test('sends the other participant latest location to a late trip joiner', async () => {
    const timestamp = new Date(Date.now() - 1000).toISOString();
    storeTripLocationSnapshot('trip-1', 'driver-1', {
      lat: 30.1,
      lng: 31.2,
      role: 'DRIVER',
      timestamp,
    });
    storeTripLocationSnapshot('trip-1', 'client-1', {
      lat: 40.1,
      lng: 41.2,
      role: 'CLIENT',
      timestamp: new Date().toISOString(),
    });
    const setIntervalSpy = jest.spyOn(globalThis, 'setInterval').mockReturnValue({ unref: jest.fn() });
    initializeSocket({});
    const { socket, handlers } = createConnectedSocket('client-1', 'CLIENT');
    const acknowledge = jest.fn();

    await handlers.get('trip:join')('trip-1', acknowledge);

    expect(acknowledge).toHaveBeenCalledWith({ success: true });
    expect(socket.emit).toHaveBeenCalledWith('location:update', {
      tripId: 'trip-1',
      userId: 'driver-1',
      lat: 30.1,
      lng: 31.2,
      role: 'DRIVER',
      timestamp,
    });
    expect(tripFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: 'trip-1',
        OR: expect.any(Array),
      }),
    }));
    expect(socketServer).toBeDefined();
    setIntervalSpy.mockRestore();
  });

  test('broadcasts location updates in the same trip and user shape', async () => {
    const setIntervalSpy = jest.spyOn(globalThis, 'setInterval').mockReturnValue({ unref: jest.fn() });
    initializeSocket({});
    const { socket, handlers } = createConnectedSocket('driver-1', 'DRIVER');
    const acknowledge = jest.fn();

    await handlers.get('location:update')({ tripId: 'trip-1', lat: 30.1, lng: 31.2 }, acknowledge);

    expect(acknowledge).toHaveBeenCalledWith({ success: true });
    expect(socket.to).toHaveBeenCalledWith('trip:trip-1');
    expect(roomEmit).toHaveBeenCalledWith('location:update', expect.objectContaining({
      tripId: 'trip-1',
      userId: 'driver-1',
      lat: 30.1,
      lng: 31.2,
      role: 'DRIVER',
      timestamp: expect.any(String),
    }));
    expect(roomEmit.mock.calls[0][1]).toHaveProperty('timestamp');
    setIntervalSpy.mockRestore();
  });
});
