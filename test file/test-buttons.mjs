// Self-check: konversi tombol format lama -> ourin-baileys (InteractiveMessage).
// Format resmi ourin: { interactiveMessage: { title, footer, buttons:[{name,buttonParamsJson}], header, image } }
// Jalankan: node "test file/test-buttons.mjs"
import assert from 'assert'
import { proto } from 'baileys'
import { makeWASocket } from '../lib/simple.js'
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
let btns = m.interactiveMessage.buttons
assert.strictEqual(btns.length, 2, '2 tombol')
assert.strictEqual(btns[0].name, 'quick_reply')
assert.deepStrictEqual(JSON.parse(btns[0].buttonParamsJson), { display_text: 'Menu', id: '.menu' })
assert.deepStrictEqual(JSON.parse(btns[1].buttonParamsJson), { display_text: 'Ping', id: '.ping' })
assert.strictEqual(m.interactiveMessage.title, 'Halo', 'title terisi')
assert.strictEqual(m.interactiveMessage.footer, 'footer', 'footer terisi')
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
btns = m.interactiveMessage.buttons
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
assert.ok(proto.Message.fromObject(m), 'pesan valid utk proto')

// 4. media (image) ikut di dalam interactiveMessage
// PNG 1x1 valid supaya fileTypeFromBuffer berhasil -> mime 'image/png'
const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)
sent.length = 0
await sock.sendButton('123@s.whatsapp.net', 'Cap', 'f', PNG_1x1, [['A', '.a']], null, {})
m = sent.at(-1).message
assert.ok(m.interactiveMessage, 'ada tombol -> interactiveMessage')
assert.ok(m.interactiveMessage.image, 'image harus ada di dalam interactiveMessage')

// 5. validate: bentuk yang dihasilkan ourin bisa di-encode protobuf
// ourin handleInteractive() mengubah header string -> { title, hasMediaAttachment }
const enc = proto.Message.encode(proto.Message.fromObject({
  interactiveMessage: proto.Message.InteractiveMessage.fromObject({
    body: proto.Message.InteractiveMessage.Body.fromObject({ text: 'x' }),
    footer: proto.Message.InteractiveMessage.Footer.fromObject({ text: 'y' }),
    header: proto.Message.InteractiveMessage.Header.fromObject({ title: '', hasMediaAttachment: false }),
    nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.fromObject({ buttons: btns })
  })
})).finish()
assert.ok(enc.length > 0, 'pesan berhasil di-encode protobuf')

// 6. bentuk output helper = format yang handleInteractive() ourin baca
assert.ok('title' in m.interactiveMessage, 'harus ada title')
assert.ok('buttons' in m.interactiveMessage, 'harus ada buttons')
assert.strictEqual(typeof m.interactiveMessage.header, 'string', 'header string (ourin yg konversi)')

console.log('OK semua assert lulus')
process.exit(0)
