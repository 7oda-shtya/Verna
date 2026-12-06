import { jest } from '@jest/globals';

const createNotification = jest.fn();
const findTokens = jest.fn();
const deleteToken = jest.fn();
const expoClient = {
  chunkPushNotifications: jest.fn(messages => [messages]),
  sendPushNotificationsAsync: jest.fn(),
  chunkPushNotificationReceiptIds: jest.fn(ids => [ids]),
  getPushNotificationReceiptsAsync: jest.fn(),
};
const ExpoMock = Object.assign(jest.fn(() => expoClient), {
  isExpoPushToken: jest.fn(() => true),
});

jest.unstable_mockModule('expo-server-sdk', () => ({ Expo: ExpoMock }));
jest.unstable_mockModule('../db.js', () => ({
  prisma: {
    notification: { create: createNotification },
    deviceToken: { findMany: findTokens, deleteMany: deleteToken },
  },
}));

const { sendNotification } = await import('./notification.service.js');

describe('notification service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    findTokens.mockResolvedValue([{ token: 'ExponentPushToken[invalid]' }]);
    deleteToken.mockResolvedValue({ count: 1 });
    expoClient.sendPushNotificationsAsync.mockResolvedValue([{
      status: 'error',
      message: 'The recipient device is not registered',
      details: { error: 'DeviceNotRegistered' },
    }]);
  });

  test('persists notification data and includes the type in its serialized payload', async () => {
    findTokens.mockResolvedValue([]);

    await sendNotification({
      userId: 'user-1',
      title: 'رسالة جديدة',
      body: 'لديك رسالة',
      type: 'CHAT_MESSAGE',
      data: { tripId: 'trip-1' },
    });

    expect(createNotification).toHaveBeenCalledWith({
      data: {
        userId: 'user-1',
        title: 'رسالة جديدة',
        body: 'لديك رسالة',
        type: 'CHAT_MESSAGE',
        data: { tripId: 'trip-1', type: 'CHAT_MESSAGE' },
      },
    });
  });

  test('logs ticket errors and removes DeviceNotRegistered tokens', async () => {
    const logError = jest.spyOn(console, 'error').mockImplementation(() => {});

    await sendNotification({
      userId: 'user-1',
      title: 'طلب جديد',
      body: 'لديك إشعار',
      type: 'TRIP_STATUS',
    });

    expect(deleteToken).toHaveBeenCalledWith({
      where: { token: 'ExponentPushToken[invalid]' },
    });
    expect(logError).toHaveBeenCalledWith('Expo push ticket error:', {
      status: 'error',
      message: 'The recipient device is not registered',
      error: 'DeviceNotRegistered',
    });
    logError.mockRestore();
  });
});
