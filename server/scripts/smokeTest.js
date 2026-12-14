import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createApp } from '../server.js';
import { createUploadRouter } from '../routes/upload.js';

const temporaryUploads = await mkdtemp(path.join(tmpdir(), 'chatbox-smoke-'));
const uploadRouter = createUploadRouter({
  authenticate: (req, _res, next) => {
    req.user = { id: 'smoke-test-user' };
    next();
  },
  tempDirectory: temporaryUploads,
  fileSizeLimitBytes: 16,
});
let databaseReady = false;
const app = createApp({
  uploadRouter,
  getReadyState: () => databaseReady ? 1 : 0,
});
const server = app.listen(0, '127.0.0.1');

async function request(pathname, options) {
  return fetch(`http://127.0.0.1:${server.address().port}${pathname}`, options);
}

try {
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const health = await request('/api/health');
  assert.equal(health.status, 200);
  assert.equal((await health.json()).status, 'ok');
  console.log('PASS /api/health liveness');

  const disconnectedReadiness = await request('/api/ready');
  assert.equal(disconnectedReadiness.status, 503);
  assert.equal((await disconnectedReadiness.json()).database, 'unavailable');
  databaseReady = true;
  const connectedReadiness = await request('/api/ready');
  assert.equal(connectedReadiness.status, 200);
  console.log('PASS /api/ready disconnected and connected states');

  const oversizedForm = new FormData();
  oversizedForm.append('file', new Blob([Buffer.alloc(17)]), 'too-large.bin');
  const oversizedUpload = await request('/api/upload', {
    method: 'POST',
    body: oversizedForm,
  });
  assert.equal(oversizedUpload.status, 413);
  console.log('PASS oversized upload rejected');

  const protectedRoute = await request('/api/messages');
  assert.equal(protectedRoute.status, 401);
  console.log('PASS unauthenticated protected route rejected');
} catch (error) {
  console.error('Smoke test failed:', error);
  process.exitCode = 1;
} finally {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
  await rm(temporaryUploads, { recursive: true, force: true });
}
