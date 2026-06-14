import youtubedl from 'youtube-dl-exec'

let handler = async (m, { conn, text, command, usedPrefix }) => {
    if (!text) return m.reply(`Linknya mana njir? Contoh: ${usedPrefix}${command} https://youtu.be/xxx`)

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } })

    try {
        let res = await youtubedl(text, {
            dumpSingleJson: true,
            noWarnings: true,
            noCheckCertificates: true,
            youtubeSkipDashManifest: true
        })

        // Kuncinya di sini: nyari format yang videonya 'none' tapi audionya ada
        let format = res.formats.find(v => v.vcodec === 'none' && v.acodec !== 'none')
        if (!format || !format.url) throw new Error('Kaga nemu link audionya cok.')
        
        await conn.sendMessage(m.chat, { react: { text: '🚀', key: m.key } })

        // Kirim murni jadi file audio (lagu)
        await conn.sendMessage(m.chat, { 
            audio: { url: format.url }, 
            mimetype: 'audio/mpeg', // WA bakal ngebaca ini sebagai file musik/mp3
            ptt: false // Set ke 'true' kalo lu pengen jadinya Voice Note (VN)
        }, { quoted: m })

        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } })

    } catch (e) {
        console.error(e)
        m.reply(`❌ Meledak njir: ${e.message}`)
    }
}

handler.help = ['ytdlmp3 <link>']
handler.tags = ['downloader']
handler.command = /^(ytdlmp3)$/i

export default handler