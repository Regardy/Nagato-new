// Self-check: plugin menu.js menghasilkan interactiveMessage sesuai format ourin-baileys.
// Jalankan: node "test file/test-menu.mjs"
import assert from 'assert'
import { proto } from 'baileys'

// setup global minimal (config.js asli butuh banyak env)
global.db = { data: { users: {}, chats: {} } }
global.namebot = 'Nagato'
global.nameown = 'Gaw'
global.pmenus = '📌'
global.cmenut = '❏–––『'
global.cmenuh = '』–––'
global.cmenub = '┊✦ '
global.cmenuf = '┗━═┅═━–––๑\n'
global.menuStyle = 1

const who = '628111@s.whatsapp.net'
global.db.data.users[who] = { limit: 10, role: 'Newbie', exp: 0 }

// daftar plugin palsu (2 kategori)
global.plugins = {
  'a.js': { help: ['ping'], tags: ['main'], command: /^ping$/ },
  'b.js': { help: ['sticker'], tags: ['tools'], command: /^sticker$/ },
  'c.js': { help: ['menu'], tags: ['main'], command: /^menu$/ },
}

const { default: handler } = await import('../plugins/menu.js')

const sent = []
const conn = {
  user: { name: 'Nagato' },
  sendMessage: async (jid, msg) => { sent.push(msg); return { ok: true } },
  sendFile: async () => ({ ok: true }),
}

// THUMB fallback: media/nagato.jpg mungkin tak ada -> global.thumb
global.thumb = 'https://example.com/thumb.jpg'

await handler(
  { chat: who, sender: who, reply: () => {} },
  { conn, usedPrefix: '.', command: 'menu', text: '', isOwner: false }
)

const msg = sent[0]
assert.ok(msg, 'harus mengirim pesan')

// 1. struktur interactiveMessage (format resmi ourin)
assert.ok(msg.interactiveMessage, 'harus interactiveMessage')
const im = msg.interactiveMessage
assert.strictEqual(typeof im.header, 'string', 'header harus string (ourin yg konversi)')
assert.ok(typeof im.footer === 'string' && im.footer.length > 0, 'footer terisi')
assert.ok(Array.isArray(im.buttons) && im.buttons.length === 3, '3 tombol: select + all + channel')

// 2. field format lama tak boleh ada
assert.strictEqual(msg.nativeFlow, undefined, 'nativeFlow lama harus hilang')
assert.strictEqual(msg.optionText, undefined, 'optionText lama harus hilang')
assert.strictEqual(msg.offerText, undefined, 'offerText lama harus hilang')

// 3. tombol single_select valid
const sel = im.buttons[0]
assert.strictEqual(sel.name, 'single_select')
const selParams = JSON.parse(sel.buttonParamsJson)
assert.ok(selParams.sections, 'single_select punya sections')
assert.ok(selParams.sections[0].rows.length >= 2, 'rows berisi kategori')
for (const row of selParams.sections[0].rows) {
  assert.ok('header' in row, 'row.header ada (WA butuh field ini)')
  assert.ok(row.title, 'row.title ada')
  assert.ok(row.id, 'row.id ada')
  assert.ok(row.id.startsWith('.'), `row.id harus prefix command: ${row.id}`)
}

// 4. quick_reply + cta_url
assert.strictEqual(im.buttons[1].name, 'quick_reply')
assert.deepStrictEqual(JSON.parse(im.buttons[1].buttonParamsJson), { display_text: ' All Menu', id: '.menu all' })
assert.strictEqual(im.buttons[2].name, 'cta_url')
assert.ok(JSON.parse(im.buttons[2].buttonParamsJson).url.startsWith('https://'))

// 5. semua buttonParamsJson harus string (ourin: "if string pakai, else JSON.stringify")
for (const b of im.buttons) {
  assert.strictEqual(typeof b.buttonParamsJson, 'string', `${b.name}.buttonParamsJson harus string`)
}

// 6. bentuk yang dihasilkan ourin.handleInteractive bisa di-encode protobuf
const enc = proto.Message.encode(proto.Message.fromObject({
  interactiveMessage: proto.Message.InteractiveMessage.fromObject({
    body: proto.Message.InteractiveMessage.Body.fromObject({ text: '' }),
    footer: proto.Message.InteractiveMessage.Footer.fromObject({ text: im.footer }),
    header: proto.Message.InteractiveMessage.Header.fromObject({ title: '', hasMediaAttachment: false }),
    nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.fromObject({ buttons: im.buttons })
  })
})).finish()
assert.ok(enc.length > 0, 'pesan bisa di-encode protobuf')

// 7. menu detail (mis. "menu main") -> teks biasa, bukan tombol
sent.length = 0
await handler(
  { chat: who, sender: who, reply: () => {} },
  { conn, usedPrefix: '.', command: 'menu', text: 'main', isOwner: false }
)
assert.ok(sent[0], 'menu detail mengirim pesan')
assert.strictEqual(sent[0].interactiveMessage, undefined, 'menu detail = teks biasa')

console.log('OK semua assert lulus')
process.exit(0)
