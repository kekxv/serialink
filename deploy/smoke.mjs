import assert from 'node:assert/strict'
import { once, on } from 'node:events'
import WebSocket from 'ws'

const origin = 'http://127.0.0.1:' + (process.env.PORT || 8080)
const relay = process.env.RELAY !== 'false'
const clients = []
const deadline = setTimeout(() => { throw Error('Smoke test timed out') }, 10000)
async function connect(id) {
  const socket = new WebSocket(origin.replace('http:', 'ws:') + '/link/' + id, { origin })
  clients.push(socket)
  const messages = on(socket, 'message')
  const next = async () => (await messages.next()).value[0].toString()
  const { room } = JSON.parse(await next())
  return { room, socket, next }
}
try {
  const html = await (await fetch(origin)).text()
  const script = html.match(/src="(\/assets\/[^"]+\.js)"/)[1]
  assert.equal((await fetch(origin + script)).status, 200)
  assert.equal((await fetch(origin + '/server.mjs')).status, 404)
  assert.deepEqual(await (await fetch(origin + '/capabilities')).json(), { relay })
  const host = await connect('new')
  const guest = await connect(host.room)
  assert.equal(await host.next(), '"join"')
  host.socket.send('Nsession')
  assert.equal(await guest.next(), 'Nsession')
  guest.socket.send('Shello')
  assert.equal(await host.next(), 'Shello')
  const closed = once(host.socket, 'close')
  host.socket.send('Dtest')
  if (relay) {
    assert.equal(await guest.next(), 'Dtest')
    guest.socket.send('Dreply')
    assert.equal(await host.next(), 'Dreply')
    host.socket.send('S'.repeat(60001))
  }
  assert.equal((await closed)[0], relay ? 1009 : 1008)
  console.log('Passed with relay=' + relay)
} finally {
  clearTimeout(deadline)
  for (const client of clients) client.terminate()
}
