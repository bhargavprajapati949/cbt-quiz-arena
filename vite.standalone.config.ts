import vue from '@vitejs/plugin-vue'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import path from 'node:path'

/**
 * Strips legacy .woff and .ttf fallbacks from KaTeX CSS in the standalone export
 * so only modern .woff2 fonts are base64-inlined, significantly reducing file size.
 */
const katexWoff2Only = (): Plugin => ({
  name: 'katex-woff2-only',
  enforce: 'post',
  generateBundle: {
    order: 'post',
    handler(_options, bundle) {
      for (const [fileName, asset] of Object.entries(bundle)) {
        if (fileName.endsWith('.html') && asset.type === 'asset') {
          const html =
            typeof asset.source === 'string'
              ? asset.source
              : Buffer.from(asset.source).toString('utf8')
          asset.source = html.replace(
            /,url\(data:font\/(?:woff|ttf);base64,[^)]+\)\s*format\(["']?(?:woff|truetype)["']?\)/g,
            ''
          )
        }
      }
    },
  },
})

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [
    vue(),
    viteSingleFile({
      removeViteModuleLoader: true,
      outputFileName: 'result-template.html',
    }),
    katexWoff2Only(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    outDir: 'public',
    emptyOutDir: false,
    rollupOptions: {
      input: path.resolve(import.meta.dirname, './result-template.html'),
    },
  },
})
