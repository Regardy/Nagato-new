import axios from 'axios'

const META_URL = 'https://fonts.google.com/metadata/fonts'

async function getGoogleFonts() {
  const cache = global.googleFontsCache
  if (cache && cache.exp > Date.now() && cache.list?.length) return cache.list

  const { data } = await axios.get(META_URL, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    timeout: 30000
  })
  const list = data?.familyMetadataList || []
  if (!list.length) throw new Error('Daftar Google Fonts kosong')
  global.googleFontsCache = { list, exp: Date.now() + 6 * 60 * 60 * 1000 }
  return list
}

const handler = async (m, { conn, text, usedPrefix, command }) => {
  if (!text) return m.reply(`Contoh:\n${usedPrefix + command} Roboto`)

  try {
    const query = text.trim().toLowerCase()
    const fonts = await getGoogleFonts()
    const matches = fonts
      .filter(f => f.family?.toLowerCase().includes(query))
      .sort((a, b) => {
        const aStarts = a.family.toLowerCase().startsWith(query) ? 0 : 1
        const bStarts = b.family.toLowerCase().startsWith(query) ? 0 : 1
        return aStarts - bStarts || a.family.localeCompare(b.family)
      })
      .slice(0, 10)

    if (!matches.length) return m.reply(`Font "${text}" tidak ditemukan di Google Fonts.`)

    let teks = `*Hasil Pencarian Font (Google Fonts):*\n\n`
    matches.forEach((font, i) => {
      const subsets = (font.subsets || []).filter(s => s !== 'menu').slice(0, 4).join(', ') || '-'
      const allWeights = Object.keys(font.fonts || {})
      const weights = allWeights.length > 8 ? `${allWeights.slice(0, 8).join(', ')}, ...` : (allWeights.join(', ') || '-')
      const familyParam = font.family.replace(/\s+/g, '+')
      teks += `${i + 1}. *${font.family}*\n`
      teks += `   🏷 Kategori: ${font.category || '-'}\n`
      teks += `   🔤 Weight: ${weights}\n`
      teks += `   🗣 Subset: ${subsets}\n`
      teks += `   ⬇️ Download: https://fonts.google.com/download?family=${encodeURIComponent(font.family)}\n`
      teks += `   🔗 Spesimen: https://fonts.google.com/specimen/${familyParam}\n\n`
    })

    await conn.sendMessage(m.chat, { text: teks.trim() }, { quoted: m })

  } catch (e) {
    console.error(e)
    m.reply('Gagal mencari font di Google Fonts. Coba lagi nanti.')
  }
}

handler.help = ['fontsearch <text>']
handler.tags = ['tools']
handler.command = /^fontsearch$/i
handler.limit = true

export default handler
