import axios from 'axios'
import * as cheerio from 'cheerio'

let handler = async (m, { conn }) => {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
  }

  try {
    const { data } = await axios.get('https://www.myinstants.com/en/index/id/', { headers, timeout: 20000 })
    const $ = cheerio.load(data)
    const instants = $('div.instant')
    if (!instants.length) throw new Error('Sound tidak ditemukan.')

    const el = instants.eq(Math.floor(Math.random() * instants.length))
    const title = el.find('.instant-link').text().trim() || 'Sound Meme'
    const onclick = el.find('button').attr('onclick') || ''
    const soundPath = onclick.match(/'([^']+)'/)?.[1]
    if (!soundPath) throw new Error('Link sound tidak ditemukan.')

    const audioUrl = `https://www.myinstants.com${soundPath}`
    const audio = await axios.get(audioUrl, { responseType: 'arraybuffer', headers, timeout: 20000 })
    const mime = audio.headers['content-type'] || 'audio/mpeg'

    await conn.sendMessage(m.chat, {
      audio: Buffer.from(audio.data),
      mimetype: mime.includes('ogg') ? 'audio/ogg' : mime.includes('wav') ? 'audio/wav' : 'audio/mpeg',
      fileName: `${title}.mp3`,
      ptt: false
    }, { quoted: m })
  } catch (e) {
    console.error(e)
    m.reply('❌ Gagal mengambil sound meme: ' + (e.message || e))
  }
}

handler.help = ['soundmeme']
handler.tags = ['sound']
handler.command = /^soundmeme$/i
handler.limit = true

export default handler
