// Self-check: konversi tombol format lama -> ourin-baileys (InteractiveMessage/NativeFlowMessage).
// Jalankan: node test-buttons.mjs
import assert from 'assert'
import { proto } from 'baileys'
import { makeWASocket } from './lib/simple.js'
import pino from 'pino'
import { initAuthCreds } from 'baileys'

const sock = makeWASocket({
  auth: { creds: initAuthCreds(), keys: { get: async () => undefined, set: async () => undefined } },
  logger: pino({ level: 'silent' }),
  connectTimeoutMs: 1,
  retryRequestDelayMs: 1,
}, {})

// tangkap pesan yang akan dikirim (tanpa jaringan)
const sent = []
sock.sendMessage = async (jid, message) => { sent.push({ jid, message }); return { ok: true } }

// 1. sendButton (format lama: [teks, id])
await sock.sendButton('123@s.whatsapp.net', 'Halo', 'footer', null, [
  ['Menu', '.menu'],
  ['Ping', '.ping'],
])

let m = sent.at(-1).message
assert.ok(m.interactiveMessage, 'sendButton harus jadi interactiveMessage')
let btns = m.interactiveMessage.nativeFlowMessage.buttons
assert.strictEqual(btns.length, 2, '2 tombol')
assert.deepStrictEqual(btns[0].name, 'quick_reply')
assert.deepStrictEqual(JSON.parse(btns[0].buttonParamsJson), { display_text: 'Menu', id: '.menu' })
assert.deepStrictEqual(JSON.parse(btns[1].buttonParamsJson), { display_text: 'Ping', id: '.ping' })
assert.strictEqual(m.interactiveMessage.body.text, 'Halo', 'body text terisi')
assert.strictEqual(m.interactiveMessage.footer.text, 'footer', 'footer terisi')
// field lama tak boleh ikut terkirim
assert.strictEqual(m.templateButtons, undefined, 'templateButtons lama harus dibuang')
assert.strictEqual(m.buttons, undefined, 'buttons lama harus dibuang')

// 2. sendHydrated dengan url + quick reply
await sock.sendHydrated(
  '123@s.whatsapp.net', 'Judul', 'Foot',
  null, 'https://example.com', 'Buka', null, null,
  [['Menu', '.menu']], null, {}
)

m = sent.at(-1).message
btns = m.interactiveMessage.nativeFlowMessage.buttons
assert.strictEqual(btns.length, 2, 'url + quick reply = 2 tombol')
assert.strictEqual(btns[0].name, 'cta_url')
assert.deepStrictEqual(JSON.parse(btns[0].buttonParamsJson), { display_text: 'Buka', url: 'https://example.com' })
assert.strictEqual(btns[1].name, 'quick_reply')

// 3. tanpa tombol: jangan bikin interactiveMessage, jangan loloskan field lama
sent.length = 0
await sock.sendButton('123@s.whatsapp.net', 'Tanpa tombol', 'f', null, [], null, {})
m = sent.at(-1).message
assert.strictEqual(m.interactiveMessage, undefined, 'tanpa tombol -> pesan biasa')
assert.strictEqual(m.buttons, undefined, 'tak boleh ada field buttons')
assert.strictEqual(m.text, 'Tanpa tombol')
// bentuk pesan harus bisa diproses proto ourin
assert.ok(proto.Message.fromObject(m), 'pesan valid utk proto')

// 4. validate: interactiveMessage yang dihasilkan bisa di-encode proto
sent.length = 0
await sock.sendButton('123@s.whatsapp.net', 'Tes', 'f', null, [['A', '.a']], null, {})
const enc = proto.Message.encode(proto.Message.fromObject(sent.at(-1).message)).finish()
assert.ok(enc.length > 0, 'pesan berhasil di-encode protobuf')

console.log('OK semua assert lulus')
process.exit(0)
