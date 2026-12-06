import { jest } from '@jest/globals';

const notificationFindMany = jest.fn();
const notificationCount = jest.fn();

jest.unstable_mockModule('../../db.js', () => ({
  prisma: {
    notification: {
      findMany: notificationFindMany,
      count: notificationCount,
    },
  },
}));

const { getNotifications } = await import('./notification.controller.js');

test('serializes missing notification data as an empty object', async () => {
  notificationFindMany.mockResolvedValue([{
    id: 'notification-1',
    userId: 'user-1',
    title: 'Update',
    body: 'Details',
    type: 'TRIP_STATUS',
    data: null,
    read: false,
    createdAt: new Date('2026-12-04T10:00:00.000Z'),
  }]);
  notificationCount.mockResolvedValue(1);
  const res = {
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  const next = jest.fn();

  getNotifications({ user: { id: 'user-1' }, query: {} }, res, next);
  await new Promise(resolve => setImmediate(resolve));

  expect(next).not.toHaveBeenCalled();
  expect(res.body.data.notifications[0].data).toEqual({});
});
