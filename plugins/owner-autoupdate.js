import { execFile } from 'child_process'
import { promisify } from 'util'
import { fileURLToPath } from 'url'
import path from 'path'

const exec = promisify(execFile)
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO = path.join(__dirname, '..')

const state = {
  conn: null,
  enabled: true,
  intervalMin: 3,
  delayMin: 2,
  pending: false,
  checking: false,
  pendingTimer: null,
  watcher: null
}

const ownerJids = () => (global.owner || []).map(([id]) => id + '@s.whatsapp.net')

const git = (args, opts = {}) =>
  exec('git', args, {
    cwd: REPO,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    timeout: 60000,
    ...opts
  })

const branch = async () => {
  try {
    const { stdout } = await git(['rev-parse', '--abbrev-ref', 'HEAD'])
    return stdout.trim() || 'main'
  } catch {
    return 'main'
  }
}

const revParse = async (ref) => {
  try {
    const { stdout } = await git(['rev-parse', ref])
    return stdout.trim()
  } catch {
    return ''
  }
}

const newCommits = async (ref) => {
  try {
    const { stdout } = await git(['log', '--oneline', `-n 10`, `HEAD..${ref}`])
    return stdout.trim().split('\n').filter(Boolean)
  } catch {
    return []
  }
}

const sendOwners = async (text) => {
  const conn = state.conn || global.conn
  if (!conn) return console.log('[autoupdate] conn belum tersedia, skip notif:', text)
  for (const jid of ownerJids()) {
    conn.sendMessage(jid, { text }).catch((e) => console.error('[autoupdate] gagal kirim ke', jid, e.message))
  }
}

const checkUpdate = async () => {
  if (state.checking || !state.enabled) return
  state.checking = true
  try {
    const br = await branch()
    const remoteRef = 'origin/' + br
    await git(['fetch', 'origin'])
    const [local, remote] = await Promise.all([revParse('HEAD'), revParse(remoteRef)])
    if (local && remote && local !== remote && !state.pending) {
      state.pending = true
      const commits = await newCommits(remoteRef)
      const list = commits.length ? commits.map((c) => '• ' + c).join('\n') : '• (komit baru)'
      const menit = state.delayMin
      await sendOwners(
        `*🔄 AUTO UPDATE - ${global.namebot || 'NAGATO'}*\n\n` +
        `Pembaruan baru terdeteksi di repository!\n\n` +
        `*Daftar commit:*\n${list}\n\n` +
        `⏳ Bot akan *pull otomatis dalam ± ${menit} menit*.\n` +
        `Bot *tetap menyala* sampai waktu pull tiba.`
      )
      state.pendingTimer = setTimeout(doPull, menit * 60 * 1000)
    }
  } catch (e) {
    console.error('[autoupdate] check gagal:', e.message)
  } finally {
    state.checking = false
  }
}

const doPull = async () => {
  state.pending = true
  try {
    const ref = await branch()
    const { stdout } = await git(['pull', 'origin', ref])
    await sendOwners(`*✅ UPDATE SELESAI*\n\n\`\`\`${(stdout || '').trim() || 'Pull berhasil'}\`\`\`\n\nRestarting bot...`)
    if (process.send) setTimeout(() => process.send('reset'), 3000) // 3s biar pesan terkirim dulu
  } catch (e) {
    state.pending = false
    console.error('[autoupdate] pull gagal:', e.message)
    await sendOwners(`*❌ UPDATE GAGAL*\n\n\`\`\`${e.message}\`\`\`\n\nCoba manual: *.pull*`)
  }
}

const ensureWatcher = (conn) => {
  state.conn = conn
  if (state.watcher) return
  console.log('[autoupdate] watcher dimulai, interval', state.intervalMin, 'menit')
  state.watcher = setInterval(checkUpdate, state.intervalMin * 60 * 1000)
}

let handler = async (m, { conn, command, text, args }) => {
  ensureWatcher(conn)

  if (/pull|update/i.test(command)) {
    if (!(m.chat.endsWith('@s.whatsapp.net') || m.isGroup)) return
    state.pending = false
    clearTimeout(state.pendingTimer)
    await m.reply('⏳ Memeriksa & pull pembaruan...')
    try {
      await git(['fetch', 'origin'])
      const ref = await branch()
      const local = await revParse('HEAD')
      const remote = await revParse('origin/' + ref)
      if (local === remote) return m.reply('ℹ️ Sudah versi terbaru (tidak ada pembaruan).')
      const commits = await newCommits('origin/' + ref)
      await m.reply(`*Pembaruan ditemukan:*\n${commits.map((c) => '• ' + c).join('\n')}\n\n_Proses pull..._`)
      await doPull()
    } catch (e) {
      m.reply('❌ Gagal: ' + e.message)
    }
    return
  }

  // .autoupdate on|off|status|delay <x>|interval <x>
  const sub = (args[0] || '').toLowerCase()
  if (sub === 'on') {
    state.enabled = true
    checkUpdate()
    m.reply(`✅ *Auto Update* aktif (interval ${state.intervalMin} menit, jeda ${state.delayMin} menit)`)
  } else if (sub === 'off') {
    state.enabled = false
    state.pending = false
    clearTimeout(state.pendingTimer)
    m.reply('🚫 Auto update dimatikan.')
  } else if (sub === 'delay') {
    const n = parseInt(args[1])
    if (!n || n < 1) return m.reply('Contoh: .autoupdate delay 5 (menit)')
    state.delayMin = n
    m.reply(`⏳ Jeda sebelum pull: *${n} menit*`)
  } else if (sub === 'interval') {
    const n = parseInt(args[1])
    if (!n || n < 1) return m.reply('Contoh: .autoupdate interval 10 (menit)')
    state.intervalMin = n
    clearInterval(state.watcher)
    state.watcher = null
    ensureWatcher(conn)
    m.reply(`🔁 Cek update tiap *${n} menit*`)
  } else {
    const [local, remote] = await Promise.all([revParse('HEAD'), revParse('origin/' + (await branch()))])
    m.reply(
      `*📡 STATUS AUTO UPDATE*\n\n` +
      `Status: ${state.enabled ? '✅ Aktif' : '❌ Mati'}\n` +
      `Interval cek: ${state.intervalMin} menit\n` +
      `Jeda pull: ${state.delayMin} menit\n` +
      `Menunggu pull: ${state.pending ? '⏳ Ya' : '❌ Tidak'}\n\n` +
      `Commit lokal: \`${local || '-'}\`\n` +
      `Commit remote: \`${remote || '-'}\`\n\n` +
      `Sub: on | off | delay <menit> | interval <menit>`
    )
  }
}

handler.help = ['autoupdate', 'pull']
handler.tags = ['owner']
handler.command = /^(autoupdate|pull|update)$/i
handler.rowner = true

export default handler
