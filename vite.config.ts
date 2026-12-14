// PROTOTYPE (throwaway, never merge): serves the drop-zone editor and saves its edits to disk.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const seedFile = resolve(__dirname, 'dz-seed.json')
const editsFile = resolve(__dirname, 'dz-edits.json')

export default defineConfig({
  build: { rollupOptions: { input: { main: resolve(__dirname, 'index.html'), editor: resolve(__dirname, 'dz-editor.html') } } },
  plugins: [{
    name: 'dz-editor-storage',
    configureServer (server) {
      server.middlewares.use('/__dz', (req, res) => {
        if (req.method === 'GET') {
          const file = existsSync(editsFile) ? editsFile : seedFile
          res.setHeader('content-type', 'application/json')
          res.end(existsSync(file) ? readFileSync(file) : '[]')
          return
        }
        if (req.method === 'POST') {
          let body = ''
          req.on('data', chunk => { body += String(chunk) })
          req.on('end', () => {
            try {
              const parsed: unknown = JSON.parse(body)
              if (!Array.isArray(parsed)) throw new Error('expected an array')
              writeFileSync(editsFile, JSON.stringify(parsed, null, 2) + '\n')
              res.end('saved')
            } catch (error) {
              res.statusCode = 400
              res.end(String(error))
            }
          })
          return
        }
        res.statusCode = 405
        res.end()
      })
    }
  }]
})
