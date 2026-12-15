// Vercel entry: runs Pip's API as one function. The built screens are served from dist/.
import express from 'express';
import { createApi } from '../server/api.mjs';
import { recoveryOptions } from '../server/mail.mjs';
import { warmPipVoice } from '../server/pip-voice.mjs';

if (!process.env.DATABASE_URL || !process.env.APP_ORIGIN)
  throw new Error('Set DATABASE_URL and APP_ORIGIN before starting Pip.');
const app = express();
// Vercel sits in front of the app, so read each visitor's real address for login limits.
app.set('trust proxy', 1);
// The hosted copy takes no new families.
app.post('/api/register', (_, res) =>
  res.status(403).json({ error: 'Sign-ups are closed.' }),
);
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
void warmPipVoice().catch((e) => console.warn('Pip voice warmup failed:', e.message));
export default app;
