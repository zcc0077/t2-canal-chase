import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../',import.meta.url);
const [template, css, panorama, truck, wheels, cab, chaseMix, script] = await Promise.all([
  readFile(new URL('index.html',root),'utf-8'),
  readFile(new URL('style.css',root),'utf-8'),
  readFile(new URL('assets/valley.webp',root)),
  readFile(new URL('assets/truck-atlas.webp',root)),
  readFile(new URL('assets/truck-front-wheels.webp',root)),
  readFile(new URL('assets/driver-cab.webp',root)),
  readFile(new URL('assets/chase-mix.mp3',root)),
  build({
    entryPoints:[fileURLToPath(new URL('src/main.mjs',root))],
    bundle:true, write:false, format:'iife', minify:true, target:'es2021',
  }),
]);
const standalone = template
  .replace('content="assets/valley.webp"',()=> 'content="data:image/webp;base64,'+panorama.toString('base64')+'"')
  .replace('content="assets/truck-atlas.webp"',()=> 'content="data:image/webp;base64,'+truck.toString('base64')+'"')
  .replace('content="assets/truck-front-wheels.webp"',()=> 'content="data:image/webp;base64,'+wheels.toString('base64')+'"')
  .replace('content="assets/chase-mix.mp3"',()=> 'content="data:audio/mpeg;base64,'+chaseMix.toString('base64')+'"')
  .replace('src="assets/driver-cab.webp"',()=> 'src="data:image/webp;base64,'+cab.toString('base64')+'"')
  .replace('  <link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>')
  .replace('  <script type="module" src="src/main.mjs"></script>',()=>{
    const javascript = script.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
    return '<script>'+javascript+'</script>';
  });
const directory = new URL('dist/',root);
await mkdir(directory,{recursive:true});
await writeFile(new URL('river-chase.html',directory),standalone);
console.log('Built dist/river-chase.html ('+Buffer.byteLength(standalone)+' bytes)');
