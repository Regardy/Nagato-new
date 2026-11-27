import { transactUser } from '../lib/user-service.js'

var handler = async (m, { text }) => {
    await transactUser(m.userJid, user => {
      user.afk = + new Date
      user.afkReason = text
    })
    await m.reply(`${conn.getName(m.sender)} is now AFK${text ? ': ' + text : ''}`)
  }
  handler.help = ['afk <alasan>']
  handler.tags = ['main']
  handler.command = /^afk$/i
  
  export default handler