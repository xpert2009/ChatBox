import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { createHealthHandler, createReadinessHandler } from '../routes/health.js';

async function requestHealth(path, handler) {
  const app = express();
  app.get(path, handler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  try {
    return await fetch(`http://127.0.0.1:${server.address().port}${path}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

test('health endpoint is live and reports process uptime', async () => {
  const response = await requestHealth('/api/health', createHealthHandler(() => 12.5));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', uptime: 12.5 });
});

test('readiness endpoint reports unavailable while MongoDB is disconnected', async () => {
  const response = await requestHealth('/api/ready', createReadinessHandler(() => 0));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: 'error', database: 'unavailable' });
});

test('readiness endpoint reports ok only while MongoDB is connected', async () => {
  const response = await requestHealth('/api/ready', createReadinessHandler(() => 1));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
});
