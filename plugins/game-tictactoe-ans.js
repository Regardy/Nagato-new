// Answer handler TicTacToe (pola Nagato `before`). Dipanggil handler.js untuk setiap pesan.
// Balas angka 1-9 pada pesan board, atau ketik "nyerah".
import { renderBoard } from './game-tictactoe.js'

const REWARD_WIN = 1000
const REWARD_SURRENDER = 500

export async function before(m) {
  const conn = this
  if (!conn.tictactoe || !m.chat) return !0
  if (!m.text) return !0

  const text = m.text.trim().toLowerCase()
  const room = Object.values(conn.tictactoe).find(
    (r) => r.state === 'PLAYING' && r.chat === m.chat &&
      [r.game.playerX, r.game.playerO].includes(m.sender)
  )
  if (!room) return !0

  const endGame = () => {
    clearTimeout(room.timeout)
    delete conn.tictactoe[room.id]
  }

  // ---- menyerah ----
  if (/^(nyerah|surrender|give ?up)$/i.test(text)) {
    const winner = m.sender === room.game.playerX ? room.game.playerO : room.game.playerX
    const user = global.db.data.users[winner]
    if (user) user.money = (user.money || 0) + REWARD_SURRENDER
    m.react('🏳️').catch(() => {})
    endGame()
    await conn.reply(m.chat, `🏳️ *MENYERAH!*\n\n` +
      `@${m.sender.split('@')[0]} menyerah!\n` +
      `@${winner.split('@')[0]} menang! +Rp ${REWARD_SURRENDER}`, m)
    return !0
  }

  // ---- hanya proses kalau balas pesan board ----
  if (!m.quoted || m.quoted.id !== room.msgId) return !0

  const move = parseInt(text)
  if (isNaN(move) || move < 1 || move > 9) return !0

  if (room.game.currentTurn !== m.sender) {
    await conn.reply(m.chat, '❌ Bukan giliranmu!', m)
    return !0
  }

  const player = room.game.playerX === m.sender ? 0 : 1
  const result = room.game.turn(player, move - 1)

  if (result === 0) { await conn.reply(m.chat, '❌ Posisi sudah terisi!', m); return !0 }
  if (result === -1) { await conn.reply(m.chat, '❌ Posisi tidak valid!', m); return !0 }

  const board = renderBoard(room.game.render())
  const winner = room.game.winner
  const isTie = room.game.board === 511 && !winner

  if (winner) {
    const user = global.db.data.users[winner]
    if (user) user.money = (user.money || 0) + REWARD_WIN
    m.react('🎉').catch(() => {})
    endGame()
    await conn.reply(m.chat, `🎉 *GAME OVER!*\n\n${board}\n\n` +
      `🏆 @${winner.split('@')[0]} menang! +Rp ${REWARD_WIN.toLocaleString('id-ID')}`, m)
    return !0
  }

  if (isTie) {
    m.react('🤝').catch(() => {})
    endGame()
    await conn.reply(m.chat, `🤝 *SERI!*\n\n${board}\n\n> Tidak ada pemenang!`, m)
    return !0
  }

  // lanjut: kirim board baru, simpan id pesan untuk reply berikutnya
  const msg = await conn.reply(m.chat, `🎮 *TIC TAC TOE*\n\n${board}\n\n` +
    `> Giliran: @${room.game.currentTurn.split('@')[0]}`, m)
  room.msgId = msg?.key?.id
  return !0
}

export const exp = 0
