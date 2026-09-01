import { exec } from 'child_process'
import fs from 'fs'
import { tmpdir } from 'os'
import path from 'path'

let handler = async (m, { conn, usedPrefix, command }) => {
    let q = m.quoted ? m.quoted : m
    let mime = (q.msg || q).mimetype || ''
    if (!/video/.test(mime)) return m.reply(`Reply videonya dulu baru ketik ${usedPrefix}${command}`)

    await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } })

    try {
        let media = await q.download()
        let ran = Math.random().toString(36).substring(2, 9)
        let vidPath = path.join(tmpdir(), `${ran}.mp4`)
        
        // Ganti jadi m4a biar WA kaga error ngebaca VN-nya
        let audPath = path.join(tmpdir(), `${ran}.m4a`)

        fs.writeFileSync(vidPath, media)

        // FFMPEG maksa codec aac buat audio
        exec(`ffmpeg -i ${vidPath} -vn -c:a aac -b:a 128k ${audPath}`, async (err) => {
            fs.unlinkSync(vidPath)

            if (err) {
                console.error(err)
                return m.reply('❌ FFMPEG panel lu ampas kaga bisa nge-convert.')
            }

            await conn.sendMessage(m.chat, { react: { text: '🚀', key: m.key } })

            // Kirim fix audio
            await conn.sendMessage(m.chat, { 
                audio: fs.readFileSync(audPath), 
                mimetype: 'audio/mp4', // Mimetype mp4 cocok sama file m4a
                ptt: true 
            }, { quoted: m })

            fs.unlinkSync(audPath)
            await conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } })
        })

    } catch (e) {
        console.error(e)
        m.reply(`❌ Meledak njir: ${e.message}`)
    }
}

handler.help = ['mp4to3']
handler.tags = ['converter']
handler.command = /^(mp4to3)$/i

export default handler