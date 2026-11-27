import { sticker, addExif, isWebp } from '../lib/sticker.js'
import uploadFile from '../lib/uploadFile.js'
import { Sticker } from 'wa-sticker-formatter'
import * as Jimp from 'jimp';
import { spawn } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'
import { tmpdir } from 'os'

let handler = async (m, { conn, args, usedPrefix, command }) => {
  // function react lokal khusus di plugin ini
  const react = async (emoji) => {
    try {
      await conn.sendMessage(m.chat, {
        react: {
          text: emoji,
          key: m.key
        }
      })
    } catch (e) {
      console.error('❌ Gagal kirim reaction:', e)
    }
  }

  try {
    await react('🕒') // reaction mulai

    let q = m.quoted ? m.quoted : m
    let mime = (q.msg || q).mimetype || q.mediaType || ''

    if (/video/g.test(mime)) {
      if ((q.msg || q).seconds > 10) {
        await react('❌')
        return m.reply('Maksimal 10 detik')
      }

      let img = await q.download?.()
      if (!img) throw `Balas video dengan *${usedPrefix + command}*`

      // Resize video to 1:1 aspect ratio
      img = await resizeMediaToSquare(img, mime)

      let stiker = false
      try {
        stiker = await sticker(img, false, global.stickpack, global.stickauth)
      } catch (e) {
        console.error(e)
      } finally {
        if (!stiker) {
          let out = await uploadFile(img)
          stiker = await sticker(false, out, global.stickpack, global.stickauth)
        }
      }

      await conn.sendFile(m.chat, stiker, 'sticker.webp', '', m)
      await react('✨')

    } else if (/image/g.test(mime)) {
      let [packname, ...authorArr] = args.join` `.split`|`
      packname = packname || global.stickpack
      let author = authorArr.join`|` || global.stickauth

      let img = await q.download?.()
      
      // Resize image to 1:1 aspect ratio
      img = await resizeMediaToSquare(img, mime)
      
      let stiker = false
      try {
        stiker = isWebp(img)
          ? await addExif(img, packname, author)
          : await createSticker(img, false, packname, author)
      } catch (e) {
        console.error(e)
      } finally {
        if (!stiker) {
          stiker = await createSticker(img, false, packname, author)
        }
      }

      await conn.sendFile(m.chat, stiker, 'sticker.webp', '', m)
      await react('✨')

    } else {
      await react('❌')
      m.reply(`Balas gambar atau video dengan command *${usedPrefix + command}*`)
    }

  } catch (e) {
    console.error(e)
    await react('❌')
    m.reply('❌ Terjadi kesalahan')
  }
}

handler.help = ['sticker [packname|author]']
handler.tags = ['sticker']
handler.command = /^s(tic?ker)?(gif)?$/i
handler.register = false

export default handler

// function untuk resize media agar 1:1 aspect ratio (square)
async function resizeMediaToSquare(buffer, mime) {
  try {
    if (/image\/gif/.test(mime)) {
      // Handle GIF dengan ffmpeg
      return await resizeGifToSquare(buffer)
    } else if (/image/.test(mime)) {
      // Handle image statis dengan Jimp
      return await resizeImageToSquare(buffer)
    } else if (/video/.test(mime)) {
      // Handle video dengan ffmpeg
      return await resizeVideoToSquare(buffer)
    }
    return buffer
  } catch (e) {
    console.error('Gagal resize media:', e)
    return buffer
  }
}


// Resize gambar statis ke 512x512 dengan background TRANSPARAN
async function resizeImageToSquare(buffer) {
	try {
		// Trik TKJ: Deteksi otomatis format Jimp berdasarkan versi module yang terinstall
		let JimpClient = typeof Jimp.read === 'function' ? Jimp : (Jimp.Jimp || Jimp);
		
		let image = await JimpClient.read(buffer)
		let w = image.bitmap.width
		let h = image.bitmap.height
		
		if (w === h) return buffer
		
		if (w > h) {
			image.resize(512, JimpClient.AUTO)
		} else {
			image.resize(JimpClient.AUTO, 512)
		}
		
		// Canvas transparan
		let canvas = new JimpClient(512, 512, 0x00000000)
		
		let x = Math.floor((512 - image.bitmap.width) / 2)
		let y = Math.floor((512 - image.bitmap.height) / 2)
		
		canvas.composite(image, x, y)
		return await canvas.toBufferAsync('image/png')
	} catch (e) {
		console.error('Error resize image:', e)
		return buffer
	}
}

// Resize GIF ke 512x512 dengan ffmpeg
async function resizeGifToSquare(buffer) {
  return new Promise((resolve, reject) => {
    try {
      const tempDir = tmpdir()
      const inputPath = path.join(tempDir, `input_${Date.now()}.gif`)
      const outputPath = path.join(tempDir, `output_${Date.now()}.gif`)
      
      fs.writeFileSync(inputPath, buffer)
      
      const args = [
        '-i', inputPath,
        '-vf', 'scale=512:512:flags=lanczos:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=white',
        '-y',
        outputPath
      ]
      
      const ffmpeg = spawn('ffmpeg', args)
      
      ffmpeg.on('close', (code) => {
        try {
          if (code === 0) {
            const result = fs.readFileSync(outputPath)
            fs.unlinkSync(inputPath)
            fs.unlinkSync(outputPath)
            resolve(result)
          } else {
            fs.unlinkSync(inputPath)
            reject('FFmpeg error')
          }
        } catch (e) {
          reject(e)
        }
      })
      
      ffmpeg.on('error', (err) => {
        reject(err)
      })
    } catch (e) {
      reject(e)
    }
  })
}

// Resize Video ke 512x512 dengan ffmpeg
async function resizeVideoToSquare(buffer) {
  return new Promise((resolve, reject) => {
    try {
      const tempDir = tmpdir()
      const inputPath = path.join(tempDir, `input_${Date.now()}.mp4`)
      const outputPath = path.join(tempDir, `output_${Date.now()}.mp4`)
      
      fs.writeFileSync(inputPath, buffer)
      
      const args = [
        '-i', inputPath,
        '-vf', 'scale=512:512:flags=lanczos:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black',
        '-y',
        '-c:a', 'aac',
        '-b:a', '128k',
        outputPath
      ]
      
      const ffmpeg = spawn('ffmpeg', args)
      
      ffmpeg.on('close', (code) => {
        try {
          if (code === 0) {
            const result = fs.readFileSync(outputPath)
            fs.unlinkSync(inputPath)
            fs.unlinkSync(outputPath)
            resolve(result)
          } else {
            fs.unlinkSync(inputPath)
            reject('FFmpeg error')
          }
        } catch (e) {
          reject(e)
        }
      })
      
      ffmpeg.on('error', (err) => {
        reject(err)
      })
    } catch (e) {
      reject(e)
    }
  })
}

// function bikin stiker manual
async function createSticker(img, url, packName, authorName, quality = 70) {
  let stickerMetadata = {
    type: 'full',
    pack: packName,
    author: authorName,
    quality
  }
  return (new Sticker(img ? img : url, stickerMetadata)).toBuffer()
}