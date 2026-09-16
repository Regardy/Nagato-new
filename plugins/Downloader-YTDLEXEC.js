import youtubedl from 'youtube-dl-exec'
import fs from 'fs'
import path from 'path'

let handler = async (m, { conn, text, command, usedPrefix }) => {
    if (!text) return m.reply(`Linknya mana njir? Contoh: ${usedPrefix}${command} https://youtu.be/xxx`)

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } })

    // Bikin folder tmp kalo belom ada
    if (!fs.existsSync('./tmp')) fs.mkdirSync('./tmp')
    let tmpFile = path.join('./tmp', `${Date.now()}.mp4`)

    try {
        // 1. Ambil metadata dulu buat caption
        let res = await youtubedl(text, {
            dumpSingleJson: true,
            noWarnings: true,
            noCheckCertificates: true
        })

        let deskripsi = res.description ? res.description.substring(0, 500) : 'Kaga ada deskripsinya'

        // 2. Download videonya langsung ke VPS lokal (max 720p biar ga kegedean)
        await youtubedl(text, {
            output: tmpFile,
            format: 'mp4[height<=720]/bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
            noWarnings: true,
            noCheckCertificates: true
        })

        if (!fs.existsSync(tmpFile)) throw new Error('Gagal nempa file video ke server.')

        await conn.sendMessage(m.chat, { react: { text: '🚀', key: m.key } })

        // 3. Kirim file fisik/buffer dari VPS ke WA
        await conn.sendMessage(m.chat, { 
            video: fs.readFileSync(tmpFile), 
            caption: `*JUDUL:* ${res.title}\n*DURASI:* ${res.duration} detik\n*LINK ORI:* ${text}\n\n*DESKRIPSI:*\n${deskripsi}`
        }, { quoted: m })

        await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } })

    } catch (e) {
        console.error(e)
        m.reply(`❌ Meledak njir: ${e.message}`)
    } finally {
        // 4. Bersihin file tmp biar storage VPS lu kaga jebol
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile)
    }
}

handler.help = ['ytdl <link>']
handler.tags = ['downloader']
handler.command = /^(ytdl|youtubedl)$/i

export default handler
