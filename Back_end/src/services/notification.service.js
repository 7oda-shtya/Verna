import { Expo } from 'expo-server-sdk';
import { prisma } from '../db.js';

const expo = new Expo({ accessToken: process.env.EXPO_ACCESS_TOKEN });
const receiptCheckDelayMs = 15 * 60 * 1000;
const pendingReceipts = new Map();

async function checkAvailableReceipts() {
  const readyReceiptIds = [...pendingReceipts]
    .filter(([, availableAt]) => availableAt <= Date.now())
    .map(([receiptId]) => receiptId);
  if (!readyReceiptIds.length) return;

  for (const chunk of expo.chunkPushNotificationReceiptIds(readyReceiptIds)) {
    try {
      const receipts = await expo.getPushNotificationReceiptsAsync(chunk);
      for (const receiptId of chunk) {
        const receipt = receipts[receiptId];
        if (!receipt) continue;
        pendingReceipts.delete(receiptId);
        if (receipt.status === 'error') {
          console.error('Expo push receipt error:', {
            status: receipt.status,
            message: receipt.message,
            error: receipt.details?.error,
          });
        }
      }
    } catch (error) {
      console.error('Expo push receipt check failed:', error.message);
    }
  }
}

export async function sendNotification({ userId, title, body, data = {}, type = null, channelId, priority }) {
  await checkAvailableReceipts();
  const notificationData = { ...data, ...(type ? { type } : {}) };
  await prisma.notification.create({ data: { userId, title, body, type, data: notificationData } });
  const tokens = await prisma.deviceToken.findMany({ where: { userId }, select: { token: true } });
  const messages = tokens
    .filter(({ token }) => Expo.isExpoPushToken(token))
    // Keep the persisted type and the Expo payload aligned so clients can route notifications.
    .map(({ token }) => ({ to: token, sound: 'default', title, body, data: notificationData, ...(channelId ? { channelId } : {}), ...(priority ? { priority } : {}) }));
  if (!messages.length) return [];

  const tickets = [];
  try {
    for (const chunk of expo.chunkPushNotifications(messages)) {
      const chunkTickets = await expo.sendPushNotificationsAsync(chunk);
      tickets.push(...chunkTickets);
      for (let index = 0; index < chunkTickets.length; index += 1) {
        const ticket = chunkTickets[index];
        if (ticket.status === 'error') {
          console.error('Expo push ticket error:', {
            status: ticket.status,
            message: ticket.message,
            error: ticket.details?.error,
          });
          if (ticket.details?.error === 'DeviceNotRegistered' && chunk[index]?.to) {
            try {
              await prisma.deviceToken.deleteMany({ where: { token: chunk[index].to } });
            } catch (error) {
              console.error('Failed to remove invalid Expo push token:', error.message);
            }
          }
        } else if (ticket.id) {
          pendingReceipts.set(ticket.id, Date.now() + receiptCheckDelayMs);
        }
      }
    }
  } catch (error) {
    console.error('Expo push delivery failed:', error.message);
  }
  return tickets;
}
