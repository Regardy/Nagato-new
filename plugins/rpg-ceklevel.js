import { xpRange } from '../lib/levelling.js'
import { peekUser } from '../lib/user-service.js'

let handler = async (m, { conn }) => {
  const snapshot = await peekUser(m.userJid, { withEntitlement: true })
  if (!snapshot) return m.reply('User tidak ada di database.')
  const { user } = snapshot
  let { min, max } = xpRange(user.level)
  let next = max - user.exp

  m.reply(`
📊 Level Info
🆙 Level: *${user.level}*
✨ XP: *${user.exp} / ${max}*
➡️ Menuju level ${user.level + 1}: *${next} XP lagi*
`.trim())
}

handler.help = ['ceklvl']
handler.tags = ['rpg']
handler.command = /^ceklvl$/i

export default handler