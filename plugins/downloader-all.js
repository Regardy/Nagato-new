import fetch from 'node-fetch'

let handler = async (m, { conn, text, command }) => {
    if (!text) return m.reply(`Mana link-nya njir? Contoh: .${command} https://vt.tiktok.com/xxxxxx/`)
  
    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } })
    try {
        const res = await fetch(`http://localhost:3000/api/download?url=${encodeURIComponent(text)}`)
        const res = await fetch(`http://localhost:${port}/api/download?url=${encodeURIComponent(text)}`)
        
        if (!res.ok) throw new Error('API internal lu mampet/error')

        const json = await res.json()
        if (!json.status) throw new Error(json.message || 'Gagal narik media')

        await conn.sendMessage(m.chat, { react: { text: '🚀', key: m.key } })

        await conn.sendMessage(m.chat, { 
            video: { url: json.media }, 
            caption: `*${json.platform.toUpperCase()} DOWNLOADER*\n\n📌 *Judul:* ${json.title}`
        }, { quoted: m })

    } catch (e) {
        console.error(e)
        m.reply(`❌ Meledak cok: ${e.message || e}`)
    }
}

handler.help = ['ytnew <link>', 'ttnew <link>', 'ignew <newlink>']
handler.tags = ['downloader']
handler.command = /^(ytnew|ttnew|ttnnew)$/i 

export default handler
