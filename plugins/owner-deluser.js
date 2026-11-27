import { deleteUser } from '../lib/user-service.js'
import { resolveUserJid } from '../lib/user-jid.js'

function parseCandidate(token) {
  if (typeof token !== 'string') return token
  const value = token.trim()
  return /^@\d{5,15}$/.test(value) ? value.slice(1) : value
}

async function isGroupParticipant(participants, target, conn) {
  for (const participant of participants) {
    const aliases = [participant?.id, participant?.jid, participant?.lid, participant?.phoneNumber]
    for (const alias of aliases) {
      const resolved = await resolveUserJid(alias, conn)
      if (resolved === target) return true
    }
  }
  return false
}

let handler = async (m, { conn, text = '' }) => {
  const tokens = text.trim().split(/\s+/).filter(Boolean)
  const candidates = m.quoted?.sender
    ? [m.quoted.sender]
    : m.mentionedJid?.length
      ? m.mentionedJid
      : tokens.map(parseCandidate)

  if (!candidates.length) {
    return conn.reply(m.chat, '*❏ DELETE USER*\n\nTag user, tulis nomor, atau balas member yang ingin di RESET', m)
  }

  const participants = m.isGroup
    ? (await conn.groupMetadata(m.chat).catch(() => ({}))).participants || []
    : []
  const deleted = []

  for (const candidate of candidates) {
    const who = await resolveUserJid(candidate, conn)
    if (!who) {
      await conn.reply(m.chat, '*❏ DELETE USER*\n\nTarget tidak valid.', m)
      continue
    }
    if (!m.isGroup || !await isGroupParticipant(participants, who, conn)) {
      await conn.reply(m.chat, `*❏ DELETE USER*\n\nUser dengan nomor @${who.split('@')[0]} tidak ditemukan di grup ini!`, m)
      continue
    }
    if (await deleteUser(who)) deleted.push(who)
  }

  if (deleted.length) {
    await conn.reply(m.chat, `*❏ DELETE USER*\n\nBerhasil menghapus ${deleted.map(jid => `@${jid.split('@')[0]}`).join(', ')} dari *DATABASE*`, null, {
      contextInfo: { mentionedJid: deleted },
    })
  }
}

handler.help = ['deleteuser']
handler.tags = ['owner']
handler.command = /^(d(el)?(ete)?u(ser)?|ha?pu?su(ser)?)$/i
handler.owner = true

export default handler
