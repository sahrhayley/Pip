// Import the user's original ZIPs locally. No network requests, no new dependencies.
import {readFile,writeFile,mkdir,readdir,stat} from 'node:fs/promises';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {inflateRawSync} from 'node:zlib';
const root=fileURLToPath(new URL('../',import.meta.url));
const sourceDir=path.resolve(process.argv[2]||path.join(homedir(),'Downloads'));
const target=path.join(root,'local-fonts');
const fonts=[
  {
    "zip": "liquid.zip",
    "source": "Liquid.ttf",
    "file": "Liquid.ttf"
  },
  {
    "zip": "gouttes.zip",
    "source": "Gouttes.ttf",
    "file": "Gouttes.ttf"
  },
  {
    "zip": "bowly-bubble.zip",
    "source": "BowlyBubble.otf",
    "file": "BowlyBubble.otf"
  },
  {
    "zip": "amore-valentine.zip",
    "source": "Amore Valentine-SVG.ttf",
    "file": "Amore Valentine-SVG.ttf"
  },
  {
    "zip": "bubble-bobble.zip",
    "source": "Bubble Bobble.ttf",
    "file": "Bubble Bobble.ttf"
  },
  {
    "zip": "guby-bambam.zip",
    "source": "GubyBambam-3D-SVG.otf",
    "file": "GubyBambam-3D-SVG.otf"
  }
];
function extractExact(zip,wanted){
 // Read the central directory; do not extract arbitrary paths from archives.
 let end=-1;
 for(let i=zip.length-22;i>=Math.max(0,zip.length-65557);i--){if(zip.readUInt32LE(i)===0x06054b50){end=i;break;}}
 if(end<0)throw Error('Invalid ZIP');
 const count=zip.readUInt16LE(end+10);
 let at=zip.readUInt32LE(end+16);
 for(let i=0;i<count;i++){
  if(zip.readUInt32LE(at)!==0x02014b50)throw Error('Invalid ZIP entry');
  const method=zip.readUInt16LE(at+10),compressed=zip.readUInt32LE(at+20),size=zip.readUInt32LE(at+24),nameLen=zip.readUInt16LE(at+28),extra=zip.readUInt16LE(at+30),comment=zip.readUInt16LE(at+32),local=zip.readUInt32LE(at+42);
  const name=zip.toString('utf8',at+46,at+46+nameLen);
  if(name===wanted){
   if(size>40_000_000||zip.readUInt32LE(local)!==0x04034b50)throw Error('Invalid font entry');
   const start=local+30+zip.readUInt16LE(local+26)+zip.readUInt16LE(local+28);
   const bytes=zip.subarray(start,start+compressed);
   const result=method===0?bytes:method===8?inflateRawSync(bytes,{maxOutputLength:40_000_000}):null;
   if(!result||result.length!==size||!(result.readUInt32BE(0)===0x00010000||result.toString('ascii',0,4)==='OTTO'))throw Error('Invalid font data');
   return result;
  }
  at+=46+nameLen+extra+comment;
 }
 throw Error('Missing '+wanted+' in ZIP');
}
await mkdir(target,{recursive:true});
let missing=0;
let files=[];
try{files=await readdir(sourceDir);}catch{}
for(const font of fonts){
 try{
  const exact=files.find(f=>f.toLowerCase()===font.zip);
  const copy=files.find(f=>f.toLowerCase().startsWith(font.zip.slice(0,-4)+' (')&&f.toLowerCase().endsWith('.zip'));
  const archive=exact||copy;
  if(!archive){
   if(await stat(path.join(target,font.file)).then(s=>s.isFile()).catch(()=>false)){console.log('Already local: '+font.file);continue;}
   throw Error('ZIP not found');
  }
  const data=extractExact(await readFile(path.join(sourceDir,archive)),font.source);
  await writeFile(path.join(target,font.file),data);
  console.log('Imported: '+font.file);
 }catch(e){missing++;console.error(font.zip+': '+e.message);}
}
console.log('Local fonts folder: '+target);
if(missing){console.error('Missing '+missing+' font(s). Put the original ZIPs in '+sourceDir+' or specify their folder: npm run fonts:setup -- "C:/path/to/fonts"');process.exitCode=1;}
else console.log('All six fonts imported. Open Pip in development mode and select Font test.');
