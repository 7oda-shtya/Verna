import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';
import ApiError from '../../utils/ApiError.js';

const ACTIVE_CHAT_STATUSES = ['BOOKED', 'STARTED'];
const CHAT_OFFER_STATUSES = ['PENDING', 'ACCEPTED'];
const partySelect = { id: true, name: true, username: true, avatar: true, role: true };

async function findParticipantTrip(tripId, userId) {
  return prisma.trip.findFirst({
    where: {
      id: tripId,
      OR: [{ clientId: userId }, { driverId: userId }],
    },
    select: { id: true, clientId: true, driverId: true },
  });
}

export const getTripMessages = catchAsync(async (req, res) => {
  const { tripId } = req.params;
  const userId = req.user.id;
  const trip = await prisma.trip.findFirst({
    where: {
      id: tripId,
      OR: [{ clientId: userId }, { driverId: userId }],
    },
    select: {
      id: true,
      clientId: true,
      driverId: true,
      status: true,
      client: { select: partySelect },
      driver: { select: partySelect },
      offers: {
        where: { driverId: userId, status: { in: CHAT_OFFER_STATUSES } },
        select: { id: true },
      },
    },
  });
  if (!trip) throw new ApiError(403, 'مش مسموحلك تشوف رسائل الرحلة دي');

  const messages = await prisma.message.findMany({
    where: { tripId },
    orderBy: { createdAt: 'asc' },
    include: { sender: { select: { id: true, name: true, role: true, avatar: true } } },
  });
  const canSend = ACTIVE_CHAT_STATUSES.includes(trip.status)
    || (trip.status === 'PENDING' && (trip.clientId === userId || trip.offers.length > 0));
  res.status(200).json({
    success: true,
    data: {
      messages,
      otherParty: trip.clientId === userId ? trip.driver : trip.client,
      canSend,
    },
  });
});

export const getChats = catchAsync(async (req, res) => {
  const userId = req.user.id;
  const trips = await prisma.trip.findMany({
    where: {
      OR: [{ clientId: userId }, { driverId: userId }],
      AND: [{
        OR: [
          { messages: { some: {} } },
          { status: { in: ACTIVE_CHAT_STATUSES } },
        ],
      }],
    },
    include: {
      client: { select: partySelect },
      driver: { select: partySelect },
      offers: {
        where: { driverId: userId, status: { in: CHAT_OFFER_STATUSES } },
        select: { id: true },
      },
      messages: {
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 1,
        include: { sender: { select: { id: true, name: true, role: true, avatar: true } } },
      },
    },
  });

  const tripIds = trips.map(trip => trip.id);
  const unreadCounts = tripIds.length
    ? await prisma.message.groupBy({
      by: ['tripId'],
      where: { tripId: { in: tripIds }, senderId: { not: userId }, readAt: null },
      _count: { _all: true },
    })
    : [];
  const unreadCountByTripId = new Map(unreadCounts.map(row => [row.tripId, row._count._all]));

  const getLastActivity = trip => Math.max(
    trip.createdAt ? new Date(trip.createdAt).getTime() : 0,
    trip.startedAt ? new Date(trip.startedAt).getTime() : 0,
    trip.completedAt ? new Date(trip.completedAt).getTime() : 0,
    trip.cancelledAt ? new Date(trip.cancelledAt).getTime() : 0,
    trip.messages[0]?.createdAt ? new Date(trip.messages[0].createdAt).getTime() : 0,
  );
  trips.sort((left, right) => getLastActivity(right) - getLastActivity(left) || right.id.localeCompare(left.id));

  res.status(200).json({
    success: true,
    data: {
      chats: trips.map(trip => ({
        tripId: trip.id,
        tripStatus: trip.status,
        startName: trip.startName,
        endName: trip.endName,
        otherParty: trip.clientId === userId ? trip.driver : trip.client,
        lastMessage: trip.messages[0] ?? null,
        unreadCount: unreadCountByTripId.get(trip.id) ?? 0,
        canSend: ACTIVE_CHAT_STATUSES.includes(trip.status)
          || (trip.status === 'PENDING' && (trip.clientId === userId || trip.offers.length > 0)),
      })),
    },
  });
});

export const getUnreadChatCount = catchAsync(async (req, res) => {
  const userId = req.user.id;
  const trips = await prisma.trip.findMany({
    where: { OR: [{ clientId: userId }, { driverId: userId }] },
    select: { id: true },
  });
  const unreadCount = trips.length
    ? await prisma.message.count({
      where: {
        tripId: { in: trips.map(trip => trip.id) },
        senderId: { not: userId },
        readAt: null,
      },
    })
    : 0;
  res.status(200).json({ success: true, data: { count: unreadCount } });
});

export const markTripMessagesAsRead = catchAsync(async (req, res) => {
  const { tripId } = req.params;
  const trip = await findParticipantTrip(tripId, req.user.id);
  if (!trip) throw new ApiError(403, 'مش مسموحلك تشوف رسائل الرحلة دي');

  const readAt = new Date();
  const updated = await prisma.message.updateMany({
    where: { tripId, senderId: { not: req.user.id }, readAt: null },
    data: { readAt },
  });
  res.status(200).json({ success: true, data: { tripId, readAt, updatedCount: updated.count } });
});
