import youtubedl from 'youtube-dl-exec'

let handler = async (m, { conn, text, command, usedPrefix }) => {
    if (!text) return m.reply(`Linknya mana njir? Contoh: ${usedPrefix}${command} https://youtu.be/xxx`)

    // Kasih react mikir
    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } })

    try {
        // Tarik metadata doang (dump JSON), kaga nyedot file lokal
        let res = await youtubedl(text, {
            dumpSingleJson: true,
            noWarnings: true,
            noCheckCertificates: true,
            preferFreeFormats: true,
            youtubeSkipDashManifest: true
        })

        // Nyari resolusi mp4 yang udah ada audionya sekalian
        let format = res.formats.find(v => v.ext === 'mp4' && v.acodec !== 'none')
        if (!format || !format.url) throw new Error('Kaga nemu link videonya cok, diprotect kali.')

        await conn.sendMessage(m.chat, { react: { text: '🚀', key: m.key } })

        // Kirim langsung url-nya ke WA
        await conn.sendMessage(m.chat, { 
            video: { url: format.url }, 
            caption: `*JUDUL:* ${res.title}\n*DURASI:* ${res.duration} detik` 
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