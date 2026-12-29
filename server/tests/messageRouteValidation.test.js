import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import { Session, User } from '../models/index.js';
import messageRoutes from '../routes/messages.js';

const userId = '507f1f77bcf86cd799439011';
const sessionId = '507f191e810c19729de860ea';
const secret = 'message-route-validation-secret-012345';

async function createAuthenticatedMessageServer(t) {
  const originalSecret = process.env.JWT_SECRET;
  const originalFindOne = Session.findOne;
  const originalFindById = User.findById;
  process.env.JWT_SECRET = secret;
  Session.findOne = async () => ({ id: sessionId });
  User.findById = async () => ({ id: userId, blockedUsers: [] });

  t.after(() => {
    Session.findOne = originalFindOne;
    User.findById = originalFindById;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  const app = express();
  app.use(express.json(), messageRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    authorization: `Bearer ${jwt.sign({ sub: userId, sid: sessionId }, secret)}`,
  };
}

test('message history rejects malformed conversation identifiers', async (t) => {
  const { url, authorization } = await createAuthenticatedMessageServer(t);

  for (const idParameter of ['groupId', 'userId']) {
    const response = await fetch(`${url}?${idParameter}=not-an-object-id`, {
      headers: { authorization },
    });
    assert.equal(response.status, 400);
  }
});

test('message creation rejects javascript attachment URLs', async (t) => {
  const { url, authorization } = await createAuthenticatedMessageServer(t);
  const response = await fetch(url, {
    method: 'POST',
    headers: { authorization, 'content-type': 'application/json' },
    body: JSON.stringify({
      to: '507f1f77bcf86cd799439012',
      type: 'document',
      fileURL: 'javascript:alert(1)',
      fileName: 'unsafe.txt',
      fileSize: 1,
    }),
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'Attachment URL must use HTTPS.' });
});

test('message creation rejects malformed group identifiers before database lookup', async (t) => {
  const { url, authorization } = await createAuthenticatedMessageServer(t);
  const response = await fetch(url, {
    method: 'POST',
    headers: { authorization, 'content-type': 'application/json' },
    body: JSON.stringify({ groupId: 'not-an-object-id', type: 'text', content: 'Hello' }),
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'Invalid group id.' });
});
