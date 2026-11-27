import { addLimit } from '../lib/user-service.js'
import { resolveUserJid } from '../lib/user-jid.js'

let handler = async (m, { conn, text = '' }) => {
  const args = text.trim().split(/\s+/).filter(Boolean)
  const quotedJid = m.quoted?.sender
  const mentionedJid = m.mentionedJid?.[0]
  const explicitTarget = quotedJid || mentionedJid
  const targetInput = explicitTarget || args[0]
  const amountArgs = mentionedJid
    ? args.filter(value => value.replace(/^@/, '') !== String(mentionedJid).split('@')[0])
    : args
  const amountInput = quotedJid ? args[0] : mentionedJid ? amountArgs[0] : args[1]
  const who = await resolveUserJid(targetInput, conn)
  if (!who) throw 'Tag, reply, atau masukkan nomor user!'

  const amount = amountInput == null ? 1000 : (/^[1-9]\d*$/.test(amountInput) ? Number(amountInput) : NaN)
  if (!Number.isSafeInteger(amount) || amount <= 0) throw 'Jumlah limit harus berupa bilangan bulat positif yang aman.'

  await addLimit(who, amount)
  await conn.reply(
    m.chat,
    `✅ *DONE*\n\n👤 User: @${who.split('@')[0]}\n➕ Limit: +${amount}`,
    m,
    { mentions: [who] },
  )
}

handler.help = ['addlimit @user <jumlah>', 'addlimit nomor <jumlah>']
handler.tags = ['owner']
handler.command = /^addlimit(user)?$/i
handler.rowner = true

export default handler
