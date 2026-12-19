import axios from 'axios'

let handler = async (m, { conn, text, usedPrefix }) => {
  if (!text) {
    return m.reply(
      `❌ Masukkan nama package\n\nContoh:\n${usedPrefix}npmsearch baileys`
    )
  }

  try {
    const { data } = await axios.get('https://registry.npmjs.org/-/v1/search', {
      params: { text, size: 8 },
      headers: { 'User-Agent': 'Mozilla/5.0' },
      timeout: 20000
    })

    const objects = data?.objects || []
    if (!objects.length) {
      return m.reply('❌ Package tidak ditemukan')
    }

    let caption = `📦 *NPM SEARCH*\n`
    caption += `🔍 Query: *${text}*\n`
    caption += `📊 Total: *${data.total ?? objects.length} package*\n\n`

    objects.forEach((obj, i) => {
      const p = obj.package || {}
      const author = p.author?.name || p.publisher?.username || p.author || '-'
      const weekly = obj.downloads?.weekly ?? obj.downloads?.monthly ?? '-'
      const date = p.date || obj.updated
      const npmLink = p.links?.npm || `https://www.npmjs.com/package/${p.name}`
      caption +=
`*${i + 1}. ${p.name}*
👤 Author   : ${author}
⬇️ Download : ${weekly} / minggu
📅 Update   : ${date ? new Date(date).toLocaleDateString('id-ID') : '-'}
🌐 NPM      : ${npmLink}

`
    })

    await conn.sendMessage(
      m.chat,
      {
        text: caption.trim()
      },
      { quoted: m }
    )

  } catch (e) {
    console.error(e)
    m.reply('❌ Gagal mengambil data NPM')
  }
}

handler.help = ['npmsearch <query>']
handler.tags = ['search']
handler.command = /^npm(search)?$/i

export default handler
