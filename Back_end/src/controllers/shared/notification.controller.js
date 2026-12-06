import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';
import ApiError from '../../utils/ApiError.js';

export const getNotifications = catchAsync(async (req, res) => {
  const { id: userId } = req.user;
  const { limit = 20, offset = 0 } = req.query;

  const limitNum = Math.min(parseInt(limit) || 20, 100);
  const offsetNum = parseInt(offset) || 0;

  const [notifications, total] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limitNum,
      skip: offsetNum,
    }),
    prisma.notification.count({ where: { userId } }),
  ]);

  const serializedNotifications = notifications.map(notification => ({
    ...notification,
    data: notification.data ?? {},
  }));
  res.status(200).json({
    success: true,
    data: {
      notifications: serializedNotifications,
      pagination: {
        total,
        limit: limitNum,
        offset: offsetNum,
        hasMore: offsetNum + limitNum < total,
      },
    },
  });
});

export const markNotificationAsRead = catchAsync(async (req, res) => {
  const { id: userId } = req.user;
  const { notificationId } = req.params;

  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
  });

  if (!notification) {
    throw new ApiError(404, 'Notification not found');
  }

  if (notification.userId !== userId) {
    throw new ApiError(403, 'Unauthorized to update this notification');
  }

  const updated = await prisma.notification.update({
    where: { id: notificationId },
    data: { read: true },
  });

  res.status(200).json({ success: true, data: { ...updated, data: updated.data ?? {} } });
});

export const markAllNotificationsAsRead = catchAsync(async (req, res) => {
  const { id: userId } = req.user;

  await prisma.notification.updateMany({
    where: { userId, read: false },
    data: { read: true },
  });

  res.status(200).json({ success: true, message: 'All notifications marked as read' });
});

export const deleteNotification = catchAsync(async (req, res) => {
  const { id: userId } = req.user;
  const { notificationId } = req.params;

  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
  });

  if (!notification) {
    throw new ApiError(404, 'Notification not found');
  }

  if (notification.userId !== userId) {
    throw new ApiError(403, 'Unauthorized to delete this notification');
  }

  await prisma.notification.delete({
    where: { id: notificationId },
  });

  res.status(200).json({ success: true, message: 'Notification deleted' });
});

export const getUnreadNotificationCount = catchAsync(async (req, res) => {
  const { id: userId } = req.user;

  const unreadCount = await prisma.notification.count({
    where: { userId, read: false },
  });

  res.status(200).json({ success: true, data: { unreadCount } });
});
