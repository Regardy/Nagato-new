import { transactUser } from '../lib/user-service.js'
import { resolveUserJid } from '../lib/user-jid.js'

function parseCandidate(value) {
  if (typeof value !== 'string') return value
  const token = value.trim()
  return /^@\d{5,15}$/.test(token) ? token.slice(1) : token
}

let handler = async (m, { conn, text = '' }) => {
  const explicitTarget = m.quoted?.sender || m.mentionedJid?.[0]
  const targetInput = explicitTarget || text.trim().split(/\s+/)[0]
  if (!targetInput) throw 'Who wants to be unbanned? Provide the user\'s phone number.'
  const who = await resolveUserJid(parseCandidate(targetInput), conn)
  if (!who) throw 'User target is not a valid PN or LID.'

  const updated = await transactUser(who, user => {
    user.banned = false
    user.banReason = ''
  }, { createIfMissing: false })
  if (!updated) throw 'User not found.'
  await conn.reply(m.chat, 'Done!', m)
}

handler.help = ['unban']
handler.tags = ['owner']
handler.command = /^unban(user)?$/i
handler.rowner = true

export default handler
