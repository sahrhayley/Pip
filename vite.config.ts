import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createApi } from './server/api.mjs';
import { recoveryOptions } from './server/mail.mjs';
import { warmPipVoice } from './server/pip-voice.mjs';
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const api = createApi({
    databaseUrl: env.DATABASE_URL,
    secure: false,
    childPictureKey: env.PIP_CHILD_PICTURE_KEY,
    ...recoveryOptions(env),
  });
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'pip-api',
        configureServer(server) {
          server.middlewares.use('/api', api);
          if (env.DATABASE_URL)
            void warmPipVoice().catch((e) => console.warn('Pip voice warmup failed:', e.message));
        },
        configurePreviewServer(server) {
          server.middlewares.use('/api', api);
          if (env.DATABASE_URL)
            void warmPipVoice().catch((e) => console.warn('Pip voice warmup failed:', e.message));
        },
      },
    ],
  };
});
