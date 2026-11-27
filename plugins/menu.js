import moment from 'moment-timezone'
import fs from 'fs'
import { peekUser } from '../lib/user-service.js'

moment.locale('id')

const MENU_SOUND = './media/tes.mp3'

const smallCaps = {
  a:'ᴀ', b:'ʙ', c:'ᴄ', d:'ᴅ', e:'ᴇ', f:'ꜰ', g:'ɢ', h:'ʜ',
  i:'ɪ', j:'ᴊ', k:'ᴋ', l:'ʟ', m:'ᴍ', n:'ɴ', o:'ᴏ', p:'ᴘ',
  q:'q', r:'ʀ', s:'ꜱ', t:'ᴛ', u:'ᴜ', v:'ᴠ', w:'ᴡ', x:'x',
  y:'ʏ', z:'ᴢ',
  0:'0',1:'1',2:'2',3:'3',4:'4',5:'5',6:'6',7:'7',8:'8',9:'9'
}

function toSmallCaps(text = '') {
  return text.toLowerCase().split('').map(c => smallCaps[c] || c).join('')
}

function formatTag(tag) {
  return tag.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

let handler = async (m, { conn, usedPrefix, command, text }) => {
  try {
    const THUMB = global.thumb || fs.readFileSync('./media/nagato.jpg')

    const snapshot = await peekUser(m.userJid, { withEntitlement: true })
    if (!snapshot) return m.reply('Data pengguna tidak ditemukan.')
    const { user, entitlement } = snapshot

    const botname = global.namebot || conn.user?.name || 'ꪀꪖᧁꪖꪻꪮ'
    const owner = global.nameown || 'Owner'

    const limit = entitlement ? '∞ Unlimited' : user.limit
    const role = entitlement === 'owner' ? 'Owner' : (user.role || 'Newbie')
    const totalexp = user.totalexp || user.exp || 0

    const plugins = Object.values(global.plugins || {}).filter(p => !p.disabled)

    const categories = {}
    for (const p of plugins) {
      const helps = Array.isArray(p.help) ? p.help : [p.help]
      const tags = Array.isArray(p.tags) ? p.tags : [p.tags]
      for (let tag of tags) {
        if (!tag) continue
        tag = tag.toLowerCase().trim()
        if (!categories[tag]) categories[tag] = []
        categories[tag].push({
          helps,
          limit: p.limit,
          premium: p.premium,
          owner: p.owner,
          admin: p.admin,
          prefix: !p.customPrefix
        })
      }
    }

    const menuType = (text || '').toLowerCase().trim()
    const arrayMenu = Object.keys(categories).sort()
    const style = global.menuStyle || 1

    // ===== STYLE 2: TEKS POLOS =====
    if (style === 2) {

      if (menuType && (categories[menuType] || menuType === 'all')) {
        let menuText = []
        const targets = menuType === 'all' ? arrayMenu : [menuType]

        for (const tag of targets) {
          menuText.push(`${global.cmenut}${global.pmenus} ${toSmallCaps(formatTag(tag))}${global.cmenuh}`)
          for (const item of categories[tag]) {
            for (const cmd of item.helps) {
              const prefix = item.prefix ? usedPrefix : ''
              let info = ''
              if (item.premium) info += ` ${global.lopr}`
              if (item.limit) info += ` ${global.lolm}`
              if (item.owner) info += ' Ⓞ'
              if (item.admin) info += ' Ⓐ'
              menuText.push(`${global.cmenub}${prefix}${toSmallCaps(cmd)}${info}`)
            }
          }
          menuText.push(global.cmenuf)
        }

        return await conn.sendMessage(m.chat, {
          image: THUMB,
          caption: menuText.join('\n')
        }, { quoted: m })
      }

      // Menu utama style 2
      const caption = `
[ ${botname.toLowerCase()} ]

❏ hai, aku ${botname.toLowerCase()} ✨
❏ siap bantu kamu hari ini

❏ role : ${role.toUpperCase()}
❏ limit : ${limit}
❏ xp : ${totalexp}

[ category list ]

${arrayMenu.map(t => `❏ MENU ${t.toUpperCase()}`).join('\n')}
❏ MENU ALL
`.trim()

      await conn.sendMessage(m.chat, {
        image: THUMB,
        caption
      }, { quoted: m })

      if (MENU_SOUND) {
        await conn.sendFile(m.chat, MENU_SOUND, 'menu.mp3', '', m, true, {
          mimetype: 'audio/mp4',
          ptt: true
        })
      }

      return
    }

    // ===== STYLE 1: BUTTON (DEFAULT) =====
    if (!menuType || (!categories[menuType] && menuType !== 'all')) {

      const footerText = `
${toSmallCaps('hai, aku')} *${toSmallCaps(botname)}*,
${toSmallCaps('siap bantu kamu hari ini — pilih menu yang kamu butuhin ya.')}

${global.dashmenu || '┅═┅═❏ *DASHBOARD* ❏═┅═┅ ⫹⫺'}

${global.dmenut || 'ଓ═┅═━–〈'} *${toSmallCaps('bot info')}*
${global.dmenub2 || '┊'} ${toSmallCaps('bot')}     : ${toSmallCaps(botname)}
${global.dmenub2 || '┊'} ${toSmallCaps('owner')}   : ${toSmallCaps(owner)}
${global.dmenuf || '┗––––––––––✦'}

${global.dmenut || 'ଓ═┅═━–〈'} *${toSmallCaps('user info')}*
${global.dmenub2 || '┊'} ${toSmallCaps('limit')} : ${limit}
${global.dmenub2 || '┊'} ${toSmallCaps('role')}  : ${toSmallCaps(role)} ㋡
${global.dmenub2 || '┊'} XP    : ${totalexp}
${global.dmenuf || '┗––––––––––✦'}

${global.dmenut || 'ଓ═┅═━–〈'} *${toSmallCaps('keterangan')}*
${global.dmenub2 || '┊'} Ⓟ = ${toSmallCaps('premium')}
${global.dmenub2 || '┊'} Ⓛ = ${toSmallCaps('limit')}
${global.dmenub2 || '┊'} Ⓞ = ${toSmallCaps('owner')}
${global.dmenub2 || '┊'} Ⓐ = ${toSmallCaps('admin')}
${global.dmenuf || '┗––––––––––✦'}
`.trim()

      // Buttons use Baileys native-flow payloads; the socket compatibility layer also converts legacy button descriptors.
      const buttons = [
        {
          name: 'single_select',
          buttonParamsJson: JSON.stringify({
            title: ' Pilih Kategori Menu',
            sections: [
              {
                title: ` Semua Kategori (${arrayMenu.length})`,
                highlight_label: `${arrayMenu.length} kategori`,
                rows: arrayMenu.map(v => ({
                  header: '',
                  title: `${global.pmenus || '📌'} ${formatTag(v)}`,
                  description: `Lihat menu ${formatTag(v)}`,
                  id: `${usedPrefix}${command} ${v}`
                }))
              }
            ]
          })
        },
        {
          name: 'quick_reply',
          buttonParamsJson: JSON.stringify({
            display_text: ' All Menu',
            id: `${usedPrefix}${command} all`
          })
        },
        {
          name: 'cta_url',
          buttonParamsJson: JSON.stringify({
            display_text: ' Channel',
            url: 'https://whatsapp.com/channel/0029VaUeCulAojYxj9JKd91f'
          })
        }
      ]

      await conn.sendMessage(m.chat, {
        interactiveMessage: {
          title: '',
          footer: footerText,
          header: '',
          image: THUMB,
          buttons
        }
      }, { quoted: m })

      if (MENU_SOUND) {
        await conn.sendFile(m.chat, MENU_SOUND, 'menu.mp3', '', m, true, {
          mimetype: 'audio/mp4',
          ptt: true
        })
      }

      return
    }

    // Detail menu style 1
    let menuText = []
    const targets = menuType === 'all' ? arrayMenu : [menuType]

    for (const tag of targets) {
      menuText.push(`${global.cmenut}${global.pmenus} ${toSmallCaps(formatTag(tag))}${global.cmenuh}`)
      for (const item of categories[tag]) {
        for (const cmd of item.helps) {
          const prefix = item.prefix ? usedPrefix : ''
          let info = ''
          if (item.premium) info += ` ${global.lopr}`
          if (item.limit) info += ` ${global.lolm}`
          if (item.owner) info += ' Ⓞ'
          if (item.admin) info += ' Ⓐ'
          menuText.push(`${global.cmenub}${prefix}${toSmallCaps(cmd)}${info}`)
        }
      }
      menuText.push(global.cmenuf)
    }

    await conn.sendMessage(m.chat, {
      image: THUMB,
      caption: menuText.join('\n')
    }, { quoted: m })

  } catch (e) {
    console.error(e)
    m.reply('Menu error.')
  }
}

handler.command = /^(menu|help)$/i
handler.tags = ['main']
handler.help = ['menu']

export default handler