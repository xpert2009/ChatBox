import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import { Session, User } from '../models/index.js';
import userRoutes from '../routes/users.js';

test('typing indicator privacy accepts booleans and rejects other values', async (t) => {
  const originalSecret = process.env.JWT_SECRET;
  const originalSessionFindOne = Session.findOne;
  const originalUserFindById = User.findById;
  const userId = '507f1f77bcf86cd799439011';
  const pushTokens = [];
  pushTokens.addToSet = (token) => {
    if (!pushTokens.includes(token)) pushTokens.push(token);
  };
  pushTokens.pull = (token) => {
    const index = pushTokens.indexOf(token);
    if (index >= 0) pushTokens.splice(index, 1);
  };
  const user = {
    id: userId,
    privacy: { lastSeen: 'everyone', photo: 'everyone', online: 'everyone', readReceipts: true, typingIndicator: true },
    pushTokens,
    async save() {},
    toObject() { return { _id: userId, privacy: { ...this.privacy } }; },
  };
  process.env.JWT_SECRET = 'typing-privacy-test-secret-0123456789';
  Session.findOne = async () => ({ id: '607f1f77bcf86cd799439011' });
  User.findById = async () => user;
  t.after(() => {
    Session.findOne = originalSessionFindOne;
    User.findById = originalUserFindById;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  const app = express();
  app.use(express.json(), userRoutes);
  app.set('io', { to: () => ({ emit() {} }) });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const token = jwt.sign({ sub: userId, sid: '607f1f77bcf86cd799439011' }, process.env.JWT_SECRET);
  const url = `http://127.0.0.1:${server.address().port}/privacy`;
  const headers = { authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const updated = await fetch(url, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ typingIndicator: false }),
  });
  assert.equal(updated.status, 200);
  assert.equal(user.privacy.typingIndicator, false);

  const invalid = await fetch(url, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ typingIndicator: 'false' }),
  });
  assert.equal(invalid.status, 400);
  assert.equal(user.privacy.typingIndicator, false);

  const tokenUrl = `http://127.0.0.1:${server.address().port}/push-token`;
  const savedToken = await fetch(tokenUrl, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ token: 'valid-fcm-token' }),
  });
  assert.equal(savedToken.status, 200);
  assert.deepEqual([...user.pushTokens], ['valid-fcm-token']);

  const invalidToken = await fetch(tokenUrl, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ token: 'invalid\nfcm-token' }),
  });
  assert.equal(invalidToken.status, 400);
  const removedToken = await fetch(tokenUrl, {
    method: 'DELETE',
    headers,
    body: JSON.stringify({ token: 'valid-fcm-token' }),
  });
  assert.equal(removedToken.status, 200);
  assert.deepEqual([...user.pushTokens], []);
});
