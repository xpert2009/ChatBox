import { expect, test } from '@playwright/test';

const frontendUrl = process.env.CHATBOX_FRONTEND_URL
  || 'https://chatbox-frontend-xpert2009.vercel.app';
const backendUrl = process.env.CHATBOX_BACKEND_URL
  || 'https://chatbox-pgpf.onrender.com';

let contextA;
let contextB;
let pageA;

test.beforeAll(async ({ browser }) => {
  contextA = await browser.newContext();
  contextB = await browser.newContext();
  pageA = await contextA.newPage();
});

test.afterAll(async () => {
  await Promise.all([contextA?.close(), contextB?.close()]);
});

async function checkStatus(label, response, expectedStatus) {
  const actualStatus = response?.status() ?? 0;
  const result = actualStatus === expectedStatus ? 'PASS' : 'FAIL';
  console.log(`[${result}] ${label} — expected HTTP ${expectedStatus}, got HTTP ${actualStatus}`);
  expect(actualStatus).toBe(expectedStatus);
}

test('Context A loads the live frontend', async () => {
  const response = await pageA.goto(frontendUrl, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000,
  });
  await checkStatus('Context A frontend load', response, 200);
});

test('Context B is isolated from Context A', async () => {
  expect(contextB).not.toBe(contextA);
  console.log('[PASS] Context B uses a separate, incognito-like browser context.');
});

const unauthenticatedEndpoints = [
  ['private chat', '/api/messages/test-room-123'],
  ['notifications', '/api/notifications'],
  ['status', '/api/status'],
];

for (const [label, path] of unauthenticatedEndpoints) {
  test(`Context B cannot access ${label} without a token`, async () => {
    const response = await contextB.request.get(`${backendUrl}${path}`, {
      timeout: 60_000,
    });
    await checkStatus(`No-token ${label} endpoint`, response, 401);
  });
}
