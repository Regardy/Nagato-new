// Pake object global biar datanya ga ilang selama bot nyala
global.mutedUsers = global.mutedUsers || {}

let handler = async (m, { conn, isGroup, isBotAdmin, command }) => {
    // Kalo bot bukan admin, kaga bakal punya power buat ngapus chat orang
    if (!isBotAdmin) return m.reply('Jadiin gw admin dulu kocak, gimana mau narik chat orang.')

    // Ngambil target dari reply atau tag
    let who = m.quoted ? m.quoted.sender : m.mentionedJid && m.mentionedJid[0] ? m.mentionedJid[0] : null
    if (!who) return m.reply('Reply pesannya atau tag orangnya njir.')
    if (who === conn.user.jid) return m.reply('Masa gw disuruh nge-mute diri sendiri, error lu.')

    if (!global.mutedUsers[m.chat]) global.mutedUsers[m.chat] = []

    let isMuted = global.mutedUsers[m.chat].includes(who)

    if (command === 'mute') {
        if (isMuted) {
            // Logic toggle: kalo udah di-mute, .mute lagi bakal nge-unmute
            global.mutedUsers[m.chat] = global.mutedUsers[m.chat].filter(v => v !== who)
            m.reply('Bungkamnya udah gw lepas. jangan aneh aneh lagi dah')
        } else {
            // Mute orangnya
            global.mutedUsers[m.chat].push(who)
            m.reply('Beres.')
        }
    } else if (command === 'unmute') {
        if (!isMuted) return m.reply('Emang kaga di-mute dari awal kocak.')
        global.mutedUsers[m.chat] = global.mutedUsers[m.chat].filter(v => v !== who)
        m.reply('Bungkannya udah gw lepas.')
    }
}

// Fungsi ini jalan otomatis tiap ada pesan masuk (mantau chat)
handler.before = async function (m, { conn, isBotAdmin }) {
    if (!m.isGroup) return
    if (!global.mutedUsers || !global.mutedUsers[m.chat]) return
    
    let isMuted = global.mutedUsers[m.chat].includes(m.sender)
    
    // Kalo yang ngetik masuk daftar mute & bot jadi admin -> hapus chatnya
    if (isMuted && isBotAdmin) {
        await conn.sendMessage(m.chat, { delete: m.key })
    }
}

handler.help = ['mute', 'unmute']
handler.tags = ['group']
handler.command = /^(mute|unmute)$/i
handler.group = true
handler.admin = true // Batasin admin grup doang yang bisa pake

export default handler