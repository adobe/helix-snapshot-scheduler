/*
 * Copyright 2026 Adobe. All rights reserved.
 * This file is licensed to you under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License. You may obtain a copy
 * of the License at http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under
 * the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
 * OF ANY KIND, either express or implied. See the License for the specific language
 * governing permissions and limitations under the License.
 */
import {
  describe, it, beforeEach, afterEach,
} from 'node:test';
import assert from 'node:assert';

const originalFetch = global.fetch;

const ADMIN = 'https://admin.hlx.page';
const API = 'https://api.aem.live';
const SITE = `${API}/bus-org/sites/bus-site`;

function prepare(batch) {
  batch.messages.forEach((m, i) => {
    Object.assign(m, {
      id: `msg-${i}`,
      attempts: 1,
      acked: false,
      retried: null,
      ack() { this.acked = true; },
      retry(opts = {}) { this.retried = opts; },
    });
  });
  return batch;
}

function makeEnv(scheduled) {
  return {
    SCHEDULER_KV: { get: async () => 'site-api-key' },
    R2_BUCKET: {
      get: async (key) => (key === 'schedule.json' ? { json: async () => scheduled } : null),
      put: async () => true,
    },
  };
}

// Answers the upgrade ping like admin.hlx.page does for a source bus site and records the rest.
function mockHosts() {
  const calls = [];
  global.fetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (url === `${ADMIN}/ping/bus-org/bus-site`) {
      return { ok: true, status: 200, headers: new Headers({ 'x-api-upgrade-available': 'true' }) };
    }
    return { ok: true, status: 200, statusText: 'OK' };
  };
  return calls;
}

describe('publish on a source bus site', () => {
  beforeEach(() => {
    global.fetch = originalFetch;
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('publishes a page through the api host', async () => {
    const calls = mockHosts();
    const { default: worker } = await import('../src/index.js');
    const batch = prepare({
      messages: [{
        body: {
          org: 'bus-org', site: 'bus-site', path: '/docs/page', type: 'page', scheduledPublish: '2030-01-01T10:00:00Z',
        },
      }],
    });

    await worker.queue(batch, makeEnv({ 'bus-org--bus-site': { '/docs/page': { type: 'page' } } }));

    const publish = calls.find((c) => c.opts.method === 'POST' && c.url.includes('/live'));
    assert.strictEqual(publish.url, `${SITE}/live/docs/page`);
    assert.strictEqual(publish.opts.headers.Authorization, 'token site-api-key');
    assert.strictEqual(batch.messages[0].acked, true);
    assert.strictEqual(batch.messages[0].retried, null);
    const audit = calls.find((c) => c.url === `${SITE}/log`);
    assert.strictEqual(audit.opts.method, 'POST');
    assert.strictEqual(audit.opts.headers['x-auth-token'], 'site-api-key');
    assert.strictEqual(JSON.parse(audit.opts.body).entries[0].status, 'published');
    assert.ok(!calls.some((c) => c.url.startsWith(`${ADMIN}/log`)), 'no log call to admin.hlx.page');
  });

  it('publishes and approves a snapshot through the api host', async () => {
    const calls = mockHosts();
    const { default: worker } = await import('../src/index.js');
    const snap = (path, extra) => ({
      body: {
        org: 'bus-org', site: 'bus-site', path, type: 'snapshot', scheduledPublish: '2030-01-01T10:00:00Z', ...extra,
      },
    });
    const batch = prepare({ messages: [snap('snap1'), snap('snap2', { approved: true })] });

    await worker.queue(batch, makeEnv({ 'bus-org--bus-site': { snap1: {}, snap2: {} } }));

    const posts = calls.filter((c) => c.opts.method === 'POST' && c.url.includes('/snapshots/'));
    assert.strictEqual(posts[0].url, `${SITE}/snapshots/snap1?publish=true&forceUpdate=true`);
    assert.deepStrictEqual(JSON.parse(posts[0].opts.body), { publish: 'true', forceUpdate: 'true' });
    assert.strictEqual(posts[0].opts.headers.Authorization, 'token site-api-key');
    assert.strictEqual(posts[1].url, `${SITE}/snapshots/snap2?review=approve&keepResources=true&forceUpdate=true`);
    assert.deepStrictEqual(JSON.parse(posts[1].opts.body), { review: 'approve', keepResources: 'true', forceUpdate: 'true' });
  });
});
