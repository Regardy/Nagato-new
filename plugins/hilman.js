import { transactUser } from '../lib/user-service.js'

let handler = {}

handler.before = async function (m, { conn }) {
    if (!m.isGroup) return
    if (m.fromMe) return

    const ownerNumber = '6285794209006@s.whatsapp.net'
    if (m.userJid !== ownerNumber) return

    const user = await transactUser(m.userJid, user => {
        const now = Date.now()
        if (user.ownerWelcome && now - user.ownerWelcome < 3600000) return { cancelled: true }
        user.ownerWelcome = now
    })
    if (user.cancelled) return

    await conn.sendMessage(m.chat, {
        text: `Hai ownerku. Ryo di sini.\n@${m.sender.split('@')[0]}`,
        mentions: [m.sender]
    })
}

export default handler