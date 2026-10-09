import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DB_FILE = path.resolve(__dirname, 'server-db.json')

function localSyncPlugin() {
  return {
    name: 'local-sync-plugin',
    configureServer(server) {
      server.middlewares.use('/api/sync', (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

        if (req.method === 'OPTIONS') {
          res.statusCode = 204
          return res.end()
        }

        if (req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          if (fs.existsSync(DB_FILE)) {
            try {
              const data = fs.readFileSync(DB_FILE, 'utf-8')
              return res.end(data)
            } catch (err) {
              return res.end(JSON.stringify({ empty: true }))
            }
          }
          return res.end(JSON.stringify({ empty: true }))
        }

        if (req.method === 'POST') {
          let body = ''
          req.on('data', (chunk) => { body += chunk })
          req.on('end', () => {
            try {
              if (body) {
                JSON.parse(body)
                fs.writeFileSync(DB_FILE, body, 'utf-8')
              }
              res.setHeader('Content-Type', 'application/json; charset=utf-8')
              res.end(JSON.stringify({ success: true, timestamp: Date.now() }))
            } catch (err) {
              res.statusCode = 400
              res.end(JSON.stringify({ error: err.message }))
            }
          })
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), localSyncPlugin()],
  server: {
    host: true,
    allowedHosts: true,
  },
})
