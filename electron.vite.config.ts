import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'
import type { Plugin } from 'vite'

// Strict Content-Security-Policy for production builds only.
// (Dev mode needs inline scripts for React fast refresh.)
// The renderer never talks to the network itself: every AI request goes through the main process.
const productionCsp = (): Plugin => ({
  name: 'zero-production-csp',
  apply: 'build',
  transformIndexHtml(html) {
    const csp =
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
    return html.replace(
      '<head>',
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`
    )
  }
})

const shared = resolve(__dirname, 'src/shared')

// Vite 8 prints a plugin-timing report on stderr after every build, which looks like an error. Turn it off.
const quiet = { rolldownOptions: { checks: { pluginTimings: false } } }

export default defineConfig({
  main: {
    build: quiet,
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: { '@shared': shared } }
  },
  preload: {
    build: quiet,
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: { '@shared': shared } }
  },
  renderer: {
    build: quiet,
    resolve: { alias: { '@shared': shared } },
    plugins: [react(), productionCsp()],
    css: {
      postcss: {
        plugins: [tailwindcss({ config: resolve(__dirname, 'tailwind.config.js') }), autoprefixer()]
      }
    }
  }
})
