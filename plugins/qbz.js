
import fetch from 'node-fetch'
import archiver from 'archiver'
import Metaflac from 'metaflac-js2'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const VERCEL_BASE_URL = 'https://qobuz-dl-lilac.vercel.app'
const TMP_DIR = path.join(__dirname, '../tmp')

// ============================================================
// CONFIG
// ============================================================

const QUALITY = {
  LOSSLESS_16: 6,
  HIRES_24: 7,
}

const REQUEST_DELAY = 800

// ============================================================
// UTILITIES
// ============================================================

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function sanitizeFileName(name = 'Unknown') {
  return String(name)
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180)
}

async function fetchJson(url) {
  const response = await fetch(url)

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} - ${response.statusText}`)
  }

  return response.json()
}

async function fetchBuffer(url) {
  const response = await fetch(url)

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} - ${response.statusText}`)
  }

  return Buffer.from(await response.arrayBuffer())
}

// ============================================================
// QOBUZ API
// ============================================================

async function getAudioUrl(trackId, quality = QUALITY.LOSSLESS_16) {
  try {
    const url =
      `${VERCEL_BASE_URL}/api/download-music` +
      `?track_id=${encodeURIComponent(trackId)}` +
      `&quality=${quality}`

    const json = await fetchJson(url)

    return (
      json?.url ||
      json?.data?.url ||
      (typeof json === 'string' ? json : null)
    )
  } catch (error) {
    console.error(`Gagal mengambil URL audio ${trackId}:`, error)
    return null
  }
}

async function searchMusic(query) {
  const url =
    `${VERCEL_BASE_URL}/api/get-music` +
    `?q=${encodeURIComponent(query)}` +
    `&offset=0`

  return fetchJson(url)
}

async function getAlbum(albumId) {
  const url =
    `${VERCEL_BASE_URL}/api/get-album` +
    `?album_id=${encodeURIComponent(albumId)}`

  return fetchJson(url)
}

// ============================================================
// LRCLIB
// ============================================================

async function getSyncedLyrics(trackTitle, artistName, durationSec) {
  try {
    const url =
      `https://lrclib.net/api/get` +
      `?track_name=${encodeURIComponent(trackTitle)}` +
      `&artist_name=${encodeURIComponent(artistName)}` +
      `&duration=${Math.round(durationSec || 0)}`

    const response = await fetch(url)

    if (!response.ok) return null

    const json = await response.json()

    return json?.syncedLyrics || null
  } catch (error) {
    console.error(
      `Gagal mengambil lyrics: ${trackTitle} - ${artistName}`,
      error
    )

    return null
  }
}

// ============================================================
// COVER ART
// ============================================================

async function getCoverBuffer(coverUrl) {
  if (!coverUrl) return null

  try {
    return await fetchBuffer(coverUrl)
  } catch (error) {
    console.error('Gagal mengambil cover art:', error)
    return null
  }
}

// ============================================================
// METADATA
// ============================================================

function normalizePerformers(performers, fallbackArtist) {
  if (!performers) return fallbackArtist

  if (Array.isArray(performers)) {
    return performers
      .map(item => {
        if (typeof item === 'string') return item
        return item?.name || item?.performer?.name || ''
      })
      .filter(Boolean)
      .join(', ') || fallbackArtist
  }

  if (typeof performers === 'object') {
    return performers.name || fallbackArtist
  }

  return String(performers)
}

function buildMetadata(track, album, albumTitle, artistName, trackTotal) {
  const artist =
    track?.performer?.name ||
    track?.artist?.name ||
    artistName ||
    'Unknown Artist'

  const maximumBitDepth = Number(track?.maximum_bit_depth || 0)
  const maximumSamplingRate = Number(
    track?.maximum_sampling_rate || 0
  )

  return {
    title: track?.title || 'Unknown Title',
    version: track?.version || '',

    artist,

    albumArtist:
      album?.artist?.name ||
      artistName ||
      artist,

    album:
      albumTitle ||
      album?.title ||
      track?.album?.title ||
      'Unknown Album',

    trackNumber:
      track?.track_number ||
      1,

    trackTotal:
      trackTotal ||
      album?.tracks_count ||
      1,

    discNumber:
      track?.media_number ||
      1,

    discTotal:
      album?.media_count ||
      1,

    genre:
      album?.genre?.name ||
      track?.genre?.name ||
      '',

    label:
      album?.label?.name ||
      track?.label?.name ||
      '',

    composer:
      track?.composer?.name ||
      '',

    performer: normalizePerformers(
      track?.performers,
      artist
    ),

    copyright:
      track?.copyright ||
      album?.copyright ||
      '',

    isrc:
      track?.isrc ||
      '',

    upc:
      album?.upc ||
      track?.upc ||
      '',

    releaseDate:
      track?.release_date_original ||
      album?.release_date_original ||
      '',

    explicit:
      Boolean(track?.parental_warning),

    sampleRate:
      maximumSamplingRate
        ? `${maximumSamplingRate * 1000}`
        : '',

    bitDepth:
      maximumBitDepth || '',

    replayGain:
      track?.audio_info?.replaygain_track_gain ||
      '',

    replayPeak:
      track?.audio_info?.replaygain_track_peak ||
      '',

    isHires:
      Boolean(
        track?.hires ||
        maximumBitDepth > 16
      ),
  }
}

// ============================================================
// FLAC METADATA
// ============================================================

async function embedFlacMetadata(
  audioBuffer,
  metadata,
  coverBuffer = null,
  syncedLyrics = null
) {
  try {
    const flac = new Metaflac(audioBuffer)

    const setTag = (key, value) => {
      if (
        value === undefined ||
        value === null ||
        value === ''
      ) {
        return
      }

      try {
        flac.setTag(`${key}=${String(value)}`)
      } catch (error) {
        console.error(`Gagal set tag ${key}:`, error)
      }
    }

    // --------------------------------------------------------
    // VORBIS COMMENTS
    // --------------------------------------------------------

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

    setTag('ORGANIZATION', metadata.label)
    setTag('PUBLISHER', metadata.label)

    setTag('COMPOSER', metadata.composer)
    setTag('PERFORMER', metadata.performer)

    setTag('COPYRIGHT', metadata.copyright)
    setTag('ISRC', metadata.isrc)

    setTag('UPC', metadata.upc)
    setTag('BARCODE', metadata.upc)

    setTag('DATE', metadata.releaseDate)

    if (metadata.releaseDate) {
      setTag(
        'YEAR',
        metadata.releaseDate.split('-')[0]
      )
    }

    setTag(
      'ITUNESADVISORY',
      metadata.explicit ? '1' : '0'
    )

    setTag('MEDIA', 'Digital Media')

    setTag('SAMPLERATE', metadata.sampleRate)
    setTag('BITSPERSAMPLE', metadata.bitDepth)

    if (metadata.replayGain) {
      setTag(
        'REPLAYGAIN_TRACK_GAIN',
        `${metadata.replayGain} dB`
      )
    }

    setTag(
      'REPLAYGAIN_TRACK_PEAK',
      metadata.replayPeak
    )

    if (metadata.isHires) {
      setTag('HIRES', '1')
    }

    // --------------------------------------------------------
    // LYRICS
    // --------------------------------------------------------

    if (syncedLyrics) {
      setTag('LYRICS', syncedLyrics)
      setTag('SYNCEDLYRICS', syncedLyrics)
    }

    // --------------------------------------------------------
    // COVER ART
    // --------------------------------------------------------

    if (coverBuffer) {
      try {
        if (
          typeof flac.importPictureFromBuffer === 'function'
        ) {
          flac.importPictureFromBuffer(coverBuffer)
        } else if (
          typeof flac.importPicture === 'function'
        ) {
          flac.importPicture(coverBuffer)
        }
      } catch (error) {
        console.error(
          'Gagal menyisipkan cover art:',
          error
        )
      }
    }

    // --------------------------------------------------------
    // EXPORT
    // --------------------------------------------------------

    if (typeof flac.getBuffer === 'function') {
      return flac.getBuffer()
    }

    if (typeof flac.save === 'function') {
      return flac.save()
    }

    if (flac.buffer) {
      return flac.buffer
    }

    return audioBuffer
  } catch (error) {
    console.error(
      'Gagal embed metadata FLAC:',
      error
    )

    // Jangan sampai audio hilang hanya karena tagging gagal
    return audioBuffer
  }
}

// ============================================================
// DOWNLOAD + TAG SINGLE TRACK
// ============================================================

async function processTrack({
  track,
  album,
  albumTitle,
  artistName,
  trackTotal,
  quality,
  coverBuffer,
}) {
  const audioUrl = await getAudioUrl(
    track.id,
    quality
  )

  if (!audioUrl) {
    throw new Error(
      `Audio URL tidak ditemukan untuk ${track.title}`
    )
  }

  const audioBuffer = await fetchBuffer(audioUrl)

  const trackArtist =
    track?.performer?.name ||
    track?.artist?.name ||
    artistName ||
    'Unknown Artist'

  const syncedLyrics = await getSyncedLyrics(
    track?.title || '',
    trackArtist,
    track?.duration || 0
  )

  const metadata = buildMetadata(
    track,
    album,
    albumTitle,
    artistName,
    trackTotal
  )

  const taggedBuffer = await embedFlacMetadata(
    audioBuffer,
    metadata,
    coverBuffer,
    syncedLyrics
  )

  return {
    buffer: taggedBuffer,
    lyrics: syncedLyrics,
    metadata,
  }
}

// ============================================================
// COMMAND HANDLER
// ============================================================

const handler = async (m, { conn, text, command }) => {
  await m.react('🎵')

  if (!text) {
    return conn.reply(
      m.chat,
      `*Penggunaan Command :*

• *Lagu (Default 16-Bit):* .qobuz <judul>
• *Lagu (Hi-Res 24-Bit):* .qobuz <judul> --24bit

• *Album ZIP (Default 16-Bit):* .album <judul>
• *Album ZIP (Hi-Res 24-Bit):* .album <judul> --24bit`,
      m
    )
  }

  // ----------------------------------------------------------
  // QUALITY
  // ----------------------------------------------------------

  let quality = QUALITY.LOSSLESS_16
  let cleanText = text.trim()

  if (
    /--(?:24bit|hires)/i.test(cleanText)
  ) {
    quality = QUALITY.HIRES_24

    cleanText = cleanText
      .replace(/--(?:24bit|hires)/gi, '')
      .trim()
  }

  const bitInfo =
    quality === QUALITY.HIRES_24
      ? '24-Bit Hi-Res'
      : '16-Bit'

  // ==========================================================
  // QOBUZ SINGLE
  // ==========================================================

  if (command === 'qobuz') {
    try {
      const searchJson = await searchMusic(cleanText)

      const tracks =
        searchJson?.data?.tracks?.items ||
        searchJson?.tracks?.items

      if (!tracks?.length) {
        return conn.reply(
          m.chat,
          '❌ Lagu tidak ditemukan!',
          m
        )
      }

      const track = tracks[0]

      const title =
        track?.title ||
        'Unknown Title'

      const artist =
        track?.performer?.name ||
        track?.album?.artist?.name ||
        'Unknown Artist'

      const album =
        track?.album?.title ||
        'Single'

      const coverUrl =
        track?.album?.image?.large ||
        track?.album?.image?.small ||
        ''

      const coverBuffer =
        await getCoverBuffer(coverUrl)

      const result = await processTrack({
        track,
        album: track?.album,
        albumTitle: album,
        artistName: artist,
        trackTotal:
          track?.album?.tracks_count || 1,
        quality,
        coverBuffer,
      })

      const fileName =
        `${sanitizeFileName(title)} - ` +
        `${sanitizeFileName(artist)}.flac`

      await conn.sendMessage(
        m.chat,
        {
          document: result.buffer,
          mimetype: 'audio/flac',
          fileName,
        },
        { quoted: m }
      )
    } catch (error) {
      console.error(
        'Qobuz single error:',
        error
      )

      await conn.reply(
        m.chat,
        '❌ Terjadi kesalahan saat memproses lagu.',
        m
      )
    }

    return
  }

  // ==========================================================
  // QOBUZ ALBUM
  // ==========================================================

  if (command === 'album') {
    let zipFilePath = ''

    try {
      const searchJson =
        await searchMusic(cleanText)

      const albums =
        searchJson?.data?.albums?.items ||
        searchJson?.albums?.items

      if (!albums?.length) {
        return conn.reply(
          m.chat,
          '❌ Album tidak ditemukan!',
          m
        )
      }

      const topAlbum = albums[0]

      const albumTitle =
        topAlbum?.title ||
        'Unknown Album'

      const artistName =
        topAlbum?.artist?.name ||
        'Unknown Artist'

      const coverUrl =
        topAlbum?.image?.large ||
        topAlbum?.image?.small ||
        ''

      await conn.reply(
        m.chat,
        `💿 Album: *${albumTitle} - ${artistName}*
⚙️ Format: *FLAC ${bitInfo}*
⏳ Memproses tagging, unduhan & membuat ZIP...`,
        m
      )

      const albumJson =
        await getAlbum(topAlbum.id)

      const tracks =
        albumJson?.data?.tracks?.items ||
        albumJson?.tracks?.items

      if (!tracks?.length) {
        return conn.reply(
          m.chat,
          '❌ Tidak ada lagu di album ini.',
          m
        )
      }

      // --------------------------------------------------------
      // TEMP DIRECTORY
      // --------------------------------------------------------

      await fs.promises.mkdir(
        TMP_DIR,
        { recursive: true }
      )

      zipFilePath = path.join(
        TMP_DIR,
        `album_${Date.now()}_${Math.random()
          .toString(36)
          .slice(2, 8)}.zip`
      )

      // --------------------------------------------------------
      // COVER HANYA DOWNLOAD SEKALI
      // --------------------------------------------------------

      const coverBuffer =
        await getCoverBuffer(coverUrl)

      // --------------------------------------------------------
      // ZIP STREAM
      // --------------------------------------------------------

   const outputStream = fs.createWriteStream(zipFilePath)

const archive = archiver('zip', {
  zlib: { level: 5 }
})

archive.on('warning', err => {
  if (err.code === 'ENOENT') {
    console.warn('[ZIP WARNING]', err)
  } else {
    console.error('[ZIP WARNING]', err)
  }
})

archive.on('error', err => {
  console.error('[ZIP ERROR]', err)
  outputStream.destroy(err)
})

outputStream.on('error', err => {
  console.error('[ZIP OUTPUT ERROR]', err)
})

archive.pipe(outputStream)
      // --------------------------------------------------------
      // PROCESS TRACKS
      // --------------------------------------------------------

      for (let i = 0; i < tracks.length; i++) {
        const track = tracks[i]

        try {
          console.log(
            `[QOBUZ] Processing ${i + 1}/${tracks.length}: ${track.title}`
          )

          const result =
            await processTrack({
              track,
              album: topAlbum,
              albumTitle,
              artistName,
              trackTotal: tracks.length,
              quality,
              coverBuffer,
            })

          const trackNumber =
            String(
              track?.track_number ||
              i + 1
            ).padStart(2, '0')

          const fileName =
            `${trackNumber}. ` +
            `${sanitizeFileName(track.title)}.flac`

          archive.append(
            result.buffer,
            {
              name: fileName,
            }
          )

          // ------------------------------------------------------
          // LRC FILE
          // ------------------------------------------------------

          if (result.lyrics) {
            const lrcName =
              `${trackNumber}. ` +
              `${sanitizeFileName(track.title)}.lrc`

            archive.append(
              Buffer.from(
                result.lyrics,
                'utf8'
              ),
              {
                name: lrcName,
              }
            )
          }

          // Delay untuk mengurangi kemungkinan rate-limit
          if (i < tracks.length - 1) {
            await sleep(REQUEST_DELAY)
          }
        } catch (error) {
          console.error(
            `Gagal memproses lagu "${track?.title}":`,
            error
          )

          // Lanjut ke lagu berikutnya
        }
      }

      // --------------------------------------------------------
      // FINALIZE ZIP
      // --------------------------------------------------------

    console.log('[ZIP] Finalizing...')
await new Promise((resolve, reject) => {
    outputStream.once('close', resolve)
    outputStream.once('error', reject)
    archive.once('error', reject)

    archive.finalize().catch?.(reject)
})

console.log('[ZIP] Finalized successfully')

const stat = await fs.promises.stat(zipFilePath)
console.log(
    `[ZIP] Size: ${(stat.size / 1024 / 1024).toFixed(2)} MB`
)

console.log('[WA] Sending ZIP...')

const zipBuffer = await fs.promises.readFile(zipFilePath)

await conn.sendMessage(m.chat, {
    document: zipBuffer,
    mimetype: 'application/zip',
    fileName: `${albumTitle}.zip`,
    caption: `🎵 ${albumTitle}`
})

console.log('[WA] ZIP sent successfully')
    } catch (error) {
      console.error(
        'Qobuz album error:',
        error
      )

      await conn.reply(
        m.chat,
        '❌ Terjadi kesalahan saat memproses album ZIP.',
        m
      )
    } finally {
      // --------------------------------------------------------
      // DELETE TEMP ZIP
      // --------------------------------------------------------

      if (
        zipFilePath &&
        fs.existsSync(zipFilePath)
      ) {
        try {
          await fs.promises.unlink(
            zipFilePath
          )
        } catch (error) {
          console.error(
            'Gagal menghapus temporary ZIP:',
            error
          )
        }
      }
    }
  }
}

// ============================================================
// HANDLER CONFIG
// ============================================================

handler.help = [
  'qobuz',
  'album',
]

handler.tags = [
  'downloader',
]

handler.command =
  /^(qobuz|album)$/i

handler.limit = true

export default handler

