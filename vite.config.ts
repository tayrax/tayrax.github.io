// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { resolve } from 'path';
import { readFileSync } from 'fs';

const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf-8')) as { version: string };

const now = new Date();
const pad = (n: number, len = 2): string => String(n).padStart(len, '0');
const buildStamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

export default defineConfig(({ mode }) => {
  const rawCdnUrl = process.env.TAYRAX_CDN ?? (mode === 'development' ? 'http://localhost:5173/' : '/');
  // Normalise: ensure the URL ends with a trailing slash
  const cdnUrl = rawCdnUrl.endsWith('/') ? rawCdnUrl : rawCdnUrl + '/';

  return {
    plugins: [svelte({ configFile: resolve(import.meta.dirname, 'svelte.config.js') })],
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __APP_BUILD__: JSON.stringify(mode === 'development' ? 'devel' : buildStamp),
      __APP_CDN__: JSON.stringify(cdnUrl),
    },
    publicDir: resolve(import.meta.dirname, 'static'),
    base: cdnUrl,
    build: {
      outDir: resolve(import.meta.dirname, 'dist'),
      rollupOptions: {
        input: {
          main: resolve(import.meta.dirname, 'index.html'),
        },
      },
    },
  };
});
