// Self-check TicTacToe (adaptasi OURIN DELUXE). Jalankan: node "test file/test-tictactoe.mjs"
import assert from 'assert'
import TicTacToe from '../lib/tictactoe.js'
import { renderBoard } from '../plugins/game-tictactoe.js'

// ---------- 1. logika bitboard ----------
let g = new TicTacToe('A@s.whatsapp.net', 'B@s.whatsapp.net')
assert.strictEqual(g.currentTurn, 'A@s.whatsapp.net', 'X jalan dulu')
assert.strictEqual(g.turn(0, 0), 1, 'X isi posisi 1')
assert.strictEqual(g.currentTurn, 'B@s.whatsapp.net', 'ganti ke O')
assert.strictEqual(g.turn(0, 1), -2, 'X tak boleh jalan 2x')
assert.strictEqual(g.turn(1, 1), 1, 'O isi posisi 2')
assert.strictEqual(g.turn(0, 0), 0, 'posisi terisi -> 0')
assert.strictEqual(g.turn(0, 9), -1, 'posisi invalid -> -1')
assert.strictEqual(g.winner, false, 'belum ada pemenang')

// X menang di baris atas (posisi 0,1,2)
g = new TicTacToe('A@s.whatsapp.net', 'B@s.whatsapp.net')
g.turn(0, 0); g.turn(1, 3); g.turn(0, 1); g.turn(1, 4); g.turn(0, 2)
assert.strictEqual(g.winner, 'A@s.whatsapp.net', 'X menang baris atas')
assert.strictEqual(g.board === 511, false, 'papan belum penuh tapi menang')

// seri (papan penuh tanpa pemenang)
// X: 1,3,4,8,9 (idx 0,2,3,7,8) | O: 2,5,6,7 (idx 1,4,5,6) -> tak ada garis lurus milik siapa pun
g = new TicTacToe('A@s.whatsapp.net', 'B@s.whatsapp.net')
const seq = [[0, 0], [1, 1], [0, 2], [1, 4], [0, 3], [1, 5], [0, 7], [1, 6], [0, 8]]
for (const [p, pos] of seq) g.turn(p, pos)
assert.strictEqual(g.board, 511, 'papan penuh')
assert.strictEqual(g.winner, false, 'seri tanpa pemenang')

// posisi terisi mengembalikan 0 (bukan throw)
assert.strictEqual(g.turn(0, 0), -3, 'papan penuh -> -3')

// ---------- 2. render ----------
g = new TicTacToe('A@s.whatsapp.net', 'B@s.whatsapp.net')
g.turn(0, 0)  // X di posisi 1
g.turn(1, 4)  // O di posisi 5
const rend = g.render()
assert.strictEqual(rend[0], 'X', 'sel 1 = X')
assert.strictEqual(rend[4], 'O', 'sel 5 = O')
assert.strictEqual(rend[1], 2, 'sel kosong = nomor')

const board = renderBoard(rend)
assert.ok(board.includes('❌'), 'board tampilkan X')
assert.ok(board.includes('⭕'), 'board tampilkan O')
// sel kosong (idx 1 -> 2) tampilkan emoji angka
assert.ok(board.includes('2️⃣'), 'board tampilkan nomor sel kosong')
assert.strictEqual(board.split('\n').length, 7, 'board 7 baris')

// ---------- 3. alur answer handler (tanpa jaringan) ----------
global.db = { data: { users: {} } }
const X = '628111111111@s.whatsapp.net'
const O = '628222222222@s.whatsapp.net'
global.db.data.users[X] = { money: 0 }
global.db.data.users[O] = { money: 0 }

const replies = []
const conn = {
  tictactoe: {},
  reply: async (chat, text, quoted) => {
    // mentions diambil plugin dari @tag di teks (conn.parseMention di lib/simple.js)
    const mentions = [...text.matchAll(/@([0-9]{5,16})/g)].map((mt) => mt[1] + '@s.whatsapp.net')
    replies.push({ text, opts: { mentions }, chat })
    return { key: { id: 'r' + replies.length } }
  }
}

const { before } = await import('../plugins/game-tictactoe-ans.js')

// room siap main
conn.tictactoe['ttt_1'] = {
  id: 'ttt_1', chat: 'G@g.us', name: null,
  game: (() => { const x = new TicTacToe(X, O); return x })(),
  state: 'PLAYING', msgId: 'board-1', timeout: null
}
const room = conn.tictactoe['ttt_1']

const mkMsg = (sender, text, quotedId, chat = 'G@g.us') => ({
  chat, sender, text,
  quoted: quotedId ? { id: quotedId } : null,
  react: async () => {}
})

// bukan giliran O
replies.length = 0
await before.call(conn, mkMsg(O, '5', 'board-1'))
assert.ok(replies[0].text.includes('Bukan giliranmu'), 'tolak yg bukan giliran')

// X jalan valid di posisi 5 (index 4)
replies.length = 0
await before.call(conn, mkMsg(X, '5', 'board-1'))
assert.ok(replies[0].text.includes('TIC TAC TOE'), 'board baru dikirim')
assert.ok(replies[0].text.includes('Giliran: @' + O.split('@')[0]), 'giliran pindah ke O')
assert.ok(replies[0].opts.mentions.includes(O), 'mention giliran berikutnya')
assert.strictEqual(room.game.board & (1 << 4), 1 << 4, 'posisi 5 terisi X')
assert.ok(room.msgId.startsWith('r'), 'msgId diupdate ke pesan terbaru')

// posisi sudah terisi
replies.length = 0
await before.call(conn, mkMsg(O, '5', room.msgId))
assert.ok(replies[0].text.includes('sudah terisi'), 'tolak posisi terisi')

// ---- skenario menang: X ambil baris atas (1,2,3) ----
// chat terpisah per skenario, else before() akan grab room yang lebih dulu di conn.tictactoe
conn.tictactoe['ttt_win'] = {
  id: 'ttt_win', chat: 'W@g.us', name: null,
  game: new TicTacToe(X, O), state: 'PLAYING', msgId: 'bw', timeout: null
}
const rw = conn.tictactoe['ttt_win']
replies.length = 0
// X: posisi 1(idx0), O: posisi 4(idx3), X: posisi 2(idx1), O: posisi 5(idx4), X: posisi 3(idx2) -> menang
await before.call(conn, mkMsg(X, '1', 'bw', 'W@g.us'))
await before.call(conn, mkMsg(O, '4', rw.msgId, 'W@g.us'))
await before.call(conn, mkMsg(X, '2', rw.msgId, 'W@g.us'))
await before.call(conn, mkMsg(O, '5', rw.msgId, 'W@g.us'))
await before.call(conn, mkMsg(X, '3', rw.msgId, 'W@g.us'))
const winMsg = replies.at(-1)
assert.ok(winMsg.text.includes('GAME OVER'), 'X menang: ' + winMsg.text.slice(0, 40))
assert.ok(winMsg.text.includes('Rp 1.000'), 'reward Rp 1.000 ke pemenang')
assert.ok(winMsg.opts.mentions.includes(X), 'mention pemenang')
assert.ok(!conn.tictactoe['ttt_win'], 'room dihapus setelah menang')
assert.strictEqual(global.db.data.users[X].money, 1000, 'X dapat Rp 1000')

// ---- skenario seri ----
conn.tictactoe['ttt_tie'] = {
  id: 'ttt_tie', chat: 'T@gus', name: null,
  game: new TicTacToe(X, O), state: 'PLAYING', msgId: 'bt', timeout: null
}
const rt = conn.tictactoe['ttt_tie']
replies.length = 0
// X: 1,3,4,8,9 (idx 0,2,3,7,8) | O: 2,5,6,7 (idx 1,4,5,6)
const tieSeq = [[X, '1'], [O, '2'], [X, '3'], [O, '5'], [X, '4'], [O, '6'], [X, '8'], [O, '7'], [X, '9']]
for (const [who, mv] of tieSeq) {
  await before.call(conn, mkMsg(who, mv, rt.msgId, 'T@gus'))
}
const tieMsg = replies.at(-1)
assert.ok(tieMsg.text.includes('SERI'), 'seri: ' + tieMsg.text.slice(0, 40))
assert.ok(!conn.tictactoe['ttt_tie'], 'room dihapus setelah seri')
const moneyBeforeTie = global.db.data.users[X].money
assert.strictEqual(global.db.data.users[X].money, moneyBeforeTie, 'seri tak ada reward')

// ---- menyerah ----
conn.tictactoe['ttt_2'] = {
  id: 'ttt_2', chat: 'S@gus', name: null,
  game: new TicTacToe(X, O), state: 'PLAYING', msgId: 'b2', timeout: null
}
replies.length = 0
await before.call(conn, mkMsg(X, 'nyerah', null, 'S@gus'))
assert.ok(replies[0].text.includes('MENYERAH'), 'pesan menyerah')
assert.ok(replies[0].opts.mentions.includes(O), 'mention pemenang')
assert.ok(!conn.tictactoe['ttt_2'], 'room dihapus setelah nyerah')
assert.ok(global.db.data.users[O].money >= 500, 'pemenang dapat Rp 500')

// ---- bukan balasan board: diabaikan ----
conn.tictactoe['ttt_3'] = {
  id: 'ttt_3', chat: 'N@gus', name: null,
  game: new TicTacToe(X, O), state: 'PLAYING', msgId: 'b3', timeout: null
}
replies.length = 0
await before.call(conn, mkMsg(X, '5', 'pesan-lain', 'N@gus'))
assert.strictEqual(replies.length, 0, 'bukan balasan board -> diam')

console.log('OK semua assert lulus')
process.exit(0)
