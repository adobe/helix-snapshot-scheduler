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

const reply = (body, status = 200) => ({
  ok: status < 400,
  status,
  statusText: '',
  headers: new Headers(),
  json: async () => body,
});

// Answers the upgrade ping like admin.hlx.page does for a source bus site, hands everything
// else to `handler` and fails on requests the test did not expect.
function mockHosts(handler) {
  const calls = [];
  global.fetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (url === `${ADMIN}/ping/bus-org/bus-site`) {
      return { ok: true, status: 200, headers: new Headers({ 'x-api-upgrade-available': 'true' }) };
    }
    const res = handler(url, opts);
    if (!res) throw new Error(`Unexpected fetch: ${opts.method || 'GET'} ${url}`);
    return res;
  };
  return calls;
}

function makeEnv() {
  const store = {};
  return {
    store,
    SCHEDULER_KV: {
      get: async (key) => (key === 'bus-org--bus-site--apiKey' ? 'site-api-key' : null),
      put: async () => true,
    },
    R2_BUCKET: {
      get: async (key) => (key in store ? { json: async () => JSON.parse(store[key]) } : null),
      put: async (key, value) => {
        store[key] = value;
      },
    },
  };
}

const imsRequest = (body) => ({
  json: async () => body,
  headers: { get: (name) => (name === 'Authorization' ? 'Bearer ims-token' : null) },
});

const inTenMinutes = () => new Date(Date.now() + 10 * 60 * 1000).toISOString();

describe('register on a source bus site', () => {
  beforeEach(() => {
    global.fetch = originalFetch;
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe('hasPublishPermission', () => {
    it('reads the publish permission from the api host status', async () => {
      const { hasPublishPermission } = await import('../src/index.js');
      const calls = mockHosts((url) => (url === `${SITE}/status/docs/page`
        ? reply({ live: { permissions: ['read', 'write'] } })
        : null));

      assert.strictEqual(await hasPublishPermission('Bearer ims-token', 'bus-org', 'bus-site', '/docs/page'), true);
      const status = calls.find((c) => c.url === `${SITE}/status/docs/page`);
      assert.strictEqual(status.opts.headers.Authorization, 'Bearer ims-token');
      assert.ok(!calls.some((c) => c.url.startsWith(`${ADMIN}/status`)), 'no status call to admin.hlx.page');
    });
  });

  describe('isAuthorized', () => {
    it('checks admin access on the api host site config', async () => {
      const { isAuthorized } = await import('../src/index.js');
      const calls = mockHosts((url) => (url === `${SITE}/config.json` ? reply({}) : null));

      assert.strictEqual(await isAuthorized('Bearer ims-token', 'bus-org', 'bus-site', true), true);
      assert.strictEqual(calls.find((c) => c.url === `${SITE}/config.json`).opts.headers.Authorization, 'Bearer ims-token');
    });

    it('checks read access on the api host snapshot list', async () => {
      const { isAuthorized } = await import('../src/index.js');
      mockHosts((url) => (url === `${SITE}/snapshots` ? reply({ snapshots: [] }) : null));

      assert.strictEqual(await isAuthorized('Bearer ims-token', 'bus-org', 'bus-site', false), true);
    });
  });

  describe('resolveDaUserId', () => {
    it('reads the profile from the api host', async () => {
      const { resolveDaUserId } = await import('../src/intent.js');
      const calls = mockHosts((url) => (url === `${API}/profile?org=bus-org&site=bus-site`
        ? reply({ profile: { email: 'user@example.com' } })
        : null));

      assert.strictEqual(
        await resolveDaUserId({ authToken: 'Bearer ims-token', org: 'bus-org', site: 'bus-site' }),
        'user@example.com',
      );
      assert.strictEqual(calls.find((c) => c.url.startsWith(`${API}/profile`)).opts.headers.Authorization, 'Bearer ims-token');
    });
  });

  describe('verifyScheduleIntent', () => {
    it('reads the intent from the api host log', async () => {
      const { verifyScheduleIntent } = await import('../src/intent.js');
      const calls = mockHosts((url) => (url === `${SITE}/log?since=5m`
        ? reply({
          entries: [{
            route: 'schedule-page-intent', nonce: 'n1', path: '/foo', timestamp: Date.now(), user: 'user@example.com',
          }],
        })
        : null));

      const result = await verifyScheduleIntent({
        env: makeEnv(),
        org: 'bus-org',
        site: 'bus-site',
        apiKey: 'site-api-key',
        nonce: 'n1',
        route: 'schedule-page-intent',
        expected: { path: '/foo' },
        window: 5 * 60 * 1000,
        singleUse: false,
      });

      assert.deepStrictEqual(
        { ok: result.ok, user: result.user },
        { ok: true, user: 'user@example.com' },
      );
      assert.strictEqual(calls.find((c) => c.url === `${SITE}/log?since=5m`).opts.headers['x-auth-token'], 'site-api-key');
    });
  });

  describe('schedulePage', () => {
    // A user with publish only through an IMS group: the legacy host refuses, the api host allows.
    it('schedules for a user the api host allows to publish', async () => {
      const { schedulePage } = await import('../src/index.js');
      const env = makeEnv();
      const scheduledPublish = inTenMinutes();
      const calls = mockHosts((url, opts) => {
        if (url.startsWith(`${ADMIN}/`)) return reply({}, 403);
        if (url === `${SITE}/status/docs/page`) return reply({ live: { permissions: ['read', 'write'] } });
        if (url === `${SITE}/log` && opts.method === 'POST') return reply({}, 201);
        return null;
      });

      const response = await schedulePage(imsRequest({
        org: 'bus-org', site: 'bus-site', path: '/docs/page', scheduledPublish, userId: 'user@example.com',
      }), env);

      assert.strictEqual(response.status, 200);
      assert.deepStrictEqual(JSON.parse(env.store['schedule.json'])['bus-org--bus-site']['/docs/page'], {
        type: 'page', scheduledPublish, userId: 'user@example.com',
      });
      const audit = calls.find((c) => c.url === `${SITE}/log`);
      assert.strictEqual(JSON.parse(audit.opts.body).entries[0].route, 'scheduled-publish');
      assert.deepStrictEqual(
        calls.filter((c) => c.url.startsWith(`${ADMIN}/`) && !c.url.includes('/ping/')),
        [],
        'admin.hlx.page is only asked for the upgrade ping',
      );
    });

    it('answers 403 when the api host does not grant write on live', async () => {
      const { schedulePage } = await import('../src/index.js');
      mockHosts((url) => (url === `${SITE}/status/docs/page`
        ? reply({ live: { permissions: ['read'] } })
        : null));

      const response = await schedulePage(imsRequest({
        org: 'bus-org', site: 'bus-site', path: '/docs/page', scheduledPublish: inTenMinutes(),
      }), makeEnv());

      assert.strictEqual(response.status, 403);
    });
  });

  describe('getSchedule', () => {
    const getRequest = (query) => ({
      ...imsRequest(), params: { org: 'bus-org', site: 'bus-site' }, query,
    });

    it('answers for a page the api host lets the user read', async () => {
      const { getSchedule } = await import('../src/index.js');
      const env = makeEnv();
      const entry = { type: 'page', scheduledPublish: '2026-01-02T10:00:00Z', userId: 'author@example.com' };
      env.store['schedule.json'] = JSON.stringify({ 'bus-org--bus-site': { '/docs/page': entry } });
      mockHosts((url) => (url === `${SITE}/status/docs/page`
        ? reply({ live: { permissions: ['read'] } })
        : null));

      const response = await getSchedule(getRequest({ path: '/docs/page' }), env);

      assert.strictEqual(response.status, 200);
      assert.deepStrictEqual(await response.json(), { scheduled: true, path: '/docs/page', ...entry });
    });

    it('answers 401 when the api host does not grant read on live', async () => {
      const { getSchedule } = await import('../src/index.js');
      mockHosts((url) => (url === `${SITE}/status/docs/page`
        ? reply({ live: { status: 403, error: 'forbidden' } })
        : null));

      const response = await getSchedule(getRequest({ path: '/docs/page' }), makeEnv());

      assert.strictEqual(response.status, 401);
    });

    // Read on every page is not enough for the full schedule.
    it('answers 401 for the full schedule without access to the snapshot list', async () => {
      const { getSchedule } = await import('../src/index.js');
      mockHosts((url) => (url === `${SITE}/snapshots`
        ? reply({}, 403)
        : reply({ live: { permissions: ['read'] } })));

      const noPath = await getSchedule(getRequest({}), makeEnv());
      assert.strictEqual(noPath.status, 401);
      const emptyPath = await getSchedule(getRequest({ path: '' }), makeEnv());
      assert.strictEqual(emptyPath.status, 401);
    });
  });

  describe('updateSchedule', () => {
    it('reads the snapshot manifest from the api host with the site api key', async () => {
      const { updateSchedule } = await import('../src/index.js');
      const env = makeEnv();
      const scheduledPublish = inTenMinutes();
      const calls = mockHosts((url) => (url === `${SITE}/snapshots/snap1`
        ? reply({ manifest: { id: 'snap1', metadata: { scheduledPublish } } })
        : null));

      const response = await updateSchedule({
        json: async () => ({ org: 'bus-org', site: 'bus-site', snapshotId: 'snap1' }),
        headers: { get: () => null },
      }, env);

      assert.strictEqual(response.status, 200);
      const schedule = JSON.parse(env.store['schedule.json']);
      assert.strictEqual(schedule['bus-org--bus-site'].snap1.scheduledPublish, scheduledPublish);
      const { headers } = calls.find((c) => c.url === `${SITE}/snapshots/snap1`).opts;
      assert.strictEqual(headers['X-Auth-Token'], 'site-api-key');
      assert.strictEqual(headers.Authorization, 'token site-api-key');
    });
  });
});
