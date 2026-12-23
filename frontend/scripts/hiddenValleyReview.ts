import { build, type Plugin } from 'vite';
import { copyFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

// Render supplies a stable, random path only to the selected frontend.
// Its absence keeps normal builds and previews free of the review.
// No link, token or review modules go into the editor or its route manifest.
export function hiddenValleyReview(token: string | undefined, maps: string | undefined): Plugin {
  return {
    name: 'hidden-valley-team-review',
    apply: 'build',
    async writeBundle(options) {
      if (!token) return;
      if (!/^[a-f0-9]{32}$/.test(token) || !options.dir) throw Error('Invalid review destination');
      const frontend = process.cwd();
      const root = path.resolve(frontend, 'review/hidden-valley');
      const data = path.join(root, 'data');
      const known = ['atlas.json','inlets.json','streets-r14.json','crossing.glb','r10-pantego.glb',
        ...Array.from({length:7},(_,i) => [`plan${i+1}.jpg`,`${i+1}-base.webp`,`${i+1}-plan.webp`]).flat()];
      const inputs = readdirSync(data).sort();
      if (inputs.join('|') !== known.sort().join('|') ||
        inputs.some(f => statSync(path.join(data,f)).size < 1024)) throw Error('Review pack differs from approved file list');
      const outDir = path.resolve(options.dir, 'review', 'hidden-valley-' + token);
      // An independent build keeps its assets out of the app graph and avoids
      // loading the editor or any application secrets into a guest session.
      const result = await build({
        configFile:false, root, base:'./', publicDir:false, envDir:false, envPrefix:[],
        logLevel:'error',
        // Static hosts can serve a directory index without a trailing slash.
        // Keep all relative resources inside this directory on either URL.
        plugins:[{
          name:'review-directory',
          transformIndexHtml: () => [{
            tag:'base', attrs:{href:'/review/hidden-valley-' + token + '/'}, injectTo:'head-prepend',
          }],
        }],
        resolve:{alias:{'@':path.resolve(frontend,'src')}},
        define:{'import.meta.env.VITE_GOOGLE_MAPS_API_KEY':JSON.stringify(maps || '')},
        esbuild:{jsx:'automatic'},
        build:{outDir,emptyOutDir:false,sourcemap:false,reportCompressedSize:false},
      });
      for (const f of known) copyFileSync(path.join(data,f),path.join(outDir,f));
      copyFileSync(path.resolve(frontend,'node_modules/@fontsource-variable/open-sans/LICENSE'),
        path.join(outDir,'assets','open-sans-license.txt'));
      const libs = path.resolve(frontend,'node_modules/three/examples/jsm/libs');
      for (const f of ['basis/basis_transcoder.js','basis/basis_transcoder.wasm',
        'draco/gltf/draco_decoder.wasm','draco/gltf/draco_wasm_wrapper.js']) {
        copyFileSync(path.join(libs,f),path.join(outDir,path.basename(f)));
      }
      const bytes = (Array.isArray(result) ? result : [result])
        .flatMap(chunk => 'output' in chunk ? chunk.output : [])
        .filter(item => item.fileName.startsWith('assets/'))
        .reduce((n,item) => n + statSync(path.join(outDir,item.fileName)).size,0);
      if (bytes > 1600*1024) throw Error('Review application exceeds its separate 1600 KiB budget');
    },
  };
}
