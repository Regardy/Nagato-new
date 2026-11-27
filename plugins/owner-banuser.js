import { transactUser } from '../lib/user-service.js'
import { resolveUserJid } from '../lib/user-jid.js'

function parseCandidate(value) {
  if (typeof value !== 'string') return value
  const token = value.trim()
  return /^@\d{5,15}$/.test(token) ? token.slice(1) : token
}

let handler = async (m, { conn, text = '' }) => {
  const parts = text.trim().split(/\s+/).filter(Boolean)
  const explicitTarget = m.quoted?.sender || m.mentionedJid?.[0]
  const targetInput = explicitTarget || parts[0]
  if (!targetInput) throw 'Who wants to be banned? Provide the user\'s phone number and reason.'
  const who = await resolveUserJid(parseCandidate(targetInput), conn)
  if (!who) throw 'User target is not a valid PN or LID.'

  let reasonParts
  if (m.quoted?.sender) reasonParts = parts
  else if (m.mentionedJid?.length) {
    const mentions = new Set(m.mentionedJid.map(jid => `@${String(jid).split('@')[0]}`))
    reasonParts = parts.filter(part => !mentions.has(part))
  } else reasonParts = parts.slice(1)
  const reason = reasonParts.join(' ')

  const updated = await transactUser(who, user => {
    user.banned = true
    user.banReason = reason
  }, { createIfMissing: false })
  if (!updated) throw 'User not found.'
  await conn.reply(m.chat, `Banned user\n\n${reason ? 'Reason: ' + reason : 'No reason'}`, m)
}

handler.help = ['ban']
handler.tags = ['owner']
handler.command = /^ban(user)?$/i
handler.rowner = true

export default handler
