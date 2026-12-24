import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { prisma } from '../db.js';
import { sendNotification } from '../services/notification.service.js';
import { handlePrismaSchemaError } from '../controllers/shared/message.controller.js';
import ApiError from '../utils/ApiError.js';
import {
  clearTerminalTripLocationSnapshots,
  clearTripLocationSnapshot,
  getTripLocationSnapshot,
  storeTripLocationSnapshot,
} from './tripLocationSnapshots.js';

const ACTIVE_TRIP_STATUSES = ['BOOKED', 'STARTED'];
const LOCATION_SHARING_OFFER_STATUSES = ['PENDING', 'ACCEPTED'];
const DRIVERS_ONLINE_ROOM = 'drivers:online';
const DRIVER_OFFLINE_GRACE_MS = 90 * 1000;
const CHAT_INVALID_MESSAGE_ERROR = 'الرسالة لازم تكون بين 1 و2000 حرف';
const CHAT_TRIP_ACCESS_ERROR = 'المحادثة غير متاحة لهذه الرحلة';
const CHAT_GENERIC_ERROR = 'حدث خطأ، حاول مرة أخرى';

function chatAckMessage(error) {
  if (error instanceof ApiError || error?.message === CHAT_INVALID_MESSAGE_ERROR || error?.message === CHAT_TRIP_ACCESS_ERROR) {
    return error.message;
  }
  console.error('Chat socket error:', error);
  return CHAT_GENERIC_ERROR;
}

let ioInstance = null;

// Tracks each driver's live socket ids (a driver can have more than one connection — e.g. a
// reconnect racing the old socket's disconnect) so we only start the offline grace timer once
// their last socket drops, and cancel it if they reconnect within the window instead of flapping
// isOnline on brief network blips.
const driverSocketsByUserId = new Map(); // userId -> Set<socketId>
const driverRoomSocketsByUserId = new Map(); // userId -> Set<socketId>
const pendingOfflineTimers = new Map(); // userId -> Timeout
const autoOfflinedUserIds = new Set();

export function clearAutoOffline(userId) {
  autoOfflinedUserIds.delete(userId);
}

function cancelPendingOffline(userId) {
  const timer = pendingOfflineTimers.get(userId);
  if (timer) {
    clearTimeout(timer);
    pendingOfflineTimers.delete(userId);
  }
}

// Lets trip controllers push feed updates (ride:new / ride:taken / ride:cancelled) to every
// online driver's socket without importing socket internals — mirrors sendNotification's shape.
export function emitToOnlineDrivers(event, payload, excludeUserId) {
  const room = ioInstance?.to(DRIVERS_ONLINE_ROOM);
  if (!room) return;
  (excludeUserId ? room.except(`user:${excludeUserId}`) : room).emit(event, payload);
}

// Every authenticated socket auto-joins its own `user:{id}` room on connect (below), so this
// reaches a specific user regardless of which trip room(s) they currently belong to — needed for
// events like a new offer, which happen while the trip is still PENDING (before trip:join applies).
export function emitToUser(userId, event, payload) {
  if (!userId) return;
  if (event === 'trip:status' && ['COMPLETED', 'CANCELLED', 'CANCELLED_BY_DRIVER', 'CANCELLED_BY_CLIENT'].includes(payload?.status)) {
    clearTripLocationSnapshot(payload.tripId);
  }
  ioInstance?.to(`user:${userId}`).emit(event, payload);
}

export function isUserConnected(userId) {
  return Boolean(driverRoomSocketsByUserId.get(userId)?.size);
}

export function disconnectUserSockets(userId) {
  if (!userId) return;
  ioInstance?.in(`user:${userId}`).disconnectSockets(true);
}

export async function removeDriverFromOnlineFeed(userId) {
  if (!userId || !ioInstance) return;
  await ioInstance.in(`user:${userId}`).socketsLeave(DRIVERS_ONLINE_ROOM);
  driverRoomSocketsByUserId.delete(userId);
}

async function getTripForParticipant(tripId, userId) {
  if (!tripId || typeof tripId !== 'string') return null;
  return prisma.trip.findFirst({
    where: {
      id: tripId,
      OR: [
        { status: { in: ACTIVE_TRIP_STATUSES }, OR: [{ clientId: userId }, { driverId: userId }] },
        {
          status: 'PENDING',
          OR: [
            { clientId: userId },
            { offers: { some: { driverId: userId, status: { in: LOCATION_SHARING_OFFER_STATUSES } } } },
          ],
        },
      ],
    },
    select: { id: true, clientId: true, driverId: true, status: true },
  });
}

async function getUnreadChatCountForUser(userId) {
  const trips = await prisma.trip.findMany({
    where: { OR: [{ clientId: userId }, { driverId: userId }] },
    select: { id: true },
  });
  if (!trips.length) return 0;
  return prisma.message.count({
    where: {
      tripId: { in: trips.map(trip => trip.id) },
      senderId: { not: userId },
      readAt: null,
    },
  });
}

function socketToken(socket) {
  const authToken = socket.handshake.auth?.token;
  const header = socket.handshake.headers.authorization;
  return authToken || (header?.startsWith('Bearer ') ? header.slice(7) : null);
}

export function initializeSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_ORIGIN?.split(',').map(value => value.trim()) || '*',
      methods: ['GET', 'POST'],
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = socketToken(socket);
      if (!token) return next(new Error('Authentication required'));
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        select: { id: true, role: true, accountStatus: true },
      });
      if (!user) return next(new Error('User not found'));
      if (user.accountStatus === 'BANNED') return next(new Error('Account is disabled'));
      socket.data.userId = user.id;
      socket.data.role = user.role;
      next();
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });

  ioInstance = io;
  const locationCleanupTimer = setInterval(() => {
    clearTerminalTripLocationSnapshots(prisma)
      .catch(error => console.error('Failed to clear completed trip location snapshots:', error.message));
  }, 60 * 1000);
  locationCleanupTimer.unref?.();

  io.on('connection', socket => {
    socket.join(`user:${socket.data.userId}`);

    if (socket.data.role === 'DRIVER') {
      const userId = socket.data.userId;
      if (!driverSocketsByUserId.has(userId)) driverSocketsByUserId.set(userId, new Set());
      driverSocketsByUserId.get(userId).add(socket.id);
      // Fresh connect or a reconnect within the grace window — either way, don't flip offline.
      cancelPendingOffline(userId);
      if (autoOfflinedUserIds.has(userId)) {
        prisma.user.updateMany({ where: { id: userId }, data: { isOnline: true } })
          .then(() => autoOfflinedUserIds.delete(userId))
          .catch(error => console.error('Failed to restore driver online after reconnect:', error.message));
      }
    }

    socket.on('disconnect', () => {
      const roomSockets = driverRoomSocketsByUserId.get(socket.data.userId);
      roomSockets?.delete(socket.id);
      if (roomSockets && roomSockets.size === 0) driverRoomSocketsByUserId.delete(socket.data.userId);
      if (socket.data.role !== 'DRIVER') return;
      const userId = socket.data.userId;
      const sockets = driverSocketsByUserId.get(userId);
      sockets?.delete(socket.id);
      if (sockets && sockets.size > 0) return; // still connected via another socket
      driverSocketsByUserId.delete(userId);

      const timer = setTimeout(async () => {
        pendingOfflineTimers.delete(userId);
        try {
          const updated = await prisma.user.updateMany({
            where: { id: userId, isOnline: true },
            data: { isOnline: false },
          });
          if (updated.count === 1) autoOfflinedUserIds.add(userId);
        } catch (error) {
          console.error('Failed to mark driver offline after disconnect grace period:', error.message);
        }
      }, DRIVER_OFFLINE_GRACE_MS);
      pendingOfflineTimers.set(userId, timer);
    });

    socket.on('drivers:subscribe', async (_payload, acknowledge) => {
      try {
        const user = await prisma.user.findUnique({
          where: { id: socket.data.userId },
          select: { role: true, accountStatus: true, isOnline: true },
        });
        if (!user || user.role !== 'DRIVER' || user.accountStatus !== 'ACTIVE') {
          acknowledge?.({ success: false, message: 'الاشتراك متاح للسائقين أصحاب الحسابات المفعّلة فقط' });
          return;
        }
        if (!user.isOnline) {
          acknowledge?.({ success: false, message: 'فعّل استقبال الطلبات أولًا' });
          return;
        }
        await socket.join(DRIVERS_ONLINE_ROOM);
        if (!driverRoomSocketsByUserId.has(socket.data.userId)) driverRoomSocketsByUserId.set(socket.data.userId, new Set());
        driverRoomSocketsByUserId.get(socket.data.userId).add(socket.id);
        acknowledge?.({ success: true });
      } catch (error) {
        acknowledge?.({ success: false, message: 'تعذر التحقق من حالة الحساب' });
      }
    });

    socket.on('drivers:unsubscribe', async () => {
      try {
        await socket.leave(DRIVERS_ONLINE_ROOM);
      } catch (error) {
        console.error('Failed to remove driver socket from online room:', error.message);
        return;
      }
      const roomSockets = driverRoomSocketsByUserId.get(socket.data.userId);
      roomSockets?.delete(socket.id);
      if (roomSockets && roomSockets.size === 0) driverRoomSocketsByUserId.delete(socket.data.userId);
    });

    socket.on('trip:join', async (tripId, acknowledge) => {
      try {
        const trip = await getTripForParticipant(tripId, socket.data.userId);
        if (!trip) throw new Error('Active trip not found or access denied');
        await socket.join(`trip:${trip.id}`);
        const otherPartyId = trip.clientId === socket.data.userId ? trip.driverId : trip.clientId;
        const location = otherPartyId
          ? getTripLocationSnapshot(trip.id, otherPartyId)
          : null;
        const snapshot = location ? { tripId: trip.id, userId: otherPartyId, ...location } : null;
        if (location) {
          socket.emit('location:update', snapshot);
        }
        socket.emit('lastLocationByTrip', { tripId: trip.id, location: snapshot });
        acknowledge?.({ success: true });
      } catch (error) {
        acknowledge?.({ success: false, message: error.message });
      }
    });

    socket.on('trip:leave', tripId => {
      if (typeof tripId === 'string') socket.leave(`trip:${tripId}`);
    });

    socket.on('location:update', async (payload, acknowledge) => {
      try {
        const { tripId, lat, lng } = payload || {};
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          throw new Error('Valid latitude and longitude are required');
        }
        const trip = await getTripForParticipant(tripId, socket.data.userId);
        if (!trip) throw new Error('Active trip not found or access denied');
        const room = `trip:${trip.id}`;
        await socket.join(room);
        const timestamp = new Date().toISOString();
        const storedLocation = storeTripLocationSnapshot(trip.id, socket.data.userId, {
          lat,
          lng,
          role: socket.data.role,
          timestamp,
        });
        const location = { tripId: trip.id, userId: socket.data.userId, ...storedLocation };
        socket.to(room).emit('location:update', location);
        socket.to(room).emit('lastLocationByTrip', { tripId: trip.id, location });
        acknowledge?.({ success: true });
      } catch (error) {
        acknowledge?.({ success: false, message: error.message });
      }
    });

    socket.on('trip:heartbeat', async (payload, acknowledge) => {
      try {
        const { tripId, lat, lng } = payload || {};
        const trip = await getTripForParticipant(tripId, socket.data.userId);
        if (!trip) throw new Error('Active trip not found or access denied');
        let location = getTripLocationSnapshot(trip.id, socket.data.userId);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          const timestamp = new Date().toISOString();
          const storedLocation = storeTripLocationSnapshot(trip.id, socket.data.userId, {
            lat,
            lng,
            role: socket.data.role,
            timestamp,
          });
          location = { tripId: trip.id, userId: socket.data.userId, ...storedLocation };
          socket.to(`trip:${trip.id}`).emit('location:update', location);
          socket.to(`trip:${trip.id}`).emit('lastLocationByTrip', { tripId: trip.id, location });
        }
        const responseLocation = location
          ? { tripId: trip.id, userId: socket.data.userId, ...location }
          : null;
        socket.emit('lastLocationByTrip', { tripId: trip.id, location: responseLocation });
        acknowledge?.({ success: true, data: { location: responseLocation } });
      } catch (error) {
        acknowledge?.({ success: false, message: error.message });
      }
    });

    socket.on('chat:message', async (payload, acknowledge) => {
      try {
        const { tripId } = payload || {};
        const content = payload?.content?.trim();
        if (!content || content.length > 2000) throw new Error(CHAT_INVALID_MESSAGE_ERROR);
        const trip = await getTripForParticipant(tripId, socket.data.userId);
        if (!trip) throw new Error(CHAT_TRIP_ACCESS_ERROR);
        let message;
        try {
          message = await prisma.message.create({
            data: { tripId, senderId: socket.data.userId, content },
            include: { sender: { select: { id: true, name: true, role: true, avatar: true } } },
          });
        } catch (err) {
          handlePrismaSchemaError(err);
        }
        const room = `trip:${trip.id}`;
        await socket.join(room);
        io.to(room).emit('chat:message', message);
        const recipientId = trip.clientId === socket.data.userId ? trip.driverId : trip.clientId;
        if (recipientId) {
          const unreadCount = await getUnreadChatCountForUser(recipientId);
          io.to(`user:${recipientId}`).emit('chat:unread', { tripId, unreadCount });
          await sendNotification({
            userId: recipientId,
            title: `رسالة جديدة من ${message.sender.name}`,
            body: content.length > 120 ? `${content.slice(0, 117)}...` : content,
            type: 'CHAT_MESSAGE',
            data: { tripId },
          });
        }
        acknowledge?.({ success: true, data: message });
      } catch (error) {
        if (error?.code === 'P2021' || error?.code === 'P2022') {
          acknowledge?.({ success: false, message: 'الخدمة قيد التحديث، حاول بعد قليل' });
          return;
        }
        acknowledge?.({ success: false, message: chatAckMessage(error) });
      }
    });

    socket.on('chat:read', async (payload, acknowledge) => {
      try {
        const { tripId } = payload || {};
        const trip = await getTripForParticipant(tripId, socket.data.userId);
        if (!trip) throw new Error(CHAT_TRIP_ACCESS_ERROR);
        const readAt = new Date();
        let updated;
        try {
          updated = await prisma.message.updateMany({
            where: { tripId, senderId: { not: socket.data.userId }, readAt: null },
            data: { readAt },
          });
        } catch (err) {
          handlePrismaSchemaError(err);
        }
        const event = { tripId, userId: socket.data.userId, readAt, updatedCount: updated.count };
        io.to(`trip:${trip.id}`).emit('chat:read', event);
        const unreadCount = await getUnreadChatCountForUser(socket.data.userId);
        io.to(`user:${socket.data.userId}`).emit('chat:unread', { unreadCount });
        acknowledge?.({ success: true, data: event });
      } catch (error) {
        acknowledge?.({ success: false, message: chatAckMessage(error) });
      }
    });
  });

  return io;
}
