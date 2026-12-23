import { jest } from '@jest/globals';

const tripFindFirst = jest.fn();
const tripFindMany = jest.fn();
const messageFindMany = jest.fn();
const messageGroupBy = jest.fn();
const messageCount = jest.fn();
const messageUpdateMany = jest.fn();

jest.unstable_mockModule('../../db.js', () => ({
  prisma: {
    trip: { findFirst: tripFindFirst, findMany: tripFindMany },
    message: {
      findMany: messageFindMany,
      groupBy: messageGroupBy,
      count: messageCount,
      updateMany: messageUpdateMany,
    },
  },
}));

const {
  getChats,
  getTripMessages,
  getUnreadChatCount,
  markTripMessagesAsRead,
  handlePrismaSchemaError,
} = await import('./message.controller.js');

function response() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

async function invoke(controller, req) {
  const res = response();
  const next = jest.fn();
  await controller(req, res, next);
  await new Promise(resolve => setImmediate(resolve));
  return { res, next };
}

// ---------------------------------------------------------------------------
// handlePrismaSchemaError unit tests
// ---------------------------------------------------------------------------
describe('handlePrismaSchemaError', () => {
  test('P2021 — throws ApiError 503 with Arabic message', () => {
    const err = Object.assign(new Error('table not found'), { code: 'P2021' });
    expect(() => handlePrismaSchemaError(err)).toThrow(
      expect.objectContaining({ statusCode: 503, message: 'الخدمة قيد التحديث، حاول بعد قليل' })
    );
  });

  test('P2022 — throws ApiError 503 with Arabic message', () => {
    const err = Object.assign(new Error('column not found'), { code: 'P2022' });
    expect(() => handlePrismaSchemaError(err)).toThrow(
      expect.objectContaining({ statusCode: 503, message: 'الخدمة قيد التحديث، حاول بعد قليل' })
    );
  });

  test('other Prisma error codes are rethrown as-is', () => {
    const err = Object.assign(new Error('unique constraint'), { code: 'P2002' });
    expect(() => handlePrismaSchemaError(err)).toThrow(err);
  });

  test('plain Error without code is rethrown as-is', () => {
    const err = new Error('network failure');
    expect(() => handlePrismaSchemaError(err)).toThrow(err);
  });

  test('null is rethrown as-is', () => {
    expect(() => handlePrismaSchemaError(null)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// chat controllers
// ---------------------------------------------------------------------------
describe('chat controllers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('denies access to messages for a non-participant', async () => {
    tripFindFirst.mockResolvedValue(null);

    const { res, next } = await invoke(getTripMessages, {
      params: { tripId: 'trip-1' },
      user: { id: 'outsider' },
    });

    expect(res.statusCode).toBeNull();
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 403 });
    expect(messageFindMany).not.toHaveBeenCalled();
  });

  test('P2022 from trip.findFirst in getTripMessages surfaces as 503', async () => {
    const schemaErr = Object.assign(new Error('column not found'), { code: 'P2022' });
    tripFindFirst.mockRejectedValue(schemaErr);

    const { next } = await invoke(getTripMessages, {
      params: { tripId: 'trip-1' },
      user: { id: 'client-1' },
    });

    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 503 });
  });

  test('P2022 from message.findMany in getTripMessages surfaces as 503', async () => {
    tripFindFirst.mockResolvedValue({
      id: 'trip-1', clientId: 'client-1', driverId: 'driver-1',
      status: 'STARTED', client: { id: 'client-1' }, driver: { id: 'driver-1' }, offers: [],
    });
    const schemaErr = Object.assign(new Error('column readAt not found'), { code: 'P2022' });
    messageFindMany.mockRejectedValue(schemaErr);

    const { next } = await invoke(getTripMessages, {
      params: { tripId: 'trip-1' },
      user: { id: 'client-1' },
    });

    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 503 });
  });

  test('returns messages, the other participant, and send permission for an active trip', async () => {
    tripFindFirst.mockResolvedValue({
      id: 'trip-1',
      clientId: 'client-1',
      driverId: 'driver-1',
      status: 'STARTED',
      client: { id: 'client-1', username: 'client', name: 'Client', avatar: null, role: 'CLIENT' },
      driver: { id: 'driver-1', username: 'driver', name: 'Driver', avatar: null, role: 'DRIVER' },
      offers: [],
    });
    messageFindMany.mockResolvedValue([{ id: 'message-1', readAt: null }]);

    const { res, next } = await invoke(getTripMessages, {
      params: { tripId: 'trip-1' },
      user: { id: 'client-1' },
    });

    expect(next).not.toHaveBeenCalled();
    expect(res.body.data).toEqual({
      messages: [{ id: 'message-1', readAt: null }],
      otherParty: { id: 'driver-1', username: 'driver', name: 'Driver', avatar: null, role: 'DRIVER' },
      canSend: true,
    });
  });

  test('does not allow sending from a pending trip without a socket-authorized offer', async () => {
    tripFindFirst.mockResolvedValue({
      id: 'trip-1',
      clientId: 'client-1',
      driverId: 'driver-1',
      status: 'PENDING',
      client: { id: 'client-1' },
      driver: { id: 'driver-1' },
      offers: [],
    });
    messageFindMany.mockResolvedValue([]);

    const { res, next } = await invoke(getTripMessages, {
      params: { tripId: 'trip-1' },
      user: { id: 'driver-1' },
    });

    expect(next).not.toHaveBeenCalled();
    expect(res.body.data.canSend).toBe(false);
  });

  test('marks only unread messages from the other participant as read', async () => {
    tripFindFirst.mockResolvedValue({ id: 'trip-1', clientId: 'client-1', driverId: 'driver-1' });
    messageUpdateMany.mockResolvedValue({ count: 2 });

    const { res, next } = await invoke(markTripMessagesAsRead, {
      params: { tripId: 'trip-1' },
      user: { id: 'client-1' },
    });

    expect(next).not.toHaveBeenCalled();
    expect(messageUpdateMany).toHaveBeenCalledWith({
      where: { tripId: 'trip-1', senderId: { not: 'client-1' }, readAt: null },
      data: { readAt: expect.any(Date) },
    });
    expect(res.body.data).toMatchObject({ tripId: 'trip-1', updatedCount: 2 });
  });

  test('counts only unread messages in the authenticated user’s chats', async () => {
    tripFindMany.mockResolvedValue([{ id: 'trip-1' }, { id: 'trip-2' }]);
    messageCount.mockResolvedValue(3);

    const { res, next } = await invoke(getUnreadChatCount, { user: { id: 'client-1' } });

    expect(next).not.toHaveBeenCalled();
    expect(messageCount).toHaveBeenCalledWith({
      where: {
        tripId: { in: ['trip-1', 'trip-2'] },
        senderId: { not: 'client-1' },
        readAt: null,
      },
    });
    expect(res.body.data).toEqual({ count: 3 });
  });

  test('does not mark messages read when the user is not a trip participant', async () => {
    tripFindFirst.mockResolvedValue(null);

    const { next } = await invoke(markTripMessagesAsRead, {
      params: { tripId: 'trip-1' },
      user: { id: 'outsider' },
    });

    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 403 });
    expect(messageUpdateMany).not.toHaveBeenCalled();
  });

  test('returns activity-ordered chats using the pasted contract fields', async () => {
    tripFindMany.mockResolvedValue([
      {
        id: 'trip-older',
        status: 'BOOKED',
        clientId: 'client-1',
        client: { id: 'client-1' },
        driver: { id: 'driver-1', username: 'driver', name: 'Driver', avatar: 'driver.png', role: 'DRIVER' },
        startName: 'Old start',
        endName: 'Old end',
        createdAt: new Date('2026-12-01T10:00:00.000Z'),
        startedAt: null,
        completedAt: null,
        cancelledAt: null,
        offers: [],
        messages: [{ id: 'old-message', createdAt: new Date('2026-12-02T10:00:00.000Z') }],
      },
      {
        id: 'trip-newer',
        status: 'COMPLETED',
        clientId: 'client-1',
        client: { id: 'client-1' },
        driver: { id: 'driver-2', username: 'driver2', name: 'Driver Two', avatar: null, role: 'DRIVER' },
        startName: 'New start',
        endName: 'New end',
        createdAt: new Date('2026-12-01T10:00:00.000Z'),
        startedAt: null,
        completedAt: new Date('2026-12-03T10:00:00.000Z'),
        cancelledAt: null,
        offers: [],
        messages: [{ id: 'new-message', createdAt: new Date('2026-12-03T09:00:00.000Z') }],
      },
    ]);
    messageGroupBy.mockResolvedValue([
      { tripId: 'trip-older', _count: { _all: 4 } },
      { tripId: 'trip-newer', _count: { _all: 1 } },
    ]);

    const { res, next } = await invoke(getChats, { user: { id: 'client-1' } });

    expect(next).not.toHaveBeenCalled();
    expect(tripFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        OR: [{ clientId: 'client-1' }, { driverId: 'client-1' }],
        AND: [{
          OR: [
            { messages: { some: {} } },
            { status: { in: ['BOOKED', 'STARTED'] } },
          ],
        }],
      }),
    }));
    expect(res.body.data.chats).toEqual([
      {
        tripId: 'trip-newer',
        tripStatus: 'COMPLETED',
        startName: 'New start',
        endName: 'New end',
        otherParty: { id: 'driver-2', username: 'driver2', name: 'Driver Two', avatar: null, role: 'DRIVER' },
        lastMessage: { id: 'new-message', createdAt: new Date('2026-12-03T09:00:00.000Z') },
        unreadCount: 1,
        canSend: false,
      },
      {
        tripId: 'trip-older',
        tripStatus: 'BOOKED',
        startName: 'Old start',
        endName: 'Old end',
        otherParty: { id: 'driver-1', username: 'driver', name: 'Driver', avatar: 'driver.png', role: 'DRIVER' },
        lastMessage: { id: 'old-message', createdAt: new Date('2026-12-02T10:00:00.000Z') },
        unreadCount: 4,
        canSend: true,
      },
    ]);
  });
});
