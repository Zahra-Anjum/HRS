import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

/**
 * Content-Security-Policy for the production build (added as a <meta> tag,
 * so it travels with the files wherever they are hosted). It blocks scripts
 * that aren't the app's own — the main defence if someone manages to inject
 * markup — and stops the page talking to any server except the HRS API.
 * Not added in `npm run dev`, whose hot-reload needs inline scripts.
 */
function contentSecurityPolicy(mode) {
  const env = loadEnv(mode, process.cwd(), '')
  let apiOrigin = ''
  try {
    const api = env.VITE_API_BASE_URL || 'http://localhost:5000/api'
    if (/^https?:\/\//.test(api)) apiOrigin = new URL(api).origin
  } catch {
    apiOrigin = ''
  }
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "frame-src 'self' blob:",
    "object-src 'self' blob:",
    // blob:/data: let the phone app's download bridge read files the page made
    `connect-src 'self' blob: data:${apiOrigin ? ` ${apiOrigin}` : ''}`,
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
  return {
    name: 'hrs-content-security-policy',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />\n    <meta name="referrer" content="strict-origin-when-cross-origin" />`,
      )
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), contentSecurityPolicy(mode)],
  server: {
    // Used by `npm run dev:mobile` (the React Native app in ../mobile).
    // The phone opens this dev server at the computer's network address, so
    // the API is reached through the same address and forwarded to the
    // backend here — on a phone, "localhost:5000" would mean the phone itself.
    // `npm run dev` is unaffected: it still calls the backend URL in .env.
    proxy: {
      '/api': { target: 'http://localhost:5000', xfwd: true },
    },
  },
}))
