import { sticker } from '../lib/sticker.js'
import { renderBrat } from '../lib/brat.js'

let handler = async (m, { conn, text }) => {
    if (!text || !text.trim()) throw 'Masukkan teks yang valid!'
    await m.react('🕐')
    try {
        const imageBuffer = renderBrat(text.trim())
        const stiker = await sticker(imageBuffer, false, global.stickpack, global.stickauth)
        await conn.sendFile(m.chat, stiker, 'brat.webp', '', m)
    } catch (err) {
        console.error('Error:', err.message || err)
        await conn.sendMessage(m.chat, { text: `Error: ${err.message || 'Gagal membuat brat.'}` }, { quoted: m })
    }
}

handler.help = ['brat2']
handler.tags = ['sticker']
handler.command = /^(brat2)$/i
handler.limit = true

export default handler
