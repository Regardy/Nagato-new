import fetch from 'node-fetch'

const VERCEL_BASE_URL = 'https://qobuz-dl-lilac.vercel.app'

async function getAudioUrl(trackId, quality = 6) {
  let url = `${VERCEL_BASE_URL}/api/download-music?track_id=${trackId}&quality=${quality}`
  let res = await fetch(url)
  let json = await res.json()
  return json?.url || json?.data?.url || json
}

let handler = async (m, { conn, text, command }) => {
  await m.react('🎵')

  if (!text) {
    return conn.reply(
      m.chat,
      `*Penggunaan Command :*\n\n` +
      `• *Lagu (Default 16-Bit):* .qobuz <judul>\n` +
      `• *Lagu (Hi-Res 24-Bit):* .qobuz <judul> --24bit\n\n` +
      `• *Album (Default 16-Bit):* .album <judul>\n` +
      `• *Album (Hi-Res 24-Bit):* .album <judul> --24bit`,
      m
    )
  }

  // Default quality 6 = 16-Bit FLAC
  let quality = 6 
  let cleanText = text

  // Cek kalau user minta 24-Bit
  if (text.includes('--24bit') || text.includes('--hires')) {
    quality = 7 // 24-Bit Hi-Res FLAC
    cleanText = text.replace(/--(24bit|hires)/i, '').trim()
  }

  let isAlbum = command === 'album'
  let bitInfo = quality === 7 ? '24-Bit Hi-Res' : '16-Bit'

  // ==========================================
  // 1. PLAY (SINGLE TRACK)
  // ==========================================
  if (!isAlbum) {
    try {
      let searchUrl = `${VERCEL_BASE_URL}/api/get-music?q=${encodeURIComponent(cleanText)}&offset=0`
      let searchRes = await fetch(searchUrl)
      let searchJson = await searchRes.json()

      let tracks = searchJson?.data?.tracks?.items || searchJson?.tracks?.items
      if (!tracks || tracks.length === 0) return conn.reply(m.chat, '❌ Lagu tidak ditemukan!', m)

      let topTrack = tracks[0]
      let trackTitle = `${topTrack.title} - ${topTrack.performer?.name || 'Unknown'}`

      await conn.reply(m.chat, `🎵 *${trackTitle}*\n⚙️ Format: *FLAC ${bitInfo}*\n⏳ Memproses audio...`, m)

      let audioUrl = await getAudioUrl(topTrack.id, quality)
      if (!audioUrl) return conn.reply(m.chat, '❌ Gagal mengambil link audio.', m)

      // Dikirim sebagai document agar file FLAC tidak terkompresi WA
      await conn.sendMessage(m.chat, {
        document: { url: audioUrl },
        mimetype: 'audio/x-flac',
        fileName: `${trackTitle}.flac`
      }, { quoted: m })

    } catch (err) {
      console.error(err)
      conn.reply(m.chat, '❌ Terjadi kesalahan saat memproses lagu.', m)
    }
  }

  // ==========================================
  // 2. ALBUM
  // ==========================================
  if (isAlbum) {
    try {
      let searchUrl = `${VERCEL_BASE_URL}/api/get-music?q=${encodeURIComponent(cleanText)}&offset=0`
      let searchRes = await fetch(searchUrl)
      let searchJson = await searchRes.json()

      let albums = searchJson?.data?.albums?.items || searchJson?.albums?.items
      if (!albums || albums.length === 0) return conn.reply(m.chat, '❌ Album tidak ditemukan!', m)

      let topAlbum = albums[0]
      let albumTitle = `${topAlbum.title} - ${topAlbum.artist?.name || 'Unknown'}`

      await conn.reply(m.chat, `💿 Album: *${albumTitle}*\n⚙️ Format: *FLAC ${bitInfo}*\n⏳ Mengambil tracklist...`, m)

      let albumDetailUrl = `${VERCEL_BASE_URL}/api/get-album?album_id=${topAlbum.id}`
      let albumRes = await fetch(albumDetailUrl)
      let albumJson = await albumRes.json()

      let tracks = albumJson?.data?.tracks?.items || albumJson?.tracks?.items
      if (!tracks || tracks.length === 0) return conn.reply(m.chat, '❌ Tidak ada lagu di album ini.', m)

      await conn.reply(m.chat, `📦 Total *${tracks.length}* lagu. Mengirim...`, m)

      for (let i = 0; i < tracks.length; i++) {
        let track = tracks[i]
        try {
          let audioUrl = await getAudioUrl(track.id, quality)

          if (audioUrl) {
            await conn.sendMessage(m.chat, {
              document: { url: audioUrl },
              mimetype: 'audio/x-flac',
              fileName: `${i + 1}. ${track.title}.flac`
            }, { quoted: m })
          }

          // Delay 3 detik per lagu
          await new Promise(resolve => setTimeout(resolve, 3000))
        } catch (e) {
          console.error(`Gagal download track ${track.title}:`, e)
        }
      }

    } catch (err) {
      console.error(err)
      conn.reply(m.chat, '❌ Terjadi kesalahan saat memproses album.', m)
    }
  }
}

handler.help = ['qobuz', 'album']
handler.tags = ['downloader']
handler.command = /^(play|album)$/i
handler.limit = true

export default handler
