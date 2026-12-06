// Speech synthesis uses only the model files bundled with the Pip host.
import { fileURLToPath } from 'node:url';
import { access } from 'node:fs/promises';
import path from 'node:path';
const modelRoot = fileURLToPath(new URL('./models/', import.meta.url));
const modelId = 'Kokoro-82M-v1.0-ONNX';
const required = [
  'config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/model_quantized.onnx',
];
let modelPromise;
async function model() {
  if (!modelPromise) {
    modelPromise = (async () => {
      for (const file of required) {
        try {
          await access(path.join(modelRoot, modelId, file));
        } catch {
          throw new Error(
            'Local Pip voice model missing ' +
              file +
              '. Run npm run voice:setup (see server/models/README.md).',
          );
        }
      }
      const { env, StyleTextToSpeech2Model, AutoTokenizer } = await import(
        '@huggingface/transformers'
      );
      const { KokoroTTS } = await import('kokoro-js');
      env.allowLocalModels = true;
      env.allowRemoteModels = false;
      env.localModelPath = modelRoot;
      const [network, tokenizer] = await Promise.all([
        StyleTextToSpeech2Model.from_pretrained(modelId, {
          dtype: 'q8',
          device: 'cpu',
          local_files_only: true,
        }),
        AutoTokenizer.from_pretrained(modelId, { local_files_only: true }),
      ]);
      return new KokoroTTS(network, tokenizer);
    })().catch((error) => {
      modelPromise = undefined;
      throw error;
    });
  }
  return modelPromise;
}
export function warmPipVoice() {
  return model();
}
export async function generatePipVoice(text) {
  const tts = await model();
  const audio = await tts.generate(text, { voice: 'af_heart', speed: 0.95 });
  return Buffer.from(await audio.toBlob().arrayBuffer());
}
export const publicSpeech = new Set([
  'Tap three pictures in order.',
  'Tap six pictures in order.',
  'Ask your parent for the setup code. Choose three pictures, then choose the same three pictures again. Tap start using Pip.',
  'Child login. Enter your login code, then choose your picture password and tap sign in. To create your password, tap set up my account.',
  'Create your family. Enter your name, family name, email and password.',
  'Parent login. Enter your email and password.',
]);
