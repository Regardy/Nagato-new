/*
Name : Smeme
Type : Plugins Esm
Sumber : https://whatsapp.com/channel/0029VaylUlU77qVT3vDPjv11

Meme dibuat sepenuhnya lokal (canvas + ffmpeg), tanpa upload ke pihak ketiga.
*/

import canvasPkg from 'canvas'
import { fileURLToPath } from 'url'
import { sticker } from '../lib/sticker.js'

const { createCanvas, loadImage, GlobalFonts } = canvasPkg

try {
  GlobalFonts.registerFromPath(fileURLToPath(new URL('../src/font/Roboto-Black.ttf', import.meta.url)), 'MemeFont')
} catch { /* pakai font sans-serif bawaan kalau file font hilang */ }

function wrapLines(ctx, text, maxWidth) {
  const words = String(text).trim().split(/\s+/)
  const lines = []
  let line = ''
  for (const word of words) {
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      line = word
    } else line = test
  }
  if (line) lines.push(line)
  return lines
}

function fitText(ctx, text, maxWidth, maxHeight, baseSize) {
  let size = baseSize
  let lines = []
  while (size > 12) {
    ctx.font = `${size}px MemeFont, sans-serif`
    lines = wrapLines(ctx, text, maxWidth)
    if (lines.length * size * 1.1 <= maxHeight) break
    size -= 2
  }
  return { size, lines }
}

function drawTextBlock(ctx, text, width, height, top) {
  if (!text || !text.trim()) return
  const maxWidth = width * 0.92
  const maxHeight = height * 0.42
  const baseSize = Math.min(100, Math.max(20, Math.round(width / 8)))
  const { size, lines } = fitText(ctx, text.toUpperCase(), maxWidth, maxHeight, baseSize)
  const lineHeight = size * 1.1
  const pad = Math.round(height * 0.025)
  const startY = top ? pad : height - pad - lines.length * lineHeight

  ctx.font = `${size}px MemeFont, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.lineJoin = 'round'
  ctx.miterLimit = 2
  ctx.lineWidth = Math.max(2, Math.round(size * 0.12))
  ctx.strokeStyle = '#000000'
  ctx.fillStyle = '#ffffff'
  lines.forEach((line, i) => {
    const y = startY + i * lineHeight
    ctx.strokeText(line, width / 2, y)
    ctx.fillText(line, width / 2, y)
  })
}

async function makeMeme(buffer, atas, bawah) {
  const img = await loadImage(buffer)
  const scale = Math.min(1, 1024 / Math.max(img.width, img.height))
  const width = Math.max(1, Math.round(img.width * scale))
  const height = Math.max(1, Math.round(img.height * scale))
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0, width, height)
  drawTextBlock(ctx, atas, width, height, true)
  drawTextBlock(ctx, bawah, width, height, false)
  return canvas.toBuffer('image/png')
}

let handler = async (m, { conn, text, usedPrefix, command }) => {
  let [atas, bawah] = (text || '').split`|`
  let q = m.quoted ? m.quoted : m
  let mime = (q.msg || q).mimetype || ''
  if (!mime)
    throw `Balas media dengan perintah\n\n${usedPrefix + command} <teks atas>|<teks bawah>`
  m.react('🕒')
  const media = await q.download()
  if (!media) throw 'Gagal mengunduh media.'

  let stiker
  if (mime.startsWith('image/')) {
    stiker = await sticker(await makeMeme(media, atas, bawah), false, global.stickpack, global.stickauth)
  } else {
    stiker = await sticker(media, false, global.stickpack, global.stickauth)
  }
  await conn.sendFile(m.chat, stiker, 'sticker.webp', '', m)
}

handler.help = ['smeme <teks atas>|<teks bawah>']
handler.tags = ['sticker']
handler.command = /^(smeme)$/i
handler.limit = true
export default handler
