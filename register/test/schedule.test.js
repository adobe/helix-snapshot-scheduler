/*
 * Copyright 2025 Adobe. All rights reserved.
 * This file is licensed to you under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License. You may obtain a copy
 * of the License at http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under
 * the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
 * OF ANY KIND, either express or implied. See the License for the specific language
 * governing permissions and limitations under the License.
 */
/* eslint-disable no-console */

import { describe, it } from 'node:test';
import assert from 'node:assert';

// Mock environment for testing
const mockEnv = {
  R2_BUCKET: {
    get: async (key) => {
      if (key === 'registered/org1--site1.json') {
        return { json: async () => ({ org: 'org1', site: 'site1' }) };
      }
      if (key === 'schedule.json') {
        return { json: async () => ({ 'org1--site1': { snapshot1: '2025-01-01T10:00:00Z' } }) };
      }
      return null;
    },
    put: async (key, value) => {
      console.log(`Mock R2 put: ${key} = ${value}`);
      return true;
    },
  },
  SCHEDULER_KV: {
    get: async (key) => {
      if (key === 'org1--site1--apiKey') {
        return 'test-api-key';
      }
      return null;
    },
    put: async (key, value) => {
      console.log(`Mock KV put: ${key} = ${value}`);
      return true;
    },
  },
};

// Mock fetch for authorization and snapshot manifest
global.fetch = async (url) => {
  if (url.includes('admin.hlx.page/config')) {
    return { ok: true };
  }
  if (url.includes('admin.hlx.page/snapshot') && url.includes('/snapshot1')) {
    return {
      ok: true,
      json: async () => ({
        manifest: {
          metadata: {
            scheduledPublish: '2025-01-02T15:30:00Z',
          },
        },
      }),
    };
  }
  if (url.includes('admin.hlx.page/snapshot') && url.includes('/invalid-snapshot')) {
    return {
      ok: true,
      json: async () => ({
        manifest: {
          metadata: {
            scheduledPublish: 'invalid-date',
          },
        },
      }),
    };
  }
  if (url.includes('admin.hlx.page/snapshot') && url.includes('/main') && url.endsWith('/main')) {
    // This is the snapshot list API call for non-admin authorization
    return { ok: true };
  }
  return { ok: false };
};

function createJsonRequest(url, body) {
  return new Request(url, {
    method: 'POST',
    headers: {
      Authorization: 'token test-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

function createRouteTestEnv({ initialSchedule = {}, apiKey = 'test-api-key' } = {}) {
  let storedSchedule = null;
  let storedApiKey = null;

  return {
    env: {
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return { json: async () => initialSchedule };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
      SCHEDULER_KV: {
        get: async (key) => (key === 'org1--site1--apiKey' ? apiKey : null),
        put: async (key, value) => {
          storedApiKey = { key, value };
          return true;
        },
      },
    },
    getStoredSchedule: () => storedSchedule,
    getStoredApiKey: () => storedApiKey,
  };
}

function mockFetchForUrlRouteTests({ canPublish = true, scheduledPublish } = {}) {
  const nextScheduledPublish = scheduledPublish
    || new Date(Date.now() + 10 * 60 * 1000).toISOString();
  return async (url) => {
    if (url.includes('admin.hlx.page/config')) {
      return { ok: true };
    }
    if (url.includes('admin.hlx.page/snapshot') && url.endsWith('/main')) {
      return { ok: true };
    }
    if (url.includes('admin.hlx.page/snapshot')) {
      return {
        ok: true,
        json: async () => ({
          manifest: {
            metadata: {
              scheduledPublish: nextScheduledPublish,
            },
          },
        }),
      };
    }
    if (url.includes('admin.hlx.page/status/')) {
      return {
        ok: true,
        json: async () => ({
          live: { status: 200, permissions: canPublish ? ['read', 'write'] : ['read'] },
        }),
      };
    }
    if (url.includes('admin.hlx.page/log/')) {
      return { ok: true };
    }
    return { ok: false, status: 404, statusText: 'Not Found' };
  };
}

describe('Schedule API Tests', () => {
  it('should persist userId in schedule.json when provided', async () => {
    const { updateSchedule } = await import('../src/index.js');

    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000);
    let storedSchedule = null;

    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/config')) {
        return { ok: true };
      }
      if (url.includes('admin.hlx.page/snapshot')) {
        return {
          ok: true,
          json: async () => ({
            manifest: {
              metadata: {
                scheduledPublish: validFutureDate.toISOString(),
              },
            },
          }),
        };
      }
      return { ok: false };
    };

    const mockEnvWithCapture = {
      ...mockEnv,
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return { json: async () => ({}) };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
    };

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        snapshotId: 'snapshot1',
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await updateSchedule(request, mockEnvWithCapture);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.success, true);
    assert.strictEqual(responseData.snapshotId, 'snapshot1');

    assert(storedSchedule, 'Schedule should be stored');
    const entry = storedSchedule['org1--site1'].snapshot1;
    assert(entry, 'Snapshot entry should be in schedule');
    assert.strictEqual(entry.type, 'snapshot');
    assert.strictEqual(entry.userId, 'user@example.com');
    assert.strictEqual(entry.scheduledPublish, validFutureDate.toISOString());

    global.fetch = originalFetch;
  });

  it('should drop queuedAt when an already-queued snapshot is rescheduled', async () => {
    const { updateSchedule } = await import('../src/index.js');

    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000);
    let storedSchedule = null;

    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/snapshot')) {
        return {
          ok: true,
          json: async () => ({
            manifest: { metadata: { scheduledPublish: validFutureDate.toISOString() } },
          }),
        };
      }
      return { ok: true };
    };

    const mockEnvWithCapture = {
      ...mockEnv,
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return {
              json: async () => ({
                'org1--site1': {
                  snapshot1: {
                    type: 'snapshot',
                    scheduledPublish: '2025-01-01T10:00:00Z',
                    queuedAt: '2025-01-01T09:55:00Z',
                  },
                },
              }),
            };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') storedSchedule = JSON.parse(value);
          return true;
        },
      },
    };

    const request = {
      json: async () => ({ org: 'org1', site: 'site1', snapshotId: 'snapshot1' }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    try {
      const response = await updateSchedule(request, mockEnvWithCapture);
      assert.strictEqual(response.status, 200);
      const entry = storedSchedule['org1--site1'].snapshot1;
      assert.strictEqual(entry.scheduledPublish, validFutureDate.toISOString());
      assert.strictEqual(entry.queuedAt, undefined);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('should not include userId in schedule.json when omitted', async () => {
    const { updateSchedule } = await import('../src/index.js');

    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000);
    let storedSchedule = null;

    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/config')) {
        return { ok: true };
      }
      if (url.includes('admin.hlx.page/snapshot')) {
        return {
          ok: true,
          json: async () => ({
            manifest: {
              metadata: {
                scheduledPublish: validFutureDate.toISOString(),
              },
            },
          }),
        };
      }
      return { ok: false };
    };

    const mockEnvWithCapture = {
      ...mockEnv,
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return { json: async () => ({}) };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
    };

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        snapshotId: 'snapshot1',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await updateSchedule(request, mockEnvWithCapture);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.success, true);

    assert(storedSchedule, 'Schedule should be stored');
    const entry = storedSchedule['org1--site1'].snapshot1;
    assert(entry, 'Snapshot entry should be in schedule');
    assert.strictEqual(entry.type, 'snapshot');
    assert.strictEqual(entry.scheduledPublish, validFutureDate.toISOString());
    assert.strictEqual(Object.prototype.hasOwnProperty.call(entry, 'userId'), false, 'userId should not be present when omitted');

    global.fetch = originalFetch;
  });

  it('should return 400 for missing required fields', async () => {
    const { updateSchedule } = await import('../src/index.js');

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        // missing snapshotId
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await updateSchedule(request, mockEnv);
    assert.strictEqual(response.status, 400);
  });

  it('should return 404 for unregistered org/site (no API token)', async () => {
    const { updateSchedule } = await import('../src/index.js');

    const request = {
      json: async () => ({
        org: 'unregistered',
        site: 'site',
        snapshotId: 'snapshot1',
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await updateSchedule(request, mockEnv);
    assert.strictEqual(response.status, 404); // Returns 404 when no API key found in KV
  });

  it('should return 400 for null request body', async () => {
    const { updateSchedule } = await import('../src/index.js');

    const request = {
      json: async () => null,
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await updateSchedule(request, mockEnv);
    assert.strictEqual(response.status, 400);
  });

  it('should handle R2 read errors gracefully', async () => {
    const { updateSchedule } = await import('../src/index.js');

    // Create a valid future date (10 minutes from now)
    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000);

    // Mock fetch to return a valid future date
    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/config')) {
        return { ok: true };
      }
      if (url.includes('admin.hlx.page/snapshot')) {
        return {
          ok: true,
          json: async () => ({
            manifest: {
              metadata: {
                scheduledPublish: validFutureDate.toISOString(),
              },
            },
          }),
        };
      }
      return { ok: false };
    };

    const mockEnvWithError = {
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            throw new Error('R2 read error');
          }
          return null;
        },
        put: async (key, value) => {
          console.log(`Mock R2 put: ${key} = ${value}`);
          return true;
        },
      },
      SCHEDULER_KV: {
        get: async (key) => {
          if (key === 'org1--site1--apiKey') {
            return 'test-api-key';
          }
          return null;
        },
        put: async (key, value) => {
          console.log(`Mock KV put: ${key} = ${value}`);
          return true;
        },
      },
    };

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        snapshotId: 'snapshot1',
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await updateSchedule(request, mockEnvWithError);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.success, true);

    // Restore original fetch
    global.fetch = originalFetch;
  });
});

describe('Register API Tests', () => {
  it('should register org/site successfully', async () => {
    const { registerRequest } = await import('../src/index.js');

    const request = {
      json: async () => ({
        org: 'org2',
        site: 'site2',
        apiKey: 'test-api-key',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await registerRequest(request, mockEnv);
    assert.strictEqual(response.status, 200);
  });

  it('should return 200 for already registered org/site', async () => {
    const { registerRequest } = await import('../src/index.js');

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        apiKey: 'test-api-key',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await registerRequest(request, mockEnv);
    assert.strictEqual(response.status, 200);
  });

  it('should return 400 for missing org/site', async () => {
    const { registerRequest } = await import('../src/index.js');

    const request = {
      json: async () => ({
        org: 'org1',
        // missing site and apiKey
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await registerRequest(request, mockEnv);
    assert.strictEqual(response.status, 400);
  });

  it('should return 400 for missing authorization in register', async () => {
    const { registerRequest } = await import('../src/index.js');

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        // missing apiKey
      }),
      headers: {
        get: () => null,
      },
    };

    const response = await registerRequest(request, mockEnv);
    assert.strictEqual(response.status, 400); // Returns 400 for missing apiKey first
  });

  it('should return 400 for null request body in register', async () => {
    const { registerRequest } = await import('../src/index.js');

    const request = {
      json: async () => null,
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await registerRequest(request, mockEnv);
    assert.strictEqual(response.status, 400);
  });
});

describe('URL Format Route Tests', () => {
  it('should register successfully via POST /register/:org/:site', async () => {
    const { default: worker } = await import('../src/index.js');
    const originalFetch = global.fetch;
    global.fetch = mockFetchForUrlRouteTests();

    const { env, getStoredApiKey } = createRouteTestEnv();
    const request = createJsonRequest('http://localhost/register/org1/site1', {
      apiKey: 'route-api-key',
    });

    const response = await worker.fetch(request, env, {});
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.success, true);
    assert.deepStrictEqual(getStoredApiKey(), {
      key: 'org1--site1--apiKey',
      value: 'route-api-key',
    });

    global.fetch = originalFetch;
  });

  it('should update a snapshot schedule via POST /schedule/snapshot/:org/:site', async () => {
    const { default: worker } = await import('../src/index.js');
    const originalFetch = global.fetch;
    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    global.fetch = mockFetchForUrlRouteTests({ scheduledPublish: validFutureDate });

    const { env, getStoredSchedule } = createRouteTestEnv();
    const request = createJsonRequest('http://localhost/schedule/snapshot/org1/site1', {
      snapshotId: 'snapshot1',
      userId: 'user@example.com',
    });

    const response = await worker.fetch(request, env, {});
    const responseData = await response.json();
    const storedSchedule = getStoredSchedule();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.snapshotId, 'snapshot1');
    assert(storedSchedule, 'Schedule should be stored');
    assert.strictEqual(storedSchedule['org1--site1'].snapshot1.type, 'snapshot');
    assert.strictEqual(storedSchedule['org1--site1'].snapshot1.scheduledPublish, validFutureDate);

    global.fetch = originalFetch;
  });

  it('should schedule a page via POST /schedule/page/:org/:site', async () => {
    const { default: worker } = await import('../src/index.js');
    const originalFetch = global.fetch;
    global.fetch = mockFetchForUrlRouteTests();

    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const { env, getStoredSchedule } = createRouteTestEnv();
    const request = createJsonRequest('http://localhost/schedule/page/org1/site1', {
      path: '/my-page',
      scheduledPublish: validFutureDate,
      userId: 'user@example.com',
    });

    const response = await worker.fetch(request, env, {});
    const responseData = await response.json();
    const storedSchedule = getStoredSchedule();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.path, '/my-page');
    assert(storedSchedule, 'Schedule should be stored');
    assert.strictEqual(storedSchedule['org1--site1']['/my-page'].type, 'page');
    assert.strictEqual(storedSchedule['org1--site1']['/my-page'].userId, 'user@example.com');

    global.fetch = originalFetch;
  });

  it('should resolve userId from the token profile when omitted from the body (agentic MCP path)', async () => {
    const { default: worker } = await import('../src/index.js');
    const originalFetch = global.fetch;
    const routeFetch = mockFetchForUrlRouteTests();
    global.fetch = async (url, opts) => {
      if (url.includes('admin.hlx.page/profile/')) {
        return { ok: true, json: async () => ({ profile: { email: 'resolved@example.com' } }) };
      }
      return routeFetch(url, opts);
    };

    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const { env, getStoredSchedule } = createRouteTestEnv();
    // No userId in the body — it must be derived from the forwarded token.
    const request = createJsonRequest('http://localhost/schedule/page/org1/site1', {
      path: '/my-page',
      scheduledPublish: validFutureDate,
    });

    const response = await worker.fetch(request, env, {});
    const responseData = await response.json();
    const storedSchedule = getStoredSchedule();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.path, '/my-page');
    assert(storedSchedule, 'Schedule should be stored');
    assert.strictEqual(storedSchedule['org1--site1']['/my-page'].userId, 'resolved@example.com');

    global.fetch = originalFetch;
  });

  it('should still schedule (attribution is best-effort) when no body userId is provided and the token profile cannot be resolved', async () => {
    const { default: worker } = await import('../src/index.js');
    const originalFetch = global.fetch;
    // Base route mock has no /profile/ branch, so the profile lookup 404s and
    // resolveDaUserId returns null. The token already passed the publish-permission
    // check, so scheduling proceeds with a null userId (attribution is best-effort).
    global.fetch = mockFetchForUrlRouteTests();

    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const { env, getStoredSchedule } = createRouteTestEnv();
    const request = createJsonRequest('http://localhost/schedule/page/org1/site1', {
      path: '/my-page',
      scheduledPublish: validFutureDate,
    });

    const response = await worker.fetch(request, env, {});
    const responseData = await response.json();
    const storedSchedule = getStoredSchedule();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.path, '/my-page');
    assert(storedSchedule, 'Schedule should be stored');
    assert.strictEqual(storedSchedule['org1--site1']['/my-page'].userId, null);

    global.fetch = originalFetch;
  });

  it('should reject mismatched org/site between URL and body for register', async () => {
    const { default: worker } = await import('../src/index.js');
    const originalFetch = global.fetch;
    global.fetch = mockFetchForUrlRouteTests();

    const { env, getStoredApiKey } = createRouteTestEnv();
    const request = createJsonRequest('http://localhost/register/org1/site1', {
      org: 'other-org',
      site: 'other-site',
      apiKey: 'route-api-key',
    });

    const response = await worker.fetch(request, env, {});

    assert.strictEqual(response.status, 400);
    assert.strictEqual(response.headers.get('X-Error'), 'URL org/site must match body org/site');
    assert.strictEqual(getStoredApiKey(), null);

    global.fetch = originalFetch;
  });

  it('should reject mismatched org/site between URL and body for schedule snapshot', async () => {
    const { default: worker } = await import('../src/index.js');
    const originalFetch = global.fetch;
    global.fetch = mockFetchForUrlRouteTests();

    const { env, getStoredSchedule } = createRouteTestEnv();
    const request = createJsonRequest('http://localhost/schedule/snapshot/org1/site1', {
      org: 'other-org',
      site: 'other-site',
      snapshotId: 'snapshot1',
    });

    const response = await worker.fetch(request, env, {});

    assert.strictEqual(response.status, 400);
    assert.strictEqual(response.headers.get('X-Error'), 'URL org/site must match body org/site');
    assert.strictEqual(getStoredSchedule(), null);

    global.fetch = originalFetch;
  });

  it('should reject mismatched org/site between URL and body for schedule page', async () => {
    const { default: worker } = await import('../src/index.js');
    const originalFetch = global.fetch;
    global.fetch = mockFetchForUrlRouteTests();

    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const { env, getStoredSchedule } = createRouteTestEnv();
    const request = createJsonRequest('http://localhost/schedule/page/org1/site1', {
      org: 'other-org',
      site: 'other-site',
      path: '/my-page',
      scheduledPublish: validFutureDate,
      userId: 'user@example.com',
    });

    const response = await worker.fetch(request, env, {});

    assert.strictEqual(response.status, 400);
    assert.strictEqual(response.headers.get('X-Error'), 'URL org/site must match body org/site');
    assert.strictEqual(getStoredSchedule(), null);

    global.fetch = originalFetch;
  });

  it('should route DELETE /schedule/snapshot/:org/:site/:snapshotId+ to deleteSnapshotSchedule', async () => {
    const { default: worker } = await import('../src/index.js');
    const originalFetch = global.fetch;
    global.fetch = mockFetchForUrlRouteTests();

    const { env } = createRouteTestEnv();
    const request = new Request('http://localhost/schedule/snapshot/org1/site1/main/2025-06-15-12-00-00', {
      method: 'DELETE',
      headers: { Authorization: 'token test-token', Origin: 'https://org1.aem.live' },
    });

    const response = await worker.fetch(request, env, {});

    // The route should reach deleteSnapshotSchedule (not a generic 404).
    // It may return 404 (unregistered) or 401 depending on mock setup, but not 404 "not found!".
    assert.notStrictEqual(response.headers.get('X-Error'), '404, not found!');
    assert(response.headers.get('Access-Control-Allow-Methods'), 'CORS headers should be present in error response');

    global.fetch = originalFetch;
  });
});

describe('IsRegistered API Tests', () => {
  it('should return true for registered org/site', async () => {
    const { isRegistered } = await import('../src/index.js');

    const request = {
      params: { org: 'org1', site: 'site1' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await isRegistered(request, mockEnv);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.registered, true);
  });

  it('should return false for unregistered org/site', async () => {
    const { isRegistered } = await import('../src/index.js');

    const request = {
      params: { org: 'unregistered', site: 'site' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await isRegistered(request, mockEnv);
    const responseData = await response.json();

    assert.strictEqual(response.status, 404);
    assert.strictEqual(responseData.registered, false);
  });

  it('should return 400 for missing org/site params', async () => {
    const { isRegistered } = await import('../src/index.js');

    const request = {
      params: { org: 'org1' }, // missing site
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await isRegistered(request, mockEnv);
    const errorHeader = response.headers.get('X-Error');

    assert.strictEqual(response.status, 400);
    assert.strictEqual(errorHeader, 'Invalid org or site');
  });
});

describe('GetSchedule API Tests', () => {
  it('should return full schedule for org/site when no path query param', async () => {
    const { getSchedule } = await import('../src/index.js');

    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/snapshot') && url.endsWith('/main')) {
        return { ok: true };
      }
      return { ok: false };
    };

    const request = {
      params: { org: 'org1', site: 'site1' },
      query: {},
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await getSchedule(request, mockEnv);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert(responseData['org1--site1'], 'Should contain org--site key');

    global.fetch = originalFetch;
  });

  it('should return scheduled: true with details when path is scheduled', async () => {
    const { getSchedule } = await import('../src/index.js');

    const scheduledDate = '2025-06-15T12:00:00Z';
    const mockEnvWithPage = {
      ...mockEnv,
      R2_BUCKET: {
        ...mockEnv.R2_BUCKET,
        get: async (key) => {
          if (key === 'schedule.json') {
            return {
              json: async () => ({
                'org1--site1': {
                  '/blog/my-article': {
                    scheduledPublish: scheduledDate,
                    userId: 'author@example.com',
                  },
                },
              }),
            };
          }
          return null;
        },
      },
    };

    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.endsWith('/status/org1/site1/main/blog/my-article')) {
        return { ok: true, json: async () => ({ live: { status: 200, permissions: ['read'] } }) };
      }
      return { ok: false };
    };

    const request = {
      params: { org: 'org1', site: 'site1' },
      query: { path: '/blog/my-article' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await getSchedule(request, mockEnvWithPage);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.scheduled, true);
    assert.strictEqual(responseData.path, '/blog/my-article');
    assert.strictEqual(responseData.scheduledPublish, scheduledDate);
    assert.strictEqual(responseData.userId, 'author@example.com');

    global.fetch = originalFetch;
  });

  it('should return scheduled: false when path is not scheduled', async () => {
    const { getSchedule } = await import('../src/index.js');

    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.endsWith('/status/org1/site1/main/nonexistent-page')) {
        return { ok: true, json: async () => ({ live: { status: 200, permissions: ['read'] } }) };
      }
      return { ok: false };
    };

    const request = {
      params: { org: 'org1', site: 'site1' },
      query: { path: '/nonexistent-page' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await getSchedule(request, mockEnv);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.scheduled, false);
    assert.strictEqual(responseData.path, '/nonexistent-page');

    global.fetch = originalFetch;
  });

  it('should normalize path without leading slash', async () => {
    const { getSchedule } = await import('../src/index.js');

    const scheduledDate = '2025-06-15T12:00:00Z';
    const mockEnvWithPage = {
      ...mockEnv,
      R2_BUCKET: {
        ...mockEnv.R2_BUCKET,
        get: async (key) => {
          if (key === 'schedule.json') {
            return {
              json: async () => ({
                'org1--site1': {
                  '/my-page': {
                    scheduledPublish: scheduledDate,
                    userId: 'user@example.com',
                  },
                },
              }),
            };
          }
          return null;
        },
      },
    };

    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.endsWith('/status/org1/site1/main/my-page')) {
        return { ok: true, json: async () => ({ live: { status: 200, permissions: ['read'] } }) };
      }
      return { ok: false };
    };

    const request = {
      params: { org: 'org1', site: 'site1' },
      query: { path: 'my-page' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await getSchedule(request, mockEnvWithPage);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.scheduled, true);
    assert.strictEqual(responseData.path, '/my-page');

    global.fetch = originalFetch;
  });

  it('should return 401 when no authorization token', async () => {
    const { getSchedule } = await import('../src/index.js');

    const request = {
      params: { org: 'org1', site: 'site1' },
      query: {},
      headers: {
        get: () => null,
      },
    };

    const response = await getSchedule(request, mockEnv);
    assert.strictEqual(response.status, 401);
  });

  it('should return 400 for missing org or site', async () => {
    const { getSchedule } = await import('../src/index.js');

    const request = {
      params: { org: 'org1' },
      query: {},
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await getSchedule(request, mockEnv);
    assert.strictEqual(response.status, 400);
  });
});

describe('Schedule Time Validation Tests', () => {
  it('should return 400 for scheduled publish less than 5 minutes in the future', async () => {
    const { updateSchedule } = await import('../src/index.js');

    // Create a date that's only 3 minutes in the future
    const futureDate = new Date(Date.now() + 3 * 60 * 1000);

    // Mock fetch to return this near-future date
    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/config')) {
        return { ok: true };
      }
      if (url.includes('admin.hlx.page/snapshot')) {
        return {
          ok: true,
          json: async () => ({
            manifest: {
              metadata: {
                scheduledPublish: futureDate.toISOString(),
              },
            },
          }),
        };
      }
      return { ok: false };
    };

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        snapshotId: 'snapshot1',
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await updateSchedule(request, mockEnv);
    const errorHeader = response.headers.get('X-Error');

    assert.strictEqual(response.status, 400);
    assert.strictEqual(errorHeader, 'Scheduled publish must be at least 5 minutes in the future');

    // Restore original fetch
    global.fetch = originalFetch;
  });

  it('should return 400 for scheduled publish exactly in the past', async () => {
    const { updateSchedule } = await import('../src/index.js');

    // Create a date that's 1 minute in the past
    const pastDate = new Date(Date.now() - 1 * 60 * 1000);

    // Mock fetch to return this past date
    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/config')) {
        return { ok: true };
      }
      if (url.includes('admin.hlx.page/snapshot')) {
        return {
          ok: true,
          json: async () => ({
            manifest: {
              metadata: {
                scheduledPublish: pastDate.toISOString(),
              },
            },
          }),
        };
      }
      return { ok: false };
    };

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        snapshotId: 'snapshot1',
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await updateSchedule(request, mockEnv);
    const errorHeader = response.headers.get('X-Error');

    assert.strictEqual(response.status, 400);
    assert.strictEqual(errorHeader, 'Scheduled publish is in the past');

    // Restore original fetch
    global.fetch = originalFetch;
  });

  it('should succeed for scheduled publish exactly 5 minutes in the future', async () => {
    const { updateSchedule } = await import('../src/index.js');

    // Create a date slightly more than 5 minutes in the future to avoid edge case timing issues
    const validDate = new Date(Date.now() + (5 * 60 * 1000) + 1000); // 5 minutes + 1 second

    // Mock fetch to return this valid date
    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/config')) {
        return { ok: true };
      }
      if (url.includes('admin.hlx.page/snapshot')) {
        return {
          ok: true,
          json: async () => ({
            manifest: {
              metadata: {
                scheduledPublish: validDate.toISOString(),
              },
            },
          }),
        };
      }
      return { ok: false };
    };

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        snapshotId: 'snapshot1',
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await updateSchedule(request, mockEnv);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.success, true);

    // Restore original fetch
    global.fetch = originalFetch;
  });

  it('should succeed for scheduled publish well in the future', async () => {
    const { updateSchedule } = await import('../src/index.js');

    // Create a date that's 30 minutes in the future
    const validDate = new Date(Date.now() + 30 * 60 * 1000);

    // Mock fetch to return this valid date
    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/config')) {
        return { ok: true };
      }
      if (url.includes('admin.hlx.page/snapshot')) {
        return {
          ok: true,
          json: async () => ({
            manifest: {
              metadata: {
                scheduledPublish: validDate.toISOString(),
              },
            },
          }),
        };
      }
      return { ok: false };
    };

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        snapshotId: 'snapshot1',
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await updateSchedule(request, mockEnv);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.success, true);

    // Restore original fetch
    global.fetch = originalFetch;
  });

  it('should return 400 for scheduled publish exactly 4 minutes 59 seconds in the future', async () => {
    const { updateSchedule } = await import('../src/index.js');

    // Create a date that's just under 5 minutes in the future (4:59)
    const almostValidDate = new Date(Date.now() + (4 * 60 + 59) * 1000);

    // Mock fetch to return this almost-valid date
    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/config')) {
        return { ok: true };
      }
      if (url.includes('admin.hlx.page/snapshot')) {
        return {
          ok: true,
          json: async () => ({
            manifest: {
              metadata: {
                scheduledPublish: almostValidDate.toISOString(),
              },
            },
          }),
        };
      }
      return { ok: false };
    };

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        snapshotId: 'snapshot1',
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await updateSchedule(request, mockEnv);
    const errorHeader = response.headers.get('X-Error');

    assert.strictEqual(response.status, 400);
    assert.strictEqual(errorHeader, 'Scheduled publish must be at least 5 minutes in the future');

    // Restore original fetch
    global.fetch = originalFetch;
  });
});

// Helper: mock fetch that grants publish permission on status API
function mockFetchWithPublishPermission(extraHandler) {
  return async (url, opts) => {
    if (url.includes('admin.hlx.page/status/')) {
      return {
        ok: true,
        json: async () => ({
          live: { status: 200, permissions: ['read', 'write'] },
        }),
      };
    }
    if (extraHandler) {
      const result = extraHandler(url, opts);
      if (result) return result;
    }
    return { ok: true };
  };
}

describe('SchedulePage API Tests', () => {
  it('should schedule a page successfully', async () => {
    const { schedulePage } = await import('../src/index.js');

    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000);

    const originalFetch = global.fetch;
    global.fetch = mockFetchWithPublishPermission();

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        path: '/my-page',
        scheduledPublish: validFutureDate.toISOString(),
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await schedulePage(request, mockEnv);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.success, true);
    assert.strictEqual(responseData.path, '/my-page');

    global.fetch = originalFetch;
  });

  it('should return 401 when no Authorization header is provided', async () => {
    const { schedulePage } = await import('../src/index.js');

    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000);

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        path: '/my-page',
        scheduledPublish: validFutureDate.toISOString(),
        userId: 'user@example.com',
      }),
      headers: {
        get: () => null,
      },
    };

    const response = await schedulePage(request, mockEnv);
    assert.strictEqual(response.status, 401);
  });

  it('should return 403 when user lacks publish permission', async () => {
    const { schedulePage } = await import('../src/index.js');

    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000);

    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/status/')) {
        return {
          ok: true,
          json: async () => ({
            live: { status: 200, permissions: ['read'] },
          }),
        };
      }
      return { ok: true };
    };

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        path: '/my-page',
        scheduledPublish: validFutureDate.toISOString(),
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await schedulePage(request, mockEnv);
    const errorHeader = response.headers.get('X-Error');
    assert.strictEqual(response.status, 403);
    assert.strictEqual(errorHeader, 'Forbidden: you do not have publish permission for this page');

    global.fetch = originalFetch;
  });

  it('should return 403 when status API returns non-ok', async () => {
    const { schedulePage } = await import('../src/index.js');

    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000);

    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/status/')) {
        return { ok: false, status: 403, statusText: 'Forbidden' };
      }
      return { ok: true };
    };

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        path: '/my-page',
        scheduledPublish: validFutureDate.toISOString(),
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await schedulePage(request, mockEnv);
    assert.strictEqual(response.status, 403);

    global.fetch = originalFetch;
  });

  it('should return 400 for missing required fields', async () => {
    const { schedulePage } = await import('../src/index.js');

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        // missing path, scheduledPublish, userId
      }),
      headers: {
        get: () => null,
      },
    };

    const response = await schedulePage(request, mockEnv);
    assert.strictEqual(response.status, 400);
  });

  it('should return 404 for unregistered org/site', async () => {
    const { schedulePage } = await import('../src/index.js');

    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000);

    const request = {
      json: async () => ({
        org: 'unregistered',
        site: 'site',
        path: '/my-page',
        scheduledPublish: validFutureDate.toISOString(),
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await schedulePage(request, mockEnv);
    assert.strictEqual(response.status, 404);
  });

  it('should return 400 for scheduledPublish less than 5 minutes in future', async () => {
    const { schedulePage } = await import('../src/index.js');

    const nearFutureDate = new Date(Date.now() + 3 * 60 * 1000);

    const originalFetch = global.fetch;
    global.fetch = mockFetchWithPublishPermission();

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        path: '/my-page',
        scheduledPublish: nearFutureDate.toISOString(),
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await schedulePage(request, mockEnv);
    const errorHeader = response.headers.get('X-Error');
    assert.strictEqual(response.status, 400);
    assert.strictEqual(errorHeader, 'Scheduled publish must be at least 5 minutes in the future');

    global.fetch = originalFetch;
  });

  it('should return 400 for scheduledPublish in the past', async () => {
    const { schedulePage } = await import('../src/index.js');

    const pastDate = new Date(Date.now() - 60 * 1000);

    const originalFetch = global.fetch;
    global.fetch = mockFetchWithPublishPermission();

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        path: '/my-page',
        scheduledPublish: pastDate.toISOString(),
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await schedulePage(request, mockEnv);
    const errorHeader = response.headers.get('X-Error');
    assert.strictEqual(response.status, 400);
    assert.strictEqual(errorHeader, 'Scheduled publish is in the past');

    global.fetch = originalFetch;
  });

  it('should return 400 for invalid scheduledPublish date', async () => {
    const { schedulePage } = await import('../src/index.js');

    const originalFetch = global.fetch;
    global.fetch = mockFetchWithPublishPermission();

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        path: '/my-page',
        scheduledPublish: 'not-a-date',
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await schedulePage(request, mockEnv);
    assert.strictEqual(response.status, 400);

    global.fetch = originalFetch;
  });

  it('should store type: page entry in schedule.json', async () => {
    const { schedulePage } = await import('../src/index.js');

    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000);
    let storedSchedule = null;

    const originalFetch = global.fetch;
    global.fetch = mockFetchWithPublishPermission();

    const mockEnvWithCapture = {
      ...mockEnv,
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return { json: async () => ({}) };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
    };

    const request = {
      json: async () => ({
        org: 'org1',
        site: 'site1',
        path: '/my-page',
        scheduledPublish: validFutureDate.toISOString(),
        userId: 'user@example.com',
      }),
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    await schedulePage(request, mockEnvWithCapture);

    assert(storedSchedule, 'Schedule should be stored');
    const entry = storedSchedule['org1--site1']['/my-page'];
    assert(entry, 'Page entry should be in schedule');
    assert.strictEqual(entry.type, 'page');
    assert.strictEqual(entry.userId, 'user@example.com');
    assert.strictEqual(entry.scheduledPublish, validFutureDate.toISOString());

    global.fetch = originalFetch;
  });
});

describe('hasPublishPermission Tests', () => {
  it('should return true when live permissions include write', async () => {
    const { hasPublishPermission } = await import('../src/index.js');

    const originalFetch = global.fetch;
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        live: { status: 200, permissions: ['read', 'write'] },
      }),
    });

    const result = await hasPublishPermission('token test-token', 'org1', 'site1', '/my-page');
    assert.strictEqual(result, true);

    global.fetch = originalFetch;
  });

  it('should return false when live permissions do not include write', async () => {
    const { hasPublishPermission } = await import('../src/index.js');

    const originalFetch = global.fetch;
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        live: { status: 200, permissions: ['read'] },
      }),
    });

    const result = await hasPublishPermission('token test-token', 'org1', 'site1', '/my-page');
    assert.strictEqual(result, false);

    global.fetch = originalFetch;
  });

  it('should return false when status API returns non-ok', async () => {
    const { hasPublishPermission } = await import('../src/index.js');

    const originalFetch = global.fetch;
    global.fetch = async () => ({ ok: false, status: 404, statusText: 'Not Found' });

    const result = await hasPublishPermission('token test-token', 'org1', 'site1', '/missing-page');
    assert.strictEqual(result, false);

    global.fetch = originalFetch;
  });

  it('should return false when live section is missing', async () => {
    const { hasPublishPermission } = await import('../src/index.js');

    const originalFetch = global.fetch;
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        preview: { status: 200, permissions: ['read', 'write'] },
      }),
    });

    const result = await hasPublishPermission('token test-token', 'org1', 'site1', '/my-page');
    assert.strictEqual(result, false);

    global.fetch = originalFetch;
  });

  it('should return false when fetch throws an error', async () => {
    const { hasPublishPermission } = await import('../src/index.js');

    const originalFetch = global.fetch;
    global.fetch = async () => {
      throw new Error('Network error');
    };

    const result = await hasPublishPermission('token test-token', 'org1', 'site1', '/my-page');
    assert.strictEqual(result, false);

    global.fetch = originalFetch;
  });

  it('should pass the auth token to the status API', async () => {
    const { hasPublishPermission } = await import('../src/index.js');

    const originalFetch = global.fetch;
    let capturedHeaders = null;
    global.fetch = async (url, opts) => {
      capturedHeaders = opts.headers;
      return {
        ok: true,
        json: async () => ({
          live: { status: 200, permissions: ['read', 'write'] },
        }),
      };
    };

    await hasPublishPermission('token my-secret', 'org1', 'site1', '/my-page');
    assert.strictEqual(capturedHeaders.Authorization, 'token my-secret');

    global.fetch = originalFetch;
  });
});

describe('DeletePageSchedule API Tests', () => {
  it('should delete a scheduled page successfully', async () => {
    const { deletePageSchedule } = await import('../src/index.js');

    let storedSchedule = null;
    const originalFetch = global.fetch;
    global.fetch = mockFetchWithPublishPermission();

    const mockEnvWithCapture = {
      ...mockEnv,
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return {
              json: async () => ({
                'org1--site1': {
                  '/my-page': {
                    type: 'page',
                    scheduledPublish: '2025-06-15T12:00:00Z',
                    userId: 'user@example.com',
                  },
                  '/other-page': {
                    type: 'page',
                    scheduledPublish: '2025-06-16T12:00:00Z',
                    userId: 'user@example.com',
                  },
                },
              }),
            };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
    };

    const request = {
      params: { org: 'org1', site: 'site1', path: 'my-page' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await deletePageSchedule(request, mockEnvWithCapture);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.success, true);
    assert.strictEqual(responseData.path, '/my-page');

    assert(storedSchedule, 'Schedule should be stored');
    assert.strictEqual(storedSchedule['org1--site1']['/my-page'], undefined);
    assert(storedSchedule['org1--site1']['/other-page'], 'Other page should remain');

    global.fetch = originalFetch;
  });

  it('should handle paths with slashes (e.g. /blog/2025/my-article)', async () => {
    const { deletePageSchedule } = await import('../src/index.js');

    let storedSchedule = null;
    const originalFetch = global.fetch;
    global.fetch = mockFetchWithPublishPermission();

    const mockEnvWithCapture = {
      ...mockEnv,
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return {
              json: async () => ({
                'org1--site1': {
                  '/blog/2025/my-article': {
                    type: 'page',
                    scheduledPublish: '2025-06-15T12:00:00Z',
                    userId: 'user@example.com',
                  },
                },
              }),
            };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
    };

    const request = {
      params: { org: 'org1', site: 'site1', path: 'blog/2025/my-article' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await deletePageSchedule(request, mockEnvWithCapture);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.path, '/blog/2025/my-article');
    assert(storedSchedule, 'Schedule should be stored');
    assert.strictEqual(storedSchedule['org1--site1'], undefined);

    global.fetch = originalFetch;
  });

  it('should clean up empty org/site key after last entry is deleted', async () => {
    const { deletePageSchedule } = await import('../src/index.js');

    let storedSchedule = null;
    const originalFetch = global.fetch;
    global.fetch = mockFetchWithPublishPermission();

    const mockEnvWithCapture = {
      ...mockEnv,
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return {
              json: async () => ({
                'org1--site1': {
                  '/only-page': {
                    type: 'page',
                    scheduledPublish: '2025-06-15T12:00:00Z',
                    userId: 'user@example.com',
                  },
                },
              }),
            };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
    };

    const request = {
      params: { org: 'org1', site: 'site1', path: 'only-page' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await deletePageSchedule(request, mockEnvWithCapture);
    assert.strictEqual(response.status, 200);

    assert(storedSchedule, 'Schedule should be stored');
    assert.strictEqual(storedSchedule['org1--site1'], undefined);

    global.fetch = originalFetch;
  });

  it('should return 404 when path is not scheduled', async () => {
    const { deletePageSchedule } = await import('../src/index.js');

    const originalFetch = global.fetch;
    global.fetch = mockFetchWithPublishPermission();

    const request = {
      params: { org: 'org1', site: 'site1', path: 'nonexistent-page' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await deletePageSchedule(request, mockEnv);
    const errorHeader = response.headers.get('X-Error');
    assert.strictEqual(response.status, 404);
    assert.strictEqual(errorHeader, 'No schedule found for this path');

    global.fetch = originalFetch;
  });

  it('should delete the home page schedule when URL path param is empty (e.g. /schedule/page/:org/:site/)', async () => {
    const { deletePageSchedule } = await import('../src/index.js');

    let storedSchedule = null;
    const originalFetch = global.fetch;
    global.fetch = mockFetchWithPublishPermission();

    const mockEnvWithCapture = {
      ...mockEnv,
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return {
              json: async () => ({
                'org1--site1': {
                  '/': {
                    type: 'page',
                    scheduledPublish: '2025-06-15T12:00:00Z',
                    userId: 'user@example.com',
                  },
                  '/keep-me': {
                    type: 'page',
                    scheduledPublish: '2025-06-15T12:00:00Z',
                    userId: 'user@example.com',
                  },
                },
              }),
            };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
    };

    // itty-router resolves `/schedule/page/:org/:site/:path+` against
    // `/schedule/page/org1/site1/` with `path: ""` — handler must treat that as `/`.
    const request = {
      params: { org: 'org1', site: 'site1', path: '' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await deletePageSchedule(request, mockEnvWithCapture);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.path, '/');
    assert(storedSchedule, 'Schedule should be stored');
    assert.strictEqual(storedSchedule['org1--site1']['/'], undefined);
    assert(storedSchedule['org1--site1']['/keep-me'], 'Other entries should be preserved');

    global.fetch = originalFetch;
  });

  it('should return 401 when no Authorization header is provided', async () => {
    const { deletePageSchedule } = await import('../src/index.js');

    const request = {
      params: { org: 'org1', site: 'site1', path: 'my-page' },
      headers: {
        get: () => null,
      },
    };

    const response = await deletePageSchedule(request, mockEnv);
    assert.strictEqual(response.status, 401);
  });

  it('should return 403 when user lacks publish permission', async () => {
    const { deletePageSchedule } = await import('../src/index.js');

    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/status/')) {
        return {
          ok: true,
          json: async () => ({
            live: { status: 200, permissions: ['read'] },
          }),
        };
      }
      return { ok: true };
    };

    const request = {
      params: { org: 'org1', site: 'site1', path: 'my-page' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await deletePageSchedule(request, mockEnv);
    const errorHeader = response.headers.get('X-Error');
    assert.strictEqual(response.status, 403);
    assert.strictEqual(errorHeader, 'Forbidden: you do not have publish permission for this page');

    global.fetch = originalFetch;
  });

  it('should return 404 for unregistered org/site', async () => {
    const { deletePageSchedule } = await import('../src/index.js');

    const request = {
      params: { org: 'unregistered', site: 'site', path: 'my-page' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await deletePageSchedule(request, mockEnv);
    assert.strictEqual(response.status, 404);
  });
});

describe('DeleteSnapshotSchedule API Tests', () => {
  function mockFetchWithSnapshotAuth({ authorized = true } = {}) {
    return async (url) => {
      if (url.includes('admin.hlx.page/snapshot') && url.endsWith('/main')) {
        return { ok: authorized };
      }
      return { ok: true };
    };
  }

  it('should delete a scheduled snapshot successfully', async () => {
    const { deleteSnapshotSchedule } = await import('../src/index.js');

    let storedSchedule = null;
    const originalFetch = global.fetch;
    global.fetch = mockFetchWithSnapshotAuth();

    const mockEnvWithCapture = {
      ...mockEnv,
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return {
              json: async () => ({
                'org1--site1': {
                  'main/2025-06-15-12-00-00': {
                    type: 'snapshot',
                    scheduledPublish: '2025-06-15T12:00:00Z',
                    userId: 'user@example.com',
                  },
                  'main/2025-06-16-12-00-00': {
                    type: 'snapshot',
                    scheduledPublish: '2025-06-16T12:00:00Z',
                    userId: 'user@example.com',
                  },
                },
              }),
            };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
    };

    const request = {
      params: { org: 'org1', site: 'site1', snapshotId: 'main/2025-06-15-12-00-00' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await deleteSnapshotSchedule(request, mockEnvWithCapture);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.success, true);
    assert.strictEqual(responseData.snapshotId, 'main/2025-06-15-12-00-00');

    assert(storedSchedule, 'Schedule should be stored');
    assert.strictEqual(storedSchedule['org1--site1']['main/2025-06-15-12-00-00'], undefined);
    assert(storedSchedule['org1--site1']['main/2025-06-16-12-00-00'], 'Other snapshot should remain');

    global.fetch = originalFetch;
  });

  it('should clean up empty org/site key after last snapshot is deleted', async () => {
    const { deleteSnapshotSchedule } = await import('../src/index.js');

    let storedSchedule = null;
    const originalFetch = global.fetch;
    global.fetch = mockFetchWithSnapshotAuth();

    const mockEnvWithCapture = {
      ...mockEnv,
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return {
              json: async () => ({
                'org1--site1': {
                  'main/2025-06-15-12-00-00': {
                    type: 'snapshot',
                    scheduledPublish: '2025-06-15T12:00:00Z',
                    userId: 'user@example.com',
                  },
                },
              }),
            };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
    };

    const request = {
      params: { org: 'org1', site: 'site1', snapshotId: 'main/2025-06-15-12-00-00' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await deleteSnapshotSchedule(request, mockEnvWithCapture);
    assert.strictEqual(response.status, 200);

    assert(storedSchedule, 'Schedule should be stored');
    assert.strictEqual(storedSchedule['org1--site1'], undefined);

    global.fetch = originalFetch;
  });

  it('should return 404 when snapshot is not scheduled', async () => {
    const { deleteSnapshotSchedule } = await import('../src/index.js');

    const originalFetch = global.fetch;
    global.fetch = mockFetchWithSnapshotAuth();

    const request = {
      params: { org: 'org1', site: 'site1', snapshotId: 'main/nonexistent-snapshot' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await deleteSnapshotSchedule(request, mockEnv);
    const errorHeader = response.headers.get('X-Error');
    assert.strictEqual(response.status, 404);
    assert.strictEqual(errorHeader, 'No schedule found for this snapshot');

    global.fetch = originalFetch;
  });

  it('should return 400 when snapshot ID is missing from URL', async () => {
    const { deleteSnapshotSchedule } = await import('../src/index.js');

    const request = {
      params: { org: 'org1', site: 'site1' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await deleteSnapshotSchedule(request, mockEnv);
    assert.strictEqual(response.status, 400);
  });

  it('should return 401 when no Authorization header is provided', async () => {
    const { deleteSnapshotSchedule } = await import('../src/index.js');

    const request = {
      params: { org: 'org1', site: 'site1', snapshotId: 'main/2025-06-15-12-00-00' },
      headers: {
        get: () => null,
      },
    };

    const response = await deleteSnapshotSchedule(request, mockEnv);
    assert.strictEqual(response.status, 401);
  });

  it('should return 401 when user does not have snapshot list access', async () => {
    const { deleteSnapshotSchedule } = await import('../src/index.js');

    const originalFetch = global.fetch;
    global.fetch = mockFetchWithSnapshotAuth({ authorized: false });

    const request = {
      params: { org: 'org1', site: 'site1', snapshotId: 'main/2025-06-15-12-00-00' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await deleteSnapshotSchedule(request, mockEnv);
    assert.strictEqual(response.status, 401);

    global.fetch = originalFetch;
  });

  it('should return 404 for unregistered org/site', async () => {
    const { deleteSnapshotSchedule } = await import('../src/index.js');

    const request = {
      params: { org: 'unregistered', site: 'site', snapshotId: 'main/2025-06-15-12-00-00' },
      headers: {
        get: (name) => (name === 'Authorization' ? 'token test-token' : null),
      },
    };

    const response = await deleteSnapshotSchedule(request, mockEnv);
    assert.strictEqual(response.status, 404);
  });
});

describe('Authorization Tests', () => {
  it('should return true for valid admin authorization', async () => {
    const { isAuthorized } = await import('../src/index.js');

    const result = await isAuthorized('token test-token', 'org1', 'site1', true);
    assert.strictEqual(result, true);
  });

  it('should return true for valid non-admin authorization', async () => {
    const { isAuthorized } = await import('../src/index.js');

    const result = await isAuthorized('token test-token', 'org1', 'site1', false);
    assert.strictEqual(result, true);
  });

  it('should return false for invalid admin authorization', async () => {
    const { isAuthorized } = await import('../src/index.js');

    // Mock fetch to return error for admin API
    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/config')) {
        return { ok: false };
      }
      return { ok: true };
    };

    const result = await isAuthorized('token invalid-token', 'org1', 'site1', true);
    assert.strictEqual(result, false);

    // Restore original fetch
    global.fetch = originalFetch;
  });

  it('should return false for invalid snapshot list authorization', async () => {
    const { isAuthorized } = await import('../src/index.js');

    // Mock fetch to return error for snapshot API
    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/snapshot')) {
        return { ok: false };
      }
      return { ok: true };
    };

    const result = await isAuthorized('token invalid-token', 'org1', 'site1', false);
    assert.strictEqual(result, false);

    // Restore original fetch
    global.fetch = originalFetch;
  });
});

// Build a fake itty-router-style request: no Authorization header, with .params and .json()
function createSidekickRequest({ params, body }) {
  return {
    params,
    headers: {
      get: () => null,
    },
    json: async () => body,
  };
}

// Build a fake itty-router-style DELETE request: optional Authorization header,
// .params, and optional .query (no body for DELETE requests)
function createDeleteRequest({ params, query = {}, authToken = null }) {
  return {
    params,
    query,
    headers: {
      get: (name) => (name === 'Authorization' ? authToken : null),
    },
  };
}

describe('schedulePage Sidekick mode', () => {
  it('should schedule a page using log-readback intent verification when no Authorization header is present', async () => {
    const { schedulePage } = await import('../src/index.js');

    const validFutureDate = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const intentTimestamp = Date.now();

    const kvPutCalls = [];
    let storedSchedule = null;

    const env = {
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return null;
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
      SCHEDULER_KV: {
        get: async (key) => {
          if (key === 'org1--site1--apiKey') {
            return 'test-api-key';
          }
          if (key === 'nonce--sk-nonce') {
            return null;
          }
          return null;
        },
        put: async (key, value, options) => {
          kvPutCalls.push({ key, value, options });
          return true;
        },
      },
    };

    const auditPostCalls = [];

    const originalFetch = global.fetch;
    global.fetch = async (url, opts) => {
      if (url.includes('admin.hlx.page/log/') && (!opts || opts.method === 'GET' || !opts.method)) {
        return {
          ok: true,
          json: async () => ({
            entries: [{
              route: 'schedule-page-intent',
              nonce: 'sk-nonce',
              path: '/welcome',
              scheduledPublish: validFutureDate,
              user: 'amol@adobe.com',
              timestamp: intentTimestamp,
            }],
          }),
        };
      }
      if (url.includes('admin.hlx.page/log/') && opts && opts.method === 'POST') {
        auditPostCalls.push({ url, opts });
        return { ok: true, status: 201 };
      }
      return { ok: false, status: 404, statusText: 'Not Found' };
    };

    const request = createSidekickRequest({
      params: { org: 'org1', site: 'site1' },
      body: {
        path: '/welcome',
        scheduledPublish: validFutureDate,
        nonce: 'sk-nonce',
      },
    });

    const response = await schedulePage(request, env);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.success, true);

    // R2 write shape
    assert(storedSchedule, 'Schedule should be stored');
    const entry = storedSchedule['org1--site1']['/welcome'];
    assert(entry, 'Page entry should be in schedule');
    assert.deepStrictEqual(entry, {
      type: 'page',
      scheduledPublish: validFutureDate,
      userId: 'amol@adobe.com',
    });

    // Nonce reservation happened
    assert(kvPutCalls.some((call) => call.key === 'nonce--sk-nonce'), 'Nonce should be reserved in KV');

    // Action audit log POST
    const auditCall = auditPostCalls.find((call) => call.url.includes('/log/org1/site1/main'));
    assert(auditCall, 'Action audit log POST should be made');
    const auditBody = JSON.parse(auditCall.opts.body);
    const auditEntry = auditBody.entries[0];
    assert.strictEqual(auditEntry.route, 'scheduled-publish');
    assert.strictEqual(auditEntry.path, '/welcome');
    assert.strictEqual(auditEntry.triggeredBy, 'amol@adobe.com');

    global.fetch = originalFetch;
  });
});

describe('deletePageSchedule dual-mode', () => {
  it('should delete a scheduled page using log-readback intent verification (Sidekick mode)', async () => {
    const { deletePageSchedule } = await import('../src/index.js');

    const intentTimestamp = Date.now();
    const normalizedPath = '/welcome';

    let storedSchedule = null;
    const kvPutCalls = [];

    const env = {
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return {
              json: async () => ({
                'org1--site1': {
                  [normalizedPath]: {
                    type: 'page',
                    scheduledPublish: '2025-06-15T12:00:00Z',
                    userId: 'amol@adobe.com',
                  },
                  '/other-page': {
                    type: 'page',
                    scheduledPublish: '2025-06-16T12:00:00Z',
                    userId: 'amol@adobe.com',
                  },
                },
              }),
            };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
      SCHEDULER_KV: {
        get: async (key) => {
          if (key === 'org1--site1--apiKey') {
            return 'test-api-key';
          }
          if (key === 'nonce--sk-del-nonce') {
            return null;
          }
          return null;
        },
        put: async (key, value, options) => {
          kvPutCalls.push({ key, value, options });
          return true;
        },
      },
    };

    const auditPostCalls = [];

    const originalFetch = global.fetch;
    global.fetch = async (url, opts) => {
      if (url.includes('admin.hlx.page/log/') && (!opts || opts.method === 'GET' || !opts.method)) {
        return {
          ok: true,
          json: async () => ({
            entries: [{
              route: 'delete-page-schedule-intent',
              nonce: 'sk-del-nonce',
              path: normalizedPath,
              user: 'amol@adobe.com',
              timestamp: intentTimestamp,
            }],
          }),
        };
      }
      if (url.includes('admin.hlx.page/log/') && opts && opts.method === 'POST') {
        auditPostCalls.push({ url, opts });
        return { ok: true, status: 201 };
      }
      return { ok: false, status: 404, statusText: 'Not Found' };
    };

    const request = createDeleteRequest({
      params: { org: 'org1', site: 'site1', path: 'welcome' },
      query: { nonce: 'sk-del-nonce' },
    });

    const response = await deletePageSchedule(request, env);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.success, true);
    assert.strictEqual(responseData.path, normalizedPath);

    // R2 rewritten without the deleted path
    assert(storedSchedule, 'Schedule should be stored');
    assert.strictEqual(storedSchedule['org1--site1'][normalizedPath], undefined);
    assert(storedSchedule['org1--site1']['/other-page'], 'Other page should remain');

    // Nonce reservation happened
    assert(kvPutCalls.some((call) => call.key === 'nonce--sk-del-nonce'), 'Nonce should be reserved in KV');

    // Action audit log POST
    const auditCall = auditPostCalls.find((call) => call.url.includes('/log/org1/site1/main'));
    assert(auditCall, 'Action audit log POST should be made');
    const auditBody = JSON.parse(auditCall.opts.body);
    const auditEntry = auditBody.entries[0];
    assert.strictEqual(auditEntry.route, 'deleted-scheduled-publish');
    assert.strictEqual(auditEntry.path, normalizedPath);
    assert.strictEqual(auditEntry.triggeredBy, 'amol@adobe.com');

    global.fetch = originalFetch;
  });

  it('should resolve triggeredBy via profile lookup in DA mode', async () => {
    const { deletePageSchedule } = await import('../src/index.js');

    const normalizedPath = '/my-page';

    let storedSchedule = null;

    const env = {
      ...mockEnv,
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return {
              json: async () => ({
                'org1--site1': {
                  [normalizedPath]: {
                    type: 'page',
                    scheduledPublish: '2025-06-15T12:00:00Z',
                    userId: 'user@example.com',
                  },
                },
              }),
            };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
    };

    const auditPostCalls = [];

    const originalFetch = global.fetch;
    global.fetch = async (url, opts) => {
      if (url.includes('admin.hlx.page/status/')) {
        return {
          ok: true,
          json: async () => ({
            live: { permissions: ['write'] },
          }),
        };
      }
      if (url.includes('admin.hlx.page/profile/')) {
        return {
          ok: true,
          json: async () => ({ profile: { email: 'da-user@adobe.com' } }),
        };
      }
      if (url.includes('admin.hlx.page/log/') && opts && opts.method === 'POST') {
        auditPostCalls.push({ url, opts });
        return { ok: true, status: 201 };
      }
      return { ok: false, status: 404, statusText: 'Not Found' };
    };

    const request = createDeleteRequest({
      params: { org: 'org1', site: 'site1', path: 'my-page' },
      authToken: 'token da-token',
    });

    const response = await deletePageSchedule(request, env);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.success, true);
    assert.strictEqual(responseData.path, normalizedPath);

    assert(storedSchedule, 'Schedule should be stored');
    assert.strictEqual(storedSchedule['org1--site1'], undefined);

    const auditCall = auditPostCalls.find((call) => call.url.includes('/log/org1/site1/main'));
    assert(auditCall, 'Action audit log POST should be made');
    const auditBody = JSON.parse(auditCall.opts.body);
    const auditEntry = auditBody.entries[0];
    assert.strictEqual(auditEntry.route, 'deleted-scheduled-publish');
    assert.strictEqual(auditEntry.path, normalizedPath);
    assert.strictEqual(auditEntry.triggeredBy, 'da-user@adobe.com');

    global.fetch = originalFetch;
  });
});

describe('deleteSnapshotSchedule dual-mode', () => {
  it('should resolve triggeredBy via profile lookup and post a new action audit (DA mode)', async () => {
    const { deleteSnapshotSchedule } = await import('../src/index.js');

    const snapshotId = 'snap-x';

    let storedSchedule = null;

    const env = {
      ...mockEnv,
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return {
              json: async () => ({
                'org1--site1': {
                  [snapshotId]: {
                    type: 'snapshot',
                    scheduledPublish: '2025-06-15T12:00:00Z',
                    userId: 'user@example.com',
                  },
                },
              }),
            };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
    };

    const auditPostCalls = [];

    const originalFetch = global.fetch;
    global.fetch = async (url, opts) => {
      if (url.includes('admin.hlx.page/snapshot/') && url.endsWith('/main')) {
        return { ok: true };
      }
      if (url.includes('admin.hlx.page/profile/')) {
        return {
          ok: true,
          json: async () => ({ profile: { email: 'da-user@adobe.com' } }),
        };
      }
      if (url.includes('admin.hlx.page/log/') && opts && opts.method === 'POST') {
        auditPostCalls.push({ url, opts });
        return { ok: true, status: 201 };
      }
      return { ok: false, status: 404, statusText: 'Not Found' };
    };

    const request = createDeleteRequest({
      params: { org: 'org1', site: 'site1', snapshotId },
      authToken: 'token da-token',
    });

    const response = await deleteSnapshotSchedule(request, env);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.success, true);
    assert.strictEqual(responseData.snapshotId, snapshotId);

    // R2 entry removed
    assert(storedSchedule, 'Schedule should be stored');
    assert.strictEqual(storedSchedule['org1--site1'], undefined);

    // Action audit log POST
    const auditCall = auditPostCalls.find((call) => call.url.includes('/log/org1/site1/main'));
    assert(auditCall, 'Action audit log POST should be made');
    const auditBody = JSON.parse(auditCall.opts.body);
    const auditEntry = auditBody.entries[0];
    assert.strictEqual(auditEntry.route, 'deleted-scheduled-snapshot-publish');
    assert.strictEqual(auditEntry.snapshotId, snapshotId);
    assert.strictEqual(auditEntry.triggeredBy, 'da-user@adobe.com');

    global.fetch = originalFetch;
  });

  it('should delete a scheduled snapshot using log-readback intent verification (Sidekick mode)', async () => {
    const { deleteSnapshotSchedule } = await import('../src/index.js');

    const snapshotId = 'snap-x';
    const intentTimestamp = Date.now();

    let storedSchedule = null;
    const kvPutCalls = [];

    const env = {
      R2_BUCKET: {
        get: async (key) => {
          if (key === 'schedule.json') {
            return {
              json: async () => ({
                'org1--site1': {
                  [snapshotId]: {
                    type: 'snapshot',
                    scheduledPublish: '2025-06-15T12:00:00Z',
                    userId: 'amol@adobe.com',
                  },
                },
              }),
            };
          }
          return null;
        },
        put: async (key, value) => {
          if (key === 'schedule.json') {
            storedSchedule = JSON.parse(value);
          }
          return true;
        },
      },
      SCHEDULER_KV: {
        get: async (key) => {
          if (key === 'org1--site1--apiKey') {
            return 'test-api-key';
          }
          if (key === 'nonce--sk-snap-nonce') {
            return null;
          }
          return null;
        },
        put: async (key, value, options) => {
          kvPutCalls.push({ key, value, options });
          return true;
        },
      },
    };

    const auditPostCalls = [];

    const originalFetch = global.fetch;
    global.fetch = async (url, opts) => {
      if (url.includes('admin.hlx.page/log/') && (!opts || opts.method === 'GET' || !opts.method)) {
        return {
          ok: true,
          json: async () => ({
            entries: [{
              route: 'delete-snapshot-schedule-intent',
              nonce: 'sk-snap-nonce',
              snapshotId,
              user: 'sk-user@adobe.com',
              timestamp: intentTimestamp,
            }],
          }),
        };
      }
      if (url.includes('admin.hlx.page/log/') && opts && opts.method === 'POST') {
        auditPostCalls.push({ url, opts });
        return { ok: true, status: 201 };
      }
      return { ok: false, status: 404, statusText: 'Not Found' };
    };

    const request = createDeleteRequest({
      params: { org: 'org1', site: 'site1', snapshotId },
      query: { nonce: 'sk-snap-nonce' },
    });

    const response = await deleteSnapshotSchedule(request, env);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert.strictEqual(responseData.success, true);
    assert.strictEqual(responseData.snapshotId, snapshotId);

    // R2 entry removed
    assert(storedSchedule, 'Schedule should be stored');
    assert.strictEqual(storedSchedule['org1--site1'], undefined);

    // Nonce reservation happened
    assert(kvPutCalls.some((call) => call.key === 'nonce--sk-snap-nonce'), 'Nonce should be reserved in KV');

    // Action audit log POST
    const auditCall = auditPostCalls.find((call) => call.url.includes('/log/org1/site1/main'));
    assert(auditCall, 'Action audit log POST should be made');
    const auditBody = JSON.parse(auditCall.opts.body);
    const auditEntry = auditBody.entries[0];
    assert.strictEqual(auditEntry.route, 'deleted-scheduled-snapshot-publish');
    assert.strictEqual(auditEntry.snapshotId, snapshotId);
    assert.strictEqual(auditEntry.triggeredBy, 'sk-user@adobe.com');

    global.fetch = originalFetch;
  });
});

describe('getSchedule dual-mode', () => {
  function buildEnv() {
    const kvPutCalls = [];
    return {
      env: {
        R2_BUCKET: {
          get: async (key) => {
            if (key === 'schedule.json') {
              return {
                json: async () => ({
                  'org1--site1': {
                    '/blog/my-article': {
                      type: 'page',
                      scheduledPublish: '2025-06-15T12:00:00Z',
                      userId: 'amol@adobe.com',
                    },
                  },
                }),
              };
            }
            return null;
          },
          put: async () => true,
        },
        SCHEDULER_KV: {
          get: async (key) => (key === 'org1--site1--apiKey' ? 'test-api-key' : null),
          put: async (key, value, options) => {
            kvPutCalls.push({ key, value, options });
            return true;
          },
        },
      },
      kvPutCalls,
    };
  }

  function createGetRequest({ params, query = {}, authToken = null }) {
    return {
      params,
      query,
      headers: {
        get: (name) => (name === 'Authorization' ? authToken : null),
      },
    };
  }

  it('should return the schedule using log-readback intent verification (Sidekick mode)', async () => {
    const { getSchedule } = await import('../src/index.js');

    const intentTimestamp = Date.now();
    const { env } = buildEnv();

    const originalFetch = global.fetch;
    global.fetch = async (url, opts) => {
      if (url.includes('admin.hlx.page/log/') && (!opts || opts.method === 'GET' || !opts.method)) {
        return {
          ok: true,
          json: async () => ({
            entries: [{
              route: 'view-schedule-intent',
              nonce: 'view-nonce',
              user: 'amol@adobe.com',
              timestamp: intentTimestamp,
            }],
          }),
        };
      }
      return { ok: false, status: 404, statusText: 'Not Found' };
    };

    const request = createGetRequest({
      params: { org: 'org1', site: 'site1' },
      query: { nonce: 'view-nonce' },
    });

    const response = await getSchedule(request, env);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert(responseData['org1--site1'], 'Should contain org--site key');
    assert.strictEqual(
      responseData['org1--site1']['/blog/my-article'].scheduledPublish,
      '2025-06-15T12:00:00Z',
    );

    global.fetch = originalFetch;
  });

  it('should allow the same nonce to be reused within the window (Sidekick mode, not single-use)', async () => {
    const { getSchedule } = await import('../src/index.js');

    const intentTimestamp = Date.now();
    const { env, kvPutCalls } = buildEnv();

    const originalFetch = global.fetch;
    global.fetch = async (url, opts) => {
      if (url.includes('admin.hlx.page/log/') && (!opts || opts.method === 'GET' || !opts.method)) {
        return {
          ok: true,
          json: async () => ({
            entries: [{
              route: 'view-schedule-intent',
              nonce: 'view-nonce',
              user: 'amol@adobe.com',
              timestamp: intentTimestamp,
            }],
          }),
        };
      }
      return { ok: false, status: 404, statusText: 'Not Found' };
    };

    const request = createGetRequest({
      params: { org: 'org1', site: 'site1' },
      query: { nonce: 'view-nonce' },
    });

    const response1 = await getSchedule(request, env);
    assert.strictEqual(response1.status, 200);

    const response2 = await getSchedule(request, env);
    assert.strictEqual(response2.status, 200);

    // singleUse: false should never reserve the nonce in KV
    assert.strictEqual(
      kvPutCalls.some((call) => call.key === 'nonce--view-nonce'),
      false,
      'Nonce should not be reserved in KV for a read-only view intent',
    );

    global.fetch = originalFetch;
  });

  it('should return 401 with expired error when the view-schedule-intent is outside the 30-minute window', async () => {
    const { getSchedule } = await import('../src/index.js');

    const intentTimestamp = Date.now() - 31 * 60 * 1000;
    const { env } = buildEnv();

    const originalFetch = global.fetch;
    global.fetch = async (url, opts) => {
      if (url.includes('admin.hlx.page/log/') && (!opts || opts.method === 'GET' || !opts.method)) {
        return {
          ok: true,
          json: async () => ({
            entries: [{
              route: 'view-schedule-intent',
              nonce: 'view-nonce',
              user: 'amol@adobe.com',
              timestamp: intentTimestamp,
            }],
          }),
        };
      }
      return { ok: false, status: 404, statusText: 'Not Found' };
    };

    const request = createGetRequest({
      params: { org: 'org1', site: 'site1' },
      query: { nonce: 'view-nonce' },
    });

    const response = await getSchedule(request, env);

    assert.strictEqual(response.status, 401);
    assert.match(response.headers.get('X-Error'), /expired/);

    global.fetch = originalFetch;
  });

  it('should return the schedule for DA mode (Authorization header, no nonce)', async () => {
    const { getSchedule } = await import('../src/index.js');

    const { env } = buildEnv();

    const originalFetch = global.fetch;
    global.fetch = async (url) => {
      if (url.includes('admin.hlx.page/snapshot/') && url.endsWith('/main')) {
        return { ok: true };
      }
      return { ok: false, status: 404, statusText: 'Not Found' };
    };

    const request = createGetRequest({
      params: { org: 'org1', site: 'site1' },
      authToken: 'token da-token',
    });

    const response = await getSchedule(request, env);
    const responseData = await response.json();

    assert.strictEqual(response.status, 200);
    assert(responseData['org1--site1'], 'Should contain org--site key');
    assert.strictEqual(
      responseData['org1--site1']['/blog/my-article'].scheduledPublish,
      '2025-06-15T12:00:00Z',
    );

    global.fetch = originalFetch;
  });

  it('should return 401 with missing nonce error when no Authorization and no nonce', async () => {
    const { getSchedule } = await import('../src/index.js');

    const { env } = buildEnv();

    const request = createGetRequest({
      params: { org: 'org1', site: 'site1' },
    });

    const response = await getSchedule(request, env);

    assert.strictEqual(response.status, 401);
    assert.match(response.headers.get('X-Error'), /missing nonce/);
  });
});
