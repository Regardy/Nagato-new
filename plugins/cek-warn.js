import { peekUser } from '../lib/user-service.js'

let handler = async (m, {
	conn,
	usedPrefix
}) => {
	const snapshot = await peekUser(m.userJid, { withEntitlement: true })
	if (!snapshot) return m.reply('User tidak ada di database.')
	const { warning } = snapshot.user

	let ndy = `
*Kamu Memiliki ${warning} Warn*
 `.trim()
	conn.reply(m.chat, ndy, m)
}

handler.help = ['cekwarn']
handler.tags = ['info']
handler.command = /^(cekwarn)$/i

handler.register = true

export default handler

const more = String.fromCharCode(8206)
const readMore = more.repeat(4001)
