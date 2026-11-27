// Self-check: shim findUserId di lib/simple.js (ourin-baileys hapus method ini).
// Jalankan: node "test file/test-finduserid.mjs"
import assert from 'assert'
import * as Baileys from 'baileys'
import { makeWASocket } from '../lib/simple.js'

// 1. ourin-baileys memang tak punya findUserId -> shim wajib ada
const B = Baileys.default?.default ? Baileys.default.default : (Baileys.default || Baileys)
assert.strictEqual('findUserId' in B, false, 'ourin-baileys tak boleh punya findUserId (shim jadi sia-sia)')

// 2. socket dari simple.js harus punya findUserId
// auth state minimal supaya makeWASocket ourin bisa dibuat tanpa koneksi nyata
const { initAuthCreds } = Baileys
import pino from 'pino'
const sock = makeWASocket(
  { auth: { creds: initAuthCreds(), keys: { get: async () => undefined, set: async () => undefined } }, logger: pino({ level: 'silent' }), connectTimeoutMs: 1, retryRequestDelayMs: 1 },
  {}
)
assert.strictEqual(typeof sock.findUserId, 'function', 'sock.findUserId harus ada')

// 3. findUserId: mapping LID -> PN, buang device suffix
sock.signalRepository = {
  lidMapping: {
    getPNForLID: async (lid) => (lid === '111@lid' ? '628123456789:0@s.whatsapp.net' : null),
  },
}
assert.deepStrictEqual(
  await sock.findUserId('111@lid'),
  { phoneNumber: '628123456789@s.whatsapp.net', jid: '628123456789@s.whatsapp.net' },
  'LID harus jadi PN tanpa device suffix'
)

// 4. kasus gagal: null, bukan throw
assert.strictEqual(await sock.findUserId('999@lid'), null, 'mapping tak ada -> null')
assert.strictEqual(await sock.findUserId(''), null, 'input kosong -> null')
assert.strictEqual(await sock.findUserId(null), null, 'null -> null')

// 5. error internal tertangani
sock.signalRepository = {
  lidMapping: { getPNForLID: async () => { throw new Error('boom') } },
}
assert.strictEqual(await sock.findUserId('111@lid'), null, 'error -> null (no throw)')

// 6. tanpa signalRepository sama sekali
delete sock.signalRepository
assert.strictEqual(await sock.findUserId('111@lid'), null, 'tanpa signalRepository -> null (no throw)')

console.log('OK semua assert lulus')
process.exit(0)
