import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import { CallHistory, Session, User } from '../models/index.js';
import callRoutes, { getCallHistoryLimit } from '../routes/calls.js';

test('call history limit defaults and clamps to the supported range', () => {
  assert.equal(getCallHistoryLimit(undefined), 50);
  assert.equal(getCallHistoryLimit('0'), 1);
  assert.equal(getCallHistoryLimit('250'), 100);
});

test('call history expires after ninety days', () => {
  const ttlIndex = CallHistory.schema.indexes().find(([fields, options]) => (
    fields.createdAt === 1 && options.expireAfterSeconds
  ));
  assert.equal(ttlIndex?.[1].expireAfterSeconds, 90 * 24 * 60 * 60);
});

test('history returns only the authenticated user’s calls with privacy-filtered participants', async (t) => {
  const originalSecret = process.env.JWT_SECRET;
  const originalSessionFindOne = Session.findOne;
  const originalUserFindById = User.findById;
  const originalCallFind = CallHistory.find;
  const userId = '507f1f77bcf86cd799439011';
  const peerId = '507f191e810c19729de860ea';
  let capturedFilter;
  let capturedLimit;
  const user = { id: userId };
  const call = {
    callId: 'call-test-1',
    callType: 'voice',
    status: 'missed',
    duration: 0,
    startTime: new Date('2026-12-29T10:00:00.000Z'),
    endTime: new Date('2026-12-29T10:00:30.000Z'),
    createdAt: new Date('2026-12-29T10:00:00.000Z'),
    callerId: { _id: peerId, name: 'Riya Sen', username: 'riya', photoURL: '', privacy: {} },
    receiverId: { _id: userId, name: 'Aarav', username: 'aarav', photoURL: '', privacy: {} },
    toObject() {
      return {
        callId: this.callId,
        callType: this.callType,
        status: this.status,
        duration: this.duration,
        startTime: this.startTime,
        endTime: this.endTime,
        createdAt: this.createdAt,
        callerId: this.callerId,
        receiverId: this.receiverId,
      };
    },
  };
  process.env.JWT_SECRET = 'call-history-test-secret-0123456789';
  Session.findOne = async () => ({ id: '607f1f77bcf86cd799439011' });
  User.findById = async () => user;
  CallHistory.find = (filter) => {
    capturedFilter = filter;
    const query = {
      sort() { return this; },
      limit(value) { capturedLimit = value; return this; },
      populate() { return this; },
      then(resolve, reject) { return Promise.resolve([call]).then(resolve, reject); },
    };
    return query;
  };

  t.after(() => {
    Session.findOne = originalSessionFindOne;
    User.findById = originalUserFindById;
    CallHistory.find = originalCallFind;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  const app = express();
  app.use('/api/calls', callRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const token = jwt.sign({ sub: userId, sid: '607f1f77bcf86cd799439011' }, process.env.JWT_SECRET);
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/calls/history?limit=999`, {
    headers: { authorization: `Bearer ${token}` },
  });

  assert.equal(response.status, 200);
  assert.deepEqual(capturedFilter, { $or: [{ callerId: userId }, { receiverId: userId }] });
  assert.equal(capturedLimit, 100);
  const body = await response.json();
  assert.equal(body.calls[0].caller._id, peerId);
  assert.equal(body.calls[0].receiver._id, userId);
  assert.equal('privacy' in body.calls[0].caller, false);
  assert.equal('callerId' in body.calls[0], false);
});
