import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = new URL('./',import.meta.url);
const full = process.argv.includes('--full');
const entry = full ? 'src/full-main.mjs' : 'src/main.mjs';
const name = full ? 'river-chase-3d.html' : 'canal-rescue-3d.html';
const load = (path,format) => readFile(new URL(path,here),format);
const [template,style,model,music,app] = await Promise.all([
  load(full ? 'full-index.html' : 'index.html','utf8'),
  load('style.css','utf8'),
  load(full ? 'assets/pursuit.glb' : 'assets/rescue.glb'),
  load('../assets/chase-mix.mp3'),
  build({
    entryPoints:[fileURLToPath(new URL(entry,here))],
    bundle:true, format:'iife', minify:true, target:'es2022',
    legalComments:'inline', write:false,
  }),
]);
const output = template
  .replace('  <link rel="stylesheet" href="style.css">',()=>'<style>'+style+'</style>')
  .replace('content="../assets/chase-mix.mp3"',()=> 'content="data:audio/mpeg;base64,'+music.toString('base64')+'"')
  .replace('  <script type="module" src="'+entry+'"></script>',()=>
    '<script id="models" type="application/octet-stream">'+model.toString('base64')+'</script>\n<script>'+
    app.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>');
const dist = new URL('../dist/',here);
await mkdir(dist,{recursive:true});
await writeFile(new URL(name,dist),output);
console.log('Built dist/'+name+' ('+Buffer.byteLength(output)+' bytes)');
