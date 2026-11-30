import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'

// The service worker caches hashed assets under a versioned cache name. The
// version has to change on every deploy, otherwise a returning browser keeps
// serving the previous bundle from Cache Storage and the UI looks frozen on an
// old version. Deriving it from the source tree means it changes automatically
// whenever anything the worker depends on changes.
function hashPath(target: string, hash: ReturnType<typeof createHash>) {
  const stats = statSync(target)
  if (stats.isFile()) {
    hash.update(readFileSync(target))
    return
  }
  for (const entry of readdirSync(target).sort()) {
    hash.update(entry)
    hashPath(join(target, entry), hash)
  }
}

function buildId() {
  const hash = createHash('sha256')
  for (const entry of ['src', 'public', 'index.html', 'package.json']) {
    try {
      hashPath(entry, hash)
    } catch {
      // Missing optional files simply do not contribute to the stamp.
    }
  }
  return hash.digest('hex').slice(0, 12)
}

const BUILD_ID = buildId()

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      // Stamp the build id into the service worker so each deploy starts from
      // an empty static cache instead of reusing the previous build's assets.
      name: 'iquote-sw-build-id',
      enforce: 'post',
      transformIndexHtml(html) {
        // The build id also goes into the document so the client can detect a
        // stale running build and reload without waiting for the worker.
        return html.replaceAll('__BUILD_ID__', BUILD_ID)
      },
      generateBundle() {
        const source = readFileSync('public/sw.js', 'utf8')
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: source.replaceAll('__BUILD_ID__', BUILD_ID),
        })
      },
    },
  ],
})
