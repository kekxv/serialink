import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { extname } from 'node:path'
import { WebSocketServer, WebSocket } from 'ws'

const relay = process.env.RELAY === 'true'
const origin = process.env.PUBLIC_ORIGIN && new URL(process.env.PUBLIC_ORIGIN).origin
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
}
const assets = new Map()
for (const file of readdirSync('webroot', { recursive: true })) {
  const type = types[extname(file)]
  if (type) assets.set('/' + file, { type, body: readFileSync('webroot/' + file) })
}
assets.set('/', assets.get('/index.html'))

const server = createServer((req, res) => {
  const path = req.url.split('?')[0]
  if (path === '/capabilities') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    return res.end(JSON.stringify({ relay }))
  }
  const asset = assets.get(path)
  if (!asset) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': asset.type })
  res.end(asset.body)
})

const rooms = new Map()
const sockets = new WebSocketServer({ noServer: true, maxPayload: 60000 })
let quota = {}
function take(kind) {
  const day = Math.floor(Date.now() / 86400000)
  if (quota.day !== day) quota = { day, opens: 2000, frames: 300000 }
  return quota[kind]-- > 0
}

server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => socket.destroy())
  const reject = status => socket.end('HTTP/1.1 ' + status + '\r\nConnection: close\r\n\r\n')
  const match = /^\/link\/(new|[a-f0-9-]{36})$/.exec(req.url)
  if (!match || req.headers.origin !== (origin || 'http://' + req.headers.host))
    return reject('403 Forbidden')
  if (!take('opens')) return reject('429 Too Many Requests')
  const host = match[1] === 'new'
  const room = host ? randomUUID() : match[1]
  const pair = host ? {} : rooms.get(room)
  if (!host && (pair?.host?.readyState !== WebSocket.OPEN || pair.guest))
    return reject('409 Conflict')

  sockets.handleUpgrade(req, socket, head, ws => {
    if (host) {
      pair.host = ws
      rooms.set(room, pair)
      pair.timer = setTimeout(() => ws.close(1008, 'expired'), 3600000)
    } else {
      pair.guest = ws
    }
    const other = () => host ? pair.guest : pair.host
    let signals = 0
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      clearTimeout(pair.timer)
      rooms.delete(room)
      other()?.close(1000, 'ended')
    })
    ws.on('message', (data, binary) => {
      const payload = data[0] === 68 // D marks encrypted serial data
      if (binary || !take('frames') || (payload ? !relay : ++signals > 12))
        return ws.close(1008, 'limit')
      const peer = other()
      if (peer?.readyState !== WebSocket.OPEN) return
      if (peer.bufferedAmount > 1e6) return ws.close(1008, 'backpressure')
      peer.send(data, { binary: false })
    })
    ws.send(JSON.stringify({ room }))
    if (!host) pair.host.send('"join"')
  })
})

server.listen(8080, '0.0.0.0', () => console.log('Serialink listening on port 8080'))
