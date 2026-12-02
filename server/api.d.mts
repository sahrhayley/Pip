import type { Connect } from 'vite';
export function createApi(options?: {databaseUrl?: string; secure?: boolean; origin?: string}): Connect.NextHandleFunction;
