import { createCanvas, FONTS, fitText, drawLines, drawAvatar, roundRect } from './maker-utils.js'

export function renderTweet({
  name = 'User',
  username = 'user',
  content = '',
  time = '',
  date = '',
  likes = '0',
  retweets = '0',
  quotes = '0',
  avatar = null,
  verified = true
}) {
  const width = 900
  const canvas = createCanvas(width, 620)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, width, 620)

  // X logo
  ctx.fillStyle = '#ffffff'
  ctx.font = `bold 30px ${FONTS.bold}`
  ctx.textAlign = 'right'
  ctx.fillText('X', width - 42, 56)

  drawAvatar(ctx, avatar, 48, 56, 92, name, '#1d9bf0')

  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#ffffff'
  ctx.font = `bold 32px ${FONTS.bold}`
  ctx.fillText(name, 162, 64)
  const nameWidth = ctx.measureText(name).width
  if (verified) {
    ctx.fillStyle = '#1d9bf0'
    ctx.beginPath()
    ctx.arc(162 + nameWidth + 24, 82, 13, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = `bold 18px ${FONTS.bold}`
    ctx.textAlign = 'center'
    ctx.fillText('✓', 162 + nameWidth + 24, 71)
    ctx.textAlign = 'left'
  }
  ctx.fillStyle = '#71767b'
  ctx.font = `26px ${FONTS.regular}`
  ctx.fillText(`@${username}`, 162, 108)

  const fitted = fitText(ctx, content, {
    maxWidth: width - 110,
    maxHeight: 320,
    maxSize: 38,
    minSize: 22,
    lineHeight: 1.35,
    family: FONTS.regular
  })
  ctx.fillStyle = '#ffffff'
  drawLines(ctx, fitted.lines, 48, 196, fitted.lineHeight)

  const footerY = 550
  ctx.strokeStyle = '#2f3336'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(48, footerY - 28)
  ctx.lineTo(width - 48, footerY - 28)
  ctx.stroke()

  ctx.fillStyle = '#71767b'
  ctx.font = `24px ${FONTS.regular}`
  ctx.fillText(`${time} · ${date}`, 48, footerY - 12)

  ctx.textAlign = 'right'
  ctx.fillText(`Reply ${quotes}   Repost ${retweets}   Like ${likes}`, width - 48, footerY + 44)
  ctx.textAlign = 'left'
  ctx.fillStyle = '#71767b'
  ctx.fillText('Fake Tweet · Nagato Bot', 48, footerY + 44)

  return canvas.toBuffer('image/png')
}

export function renderQuote({
  text = '',
  name = 'User',
  signature = '',
  avatar = null
}) {
  const width = 900
  const height = 580
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d')

  const grad = ctx.createLinearGradient(0, 0, width, height)
  grad.addColorStop(0, '#0f172a')
  grad.addColorStop(0.55, '#312e81')
  grad.addColorStop(1, '#7c3aed')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, width, height)

  ctx.fillStyle = 'rgba(255,255,255,0.07)'
  ctx.beginPath()
  ctx.arc(width - 80, 80, 190, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(80, height - 40, 150, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = 'rgba(255,255,255,0.16)'
  ctx.font = `bold 260px ${FONTS.black}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText('“', 54, 28)

  const fitted = fitText(ctx, text, {
    maxWidth: width - 140,
    maxHeight: 290,
    maxSize: 52,
    minSize: 24,
    lineHeight: 1.3,
    family: FONTS.bold
  })
  ctx.fillStyle = '#ffffff'
  drawLines(ctx, fitted.lines, 70, 150, fitted.lineHeight)

  drawAvatar(ctx, avatar, 70, height - 126, 76, name, '#f59e0b')
  ctx.fillStyle = '#ffffff'
  ctx.font = `bold 30px ${FONTS.bold}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(name, 168, height - 116)
  ctx.fillStyle = '#c4b5fd'
  ctx.font = `24px ${FONTS.regular}`
  ctx.fillText(signature || 'Nagato Bot', 168, height - 78)

  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.font = `20px ${FONTS.regular}`
  ctx.textAlign = 'right'
  ctx.fillText('QUOTE OF THE DAY', width - 60, height - 52)

  return canvas.toBuffer('image/png')
}
