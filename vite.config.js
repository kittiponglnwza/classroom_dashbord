import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

const createGeminiDevPlugin = (env) => ({
  name: 'classroom-hub-gemini-dev-api',
  configureServer(server) {
    let handlerPromise = null
    server.middlewares.use('/api/gemini', async (req, res, next) => {
      if (req.url && req.url !== '/' && !req.url.startsWith('?')) {
        return next()
      }
      try {
        if (!handlerPromise) {
          handlerPromise = import('./api/gemini.js').then((mod) =>
            mod.createGeminiHandler({ env: { ...process.env, ...env } })
          )
        }
        const handler = await handlerPromise
        const vercelLikeRes = {
          setHeader: (name, value) => res.setHeader(name, value),
          status(code) {
            res.statusCode = code
            return vercelLikeRes
          },
          json(payload) {
            if (!res.headersSent) {
              res.setHeader('Content-Type', 'application/json; charset=utf-8')
            }
            res.end(JSON.stringify(payload))
            return vercelLikeRes
          },
          send(payload) {
            res.end(payload)
            return vercelLikeRes
          },
        }
        await handler(req, vercelLikeRes)
      } catch (err) {
        next(err)
      }
    })
  },
})

const resolveGitCommit = () => {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
  } catch {
    return ''
  }
}

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const APP_VERSION = pkg.version || '1.2.2'
const APP_COMMIT = resolveGitCommit()
const APP_BUILD_TIME = new Date().toISOString()

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'three-cinematic',
              test: /node_modules[\\/](three|@react-three|gsap)/,
              entriesAware: true,
              minSize: 20 * 1024,
              priority: 15,
            },
            {
              name: 'vendor',
              test: /node_modules[\\/]/,
              entriesAware: true,
              minSize: 20 * 1024,
              priority: 10,
            },
            {
              name: 'shared',
              entriesAware: true,
              minShareCount: 2,
              minSize: 20 * 1024,
              priority: 5,
            },
          ],
        },
      },
    },
  },
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(APP_VERSION),
    'import.meta.env.VITE_APP_COMMIT': JSON.stringify(APP_COMMIT),
    'import.meta.env.VITE_APP_BUILD_TIME': JSON.stringify(APP_BUILD_TIME),
  },
  plugins: [
    react(),
    createGeminiDevPlugin(env),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: [
        'Logo.svg',
        'apple-touch-icon.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
      ],
      manifest: {
        name: 'Classroom Hub | Student Workspace',
        short_name: 'Classroom Hub',
        description:
          'Manage Google Classroom coursework, class timetables, exam seating, GPA progress, and deadline alerts in one workspace.',
        theme_color: '#11141C',
        background_color: '#11141C',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/Logo.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/_vercel\//],
        runtimeCaching: [
          {
            urlPattern: /\/models\/.*\.glb$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'hero-3d-models',
              expiration: {
                maxEntries: 4,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  server: {
    proxy: {
      '/api/exam-room': {
        target: 'http://www.scibase.kmutnb.ac.th',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/exam-room/, '/examroom/datatrain.php')
      }
    }
  }
  }
})
