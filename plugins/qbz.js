import fetch from 'node-fetch'

const VERCEL_BASE_URL = 'https://qobuz-dl-lilac.vercel.app'

// Helper untuk ambil direct download link dari /api/download-music
async function getAudioUrl(trackId, quality = 5) {
  let url = `${VERCEL_BASE_URL}/api/download-music?track_id=${trackId}&quality=${quality}`
  let res = await fetch(url)
  let json = await res.json()
  return json?.url || json?.data?.url || json
}

let handler = async (m, { conn, text, command }) => {
  await m.react('🎵')

  if (!text) {
    return conn.reply(m.chat, `*Example :* .${command} NIKI Nicole`, m)
  }

  // ==========================================
  // 1. FITUR PLAY / QOBUZ (SINGLE TRACK BY NAME)
  // ==========================================
  if (command === 'qobuz') {
    try {
      // Cari lagu di /api/get-music
      let searchUrl = `${VERCEL_BASE_URL}/api/get-music?q=${encodeURIComponent(text)}&offset=0`
      let searchRes = await fetch(searchUrl)
      let searchJson = await searchRes.json()

      let tracks = searchJson?.data?.tracks?.items || searchJson?.tracks?.items
      if (!tracks || tracks.length === 0) {
        return conn.reply(m.chat, '❌ Lagu tidak ditemukan!', m)
      }

      let topTrack = tracks[0]
      let trackTitle = `${topTrack.title} - ${topTrack.performer?.name || 'Unknown'}`

      await conn.reply(m.chat, `🎵 Ditemukan: *${trackTitle}*\n⏳ Memproses audio...`, m)

      // Ambil link download MP3
      let audioUrl = await getAudioUrl(topTrack.id, 5)
      if (!audioUrl) return conn.reply(m.chat, '❌ Gagal mendapatkan link audio.', m)

      // Kirim Audio ke Chat
      await conn.sendMessage(m.chat, {
        audio: { url: audioUrl },
        mimetype: 'audio/mp4',
        fileName: `${trackTitle}.mp3`
      }, { quoted: m })

    } catch (err) {
      console.error(err)
      conn.reply(m.chat, '❌ Terjadi kesalahan saat memproses lagu.', m)
    }
  }

  // ==========================================
  // 2. FITUR ALBUM (FULL TRACKLIST DOWNLOAD)
  // ==========================================
  if (command === 'album') {
    try {
      // Cari Album di /api/get-music
      let searchUrl = `${VERCEL_BASE_URL}/api/get-music?q=${encodeURIComponent(text)}&offset=0`
      let searchRes = await fetch(searchUrl)
      let searchJson = await searchRes.json()

      let albums = searchJson?.data?.albums?.items || searchJson?.albums?.items
      if (!albums || albums.length === 0) {
        return conn.reply(m.chat, '❌ Album tidak ditemukan!', m)
      }

      let topAlbum = albums[0]
      let albumTitle = `${topAlbum.title} - ${topAlbum.artist?.name || 'Unknown'}`

      await conn.reply(m.chat, `💿 Album Ditemukan: *${albumTitle}*\n⏳ Mengambil tracklist...`, m)

      // Ambil daftar track dari /api/get-album
      let albumDetailUrl = `${VERCEL_BASE_URL}/api/get-album?album_id=${topAlbum.id}`
      let albumRes = await fetch(albumDetailUrl)
      let albumJson = await albumRes.json()

      let tracks = albumJson?.data?.tracks?.items || albumJson?.tracks?.items
      if (!tracks || tracks.length === 0) {
        return conn.reply(m.chat, '❌ Tidak ada lagu di dalam album ini.', m)
      }

      await conn.reply(m.chat, `📦 Total *${tracks.length}* lagu. Mengirim satu per satu...`, m)

      // Looping kirim per lagu
      for (let i = 0; i < tracks.length; i++) {
        let track = tracks[i]
        try {
          let audioUrl = await getAudioUrl(track.id, 5)

          if (audioUrl) {
            await conn.sendMessage(m.chat, {
              audio: { url: audioUrl },
              mimetype: 'audio/mp4',
              fileName: `${i + 1}. ${track.title}.mp3`
            }, { quoted: m })
          }

          // Delay 3 detik per lagu agar aman dari spam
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
handler.tags = ['downloader', 'internet']
handler.command = /^(play|qobuz|album)$/i
handler.limit = true

export default handler
