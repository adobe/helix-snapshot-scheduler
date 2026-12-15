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

// Each test uses its own org/site: the helper remembers the answer per site.
function mockPing(respond) {
  const calls = [];
  global.fetch = async (url, opts) => {
    calls.push({ url, opts });
    return respond(url);
  };
  return calls;
}

const upgraded = () => ({ ok: true, status: 200, headers: new Headers({ 'x-api-upgrade-available': 'true' }) });
const plain = () => ({ ok: true, status: 200, headers: new Headers() });

describe('isSourceBus', () => {
  beforeEach(() => {
    global.fetch = originalFetch;
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('is true when the ping advertises the upgrade', async () => {
    const { isSourceBus } = await import('../../shared/admin.js');
    const calls = mockPing(upgraded);

    assert.strictEqual(await isSourceBus('ping-org', 'upgraded'), true);
    assert.deepStrictEqual(calls.map((c) => c.url), ['https://admin.hlx.page/ping/ping-org/upgraded']);
  });

  it('is false when the ping has no upgrade header', async () => {
    const { isSourceBus } = await import('../../shared/admin.js');
    mockPing(plain);

    assert.strictEqual(await isSourceBus('ping-org', 'legacy'), false);
  });

  it('is false when the ping fails, and asks again next time', async () => {
    const { isSourceBus } = await import('../../shared/admin.js');
    const calls = mockPing(() => ({ ok: false, status: 503, headers: new Headers() }));

    assert.strictEqual(await isSourceBus('ping-org', 'down'), false);
    assert.strictEqual(await isSourceBus('ping-org', 'down'), false);
    assert.strictEqual(calls.length, 2);
  });

  it('is false when the ping throws', async () => {
    const { isSourceBus } = await import('../../shared/admin.js');
    mockPing(() => {
      throw new Error('network down');
    });

    assert.strictEqual(await isSourceBus('ping-org', 'throws'), false);
  });

  it('pings a site once within the cache window', async () => {
    const { isSourceBus } = await import('../../shared/admin.js');
    const calls = mockPing(upgraded);

    assert.strictEqual(await isSourceBus('ping-org', 'cached'), true);
    assert.strictEqual(await isSourceBus('ping-org', 'cached'), true);
    assert.strictEqual(calls.length, 1);
  });
});

describe('adminUrl', () => {
  beforeEach(() => {
    mockPing((url) => (url.endsWith('/url-bus') ? upgraded() : plain()));
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  const routes = [
    ['config', ''],
    ['snapshot', ''],
    ['snapshot', '/snap1'],
    ['snapshot', '/snap1?publish=true&forceUpdate=true'],
    ['status', '/docs/page'],
    ['live', '/docs/page'],
    ['log', ''],
    ['log', '?since=5m'],
    ['profile', ''],
  ];

  it('maps the routes for a site on admin.hlx.page', async () => {
    const { adminUrl } = await import('../../shared/admin.js');

    assert.deepStrictEqual(
      await Promise.all(routes.map(([route, rest]) => adminUrl('o', 'url-legacy', route, rest))),
      [
        'https://admin.hlx.page/config/o/sites/url-legacy.json',
        'https://admin.hlx.page/snapshot/o/url-legacy/main',
        'https://admin.hlx.page/snapshot/o/url-legacy/main/snap1',
        'https://admin.hlx.page/snapshot/o/url-legacy/main/snap1?publish=true&forceUpdate=true',
        'https://admin.hlx.page/status/o/url-legacy/main/docs/page',
        'https://admin.hlx.page/live/o/url-legacy/main/docs/page',
        'https://admin.hlx.page/log/o/url-legacy/main',
        'https://admin.hlx.page/log/o/url-legacy/main?since=5m',
        'https://admin.hlx.page/profile/o/url-legacy',
      ],
    );
  });

  it('maps the routes for a source bus site', async () => {
    const { adminUrl } = await import('../../shared/admin.js');

    assert.deepStrictEqual(
      await Promise.all(routes.map(([route, rest]) => adminUrl('o', 'url-bus', route, rest))),
      [
        'https://api.aem.live/o/sites/url-bus/config.json',
        'https://api.aem.live/o/sites/url-bus/snapshots',
        'https://api.aem.live/o/sites/url-bus/snapshots/snap1',
        'https://api.aem.live/o/sites/url-bus/snapshots/snap1?publish=true&forceUpdate=true',
        'https://api.aem.live/o/sites/url-bus/status/docs/page',
        'https://api.aem.live/o/sites/url-bus/live/docs/page',
        'https://api.aem.live/o/sites/url-bus/log',
        'https://api.aem.live/o/sites/url-bus/log?since=5m',
        'https://api.aem.live/profile?org=o&site=url-bus',
      ],
    );
  });
});

describe('postActionAuditLog', () => {
  beforeEach(() => {
    global.fetch = originalFetch;
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('keeps posting to admin.hlx.page for other sites', async () => {
    const { postActionAuditLog } = await import('../../shared/admin.js');
    const calls = mockPing((url) => (url.includes('/ping/') ? plain() : { ok: true, status: 201 }));

    await postActionAuditLog({
      org: 'audit-org', site: 'legacy', apiKey: 'k1', entry: { route: 'scheduled-publish' },
    });

    assert.strictEqual(calls.find((c) => c.opts?.method === 'POST').url, 'https://admin.hlx.page/log/audit-org/legacy/main');
  });
});
