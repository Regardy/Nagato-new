// TicTacToe — diadaptasi dari OURIN DELUXE V3.4 (official bot ourin-baileys) by Dev Aji.
// Disesuaikan ke pola plugin Nagato: state di conn.tictactoe, reward ke global.db, handler + before (lihat game-tictactoe-ans.js).
import TicTacToe from '../lib/tictactoe.js'

const SYMBOL = {
  X: '❌',
  O: '⭕',
  1: '1️⃣', 2: '2️⃣', 3: '3️⃣',
  4: '4️⃣', 5: '5️⃣', 6: '6️⃣',
  7: '7️⃣', 8: '8️⃣', 9: '9️⃣'
}

function renderBoard(arr) {
  const c = arr.map((cell) => SYMBOL[String(cell)] || cell)
  return `┌───┬───┬───┐
│ ${c[0]} │ ${c[1]} │ ${c[2]} │
├───┼───┼───┤
│ ${c[3]} │ ${c[4]} │ ${c[5]} │
├───┼───┼───┤
│ ${c[6]} │ ${c[7]} │ ${c[8]} │
└───┴───┴───┘`
}

let handler = async (m, { conn, usedPrefix, command, text }) => {
  conn.tictactoe = conn.tictactoe || {}

  // sudah ikut game berjalan?
  const mine = Object.values(conn.tictactoe).find(
    (r) => [r.game.playerX, r.game.playerO].includes(m.sender)
  )
  if (mine) return m.reply('❌ Kamu masih dalam game!\n\n> Selesaikan dulu atau ketik *nyerah*')

  const roomName = (text || '').trim()
  const waiting = Object.values(conn.tictactoe).find(
    (r) => r.state === 'WAITING' && r.chat === m.chat &&
      (roomName ? r.name === roomName : true) &&
      r.game.playerX !== m.sender
  )

  if (waiting) {
    // join
    waiting.game.playerO = m.sender
    waiting.state = 'PLAYING'
    const txt = `🎮 *TIC TAC TOE*\n\nPartner ditemukan!\n\n` +
      `❌ @${waiting.game.playerX.split('@')[0]}\n` +
      `⭕ @${waiting.game.playerO.split('@')[0]}\n\n` +
      `${renderBoard(waiting.game.render())}\n\n` +
      `> Giliran: @${waiting.game.currentTurn.split('@')[0]}\n` +
      `> Balas pesan ini dengan angka 1-9\n` +
      `> Ketik *nyerah* untuk menyerah`
    m.react('🎮').catch(() => {})
    const msg = await conn.reply(m.chat, txt, m)
    waiting.msgId = msg?.key?.id
    return
  }

  // buat room baru
  const id = 'ttt_' + Date.now()
  m.react('🕕').catch(() => {})
  const msg = await conn.reply(m.chat, `🎮 *TIC TAC TOE*\n\nRoom dibuat! Menunggu partner...\n\n` +
    `> Ketik \`${usedPrefix}${command}${roomName ? ' ' + roomName : ''}\` untuk join\n` +
    `> Room expired dalam 5 menit`, m)

  conn.tictactoe[id] = {
    id,
    chat: m.chat,
    name: roomName || null,
    game: new TicTacToe(m.sender, null),
    state: 'WAITING',
    msgId: msg?.key?.id,
    timeout: setTimeout(() => {
      if (conn.tictactoe[id]?.state === 'WAITING') {
        delete conn.tictactoe[id]
        conn.reply(m.chat, '⏱️ Room TicTacToe expired (tidak ada yang join).', m)
      }
    }, 300000)
  }
}

handler.help = ['tictactoe [room]']
handler.tags = ['game']
handler.command = /^(tictactoe|ttt|xo)$/i
handler.group = true

export default handler
export { renderBoard }
