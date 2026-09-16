import youtubedl from 'youtube-dl-exec'
import fs from 'fs'
import path from 'path'

let handler = async (m, { conn, text, command, usedPrefix }) => {
    if (!text) return m.reply(`Linknya mana njir? Contoh: ${usedPrefix}${command} https://youtu.be/xxx`)

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } })

    if (!fs.existsSync('./tmp')) fs.mkdirSync('./tmp')
    let tmpFile = path.join('./tmp', `${Date.now()}.mp3`)

    try {
        // 1. Ambil info
        let res = await youtubedl(text, {
            dumpSingleJson: true,
            noWarnings: true,
            noCheckCertificates: true
        })

        // 2. Download + convert ke MP3 via ffmpeg VPS
        await youtubedl(text, {
            output: tmpFile,
            extractAudio: true,
            audioFormat: 'mp3',
            noWarnings: true,
            noCheckCertificates: true
        })

        if (!fs.existsSync(tmpFile)) throw new Error('Gagal convert audio di server.')

        await conn.sendMessage(m.chat, { react: { text: '🚀', key: m.key } })

        // 3. Kirim pake path URL lokal
        await conn.sendMessage(m.chat, { 
            audio: { url: tmpFile }, 
            mimetype: 'audio/mpeg',
            fileName: `${res.title}.mp3`
        }, { quoted: m })

        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } })

    } catch (e) {
        console.error(e)
        m.reply(`❌ Meledak njir: ${e.message}`)
    } finally {
        // 4. Bersihin sampah
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile)
    }
}

handler.help = ['ytmp3 <link>']
handler.tags = ['downloader']
handler.command = /^(ytmp3|yta|ytdlmp3)$/i

export default handler
