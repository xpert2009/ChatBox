import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { createUploadRouter } from '../routes/upload.js';

async function createUploadTestServer(t, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'chatbox-upload-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));

  const app = express();
  app.use('/api/upload', createUploadRouter({
    authenticate: (req, _res, next) => {
      req.user = { id: 'test-user' };
      next();
    },
    tempDirectory: directory,
    fileSizeLimitBytes: 32,
    uploader: { upload: async (path) => ({
      secure_url: `file://${path}`,
      public_id: 'test-file',
      resource_type: 'image',
      bytes: 4,
      format: 'png',
    }) },
    createMedia: async () => ({ id: 'test-media-id' }),
    hasCloudinaryCredentials: () => true,
    ...options,
  }));
  app.use((error, _req, res, _next) => {
    res.status(error.status || (error.code === 'LIMIT_FILE_SIZE' ? 413 : 500))
      .json({ error: error.message });
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return {
    directory,
    url: `http://127.0.0.1:${server.address().port}/api/upload`,
  };
}

function formWithFile(contents, type = 'image/png') {
  const form = new FormData();
  form.append('file', new Blob([contents], { type }), 'test.png');
  return form;
}

const validPngHeader = Buffer.from('89504e470d0a1a0a', 'hex');

async function assertNoTemporaryFiles(directory) {
  assert.deepEqual(await readdir(directory), []);
}

async function waitForNoTemporaryFiles(directory) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if ((await readdir(directory)).length === 0) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  await assertNoTemporaryFiles(directory);
}

test('upload removes the temp file after success', async (t) => {
  const { directory, url } = await createUploadTestServer(t);
  const response = await fetch(url, { method: 'POST', body: formWithFile(validPngHeader) });

  assert.equal(response.status, 201);
  assert.equal((await response.json()).mediaId, 'test-media-id');
  await assertNoTemporaryFiles(directory);
});

test('upload removes the temp file after a Cloudinary error', async (t) => {
  const { directory, url } = await createUploadTestServer(t, {
    uploader: { upload: async () => { throw new Error('Cloudinary failure'); } },
  });
  const response = await fetch(url, { method: 'POST', body: formWithFile(validPngHeader) });

  assert.equal(response.status, 500);
  await assertNoTemporaryFiles(directory);
});

test('upload removes the temp file after file-type rejection', async (t) => {
  const { directory, url } = await createUploadTestServer(t);
  const response = await fetch(url, { method: 'POST', body: formWithFile('data', 'application/octet-stream') });

  assert.equal(response.status, 415);
  await assertNoTemporaryFiles(directory);
});

test('upload rejects spoofed MIME types and removes the temp file', async (t) => {
  const { directory, url } = await createUploadTestServer(t);
  const response = await fetch(url, { method: 'POST', body: formWithFile('<svg/>', 'image/png') });

  assert.equal(response.status, 415);
  await assertNoTemporaryFiles(directory);
});

test('upload rejects active SVG content and removes the temp file', async (t) => {
  const { directory, url } = await createUploadTestServer(t, { fileSizeLimitBytes: 1024 });
  const response = await fetch(url, {
    method: 'POST',
    body: formWithFile('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'image/svg+xml'),
  });

  assert.equal(response.status, 415);
  await assertNoTemporaryFiles(directory);
});

test('multer removes a partial temp file after the size limit is exceeded', async (t) => {
  const { directory, url } = await createUploadTestServer(t, { fileSizeLimitBytes: 8 });
  const response = await fetch(url, { method: 'POST', body: formWithFile('this is too large') });

  assert.equal(response.status, 413);
  await assertNoTemporaryFiles(directory);
});

test('upload removes the temp file when media persistence throws', async (t) => {
  const { directory, url } = await createUploadTestServer(t, {
    createMedia: async () => { throw new Error('Database failure'); },
  });
  const response = await fetch(url, { method: 'POST', body: formWithFile(validPngHeader) });

  assert.equal(response.status, 500);
  await assertNoTemporaryFiles(directory);
});

test('upload removes the temp file when the client disconnects during Cloudinary upload', async (t) => {
  let markUploadStarted;
  let finishUpload;
  const uploadStarted = new Promise((resolve) => { markUploadStarted = resolve; });
  const cloudinaryResult = new Promise((resolve) => { finishUpload = resolve; });
  const { directory, url } = await createUploadTestServer(t, {
    uploader: {
      upload: async () => {
        markUploadStarted();
        return cloudinaryResult;
      },
    },
  });
  const controller = new AbortController();
  const request = fetch(url, {
    method: 'POST',
    body: formWithFile(validPngHeader),
    signal: controller.signal,
  });
  await uploadStarted;
  controller.abort();
  await assert.rejects(request, { name: 'AbortError' });
  await waitForNoTemporaryFiles(directory);
  finishUpload({
    secure_url: 'https://example.test/image.png',
    public_id: 'test-file',
    resource_type: 'image',
    bytes: 4,
    format: 'png',
  });
});
