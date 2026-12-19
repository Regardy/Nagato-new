import canvasPkg from 'canvas'
import { fileURLToPath } from 'url'

const { createCanvas, loadImage, GlobalFonts } = canvasPkg

const fontDefs = [
  ['Roboto-Black.ttf', 'MakerBlack'],
  ['Roboto-Bold.ttf', 'MakerBold'],
  ['Roboto-Regular.ttf', 'MakerRegular']
]
for (const [file, family] of fontDefs) {
  try {
    GlobalFonts.registerFromPath(fileURLToPath(new URL(`../src/font/${file}`, import.meta.url)), family)
  } catch {}
}

export { createCanvas, loadImage }

export const FONTS = {
  black: 'MakerBlack, sans-serif',
  bold: 'MakerBold, sans-serif',
  regular: 'MakerRegular, sans-serif'
}

export function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

export function wrapLines(ctx, text, maxWidth) {
  const paragraphs = String(text ?? '').split('\n')
  const lines = []
  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean)
    if (!words.length) {
      lines.push('')
      continue
    }
    let line = ''
    for (const word of words) {
      const test = line ? `${line} ${word}` : word
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line)
        line = word
      } else {
        line = test
      }
    }
    if (line) lines.push(line)
  }
  return lines
}

export function fitText(ctx, text, {
  maxWidth,
  maxHeight,
  maxSize = 64,
  minSize = 14,
  lineHeight = 1.2,
  family = FONTS.bold,
  maxLines = Infinity
}) {
  let size = maxSize
  let lines = []
  while (true) {
    ctx.font = `${size}px ${family}`
    lines = wrapLines(ctx, text, maxWidth)
    const height = lines.length * size * lineHeight
    if ((height <= maxHeight && lines.length <= maxLines) || size <= minSize) break
    size -= 2
  }
  return { size, lines, lineHeight: size * lineHeight }
}

export function drawLines(ctx, lines, x, y, lineHeight, align = 'left') {
  ctx.textAlign = align
  ctx.textBaseline = 'top'
  let cy = y
  for (const line of lines) {
    ctx.fillText(line, x, cy)
    cy += lineHeight
  }
  return cy
}

export function drawImageCover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height)
  const sw = w / scale
  const sh = h / scale
  const sx = (img.width - sw) / 2
  const sy = (img.height - sh) / 2
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
}

export async function imageFromUrl(url, timeout = 10000) {
  if (!url) return null
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(timeout)
    })
    if (!res.ok) return null
    return await loadImage(Buffer.from(await res.arrayBuffer()))
  } catch {
    return null
  }
}

export async function imageFromBuffer(buffer) {
  try {
    return await loadImage(buffer)
  } catch {
    return null
  }
}

export async function drawAvatar(ctx, img, x, y, size, fallbackText = '?', color = '#2563eb') {
  ctx.save()
  ctx.beginPath()
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2)
  ctx.closePath()
  ctx.clip()
  if (img) {
    drawImageCover(ctx, img, x, y, size, size)
  } else {
    ctx.fillStyle = color
    ctx.fillRect(x, y, size, size)
    ctx.fillStyle = '#ffffff'
    ctx.font = `bold ${Math.floor(size * 0.45)}px ${FONTS.bold}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(fallbackText || '?').slice(0, 1).toUpperCase(), x + size / 2, y + size / 2)
  }
  ctx.restore()
}
