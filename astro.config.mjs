import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import { resolveSiteOrigin } from './src/lib/origin-config.ts';

export default defineConfig({
  site: resolveSiteOrigin(),
  output: 'static',
  trailingSlash: 'always',
  vite: {
    plugins: [tailwindcss()],
  },
});
