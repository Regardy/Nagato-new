import youtubedl from 'youtube-dl-exec'

let handler = async (m, { conn, text, command, usedPrefix }) => {
    if (!text) return m.reply(`Linknya mana njir? Contoh: ${usedPrefix}${command} https://youtu.be/xxx`)

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } })

    try {
        let res = await youtubedl(text, {
            dumpSingleJson: true,
            noWarnings: true,
            noCheckCertificates: true,
            preferFreeFormats: true,
            youtubeSkipDashManifest: true
        })

        let format = res.formats.find(v => v.ext === 'mp4' && v.acodec !== 'none')
        if (!format || !format.url) throw new Error('Kaga nemu link videonya cok.')

        // Gw potong deskripsinya max 1000 huruf biar caption kaga kepanjangan & bikin ngelag
        let deskripsi = res.description ? res.description.substring(0, 1000) : 'Kaga ada deskripsinya'
        
        await conn.sendMessage(m.chat, { react: { text: '🚀', key: m.key } })

        // Kirim murni video + teks (No Button)
        await conn.sendMessage(m.chat, { 
            video: { url: format.url }, 
            caption: `*JUDUL:* ${res.title}\n*DURASI:* ${res.duration} detik\n*LINK ORI:* ${text}\n\n*DESKRIPSI:*\n${deskripsi}\n\n*(Sisa deskripsi gw potong)*`
        }, { quoted: m })

        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } })

    } catch (e) {
        console.error(e)
        m.reply(`❌ Meledak njir: ${e.message}`)
    }
}

handler.help = ['ytdl <link>']
handler.tags = ['downloader']
handler.command = /^(ytdl|youtubedl)$/i

export default handler
