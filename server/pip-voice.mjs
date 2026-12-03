// Kokoro runs on the Pip host, not on a child's tablet. Model is loaded lazily.
let modelPromise;
async function model(){
 if(!modelPromise){modelPromise=(async()=>{const {KokoroTTS}=await import('kokoro-js');return KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{dtype:'q8',device:'cpu'});})().catch(error=>{modelPromise=undefined;throw error;});}
 return modelPromise;
}
export function warmPipVoice(){return model();}
export async function generatePipVoice(text){
 const tts=await model();
 const audio=await tts.generate(text,{voice:'af_heart',speed:0.95});
 return Buffer.from(await audio.toBlob().arrayBuffer());
}
export const publicSpeech=new Set([
 'Tap three pictures in order.','Tap six pictures in order.',
 'Ask your parent for the setup code. Choose three pictures, then choose the same three pictures again. Tap start using Pip.',
 'Child login. Enter your login code, then choose your picture password and tap sign in. To create your password, tap set up my account.',
 'Create your family. Enter your name, family name, email and password.',
 'Parent login. Enter your email and password.'
]);
