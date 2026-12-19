import { sticker } from '../lib/sticker.js'
import { createCanvas, FONTS, fitText, drawLines, drawAvatar, imageFromUrl, roundRect } from '../lib/maker-utils.js'

const colorMap = {
    putih: '#ffffff',
    hitam: '#111827',
    merah: '#ef4444',
    biru: '#3b82f6',
    hijau: '#22c55e',
    kuning: '#facc15',
    ungu: '#8b5cf6',
    pink: '#f472b6',
    orange: '#fb923c',
    coklat: '#92400e',
    abu: '#9ca3af',
    cyan: '#22d3ee'
}

function textColorFor(hex) {
    const r = parseInt(hex.slice(1, 3), 16)
    const g = parseInt(hex.slice(3, 5), 16)
    const b = parseInt(hex.slice(5, 7), 16)
    return (0.299 * r + 0.587 * g + 0.114 * b) > 160 ? '#111111' : '#ffffff'
}

let handler = async (m, { conn, args, usedPrefix, command }) => {
    let text = ''
    let color = '#ffffff'

    const listWarna = Object.keys(colorMap).map(v => `• ${v}`).join('\n')

    if (args.length) {
        const raw = args.join(' ')
        if (raw.includes('|')) {
            const [warna, isi] = raw.split('|')
            text = isi.trim()
            color = colorMap[warna.trim().toLowerCase()] || '#ffffff'
        } else {
            text = raw.trim()
        }
    } else if (m.quoted?.text) {
        text = m.quoted.text
    } else {
        return m.reply(`Contoh penggunaan:
${usedPrefix + command} halo hilman
${usedPrefix + command} merah| halo hilman
Reply teks lalu ${usedPrefix + command}

List warna:
${listWarna}`)
    }

    if (!text) return m.reply('Teks kosong!')
    if (text.length > 120) return m.reply('Maksimal 120 karakter!')

    const nama = m.pushName || 'User'
    const ppUrl = await conn.profilePictureUrl(m.sender, 'image').catch(() => null)
    const avatar = await imageFromUrl(ppUrl)

    try {
        const width = 512
        const height = 640
        const canvas = createCanvas(width, height)
        const ctx = canvas.getContext('2d')
        const fg = textColorFor(color)

        ctx.fillStyle = color
        ctx.fillRect(0, 0, width, height)

        ctx.fillStyle = fg === '#ffffff' ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.35)'
        roundRect(ctx, 34, 40, width - 68, height - 80, 28)
        ctx.fill()

        drawAvatar(ctx, avatar, 66, 76, 86, nama, fg === '#ffffff' ? '#334155' : '#1d4ed8')
        ctx.fillStyle = fg
        ctx.font = `bold 34px ${FONTS.bold}`
        ctx.textAlign = 'left'
        ctx.textBaseline = 'top'
        ctx.fillText(nama, 172, 86)
        ctx.font = `22px ${FONTS.regular}`
        ctx.fillStyle = fg === '#ffffff' ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.6)'
        ctx.fillText('Quote', 172, 126)

        const fitted = fitText(ctx, `"${text}"`, {
            maxWidth: width - 132,
            maxHeight: 370,
            maxSize: 46,
            minSize: 20,
            lineHeight: 1.32,
            family: FONTS.bold
        })
        ctx.fillStyle = fg
        drawLines(ctx, fitted.lines, 66, 200, fitted.lineHeight)

        ctx.font = `20px ${FONTS.regular}`
        ctx.fillStyle = fg === '#ffffff' ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.5)'
        ctx.fillText('NAGATO - MD', 66, height - 82)

        const stiker = await sticker(canvas.toBuffer('image/png'), false, global.stickpack, global.stickauth)
        await conn.sendFile(m.chat, stiker, 'qc.webp', '', m)
    } catch (e) {
        console.error(e)
        return m.reply('Gagal membuat QC sticker.')
    }
}

handler.help = ['qc <warna>|<teks>', 'qc <teks>']
handler.tags = ['sticker']
handler.command = /^qc$/i
handler.limit = true

export default handler
