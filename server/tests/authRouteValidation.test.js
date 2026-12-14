import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { Session, User } from '../models/index.js';
import authRoutes from '../routes/auth.js';

test('Google auth returns 400 when the request body is missing', async (t) => {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}/api/auth/google`, {
    method: 'POST',
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'A Firebase ID token is required.' });
});

test('a deletion-pending account can resume cleanup and cannot revoke its retry session', async (t) => {
  const originalSecret = process.env.JWT_SECRET;
  const originalSessionCreate = Session.create;
  const originalSessionFindOne = Session.findOne;
  const originalUserFindOne = User.findOne;
  const originalUserFindById = User.findById;
  process.env.JWT_SECRET = 'pending-account-retry-test-secret-012345';
  const userId = '507f1f77bcf86cd799439011';
  const sessionId = '507f191e810c19729de860ea';
  let sessionSaveCalls = 0;
  const user = {
    id: userId,
    _id: userId,
    googleId: 'pending-google-user',
    deletionPending: true,
    toObject() {
      return { _id: userId, deletionPending: true };
    },
  };
  const session = {
    id: sessionId,
    async save() { sessionSaveCalls += 1; },
  };
  const firebaseApp = initializeApp({ projectId: 'pending-account-retry-test' }, `pending-account-retry-${Math.random()}`);
  const firebaseAuth = getAuth(firebaseApp);
  const originalVerifyIdToken = firebaseAuth.verifyIdToken;
  Session.create = async () => session;
  Session.findOne = async () => session;
  User.findOne = async () => user;
  User.findById = async () => user;
  firebaseAuth.verifyIdToken = async () => ({
    uid: user.googleId,
    email: 'pending@example.test',
    name: 'Pending user',
  });

  t.after(async () => {
    Session.create = originalSessionCreate;
    Session.findOne = originalSessionFindOne;
    User.findOne = originalUserFindOne;
    User.findById = originalUserFindById;
    firebaseAuth.verifyIdToken = originalVerifyIdToken;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    await deleteApp(firebaseApp);
  });

  const app = express();
  app.use(express.json(), authRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const url = `http://127.0.0.1:${server.address().port}`;

  const signIn = await fetch(`${url}/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: 'still-valid-token' }),
  });
  assert.equal(signIn.status, 200);
  const signInBody = await signIn.json();
  assert.equal(signInBody.user.deletionPending, true);

  const logout = await fetch(`${url}/logout`, {
    method: 'POST',
    headers: { authorization: `Bearer ${signInBody.token}` },
  });
  assert.equal(logout.status, 409);
  assert.equal(sessionSaveCalls, 0);
});
