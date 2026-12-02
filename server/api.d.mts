import type { Connect } from 'vite';
export function createApi(options?: {databaseUrl?: string; childPictureKey?: string; secure?: boolean; origin?: string; resetOrigin?: string; sendResetEmail?: (to:string,link:string)=>Promise<void>}): Connect.NextHandleFunction;
