/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'path';
import { selectViteEnvDir } from './src/config/viteEnvDir';
import { catalogueAssetGuard } from './scripts/catalogue-asset-guard.mjs';
import { packedCatalogue } from './scripts/packed-catalogue.mjs';
import { applyLocalRuntimeProfile, localRuntimeGuard } from './scripts/local-runtime-guard.mjs';
import { hiddenValleyReview } from './scripts/hiddenValleyReview';
import { publicEnvironment } from './scripts/public-env.mjs';

function gitCommonDir(projectRoot: string): string | null {
  const dotGit = path.join(projectRoot, '.git');
  try {
    if (fs.statSync(dotGit).isDirectory()) return dotGit;
  } catch {
    // A linked worktree has a .git pointer file rather than a directory.
  }

  try {
    const pointer = fs.readFileSync(dotGit, 'utf8').trim();
    if (!pointer.toLowerCase().startsWith('gitdir:')) return null;
    // Slice once so a Windows drive colon inside the absolute gitdir path is
    // preserved (String.split(':', 2) would truncate it to just "C").
    const rawAdminDir = pointer.slice(pointer.indexOf(':') + 1).trim();
    const adminDir = path.resolve(projectRoot, rawAdminDir);
    const commonFile = path.join(adminDir, 'commondir');
    if (!fs.existsSync(commonFile)) return adminDir;
    return path.resolve(adminDir, fs.readFileSync(commonFile, 'utf8').trim());
  } catch {
    return null;
  }
}

function hasEnvAssignments(filePath: string): boolean {
  try {
    return fs.readFileSync(filePath, 'utf8')
      .split(/\r?\n/)
      .some((line) => /^\s*[A-Za-z_][A-Za-z0-9_]*\s*=/.test(line));
  } catch {
    return false;
  }
}

function resolveEnvDir(): string {
  const explicitEnvDir = process.env.VITE_ENV_DIR
    ? path.resolve(process.env.VITE_ENV_DIR)
    : undefined;
  if (explicitEnvDir) return explicitEnvDir;
  const projectRoot = path.resolve(__dirname, '..');
  const projectEnv = path.join(projectRoot, '.env');
  // An interrupted recovery can leave an empty placeholder .env at the
  // worktree root. Existence alone must not shadow the repository's shared,
  // ignored key store and boot Vite without Maps/API credentials.
  const sharedGitDir = gitCommonDir(projectRoot);
  return selectViteEnvDir({
    explicitEnvDir,
    projectRoot,
    projectEnvExists: fs.existsSync(projectEnv),
    projectEnvHasAssignments: hasEnvAssignments(projectEnv),
    sharedGitDir,
    sharedEnvExists: Boolean(
      sharedGitDir && fs.existsSync(path.join(sharedGitDir, '.env')),
    ),
    fallbackEnvDir: __dirname,
  });
}

export default defineConfig(({ command, mode }) => {
  const localRuntime = command === 'serve' && mode !== 'test'
    ? applyLocalRuntimeProfile(path.resolve(__dirname, '..')) : null;
  const envDir = resolveEnvDir();
  const { values: publicEnv, ...publicEnvConfig } = publicEnvironment(mode, envDir);
  return {
  ...publicEnvConfig,
  // Discover model readers before the first upload so Vite never reloads an open import dialog.
  optimizeDeps: { include: ['three/examples/jsm/loaders/OBJLoader.js', 'three/examples/jsm/loaders/FBXLoader.js',
    'three/examples/jsm/loaders/3DMLoader.js', 'three/examples/jsm/exporters/GLTFExporter.js'] },
  // Dependencies may be junctioned across worktrees. Keep optimized browser
  // scripts in this checkout so another preview cannot invalidate live chunks.
  cacheDir: path.resolve(__dirname, '../artifacts/vite-cache'),
  // Isolated source worktrees can reuse the large, already hydrated asset
  // directory without duplicating it or changing production asset URLs.
  publicDir: process.env.CITYPROMPT_PUBLIC_DIR || 'public',
  // Worktrees share browser API keys through the repository's ignored Git
  // common directory. VITE_ENV_DIR and a worktree-root .env remain explicit
  // overrides for unusual local or CI setups.
  envDir,
  plugins: [react(), hiddenValleyReview(process.env.HIDDEN_VALLEY_REVIEW_ID, publicEnv.VITE_GOOGLE_MAPS_API_KEY), catalogueAssetGuard(), packedCatalogue(), localRuntimeGuard(publicEnv), {
    name: 'local-terrain-rehearsal-data',
    apply: 'serve',
    configureServer(server) {
      // Opt-in local evidence only; never bundled, deployed or a general file server.
      const directory = process.env.CITYPROMPT_TERRAIN_TRIAL_DIR;
      if (!directory) return;
      server.middlewares.use((req, res, next) => {
        const match = /^\/__terrain_trial\/(field|connection)\.json$/.exec(req.url ?? '');
        if (!match) { next(); return; }
        try {
          const bytes = fs.readFileSync(path.join(directory, `${match[1]}.json`));
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(bytes);
        } catch { res.statusCode = 404; res.end('Local terrain trial unavailable'); }
      });
    },
  }],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: localRuntime?.port || 5174,
    watch: {
      usePolling: true,
      interval: 1000,
      // Public assets are served verbatim and never need HMR. Polling the
      // hydrated catalogue (more than 25,000 files locally) every second makes
      // Windows/OneDrive development needlessly expensive and can hold file
      // handles during branch switches.
      ignored: ['**/public/**'],
    },
    proxy: {
      '/api': {
        // Use the explicit IPv4 loopback in local development. On Windows with
        // Docker + WSL, `localhost` can resolve to an orphaned IPv6 wslrelay
        // listener and leave otherwise healthy API requests hanging.
        target: process.env.API_PROXY_TARGET || 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    // Conservative standard minification keeps the expanded metadata/runtime
    // inside the existing JS budget; no unsafe transforms or feature removal.
    minify: 'terser',
    terserOptions: { compress: { passes: 3 } },
    // Keep the route graph available to the bundle budget check. Render does
    // not serve this file to application code, and the file is only a few KB.
    manifest: true,
    // Performance budget: warn if any chunk exceeds 500KB
    chunkSizeWarningLimit: 500,
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        // Assign packages by their own module id. Rollup's object form also
        // absorbs dependencies of each entry, which pulled React into the
        // react-three chunk and made every page download the 3D runtime.
        manualChunks(id) {
          const normalizedId = id.replace(/\\/g, '/');
          if (normalizedId.includes('/node_modules/@react-three/')) return 'react-three';
          if (
            normalizedId.includes('/node_modules/three/')
            || normalizedId.includes('/node_modules/three-stdlib/')
          ) return 'three';
          if (normalizedId.includes('/node_modules/mapbox-gl/')) return 'mapbox';
          // The shared catalogue decoder travels with the inflater it feeds.
          // Every packed catalogue already depends on that chunk, so no route
          // gains a dependency on another catalogue's chunk to reach it.
          if (normalizedId.endsWith('/scripts/z85-codec.mjs')) return 'three';
          return undefined;
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    include: ['src/**/*.{test,spec}.{ts,tsx,mjs}'],
    css: false,
  },
  };
});
