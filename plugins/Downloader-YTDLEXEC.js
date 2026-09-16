import youtubedl from 'youtube-dl-exec'
import fs from 'fs'
import path from 'path'

let handler = async (m, { conn, text, command, usedPrefix }) => {
    if (!text) return m.reply(`Linknya mana njir? Contoh: ${usedPrefix}${command} https://youtu.be/xxx`)

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } })

    if (!fs.existsSync('./tmp')) fs.mkdirSync('./tmp')
    let tmpFile = path.join('./tmp', `${Date.now()}.mp4`)

    try {
        // 1. Ambil info video
        let res = await youtubedl(text, {
            dumpSingleJson: true,
            noWarnings: true,
            noCheckCertificates: true
        })

        let deskripsi = res.description ? res.description.substring(0, 500) : 'Kaga ada deskripsinya'

        // 2. Maksa panggil codec H.264 (avc1) biar disukai WhatsApp
        await youtubedl(text, {
            output: tmpFile,
            format: 'bestvideo[vcodec^=avc1][height<=720]+bestaudio[acodec^=mp4a]/best[ext=mp4]/best',
            noWarnings: true,
            noCheckCertificates: true
        })

        if (!fs.existsSync(tmpFile)) throw new Error('Gagal nempa file video ke server.')

        await conn.sendMessage(m.chat, { react: { text: '🚀', key: m.key } })

        // 3. Kirim via path URL lokal, bukan Buffer mentah
        await conn.sendMessage(m.chat, { 
            video: { url: tmpFile }, 
            caption: `*JUDUL:* ${res.title}\n*DURASI:* ${res.duration} detik\n*LINK ORI:* ${text}\n\n*DESKRIPSI:*\n${deskripsi}`
        }, { quoted: m })

        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } })

    } catch (e) {
        console.error(e)
        m.reply(`❌ Meledak njir: ${e.message}`)
    } finally {
        // 4. Hapus file tmp
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile)
    }
}

handler.help = ['ytdl <link>']
handler.tags = ['downloader']
handler.command = /^(ytdl|youtubedl)$/i

export default handler
