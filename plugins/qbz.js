import fetch from 'node-fetch'
import archiver from 'archiver'
import Metaflac from 'metaflac-js'
import { Writable } from 'stream'

const VERCEL_BASE_URL = 'https://qobuz-dl-lilac.vercel.app'

// Helper untuk ambil URL audio dari Vercel (Quality 6 = 16-Bit, Quality 7 = 24-Bit Hi-Res)
async function getAudioUrl(trackId, quality = 6) {
  try {
    let url = `${VERCEL_BASE_URL}/api/download-music?track_id=${trackId}&quality=${quality}`
    let res = await fetch(url)
    let json = await res.json()
    return json?.url || json?.data?.url || (typeof json === 'string' ? json : null)
  } catch (e) {
    console.error('Gagal mengambil URL Audio:', e)
    return null
  }
}

// Helper untuk cari lirik ter-sinkronisasi (.lrc) dari LRCLIB
async function getSyncedLyrics(trackTitle, artistName, durationSec) {
  try {
    let url = `https://lrclib.net/api/get?track_name=${encodeURIComponent(trackTitle)}&artist_name=${encodeURIComponent(artistName)}&duration=${Math.round(durationSec)}`
    let res = await fetch(url)
    if (!res.ok) return null
    let json = await res.json()
    return json.syncedLyrics || json.plainLyrics || null
  } catch (e) {
    return null
  }
}

// Helper untuk Inject Metadata Super Lengkap & Cover Art ke dalam Buffer FLAC (Fixed untuk metaflac-js)
import flacTagger from 'flac-tagger'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// Helper untuk Inject Metadata Super Lengkap & Cover Art menggunakan flac-tagger
async function embedFlacMetadata(audioBuffer, metadata, coverUrl, syncedLyrics) {
  // Folder temporary sementara
  const tmpDir = path.join(__dirname, '../tmp')
  if (!fs.existsSync(tmpDir)) {
    fs.mkdirSync(tmpDir, { recursive: true })
  }

  const tempFilePath = path.join(tmpDir, `temp_${Date.now()}_${Math.random().toString(36).substring(7)}.flac`)

  try {
    // 1. Tulis buffer audio mentah ke file sementara
    await fs.promises.writeFile(tempFilePath, audioBuffer)

    // 2. Siapkan Objek Tag Map (Vorbis Comment)
    const tagMap = {}
    const setTag = (key, val) => {
      if (val !== undefined && val !== null && val !== '') {
        tagMap[key] = String(val)
      }
    }

    // --- BASIC TAGS ---
    setTag('TITLE', metadata.title)
    setTag('VERSION', metadata.version)
    setTag('ARTIST', metadata.artist)
    setTag('ALBUMARTIST', metadata.albumArtist)
    setTag('ALBUM', metadata.album)
    setTag('TRACKNUMBER', metadata.trackNumber)
    setTag('TRACKTOTAL', metadata.trackTotal)
    setTag('DISCNUMBER', metadata.discNumber)
    setTag('DISCTOTAL', metadata.discTotal)
    setTag('GENRE', metadata.genre)

    // --- PUBLISHING & CREDITS ---
    setTag('ORGANIZATION', metadata.label)
    setTag('PUBLISHER', metadata.label)
    setTag('COMPOSER', metadata.composer)
    setTag('PERFORMER', metadata.performer)
    setTag('COPYRIGHT', metadata.copyright)
    setTag('ISRC', metadata.isrc)
    setTag('UPC', metadata.upc)
    setTag('BARCODE', metadata.upc)
    setTag('DATE', metadata.releaseDate)
    if (metadata.releaseDate) setTag('YEAR', metadata.releaseDate.split('-')[0])
    setTag('ITUNESADVISORY', metadata.explicit ? '1' : '0')
    setTag('MEDIA', 'Digital Media')

    // --- TECHNICAL AUDIO ---
    setTag('SAMPLERATE', metadata.sampleRate)
    setTag('BITSPERSAMPLE', metadata.bitDepth)
    setTag('REPLAYGAIN_TRACK_GAIN', metadata.replayGain ? `${metadata.replayGain} dB` : '')
    setTag('REPLAYGAIN_TRACK_PEAK', metadata.replayPeak)
    if (metadata.isHires) setTag('HIRES', '1')

    // --- LYRICS ---
    setTag('LYRICS', syncedLyrics)

    // 3. Ambil Cover Art jika ada
    let pictureObj = null
    if (coverUrl) {
      try {
        const imgRes = await fetch(coverUrl)
        if (imgRes.ok) {
          const arrayBuf = await imgRes.arrayBuffer()
          const imgBuffer = Buffer.from(arrayBuf)

          pictureObj = {
            pictureType: 3, // 3 = Front Cover
            mimeType: 'image/jpeg',
            description: 'Cover',
            buffer: imgBuffer
          }
        }
      } catch (errCover) {
        console.error('Gagal mengambil cover art:', errCover)
      }
    }

    // 4. Injeksi Tag dan Picture ke File FLAC
    const tagOptions = { tagMap }
    if (pictureObj) {
      tagOptions.picture = pictureObj
    }

    await flacTagger.writeTags(tempFilePath, tagOptions)

    // 5. Baca kembali file yang sudah diberi tag lengkap
    const taggedAudioBuffer = await fs.promises.readFile(tempFilePath)
    return taggedAudioBuffer

  } catch (e) {
    console.error('Gagal embed metadata FLAC via flac-tagger, mengembalikan buffer mentah:', e)
    return audioBuffer
  } finally {
    // 6. Bersihkan file sementara dari disk
    if (fs.existsSync(tempFilePath)) {
      try {
        await fs.promises.unlink(tempFilePath)
      } catch (unlinkErr) {
        console.error('Gagal menghapus temp file:', unlinkErr)
      }
    }
  }
}
let handler = async (m, { conn, text, command }) => {
  await m.react('🎵')

  if (!text) {
    return conn.reply(
      m.chat,
      `*Penggunaan Command :*\n\n` +
      `• *Lagu (Default 16-Bit):* .qobuz <judul>\n` +
      `• *Lagu (Hi-Res 24-Bit):* .qobuz <judul> --24bit\n\n` +
      `• *Album ZIP (Default 16-Bit):* .album <judul>\n` +
      `• *Album ZIP (Hi-Res 24-Bit):* .album <judul> --24bit`,
      m
    )
  }

  let quality = 6 
  let cleanText = text

  if (text.includes('--24bit') || text.includes('--hires')) {
    quality = 7
    cleanText = text.replace(/--(24bit|hires)/i, '').trim()
  }

  let bitInfo = quality === 7 ? '24-Bit Hi-Res' : '16-Bit'

  // ==========================================
  // 1. COMMAND PLAY (SINGLE TRACK)
  // ==========================================
  if (command === 'qobuz') {
    try {
      let searchUrl = `${VERCEL_BASE_URL}/api/get-music?q=${encodeURIComponent(cleanText)}&offset=0`
      let searchRes = await fetch(searchUrl)
      let searchJson = await searchRes.json()

      let tracks = searchJson?.data?.tracks?.items || searchJson?.tracks?.items
      if (!tracks || tracks.length === 0) return conn.reply(m.chat, '❌ Lagu tidak ditemukan!', m)

      let topTrack = tracks[0]
      let title = topTrack.title || 'Unknown Title'
      let artist = topTrack.artist?.name || (typeof topTrack.performer === 'string' ? topTrack.performer.split(',')[0] : topTrack.performer?.name) || 'Unknown Artist'
      let album = topTrack.album?.title || 'Single'
      let coverUrl = topTrack.album?.image?.large || topTrack.album?.image?.small || topTrack.image || ''
      let duration = topTrack.duration || 0

      let audioUrl = await getAudioUrl(topTrack.id, quality)
      if (!audioUrl) return conn.reply(m.chat, '❌ Gagal mengambil link audio.', m)

      let syncedLrc = await getSyncedLyrics(title, artist, duration)

      let rawAudioRes = await fetch(audioUrl)
      let rawAudioBuffer = await rawAudioRes.buffer()

      // Ambil String / Objektif Performer secara aman
      let performerText = typeof topTrack.performer === 'string' 
        ? topTrack.performer 
        : (topTrack.performer?.name || artist)

      // Extrak Seluruh Metadata dari Qobuz Response
      let metadataObj = {
        title: title,
        version: topTrack.version || '',
        artist: artist,
        albumArtist: topTrack.album?.artist?.name || artist,
        album: album,
        trackNumber: topTrack.track_number || 1,
        trackTotal: topTrack.album?.tracks_count || 1,
        discNumber: topTrack.media_number || 1,
        discTotal: topTrack.album?.media_count || 1,
        genre: topTrack.album?.genre?.name || topTrack.genre?.name || '',
        label: topTrack.album?.label?.name || '',
        composer: topTrack.composer?.name || '',
        performer: performerText,
        copyright: topTrack.copyright || topTrack.album?.copyright || '',
        isrc: topTrack.isrc || '',
        upc: topTrack.album?.upc || topTrack.upc || '',
        releaseDate: topTrack.release_date_original || topTrack.album?.release_date_original || (topTrack.album?.released_at ? new Date(topTrack.album.released_at * 1000).toISOString().split('T')[0] : ''),
        explicit: topTrack.parental_warning || false,
        sampleRate: topTrack.maximum_sampling_rate ? `${topTrack.maximum_sampling_rate * 1000}` : '',
        bitDepth: topTrack.maximum_bit_depth || '',
        replayGain: topTrack.audio_info?.replaygain_track_gain || '',
        replayPeak: topTrack.audio_info?.replaygain_track_peak || '',
        isHires: topTrack.hires || topTrack.hires_streamable || quality === 7
      }

      let taggedAudioBuffer = await embedFlacMetadata(rawAudioBuffer, metadataObj, coverUrl, syncedLrc)

      await conn.sendMessage(m.chat, {
        document: taggedAudioBuffer,
        mimetype: 'audio/x-flac',
        fileName: `${title} - ${artist}.flac`,
      }, { quoted: m })

    } catch (err) {
      console.error(err)
      conn.reply(m.chat, '❌ Terjadi kesalahan saat memproses lagu.', m)
    }
  } 
  
  // ==========================================
  // 2. COMMAND ALBUM (DOWNLOAD, TAGGING & ZIP)
  // ==========================================
  else if (command === 'album') {
    try {
      let searchUrl = `${VERCEL_BASE_URL}/api/get-music?q=${encodeURIComponent(cleanText)}&offset=0`
      let searchRes = await fetch(searchUrl)
      let searchJson = await searchRes.json()

      let albums = searchJson?.data?.albums?.items || searchJson?.albums?.items
      if (!albums || albums.length === 0) return conn.reply(m.chat, '❌ Album tidak ditemukan!', m)

      let topAlbum = albums[0]
      let albumTitle = topAlbum.title || 'Unknown Album'
      let artistName = topAlbum.artist?.name || 'Unknown Artist'
      let coverUrl = topAlbum.image?.large || topAlbum.cover || ''

      await conn.reply(m.chat, `💿 Album: *${albumTitle} - ${artistName}*\n⚙️ Format: *FLAC ${bitInfo}*\n⏳ Memproses tagging, unduhan & membuat ZIP...`, m)

      let albumDetailUrl = `${VERCEL_BASE_URL}/api/get-album?album_id=${topAlbum.id}`
      let albumRes = await fetch(albumDetailUrl)
      let albumJson = await albumRes.json()

      let tracks = albumJson?.data?.tracks?.items || albumJson?.tracks?.items
      if (!tracks || tracks.length === 0) return conn.reply(m.chat, '❌ Tidak ada lagu di album ini.', m)

      const archive = archiver('zip', { zlib: { level: 5 } })
      const buffers = []
      const customStream = new Writable({
        write(chunk, encoding, callback) {
          buffers.push(chunk)
          callback()
        }
      })

      archive.pipe(customStream)

      for (let i = 0; i < tracks.length; i++) {
        let track = tracks[i]
        try {
          let audioUrl = await getAudioUrl(track.id, quality)

          if (audioUrl) {
            let audioRes = await fetch(audioUrl)
            let rawAudioBuffer = await audioRes.buffer()
            let trackNum = String(track.track_number || (i + 1)).padStart(2, '0')

            let trackArtist = track.artist?.name || (typeof track.performer === 'string' ? track.performer.split(',')[0] : track.performer?.name) || artistName
            let syncedLrc = await getSyncedLyrics(track.title, trackArtist, track.duration || 0)

            let performerText = typeof track.performer === 'string' 
              ? track.performer 
              : (track.performer?.name || trackArtist)

            let metadataObj = {
              title: track.title,
              version: track.version || '',
              artist: trackArtist,
              albumArtist: topAlbum.artist?.name || artistName,
              album: albumTitle,
              trackNumber: track.track_number || (i + 1),
              trackTotal: tracks.length,
              discNumber: track.media_number || 1,
              discTotal: topAlbum.media_count || 1,
              genre: topAlbum.genre?.name || track.genre?.name || '',
              label: topAlbum.label?.name || '',
              composer: track.composer?.name || '',
              performer: performerText,
              copyright: track.copyright || topAlbum.copyright || '',
              isrc: track.isrc || '',
              upc: topAlbum.upc || track.upc || '',
              releaseDate: track.release_date_original || topAlbum.release_date_original || (topAlbum.released_at ? new Date(topAlbum.released_at * 1000).toISOString().split('T')[0] : ''),
              explicit: track.parental_warning || false,
              sampleRate: track.maximum_sampling_rate ? `${track.maximum_sampling_rate * 1000}` : '',
              bitDepth: track.maximum_bit_depth || '',
              replayGain: track.audio_info?.replaygain_track_gain || '',
              replayPeak: track.audio_info?.replaygain_track_peak || '',
              isHires: track.hires || track.hires_streamable || quality === 7
            }

            let taggedAudioBuffer = await embedFlacMetadata(rawAudioBuffer, metadataObj, coverUrl, syncedLrc)

            let fileName = `${trackNum}. ${track.title}.flac`
            archive.append(taggedAudioBuffer, { name: fileName })

            if (syncedLrc) {
              archive.append(Buffer.from(syncedLrc, 'utf-8'), { name: `${trackNum}. ${track.title}.lrc` })
            }
          }

          await new Promise(resolve => setTimeout(resolve, 1500))
        } catch (e) {
          console.error(`Gagal memproses lagu ${track.title}:`, e)
        }
      }

      await archive.finalize()

      await new Promise(resolve => customStream.on('finish', resolve))
      let zipBuffer = Buffer.concat(buffers)

      await conn.sendMessage(m.chat, {
        document: zipBuffer,
        mimetype: 'application/zip',
        fileName: `${albumTitle} - ${artistName} [FLAC ${bitInfo}].zip`,
      }, { quoted: m })

    } catch (err) {
      console.error(err)
      conn.reply(m.chat, '❌ Terjadi kesalahan saat memproses album ZIP.', m)
    }
  }
}

handler.help = ['qobuz', 'album']
handler.tags = ['downloader']
handler.command = /^(qobuz|album)$/i
handler.limit = true

export default handler
