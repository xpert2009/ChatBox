import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { Group, Message, Notification, Session, User } from '../models/index.js';
import { hasValidSessionClaims } from '../utils/sessions.js';
import { emitPresence, getPresenceRecipientIds } from '../utils/presence.js';

const stateByServer = new WeakMap();

async function getPresenceAudience(userId) {
  const user = await User.findById(userId).select('privacy.online privacy.lastSeen blockedUsers');
  if (!user || user.privacy?.online === 'nobody') {
    return { recipients: [], canSeeLastSeen: false };
  }

  const [sent, received, groups] = await Promise.all([
    Message.distinct('receiver', { sender: userId, receiver: { $ne: null }, group: null }),
    Message.distinct('sender', { receiver: userId, group: null }),
    Group.find({ members: userId }).select('members'),
  ]);
  const contactIds = [...new Set([
    ...sent.map(String),
    ...received.map(String),
    ...groups.flatMap((group) => group.members.map(String)),
  ])];
  if (!contactIds.length) {
    return {
      recipients: [],
      canSeeLastSeen: user.privacy?.lastSeen !== 'nobody',
    };
  }

  const visibleContacts = await User.find({
    _id: { $in: contactIds },
    blockedUsers: { $ne: userId },
  }).select('_id');
  return {
    recipients: getPresenceRecipientIds({
      userId,
      onlineVisibility: user.privacy?.online,
      contactIds: visibleContacts.map((contact) => contact.id),
      blockedUserIds: user.blockedUsers,
    }),
    canSeeLastSeen: user.privacy?.lastSeen !== 'nobody',
  };
}

export async function refreshUserPresence(io, userId) {
  const state = stateByServer.get(io);
  const id = String(userId);
  if (!state?.onlineUsers.has(id)) return;

  const [previousRecipients, audience] = await Promise.all([
    Promise.resolve(state.recipientsByUser.get(id) || []),
    getPresenceAudience(id),
  ]);
  const previous = new Set(previousRecipients);
  const current = new Set(audience.recipients);
  for (const recipientId of previous) {
    if (!current.has(recipientId)) {
      emitPresence(io, [recipientId], 'user_offline', { userId: id, lastSeen: null });
    }
  }
  for (const recipientId of current) {
    if (!previous.has(recipientId)) emitPresence(io, [recipientId], 'user_online', id);
  }
  state.recipientsByUser.set(id, audience.recipients);
}

export function attachSocketServer(httpServer, allowedOrigins) {
  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      credentials: false,
    },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket, next) => {
    try {
      const payload = jwt.verify(socket.handshake.auth?.token, process.env.JWT_SECRET);
      if (!hasValidSessionClaims(payload)) return next(new Error('Unauthorized'));
      const session = await Session.findOne({
        _id: payload.sid,
        user: payload.sub,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      }).select('_id');
      if (!session) return next(new Error('Unauthorized'));
      socket.data.sessionId = session.id;
      socket.data.userId = String(payload.sub);
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  const state = {
    connectionGeneration: new Map(),
    onlineUsers: new Set(),
    recipientsByUser: new Map(),
    userMessageCount: new Map(),
  };
  stateByServer.set(io, state);

  io.on('connection', async (socket) => {
    const userId = socket.data.userId;
    const room = `user:${userId}`;
    socket.join(room);
    socket.join(`session:${socket.data.sessionId}`);
    const firstConnection = !state.onlineUsers.has(userId);
    state.onlineUsers.add(userId);
    state.connectionGeneration.set(userId, (state.connectionGeneration.get(userId) || 0) + 1);
    socket.on('send_message', () => {
      const now = Date.now();
      let messageCount = state.userMessageCount.get(userId);
      if (!messageCount || now > messageCount.resetAt) {
        messageCount = { count: 0, resetAt: now + 60 * 1000 };
      }
      messageCount.count++;
      state.userMessageCount.set(userId, messageCount);
      if (messageCount.count > 30) {
        socket.emit('error', { message: 'Too many messages. Please slow down.' });
        return;
      }
      socket.emit('error', { message: 'Use the authenticated message API to send messages.' });
    });
    socket.use(async (_packet, next) => {
      try {
        const session = await Session.exists({
          _id: socket.data.sessionId,
          user: userId,
          revokedAt: null,
          expiresAt: { $gt: new Date() },
        });
        if (!session) {
          socket.disconnect(true);
          return next(new Error('Unauthorized'));
        }
        next();
      } catch {
        console.error('Socket session validation failed.');
        socket.disconnect(true);
        next(new Error('Unauthorized'));
      }
    });
    try {
      await User.findByIdAndUpdate(userId, { isOnline: true });
      await Session.findByIdAndUpdate(socket.data.sessionId, { lastSeenAt: new Date() });
      const unreadNotifications = await Notification.countDocuments({ recipient: userId, readAt: null });
      await Notification.updateMany(
        { recipient: userId, deliveredAt: null },
        { $set: { deliveredAt: new Date() } },
      );
      const pendingSenders = await Message.distinct('sender', { receiver: userId, status: 'sent' });
      await Message.updateMany(
        { receiver: userId, status: 'sent' },
        { $set: { status: 'delivered' } },
      );
      for (const senderId of pendingSenders) {
        io.to(`user:${senderId}`).emit('message_status_update', { from: userId, status: 'delivered' });
      }
      socket.emit('pending_notifications', { count: unreadNotifications });
      if (firstConnection) {
        const audience = await getPresenceAudience(userId);
        state.recipientsByUser.set(userId, audience.recipients);
        emitPresence(io, audience.recipients, 'user_online', userId);
      }
    } catch (error) {
      console.error('Presence update failed:', error.message);
    }

    async function canContact(peerId) {
      if (!mongoose.isValidObjectId(peerId) || peerId === userId) return false;
      const [caller, receiver] = await Promise.all([
        User.findById(userId).select('blockedUsers'),
        User.findById(peerId).select('blockedUsers'),
      ]);
      return Boolean(caller && receiver &&
        !caller.blockedUsers.some((id) => id.equals(peerId)) &&
        !receiver.blockedUsers.some((id) => id.equals(userId)));
    }

    socket.on('typing', async ({ to, isTyping } = {}) => {
      try {
        if (await canContact(to)) io.to(`user:${to}`).emit('typing_indicator', { from: userId, isTyping: Boolean(isTyping) });
      } catch (error) {
        console.error('Typing event failed:', error.message);
      }
    });

    socket.on('disconnect', async () => {
      try {
        const sockets = await io.in(room).fetchSockets();
        if (sockets.length || !state.onlineUsers.has(userId)) return;
        const generation = state.connectionGeneration.get(userId);
        await User.findByIdAndUpdate(userId, { isOnline: false, lastSeen: new Date() });
        if (state.connectionGeneration.get(userId) !== generation) {
          await User.findByIdAndUpdate(userId, { isOnline: true, lastSeen: null });
          return;
        }
        const audience = await getPresenceAudience(userId);
        const remainingSockets = await io.in(room).fetchSockets();
        if (remainingSockets.length || state.connectionGeneration.get(userId) !== generation) {
          await User.findByIdAndUpdate(userId, { isOnline: true, lastSeen: null });
          return;
        }
        if (!state.onlineUsers.delete(userId)) return;
        state.userMessageCount.delete(userId);
        state.connectionGeneration.delete(userId);
        const lastSeen = new Date();
        state.recipientsByUser.delete(userId);
        emitPresence(io, audience.recipients, 'user_offline', {
          userId,
          lastSeen: audience.canSeeLastSeen ? lastSeen : null,
        });
      } catch (error) {
        console.error('Presence update failed:', error.message);
      }
    });
  });
  return io;
}
