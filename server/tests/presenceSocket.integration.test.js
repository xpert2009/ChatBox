import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { io as createClient } from 'socket.io-client';
import { Group, Message, Notification, Session, User } from '../models/index.js';
import { attachSocketServer, refreshUserPresence } from '../socket/index.js';

const userIds = {
  a: '507f1f77bcf86cd799439011',
  b: '507f191e810c19729de860ea',
  c: '507f1f77bcf86cd799439013',
};
const sessionIds = {
  a: '607f1f77bcf86cd799439011',
  b: '607f191e810c19729de860ea',
  c: '607f1f77bcf86cd799439013',
};

function waitForEvent(socket, eventName, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handleEvent);
      reject(new Error(`Timed out waiting for ${eventName}.`));
    }, timeoutMs);
    function handleEvent(payload) {
      clearTimeout(timer);
      resolve(payload);
    }
    socket.once(eventName, handleEvent);
  });
}

async function assertNoEvent(socket, eventName, durationMs = 150) {
  let received = false;
  const markReceived = () => { received = true; };
  socket.on(eventName, markReceived);
  await new Promise((resolve) => setTimeout(resolve, durationMs));
  socket.off(eventName, markReceived);
  assert.equal(received, false, `Unexpected ${eventName} event.`);
}

function connect(url, userKey, secret) {
  const socket = createClient(url, {
    auth: {
      token: jwt.sign(
        { sub: userIds[userKey], sid: sessionIds[userKey] },
        secret,
      ),
    },
    transports: ['websocket'],
    reconnection: false,
  });
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

test('real Socket.IO presence respects contacts, visibility, blocks, and offline updates', async (t) => {
  const originals = {
    sessionFindOne: Session.findOne,
    sessionExists: Session.exists,
    sessionFindByIdAndUpdate: Session.findByIdAndUpdate,
    userFindById: User.findById,
    userFind: User.find,
    userFindByIdAndUpdate: User.findByIdAndUpdate,
    notificationCount: Notification.countDocuments,
    notificationUpdateMany: Notification.updateMany,
    messageDistinct: Message.distinct,
    messageUpdateMany: Message.updateMany,
    groupFind: Group.find,
  };
  const users = new Map([
    [userIds.a, { id: userIds.a, privacy: { online: 'everyone', lastSeen: 'everyone' }, blockedUsers: [] }],
    [userIds.b, { id: userIds.b, privacy: { online: 'everyone', lastSeen: 'everyone' }, blockedUsers: [] }],
    [userIds.c, { id: userIds.c, privacy: { online: 'everyone', lastSeen: 'everyone' }, blockedUsers: [] }],
  ]);
  const secret = 'socket-presence-integration-secret-012345';
  const originalSecret = process.env.JWT_SECRET;
  const server = http.createServer();
  const io = attachSocketServer(server, ['http://localhost']);
  const clients = [];
  let offlineCount = 0;
  const offlineWaiters = new Map();
  const waitForOfflineTransition = () => new Promise((resolve, reject) => {
    const targetCount = offlineCount + 1;
    const timer = setTimeout(() => {
      offlineWaiters.delete(targetCount);
      reject(new Error('Timed out waiting for offline persistence.'));
    }, 3000);
    offlineWaiters.set(targetCount, () => {
      clearTimeout(timer);
      resolve();
    });
  });

  Session.findOne = () => ({ select: async () => ({ id: 'test-session' }) });
  Session.exists = async () => true;
  Session.findByIdAndUpdate = async () => ({});
  User.findById = (id) => ({
    select: async () => users.get(String(id)) || null,
  });
  User.find = ({ _id }) => ({
    select: async () => _id.$in
      .map((id) => users.get(String(id)))
      .filter((user) => user && !user.blockedUsers.includes(userIds.a))
      .map((user) => ({ id: user.id })),
  });
  User.findByIdAndUpdate = async (id, update) => {
    if (update.isOnline === false && String(id) === userIds.a) {
      offlineCount += 1;
      offlineWaiters.get(offlineCount)?.();
      offlineWaiters.delete(offlineCount);
    }
    return {};
  };
  Notification.countDocuments = async () => 0;
  Notification.updateMany = async () => ({ modifiedCount: 0 });
  Message.distinct = async (field, filter) => {
    if (field === 'sender' && filter.status === 'sent') return [];
    if (field === 'receiver' && filter.sender === userIds.a) return [userIds.b];
    if (field === 'sender' && filter.receiver === userIds.a) return [userIds.b];
    return [];
  };
  Message.updateMany = async () => ({ modifiedCount: 0 });
  Group.find = () => ({ select: async () => [] });

  t.after(async () => {
    clients.forEach((socket) => socket.disconnect());
    await new Promise((resolve) => io.close(resolve));
    Session.findOne = originals.sessionFindOne;
    Session.exists = originals.sessionExists;
    Session.findByIdAndUpdate = originals.sessionFindByIdAndUpdate;
    User.findById = originals.userFindById;
    User.find = originals.userFind;
    User.findByIdAndUpdate = originals.userFindByIdAndUpdate;
    Notification.countDocuments = originals.notificationCount;
    Notification.updateMany = originals.notificationUpdateMany;
    Message.distinct = originals.messageDistinct;
    Message.updateMany = originals.messageUpdateMany;
    Group.find = originals.groupFind;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });
  process.env.JWT_SECRET = secret;

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const url = `http://127.0.0.1:${server.address().port}`;
  const b = await connect(url, 'b', secret);
  clients.push(b);
  const c = await connect(url, 'c', secret);
  clients.push(c);

  const onlineForB = waitForEvent(b, 'user_online');
  const noOnlineForC = assertNoEvent(c, 'user_online');
  const a = await connect(url, 'a', secret);
  clients.push(a);
  assert.equal(await onlineForB, userIds.a);
  await noOnlineForC;

  const secondTab = await connect(url, 'a', secret);
  clients.push(secondTab);

  users.get(userIds.a).privacy.online = 'nobody';
  const hiddenWhileOnline = waitForEvent(b, 'user_offline');
  await refreshUserPresence(io, userIds.a);
  assert.equal((await hiddenWhileOnline).lastSeen, null);
  await assertNoEvent(c, 'user_offline');

  users.get(userIds.a).privacy.online = 'everyone';
  const visibleAgain = waitForEvent(b, 'user_online');
  await refreshUserPresence(io, userIds.a);
  assert.equal(await visibleAgain, userIds.a);

  users.get(userIds.a).blockedUsers = [userIds.b];
  const blockedWhileOnline = waitForEvent(b, 'user_offline');
  await refreshUserPresence(io, userIds.a);
  assert.equal((await blockedWhileOnline).lastSeen, null);

  users.get(userIds.a).blockedUsers = [];
  const unblockedWhileOnline = waitForEvent(b, 'user_online');
  await refreshUserPresence(io, userIds.a);
  assert.equal(await unblockedWhileOnline, userIds.a);

  a.disconnect();
  await assertNoEvent(b, 'user_offline');

  const offlineForB = waitForEvent(b, 'user_offline');
  const offlinePersisted = waitForOfflineTransition();
  secondTab.disconnect();
  const offlineEvent = await offlineForB;
  assert.equal(offlineEvent.userId, userIds.a);
  assert.ok(offlineEvent.lastSeen);
  await offlinePersisted;

  users.get(userIds.a).privacy.online = 'nobody';
  const hiddenA = await connect(url, 'a', secret);
  clients.push(hiddenA);
  await assertNoEvent(b, 'user_online');
  await assertNoEvent(c, 'user_online');
  const hiddenOfflinePersisted = waitForOfflineTransition();
  hiddenA.disconnect();
  await hiddenOfflinePersisted;
  await assertNoEvent(b, 'user_offline');

  users.get(userIds.a).privacy.online = 'everyone';
  users.get(userIds.a).blockedUsers = [userIds.b];
  const blockedA = await connect(url, 'a', secret);
  clients.push(blockedA);
  await assertNoEvent(b, 'user_online');
  await assertNoEvent(c, 'user_online');
  blockedA.disconnect();
});
