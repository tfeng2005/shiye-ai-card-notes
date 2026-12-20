import { createHash } from 'node:crypto';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vitest/config';

function listFiles(dir: string, prefix = ''): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(dir)) {
    const absolute = join(dir, entry);
    const relative = prefix ? `${prefix}/${entry}` : entry;
    if (statSync(absolute).isDirectory()) result.push(...listFiles(absolute, relative));
    else result.push(relative);
  }
  return result;
}

/**
 * 轻量 PWA 支持：构建结束后写入 manifest 与一个离线可用的 Service Worker。
 * 不使用 Workbox，避免它在本机 Node/ARM 环境构建时卡住。
 */
function localPwaPlugin(): Plugin {
  let outDir = '';
  let base = '/';
  return {
    name: 'shiye-local-pwa',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      base = config.base && config.base.startsWith('/') ? config.base : (config.base === './' ? '' : '/');
    },
    closeBundle() {
      const files = listFiles(outDir)
        .filter((file) => file !== 'sw.js' && !file.endsWith('.map'))
        .filter((file) => !file.startsWith('.vite/'))
        .sort();
      const signature = files
        .map((file) => {
          const stat = statSync(join(outDir, file));
          return `${file}:${stat.size}`;
        })
        .join('|');
      const version = createHash('sha256').update(signature).digest('hex').slice(0, 10);
      const urls = files.map((file) => `${base}${file}`);
      const indexUrl = `${base}index.html`;
      const cacheName = `shiye-static-${version}`;
      const source = `/* 由构建脚本生成，请勿手动修改。 */
const VERSION = ${JSON.stringify(version)};
const CACHE_NAME = ${JSON.stringify(cacheName)};
const INDEX_URL = ${JSON.stringify(indexUrl)};
const PRECACHE = ${JSON.stringify(urls, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('shiye-static-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          event.waitUntil(
            caches.open(CACHE_NAME).then((cache) => cache.put(INDEX_URL, copy))
          );
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(INDEX_URL, { ignoreVary: true });
          return cached || new Response('离线：请先联网打开一次应用。', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        })
    );
    return;
  }
  event.respondWith(
    caches.match(request, { ignoreVary: true }).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          event.waitUntil(
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
          );
        }
        return response;
      });
    })
  );
});
`;
      writeFileSync(join(outDir, 'sw.js'), source, 'utf8');
      // 保留一份可检查的构建信息，方便排查离线版本。
      writeFileSync(
        join(outDir, 'pwa-build.json'),
        JSON.stringify({ version, cacheName, files: files.length, generatedAt: new Date().toISOString() }, null, 2),
        'utf8',
      );
    },
  };
}

export default defineConfig({
  // 相对路径：打包进 Android WebView（file:///android_asset/）时资源才找得到
  base: './',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  plugins: [react(), tailwindcss(), localPwaPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
});
