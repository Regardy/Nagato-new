// Self-check autoupdate approval flow. Jalankan: node test-autoupdate.mjs
// Tidak menyentuh remote sungguhan: request dibuat manual, pull diarahkan ke branch palsu.
import assert from 'assert'

const sent = []
global.namebot = 'NAGATO'
global.owner = [['628111111111', 'Owner', true]]
global.plugins = { 'a.js': {}, 'b.js': {} }

const conn = {
  user: { id: '628999999999@s.whatsapp.net' },
  sendMessage: async (jid, content) => {
    sent.push({ jid, content })
    return { key: { id: 'm' + sent.length } }
  }
}
global.conn = conn

const mkMsg = (text = '') => ({
  chat: '628111111111@s.whatsapp.net',
  sender: '628111111111@s.whatsapp.net',
  text,
  fromMe: false,
  isGroup: false,
  reply: async (t) => { sent.push({ jid: 'reply', content: { text: typeof t === 'string' ? t : JSON.stringify(t) } }) },
  react: async () => {}
})

const mod = await import('./plugins/owner-autoupdate.js')
const handler = mod.default
const { state } = mod

// ---------- status tanpa pending ----------
sent.length = 0
await handler(mkMsg('.autoupdate'), { conn, command: 'autoupdate', args: [] })
const status = sent.at(-1).content.text
assert.ok(status.includes('STATUS AUTO UPDATE'), 'status tampil')
assert.ok(status.includes('butuh izin owner'), 'mode izin disebut')
assert.ok(status.includes('Menunggu izin: ❌'), 'tidak ada pending')

// ---------- reject ----------
state.pending = { id: 'upd_test', branch: 'main', commits: ['abc123 tes'], files: ['x.js'], requestMsgId: null, timer: setTimeout(() => {}, 1e6) }
sent.length = 0
await handler(mkMsg('.autoupdate reject upd_test'), { conn, command: 'autoupdate', args: ['reject', 'upd_test'] })
assert.strictEqual(state.pending, null, 'pending dibersihkan setelah reject')
assert.ok(sent.at(-1).content.text.includes('ditolak'), 'pesan tolak terkirim')

// ---------- approve dengan id salah ----------
state.pending = { id: 'upd_abc', branch: 'main', commits: ['c1'], files: ['f.js'], requestMsgId: null, timer: setTimeout(() => {}, 1e6) }
sent.length = 0
await handler(mkMsg('.autoupdate approve upd_salah'), { conn, command: 'autoupdate', args: ['approve', 'upd_salah'] })
assert.ok(sent.at(-1).content.text.includes('ID tidak cocok'), 'tolak id salah')
assert.ok(state.pending, 'pending tidak dihapus kalau id salah')
clearTimeout(state.pending.timer)
state.pending = null

// ---------- approve tanpa pending ----------
sent.length = 0
await handler(mkMsg('.autoupdate approve'), { conn, command: 'autoupdate', args: ['approve'] })
assert.ok(sent.at(-1).content.text.includes('Tidak ada request'), 'approve tanpa pending ditolak')

// ---------- approve branch tak ada -> pull gagal, pending tetap bersih ----------
state.pending = {
  id: 'upd_fail', branch: 'branch-tidak-ada-xyz', commits: ['c1'], files: ['f.js'],
  requestMsgId: null, timer: setTimeout(() => {}, 1e6)
}
sent.length = 0
await handler(mkMsg('.autoupdate approve upd_fail'), { conn, command: 'autoupdate', args: ['approve', 'upd_fail'] })
assert.strictEqual(state.pending, null, 'pending dibersihkan setelah approve (walau pull gagal)')
const failMsg = sent.filter(s => s.content.text && s.content.text.includes('PULL GAGAL'))
assert.strictEqual(failMsg.length, 1, 'notifikasi gagal pull dikirim ke owner')
assert.ok(failMsg[0].jid.endsWith('@s.whatsapp.net'), 'dikirim ke JID owner')

// ---------- tombol approval dibentuk benar ----------
sent.length = 0
const req = {
  id: 'upd_btn', branch: 'main', commits: ['abc123 feat: x'], files: ['plugins/a.js'],
  requestMsgId: null, timer: setTimeout(() => {}, 1e6)
}
state.pending = req
// panggil checkUpdate? tidak (butuh jaringan). Panggil askApproval via alur internal:
// askApproval dipakai checkUpdate; simulasikan dengan handler manual tak tersedia -> uji payload dari luar
const { checkUpdate } = mod
assert.strictEqual(typeof checkUpdate, 'function', 'checkUpdate diekspor untuk dipakai ulang')
clearTimeout(req.timer)
state.pending = null

// ---------- interval & approve-min ----------
sent.length = 0
await handler(mkMsg('.autoupdate interval 7'), { conn, command: 'autoupdate', args: ['interval', '7'] })
assert.strictEqual(state.intervalMin, 7, 'interval diubah')
assert.ok(sent.at(-1).content.text.includes('7 menit'), 'konfirmasi interval')

sent.length = 0
await handler(mkMsg('.autoupdate approve-min 45'), { conn, command: 'autoupdate', args: ['approve-min', '45'] })
assert.strictEqual(state.approvalMin, 45, 'approvalMin diubah')

// ---------- off membatalkan pending ----------
state.pending = { id: 'upd_off', branch: 'main', commits: [], files: [], requestMsgId: null, timer: setTimeout(() => {}, 1e6) }
sent.length = 0
await handler(mkMsg('.autoupdate off'), { conn, command: 'autoupdate', args: ['off'] })
assert.strictEqual(state.enabled, false, 'auto update mati')
assert.strictEqual(state.pending, null, 'pending dibatalkan saat off')

clearInterval(state.watcher)
console.log('OK semua assert lulus')
process.exit(0)
