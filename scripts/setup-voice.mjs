// Explicit, one-time asset setup. No downloads unless --download is supplied.
import { mkdir, readFile, writeFile, copyFile, rename, rm, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const id = 'Kokoro-82M-v1.0-ONNX';
const upstream = 'onnx-community/' + id;
const dest = path.join(root, 'server', 'models', id);
const revision = '1939ad2a8e416c0acfeecc08a694d14ef25f2231';
const files = [
  'config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/model_quantized.onnx',
];
const allowDownload = process.argv.includes('--download');
const caches = [
  path.join(root, 'node_modules', '@huggingface', 'transformers', '.cache', upstream),
  path.join(
    root,
    'node_modules',
    'kokoro-js',
    'node_modules',
    '@huggingface',
    'transformers',
    '.cache',
    upstream,
  ),
  path.join(root, '.cache', upstream),
  ...(process.env.PIP_VOICE_CACHE ? [path.resolve(process.env.PIP_VOICE_CACHE)] : []),
];
async function valid(file, name) {
  try {
    if (name.endsWith('.json')) {
      JSON.parse(await readFile(file, 'utf8'));
      return true;
    }
    const size = (await stat(file)).size;
    return size > 90_000_000 && size < 95_000_000;
  } catch {
    return false;
  }
}
for (const name of files) {
  const target = path.join(dest, name);
  if (await valid(target, name)) {
    console.log('Already local: ' + name);
    continue;
  }
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = target + '.tmp';
  let found = false;
  try {
    for (const cache of caches) {
      const from = path.join(cache, name);
      if (!(await valid(from, name))) continue;
      await copyFile(from, temporary);
      found = true;
      console.log('Copied existing local cache: ' + name);
      break;
    }
    if (!found) {
      if (!allowDownload)
        throw new Error(
          'No local copy of ' +
            name +
            '. To explicitly download missing model assets once, run npm run voice:setup -- --download',
        );
      console.log('Downloading once: ' + name);
      const response = await fetch(
        'https://huggingface.co/' + upstream + '/resolve/' + revision + '/' + name,
      );
      if (!response.ok) throw new Error('Download failed: ' + response.status);
      await writeFile(temporary, Buffer.from(await response.arrayBuffer()));
    }
    if (!(await valid(temporary, name))) throw new Error('Invalid model asset ' + name);
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}
console.log('Local voice assets are ready in server/models/' + id + '. Run npm run voice:check.');
