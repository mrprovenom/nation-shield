import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

process.env.VERCEL = '1';
process.env.GEMINI_API_KEY = 'test-only-not-a-valid-provider-key';
process.env.GEMINI_DAILY_LIMIT = '40';

const { default: app } = await import('../server/index.js');
const server = createServer(app);
let baseUrl;

before(async () => {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

async function submitReport({ text, media } = {}) {
  const form = new FormData();
  if (text !== undefined) form.append('text', text);
  if (media) form.append('media', new File([media.data], media.name, { type: media.type }));
  return fetch(`${baseUrl}/api/reports/analyze`, { method: 'POST', body: form });
}

test('health endpoint reports configured mode without exposing configuration', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, mode: 'gemini' });
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('health endpoint falls back to demo mode without a provider key', async () => {
  const key = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const response = await fetch(`${baseUrl}/api/health`);
    assert.deepEqual(await response.json(), { ok: true, mode: 'demo' });
  } finally {
    process.env.GEMINI_API_KEY = key;
  }
});

test('analysis fails closed when Gemini is not configured', async () => {
  const key = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const response = await submitReport({ text: 'A test report.' });
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /AI is not configured/i);
  } finally {
    process.env.GEMINI_API_KEY = key;
  }
});

test('security headers are present and Express fingerprint is disabled', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(response.headers.get('x-powered-by'), null);
});

test('empty report is rejected before Gemini processing', async () => {
  const response = await submitReport();
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /description or supported media/i);
});

test('unsupported attachment types are rejected', async () => {
  const response = await submitReport({ media: { name: 'note.txt', type: 'text/plain', data: 'not media' } });
  assert.equal(response.status, 415);
  assert.match((await response.json()).error, /Choose a JPEG/i);
});

test('report descriptions over 4,000 characters are rejected', async () => {
  const response = await submitReport({ text: 'x'.repeat(4001) });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /under 4,000 characters/i);
});

test('multipart fields over the parser limit are rejected', async () => {
  const response = await submitReport({ text: 'x'.repeat(13_000) });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Field value too long/i);
});

test('media larger than 4 MB is rejected with a clear response', async () => {
  const response = await submitReport({
    text: 'Synthetic size-limit test.',
    media: { name: 'large.jpg', type: 'image/jpeg', data: new Uint8Array(4 * 1024 * 1024 + 1) },
  });
  assert.equal(response.status, 413);
  assert.match((await response.json()).error, /4 MB or smaller/i);
});

test('rapid repeat analysis requests are rate limited', async () => {
  let response;
  for (let i = 0; i < 6; i++) {
    response = await submitReport({ media: { name: `bad-${i}.txt`, type: 'text/plain', data: 'invalid' } });
    if (response.status === 429) break;
    assert.equal(response.status, 415);
  }
  assert.equal(response.status, 429);
  assert.match((await response.json()).error, /wait a minute/i);
});
