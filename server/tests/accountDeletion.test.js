import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { v2 as cloudinary } from 'cloudinary';
import {
  CallHistory,
  Group,
  GroupMessage,
  Media,
  Message,
  Notification,
  Session,
  Status,
  User,
} from '../models/index.js';
import authRoutes from '../routes/auth.js';

async function createScenario(t, behavior = {}) {
  const originalSecret = process.env.JWT_SECRET;
  const cloudinaryEnv = {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  };
  process.env.JWT_SECRET = 'account-deletion-test-secret-0123456789';
  process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
  process.env.CLOUDINARY_API_KEY = 'test-key';
  process.env.CLOUDINARY_API_SECRET = 'test-secret';

  const originals = {
    sessionFindOne: Session.findOne,
    sessionDeleteMany: Session.deleteMany,
    userFindById: User.findById,
    userDeleteOne: User.deleteOne,
    mediaFind: Media.find,
    mediaDeleteMany: Media.deleteMany,
    messageDeleteMany: Message.deleteMany,
    groupMessageDeleteMany: GroupMessage.deleteMany,
    statusDeleteMany: Status.deleteMany,
    notificationDeleteMany: Notification.deleteMany,
    callHistoryDeleteMany: CallHistory.deleteMany,
    groupUpdateMany: Group.updateMany,
    cloudinaryDestroy: cloudinary.uploader.destroy,
  };
  const userId = '507f1f77bcf86cd799439011';
  const sessionId = '507f191e810c19729de860ea';
  const user = {
    id: userId,
    googleId: 'google-user',
    deletionPending: false,
    async save() {},
  };
  const state = {
    verifyCalls: 0,
    firebaseDeleteCalls: 0,
    cloudinaryDeleteCalls: 0,
    localDeleteCalls: 0,
    userDeleteCalls: 0,
    sessionDeleteCalls: 0,
    callDeleteCalls: 0,
    firebaseExists: true,
  };
  const app = initializeApp({ projectId: 'account-deletion-test' }, `account-deletion-test-${Math.random()}`);
  const firebaseAuth = getAuth(app);
  const originalVerifyIdToken = firebaseAuth.verifyIdToken;
  const originalDeleteUser = firebaseAuth.deleteUser;
  firebaseAuth.verifyIdToken = async () => {
    state.verifyCalls += 1;
    return { uid: 'google-user' };
  };
  firebaseAuth.deleteUser = async () => {
    state.firebaseDeleteCalls += 1;
    if (behavior.deleteFirebase) return behavior.deleteFirebase(state);
    state.firebaseExists = false;
  };
  Session.findOne = async () => ({ id: sessionId });
  Session.deleteMany = async () => {
    state.sessionDeleteCalls += 1;
    return { deletedCount: 1 };
  };
  User.findById = async () => user;
  User.deleteOne = async () => {
    state.userDeleteCalls += 1;
    if (behavior.deleteUser) await behavior.deleteUser(state);
    return { deletedCount: 1 };
  };
  Media.find = () => ({ select: async () => [{ publicId: 'media-a', resourceType: 'image' }] });
  Media.deleteMany = async () => { state.localDeleteCalls += 1; return { deletedCount: 1 }; };
  Message.deleteMany = async () => {
    state.localDeleteCalls += 1;
    if (behavior.deleteMessage) await behavior.deleteMessage(state);
    return { deletedCount: 1 };
  };
  GroupMessage.deleteMany = async () => { state.localDeleteCalls += 1; return { deletedCount: 1 }; };
  Status.deleteMany = async () => { state.localDeleteCalls += 1; return { deletedCount: 1 }; };
  Notification.deleteMany = async () => { state.localDeleteCalls += 1; return { deletedCount: 1 }; };
  CallHistory.deleteMany = async () => { state.callDeleteCalls += 1; return { deletedCount: 1 }; };
  Group.updateMany = async () => { state.localDeleteCalls += 1; return { modifiedCount: 1 }; };
  cloudinary.uploader.destroy = async (...args) => {
    state.cloudinaryDeleteCalls += 1;
    if (behavior.destroyCloudinary) return behavior.destroyCloudinary(state, ...args);
    return { result: 'ok' };
  };

  t.after(async () => {
    Session.findOne = originals.sessionFindOne;
    Session.deleteMany = originals.sessionDeleteMany;
    User.findById = originals.userFindById;
    User.deleteOne = originals.userDeleteOne;
    Media.find = originals.mediaFind;
    Media.deleteMany = originals.mediaDeleteMany;
    Message.deleteMany = originals.messageDeleteMany;
    GroupMessage.deleteMany = originals.groupMessageDeleteMany;
    Status.deleteMany = originals.statusDeleteMany;
    Notification.deleteMany = originals.notificationDeleteMany;
    CallHistory.deleteMany = originals.callHistoryDeleteMany;
    Group.updateMany = originals.groupUpdateMany;
    cloudinary.uploader.destroy = originals.cloudinaryDestroy;
    firebaseAuth.verifyIdToken = originalVerifyIdToken;
    firebaseAuth.deleteUser = originalDeleteUser;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    if (cloudinaryEnv.cloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
    else process.env.CLOUDINARY_CLOUD_NAME = cloudinaryEnv.cloudName;
    if (cloudinaryEnv.apiKey === undefined) delete process.env.CLOUDINARY_API_KEY;
    else process.env.CLOUDINARY_API_KEY = cloudinaryEnv.apiKey;
    if (cloudinaryEnv.apiSecret === undefined) delete process.env.CLOUDINARY_API_SECRET;
    else process.env.CLOUDINARY_API_SECRET = cloudinaryEnv.apiSecret;
    await deleteApp(app);
  });

  const serverApp = express();
  serverApp.use(express.json());
  serverApp.use(authRoutes);
  serverApp.set('io', { in: () => ({ disconnectSockets() {} }) });
  serverApp.use((error, _req, res, _next) => res.status(500).json({ error: error.message }));
  const server = serverApp.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const token = jwt.sign(
    { sub: userId, sid: sessionId },
    process.env.JWT_SECRET,
  );
  return {
    user,
    state,
    token,
    request: async (idToken = 'firebase-token') => fetch(
      `http://127.0.0.1:${server.address().port}/delete-account`,
      {
        method: 'DELETE',
        headers: {
          authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(idToken ? { idToken } : {}),
      },
    ),
  };
}

async function assertIncomplete(response) {
  assert.equal(response.status, 207);
  const body = await response.json();
  assert.equal(body.success, false);
  assert.equal(body.deletionPending, true);
  assert.match(body.error, /please retry/i);
}

test('account deletion succeeds after external and local cleanup', async (t) => {
  const scenario = await createScenario(t);
  const response = await scenario.request();

  assert.equal(response.status, 200);
  assert.equal((await response.json()).success, true);
  assert.equal(scenario.state.firebaseDeleteCalls, 1);
  assert.equal(scenario.state.localDeleteCalls, 6);
  assert.equal(scenario.state.callDeleteCalls, 1);
  assert.equal(scenario.state.userDeleteCalls, 1);
  assert.equal(scenario.state.sessionDeleteCalls, 1);
});

test('Cloudinary failure leaves retryable state; retry tolerates already-missing assets', async (t) => {
  const scenario = await createScenario(t, {
    destroyCloudinary: (state) => {
      if (state.cloudinaryDeleteCalls === 1) throw new Error('Temporary Cloudinary failure.');
      return { result: 'not found' };
    },
  });

  await assertIncomplete(await scenario.request());
  assert.equal(scenario.state.localDeleteCalls, 0);
  assert.equal(scenario.state.firebaseDeleteCalls, 0);
  assert.equal(scenario.user.deletionPending, true);

  const retry = await scenario.request(null);
  assert.equal(retry.status, 200);
  assert.equal(scenario.state.cloudinaryDeleteCalls, 2);
});

test('Firebase failure leaves retryable state; retry skips Firebase-token verification', async (t) => {
  const scenario = await createScenario(t, {
    deleteFirebase: (state) => {
      if (state.firebaseDeleteCalls === 1) throw new Error('Temporary Firebase failure.');
      state.firebaseExists = false;
    },
  });

  await assertIncomplete(await scenario.request());
  assert.equal(scenario.state.localDeleteCalls, 6);
  assert.equal(scenario.user.deletionPending, true);

  const retry = await scenario.request(null);
  assert.equal(retry.status, 200);
  assert.equal(scenario.state.verifyCalls, 1);
});

test('local database failure prevents Firebase deletion and succeeds on retry', async (t) => {
  const scenario = await createScenario(t, {
    deleteMessage: (state) => {
      if (state.localDeleteCalls === 1) throw new Error('Temporary database failure.');
    },
  });

  await assertIncomplete(await scenario.request());
  assert.equal(scenario.state.firebaseDeleteCalls, 0);
  assert.equal(scenario.user.deletionPending, true);

  const retry = await scenario.request(null);
  assert.equal(retry.status, 200);
  assert.equal(scenario.state.firebaseDeleteCalls, 1);
});

test('a failed final user-record deletion can retry after Firebase deletion', async (t) => {
  const scenario = await createScenario(t, {
    deleteUser: (state) => {
      if (state.userDeleteCalls === 1) throw new Error('Temporary database failure.');
    },
    deleteFirebase: (state) => {
      if (state.firebaseDeleteCalls > 1) {
        const error = new Error('Firebase user no longer exists.');
        error.code = 'auth/user-not-found';
        throw error;
      }
      state.firebaseExists = false;
    },
  });

  await assertIncomplete(await scenario.request());
  assert.equal(scenario.state.sessionDeleteCalls, 0);
  assert.equal(scenario.user.deletionPending, true);

  const retry = await scenario.request(null);
  assert.equal(retry.status, 200);
  assert.equal(scenario.state.verifyCalls, 1);
  assert.equal(scenario.state.userDeleteCalls, 2);
});
