let handler = async (m, { conn, usedPrefix, args }) => {}

handler.before = async (m, { conn }) => {
    conn.suit = conn.suit ? conn.suit : {}

    if (m.isBaileys || m.fromMe) return
    if (!m.text) return

    let room = Object.values(conn.suit).find(room => room.id && room.status && [room.p, room.p2].includes(m.sender))
    if (!room) return

    let text = m.text.toLowerCase()
    if (room.p2 === m.sender) {
        if (/^(terima|ok|gas)/i.test(text)) {
            clearTimeout(room.waktu)
            room.status = 'play'
            room.asal = m.chat
            clearTimeout(room.waktu)
            room.waktu = setTimeout(() => {
                if (conn.suit[room.id]) {
                    conn.reply(room.asal, `_Waktu suit habis_, game dibatalkan`, m)
                    delete conn.suit[room.id]
                }
            }, room.timeout)
            let msg = `Suit telah diterima oleh @${m.sender.split`@`[0]}\n\nSilahkan pilih suit masing-masing di chat pribadi (private chat) dengan bot!\n\nKetik batu/gunting/kertas`
            await conn.reply(room.asal, msg, m, { mentions: [m.sender] })
            await conn.sendMessage(room.p, { text: 'Silahkan ketik batu / gunting / kertas untuk bermain suit' })
            await conn.sendMessage(room.p2, { text: 'Silahkan ketik batu / gunting / kertas untuk bermain suit' })
        } else if (/^(tolak|gabisa|nanti)/i.test(text)) {
            clearTimeout(room.waktu)
            await conn.reply(room.asal, `@${m.sender.split`@`[0]} menolak tantangan suit`, m, { mentions: [m.sender] })
            delete conn.suit[room.id]
        }
    }

    let jwb = room.p === m.sender ? 'p' : room.p2 === m.sender ? 'p2' : false
    if (!jwb) return

    if (room.status && room.status === 'play') {
        if (!['batu', 'gunting', 'kertas'].includes(text)) return
        let p = room.p === m.sender ? room.p : room.p2
        let p2 = room.p === m.sender ? room.p2 : room.p
        
        let uz = room[jwb + '_hasil']
        if (uz) return m.reply(`Kamu sudah memilih! Tunggu lawanmu.`)
        
        room[jwb + '_hasil'] = text
        m.reply(`Kamu telah memilih ${text}! ${room[p2 === m.sender ? 'p_hasil' : 'p2_hasil'] ? 'Menghitung hasil...' : 'Menunggu pilihan lawan...'}`)

        let p_hasil = room.p_hasil
        let p2_hasil = room.p2_hasil

        if (p_hasil && p2_hasil) {
            clearTimeout(room.waktu)
            let winner = ''
            let poin = room.poin
            let poin_lose = room.poin_lose

            if (p_hasil === p2_hasil) {
                winner = 'SERI'
            } else if (
                (p_hasil === 'batu' && p2_hasil === 'gunting') ||
                (p_hasil === 'gunting' && p2_hasil === 'kertas') ||
                (p_hasil === 'kertas' && p2_hasil === 'batu')
            ) {
                winner = room.p
            } else {
                winner = room.p2
            }

            let hasilText = `_*HASIL SUIT*_\n\n` +
                `@${room.p.split`@`[0]} (${p_hasil}) VS @${room.p2.split`@`[0]} (${p2_hasil})\n\n` +
                (winner === 'SERI' ? `_SERI! Tidak ada yang menang._` : `🎉 *Pemenang:* @${winner.split`@`[0]}`)

            await conn.reply(room.asal, hasilText, m, { mentions: [room.p, room.p2] })
            delete conn.suit[room.id]
        }
    }
    return true
}

handler.help = ['suitpvp']
handler.tags = ['fun']
handler.command = /^suitpvp$/i
handler.group = true
export default handler
