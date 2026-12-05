import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json';
import { readFileSync } from 'node:fs';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';

const audioFiles = new Set(['zh', 'zh-b', 'ko'].flatMap((lang) => Object.values(
  JSON.parse(readFileSync(new URL(`./public/data/${lang}-tts-manifest.json`, import.meta.url), 'utf8')) as Record<string, string>,
)));

export default defineConfig({
  base: '/ChinSpeak2/',
  css: { postcss: { plugins: [tailwindcss(), autoprefixer()] } },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_BUILD__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? `local-${new Date().toISOString().slice(0, 19)}`),
  },
  plugins: [
    react(),
    {
      name: 'chinspeak2-browser-entry',
      enforce: 'post',
      generateBundle(_, bundle) {
        const index = bundle['index.html'];
        if (!index || index.type !== 'asset') return;
        // 같은 앱 번들을 사용하지만 manifest를 연결하지 않아 Chrome 바로가기로 추가할 수 있다.
        const source = typeof index.source === 'string' ? index.source : Buffer.from(index.source).toString('utf8');
        // 앱 CSS는 렌더를 막지 않도록 비동기로 바꾼다. 스플래시는 index.html에 인라인돼 있어
        // 첫 페인트가 CSS 다운로드를 기다리지 않는다.
        const asyncCss = source.replace(
          /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/g,
          (_, href) => `<link rel="stylesheet" href="${href}" media="print" onload="this.media='all'"><noscript><link rel="stylesheet" href="${href}"></noscript>`,
        );
        index.source = asyncCss;
        const html = asyncCss
          .replace(/<link\b[^>]*rel=["']manifest["'][^>]*>/gi, '')
          .replace('<title>ChinSpeak2</title>', '<title>ChinSpeak2 · 브라우저</title>');
        this.emitFile({ type: 'asset', fileName: 'browser.html', source: html });
      },
    },
    VitePWA({
      // 등록·화면 재시작은 직접 관리한다. 다른 탭이 열려 있어도 다음 실행은 새 버전을 사용한다.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'],
      manifest: {
        id: '/ChinSpeak2/',
        name: 'ChinSpeak2',
        short_name: 'ChinSpeak2',
        lang: 'ko',
        start_url: '/ChinSpeak2/',
        scope: '/ChinSpeak2/',
        display: 'standalone',
        background_color: '#b45309',
        theme_color: '#b45309',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // 앱 셸과 콘텐츠 DB(content.sqlite)·sql.js WASM은 설치와 버전 업데이트에 포함한다.
        // 서비스 워커가 직접 서빙해야 오프라인 재실행에서 DB를 열 수 있다. (미사용 word-dict.sqlite는 제외)
        globPatterns: ['**/*.{js,css,html,svg,webmanifest,wasm,sqlite}'],
        globIgnores: ['**/word-dict.sqlite'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        skipWaiting: false,
        clientsClaim: true,
        runtimeCaching: [
          {
            // 교재 본문·사전·검색 인덱스는 설치 때 받지 않고, 처음 열 때 캐시한다.
            urlPattern: /\/data\/[^/]+\.json$/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'chinspeak2-data',
              expiration: { maxEntries: 100 },
            },
          },
          {
            // 재생한 mp3는 캐시 → 다음부터 오프라인 재생 (precache 제외, §10)
            urlPattern: /\/tts\/[0-9a-f]+\.mp3$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'chinspeak2-tts-audio',
              rangeRequests: true,
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: Math.max(1000, Math.ceil(audioFiles.size * 1.5)) },
            },
          },
        ],
      },
    }),
  ],
});
