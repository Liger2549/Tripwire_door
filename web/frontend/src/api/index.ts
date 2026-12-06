import { httpApi } from './http';
import { mockApi } from './mock';
import type { Api } from './types';

/** `npm run dev` uses the mock board; `npm run dev:real` and `npm run build` use the Rust backend. */
export const isMock = import.meta.env.MODE === 'development';
export const api: Api = isMock ? mockApi : httpApi;
export * from './types';
