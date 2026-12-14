import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import { Session, User } from '../models/index.js';
import uploadRoutes from '../routes/upload.js';

test('upload route limits each authenticated user to ten requests per minute', async (t) => {
  const originalSecret = process.env.JWT_SECRET;
  const originalSessionFindOne = Session.findOne;
  const originalUserFindById = User.findById;
  const userId = '507f1f77bcf86cd799439011';
  const sessionId = '507f191e810c19729de860ea';
  process.env.JWT_SECRET = 'upload-rate-limit-test-secret-0123456789';
  Session.findOne = async () => ({ id: sessionId });
  User.findById = async () => ({ id: userId });

  t.after(() => {
    Session.findOne = originalSessionFindOne;
    User.findById = originalUserFindById;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  const app = express();
  app.use('/api/upload', uploadRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const token = jwt.sign({ sub: userId, sid: sessionId }, process.env.JWT_SECRET);
  const url = `http://127.0.0.1:${server.address().port}/api/upload`;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}` } });
    assert.equal(response.status, 400);
  }
  const limitedResponse = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}` } });
  assert.equal(limitedResponse.status, 429);
});
