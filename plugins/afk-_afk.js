import { peekUser, transactUser } from '../lib/user-service.js'

let handler = m => m
handler.before = async (m, { conn }) => {
  let previous
  const sender = await transactUser(m.userJid, user => {
    if (!(user.afk > -1)) return { cancelled: true }
    previous = { afk: user.afk, reason: user.afkReason }
    user.afk = -1
    user.afkReason = ''
  }, { createIfMissing: false })
  if (sender && !sender.cancelled) {
    await m.reply(`
Kamu berhenti AFK${previous.reason ? ' setelah ' + previous.reason : ''}
Selama ${(new Date - previous.afk).toTimeString()}
`.trim())
  }
  const jids = [...new Set([...(m.mentionedJid || []), ...(m.quoted ? [m.quoted.sender] : [])])]
  for (const jid of jids) {
    let userJid = jid === m.sender ? m.userJid : conn.decodeJid(jid)
    if (!/^\d+@(s\.whatsapp\.net|lid)$/.test(userJid || '')) continue
    if (jid !== m.sender && userJid.endsWith('@lid')) {
      const resolved = await conn.findUserId(userJid).catch(() => null)
      const phoneNumber = conn.decodeJid(resolved?.phoneNumber)
      if (/^\d+@s\.whatsapp\.net$/.test(phoneNumber || '')) userJid = phoneNumber
    }
    const snapshot = await peekUser(userJid, { withEntitlement: true })
    if (!snapshot) continue
    const afkTime = snapshot.user.afk
    if (!afkTime || afkTime < 0) continue
    const reason = snapshot.user.afkReason || ''
    await m.reply(`
Jangan tag dia!
Dia sedang AFK ${reason ? 'dengan alasan ' + reason : 'tanpa alasan'}
Selama ${(new Date - afkTime).toTimeString()}
`.trim())
  }
  return true
}

export default handler