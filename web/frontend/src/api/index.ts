import { mockApi } from './mock';
import { createNetpieApi, readConfig, unconfiguredApi } from './netpie';
import type { Api } from './types';

/**
 * `npm run dev`, or `?mock` in the address: the mock board (no hardware, no keys).
 * Otherwise: the real board through NETPIE, with the keys from /config.js.
 */
export const isMock = import.meta.env.MODE === 'development' || new URLSearchParams(location.search).has('mock');

function pick(): Api {
  if (isMock) return mockApi;
  const cfg = readConfig();
  return cfg ? createNetpieApi(cfg) : unconfiguredApi;
}

export const api: Api = pick();
export * from './types';
