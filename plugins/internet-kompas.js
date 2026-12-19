import fetch from 'node-fetch'
import * as cheerio from 'cheerio'

const RSS_URL = 'https://news.google.com/rss/search?q=site%3Akompas.com&hl=id&gl=ID&ceid=ID:id'

let handler = async (m, { conn }) => {
  let res = await fetch(RSS_URL, { headers: { 'User-Agent': 'Mozilla/5.0' } })
  if (!res.ok) throw 'Gagal mengambil data berita.'

  const $ = cheerio.load(await res.text(), { xmlMode: true })
  const items = $('item').slice(0, 10).toArray()

  if (!items.length) throw 'Berita tidak tersedia.'

  let teks = `✦「 BERITA KOMPAS TERBARU 」✦\n\n`

  items.forEach((el, i) => {
    const item = $(el)
    const title = item.find('title').text().replace(/\s*-\s*Kompas\.com\s*$/i, '').trim()
    const link = item.find('link').text().trim()
    const pubDate = item.find('pubDate').text()
    const date = pubDate ? new Date(pubDate).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) : '-'
    teks += `${i + 1}. ${title}\n`
    teks += `   📌 Kompas | 🗓 ${date}\n`
    teks += `   🔗 ${link}\n\n`
  })

  teks += `Sumber: Kompas`

  await conn.sendMessage(m.chat, { text: teks.trim() }, { quoted: m })
}

handler.help = ['kompas']
handler.tags = ['internet']
handler.command = /^kompas$/i
handler.limit = true

export default handler
