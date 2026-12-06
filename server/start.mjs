import express from 'express';
import { createApi } from './api.mjs';
import { recoveryOptions } from './mail.mjs';
import { warmPipVoice } from './pip-voice.mjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const app = express();
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
if (!process.env.DATABASE_URL || !process.env.APP_ORIGIN)
  throw new Error('Set DATABASE_URL and APP_ORIGIN before starting Pip.');
app.use(
  '/api',
  createApi({
    databaseUrl: process.env.DATABASE_URL,
    secure: process.env.COOKIE_SECURE !== 'false',
    origin: process.env.APP_ORIGIN,
    childPictureKey: process.env.PIP_CHILD_PICTURE_KEY,
    ...recoveryOptions(process.env),
  }),
);
app.use(express.static(dist));
app.get(/.*/, (_, res) => res.sendFile(path.join(dist, 'index.html')));
app.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
  console.log('Pip listening');
  void warmPipVoice().catch((e) => console.warn('Pip voice warmup failed:', e.message));
});
