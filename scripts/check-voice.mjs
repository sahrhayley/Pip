import { generatePipVoice } from '../server/pip-voice.mjs';
const audio = await generatePipVoice('Pip is ready.');
if (
  audio.length < 44 ||
  audio.toString('ascii', 0, 4) !== 'RIFF' ||
  audio.toString('ascii', 8, 12) !== 'WAVE'
)
  throw new Error('Voice did not generate a valid WAV file.');
console.log('Local voice generated a WAV successfully: ' + audio.length + ' bytes.');
