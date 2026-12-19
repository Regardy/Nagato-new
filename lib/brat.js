import { createCanvas, FONTS, fitText, drawLines } from './maker-utils.js'

function drawSparkle(ctx, x, y, r, color) {
  ctx.save()
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x, y - r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.quadraticCurveTo(x, y, x, y + r)
  ctx.quadraticCurveTo(x, y, x - r, y)
  ctx.quadraticCurveTo(x, y, x, y - r)
  ctx.fill()
  ctx.restore()
}

export function renderBrat(text, {
  anime = false,
  width = 512,
  height = 512,
  frame = 0,
  frames = 1,
  dark = false
} = {}) {
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d')
  const jitterX = frames > 1 ? [-1, 1, 0, -1, 1, 0][frame % 6] : 0
  const jitterY = frames > 1 ? [0, -1, 1, 1, 0, -1][frame % 6] : 0

  if (anime) {
    const grad = ctx.createLinearGradient(0, 0, width, height)
    grad.addColorStop(0, '#ffd6e8')
    grad.addColorStop(0.5, '#e9d5ff')
    grad.addColorStop(1, '#bae6fd')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)

    ctx.fillStyle = 'rgba(255,255,255,0.35)'
    ctx.beginPath()
    ctx.arc(width * 0.82, height * 0.18, 90, 0, Math.PI * 2)
    ctx.fill()

    const colors = ['#ffffff', '#f9a8d4', '#c4b5fd', '#fde68a']
    const pts = [[0.12, 0.12], [0.88, 0.35], [0.2, 0.82], [0.78, 0.78], [0.55, 0.08], [0.08, 0.55], [0.93, 0.6]]
    pts.forEach(([px, py], i) => drawSparkle(ctx, width * px + jitterX * 2, height * py + jitterY * 2, i % 2 ? 8 : 12, colors[i % colors.length]))
  } else {
    ctx.fillStyle = dark ? '#111111' : '#ffffff'
    ctx.fillRect(0, 0, width, height)
  }

  const margin = Math.round(width * 0.055)
  const maxWidth = width - margin * 2 - 6
  const maxHeight = height - margin * 2
  const { size, lines, lineHeight } = fitText(ctx, String(text).toLowerCase(), {
    maxWidth,
    maxHeight,
    maxSize: Math.round(width * 0.17),
    minSize: 18,
    lineHeight: 1.08,
    family: anime ? FONTS.black : FONTS.black
  })

  ctx.save()
  if (anime) {
    const baseY = Math.max(margin, Math.round((height - lines.length * lineHeight) / 2))
    ctx.translate(jitterX, jitterY)
    ctx.font = `${size}px ${FONTS.black}`
    ctx.lineJoin = 'round'
    ctx.lineWidth = Math.max(4, Math.round(size * 0.08))
    ctx.strokeStyle = '#ffffff'
    ctx.fillStyle = '#4c1d95'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    let y = baseY
    for (const line of lines) {
      ctx.strokeText(line, width / 2, y)
      ctx.fillText(line, width / 2, y)
      y += lineHeight
    }
  } else {
    ctx.translate(margin + jitterX, margin + jitterY)
    ctx.fillStyle = dark ? '#ffffff' : '#000000'
    drawLines(ctx, lines, 0, 0, lineHeight)
  }
  ctx.restore()

  return canvas.toBuffer('image/png')
}

export function renderBratFrames(text, { anime = false, frames = 6 } = {}) {
  return Array.from({ length: frames }, (_, frame) => renderBrat(text, { anime, frame, frames }))
}
