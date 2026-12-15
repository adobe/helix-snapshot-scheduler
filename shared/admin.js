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
/* eslint-disable no-console */

const ADMIN_API_BASE = 'https://admin.hlx.page';
const AEM_API_BASE = 'https://api.aem.live';

const SOURCE_BUS_TTL_MS = 5 * 60 * 1000;
const sourceBusSites = new Map();

/**
 * Whether the site is on the source bus and so served by the Helix 6 API. admin.hlx.page
 * advertises this on its responses for the site; the ping route is the cheapest to ask.
 * A failed ping counts as "no" and is not remembered.
 */
export async function isSourceBus(org, site) {
  const key = `${org}/${site}`;
  const known = sourceBusSites.get(key);
  if (known && known.until > Date.now()) {
    return known.sourceBus;
  }
  try {
    const resp = await fetch(`${ADMIN_API_BASE}/ping/${org}/${site}`);
    if (resp.ok) {
      const sourceBus = resp.headers.get('x-api-upgrade-available') === 'true';
      sourceBusSites.set(key, { sourceBus, until: Date.now() + SOURCE_BUS_TTL_MS });
      return sourceBus;
    }
  } catch (err) {
    console.warn('isSourceBus failed:', org, site, err);
  }
  return false;
}

// route -> [path on admin.hlx.page, path on the Helix 6 API]
const ROUTES = {
  config: (org, site) => [`/config/${org}/sites/${site}.json`, `/${org}/sites/${site}/config.json`],
  snapshot: (org, site, rest) => [`/snapshot/${org}/${site}/main${rest}`, `/${org}/sites/${site}/snapshots${rest}`],
  status: (org, site, rest) => [`/status/${org}/${site}/main${rest}`, `/${org}/sites/${site}/status${rest}`],
  live: (org, site, rest) => [`/live/${org}/${site}/main${rest}`, `/${org}/sites/${site}/live${rest}`],
  log: (org, site, rest) => [`/log/${org}/${site}/main${rest}`, `/${org}/sites/${site}/log${rest}`],
  profile: (org, site) => [`/profile/${org}/${site}`, `/profile?org=${org}&site=${site}`],
};

/**
 * URL of an admin route on the host that serves the site: the Helix 6 API for a source bus
 * site, admin.hlx.page otherwise.
 * @param {string} org
 * @param {string} site
 * @param {string} route one of config, snapshot, status, live, log, profile
 * @param {string} [rest] what follows the route: a path, `/{snapshotId}` or `?query`
 */
export async function adminUrl(org, site, route, rest = '') {
  const [legacy, sourceBus] = ROUTES[route](org, site, rest);
  return await isSourceBus(org, site) ? `${AEM_API_BASE}${sourceBus}` : `${ADMIN_API_BASE}${legacy}`;
}

/**
 * Read the site's API key. Throws on KV errors so callers can tell an outage
 * apart from a site that is not registered (resolves to null).
 */
export async function readApiKey(env, org, site) {
  if (!env || !env.SCHEDULER_KV) {
    throw new Error('KV binding is missing in the environment.');
  }
  const apiKey = await env.SCHEDULER_KV.get(`${org}--${site}--apiKey`);
  return apiKey || null;
}

export async function getApiKey(env, org, site) {
  try {
    return await readApiKey(env, org, site);
  } catch (err) {
    console.error('Error getting API key from KV: ', org, site, err);
    return null;
  }
}

export async function postActionAuditLog({
  org, site, authToken, apiKey, entry,
}) {
  const headers = { 'Content-Type': 'application/json' };
  if (authToken) {
    headers.Authorization = authToken;
  } else if (apiKey) {
    headers['x-auth-token'] = apiKey;
  } else {
    console.warn('postActionAuditLog: no credential available, skipping');
    return;
  }
  try {
    const resp = await fetch(await adminUrl(org, site, 'log'), {
      method: 'POST',
      headers,
      body: JSON.stringify({ entries: [entry] }),
    });
    if (!resp.ok) {
      console.warn(`postActionAuditLog non-2xx: ${resp.status} ${resp.statusText || ''}`);
    }
  } catch (err) {
    console.warn('postActionAuditLog failed:', err);
  }
}

/**
 * Write the outcome of a scheduled publish to the site's admin audit log.
 * Never throws: audit logging must not affect publishing.
 */
export async function logScheduledPublish(env, {
  org, site, path, type = 'snapshot', scheduledPublish, userId,
}, { status, adminStatus = null, attempts = null }) {
  try {
    const apiKey = await getApiKey(env, org, site);
    await postActionAuditLog({
      org,
      site,
      apiKey,
      entry: {
        route: 'scheduled-publish',
        status,
        type,
        path,
        ...(type !== 'page' && { snapshotId: path }),
        scheduledPublish,
        adminStatus,
        attempts,
        userId: userId || null,
      },
    });
  } catch (err) {
    console.warn('logScheduledPublish failed:', err);
  }
}
