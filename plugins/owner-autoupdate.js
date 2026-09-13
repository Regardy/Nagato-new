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
  notifyMin: 5,
  delayMin: 10,
  silentMs: 2 * 60 * 1000,
  pending: false,
  checking: false,
  pendingTimer: null,
  doPullTimer: null,
  watcher: null
}

const ownerJids = () => {
  if (!Array.isArray(global.owner)) return []
  return global.owner
    .filter(([id]) => id)
    .map(([id]) => id.replace(/[^0-9]/g, '') + '@s.whatsapp.net')
}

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
    const { stdout } = await git(['log', '--oneline', '-n 20', `HEAD..${ref}`])
    return stdout.trim().split('\n').filter(Boolean)
  } catch {
    return []
  }
}

const changedFiles = async (ref) => {
  try {
    const { stdout } = await git(['diff', '--name-only', 'HEAD', ref])
    return stdout.trim().split('\n').filter(Boolean)
  } catch {
    return []
  }
}

const sendOwners = async (text) => {
  const conn = state.conn || global.conn
  if (!conn) return console.log('[autoupdate] conn belum tersedia, skip notif:', text)
  for (const jid of ownerJids()) {
    try {
      await conn.sendMessage(jid, { text })
    } catch (e) {
      console.error('[autoupdate] gagal kirim ke', jid, e.message)
    }
  }
}

const checkUpdate = async () => {
  if (state.checking || !state.enabled) return
  state.checking = true
  try {
    const br = await branch()
    const remoteRef = 'origin/' + br
    await git(['fetch', 'origin', '--quiet'])
    const [local, remote] = await Promise.all([revParse('HEAD'), revParse(remoteRef)])
    if (!local || !remote || local === remote || state.pending) return
    state.pending = true
    console.log('[autoupdate] Update terdeteksi! Notif dalam', state.delayMin - state.notifyMin, 'menit, pull dalam', state.delayMin, 'menit.')
    
    state.pendingTimer = setTimeout(notify, Math.max(0, (state.delayMin - state.notifyMin)) * 60 * 1000)
    state.doPullTimer = setTimeout(doPull, state.delayMin * 60 * 1000)
  } catch (e) {
    console.error('[autoupdate] cek gagal:', e.message)
  } finally {
    state.checking = false
  }
}

const notify = async () => {
  try {
    const ref = 'origin/' + (await branch())
    const [commits, files] = await Promise.all([newCommits(ref), changedFiles(ref)])
    const msg =
      `*🔄 AUTO UPDATE - ${global.namebot || 'NAGATO'}* 🔄\n\n` +
      `Bot akan update otomatis dalam ± ${state.notifyMin} menit.\n\n` +
      `📦 *File yang berubah:*\n` +
      (files.length ? files.map(f => '▸ ' + f).join('\n') : '▸ (tidak ada)') +
      `\n\n📜 *Commit dari GitHub:*\n` +
      (commits.length ? commits.map(c => '▸ ' + c).join('\n') : '▸ (tidak ada)') +
      `\n\n⏳ Bot akan diam ${state.silentMs / 60000} menit selama update.`
    await sendOwners(msg)
  } catch (e) {
    console.error('[autoupdate] notif gagal:', e.message)
  }
}

// Fungsi memuat ulang plugin/file secara otomatis tanpa restart proses
const reloadPlugins = async () => {
  try {
    if (global.reloadHandler) {
      await global.reloadHandler(true)
      return true
    } else if (global.plugins) {
      // Fallback reload manual jika global.plugins digunakan
      for (const filename in global.plugins) {
        if (!filename.endsWith('.js')) continue
        const dir = path.join(__dirname, filename)
        delete require.cache[dir]
      }
      return true
    }
  } catch (e) {
    console.error('[autoupdate] Reload plugin gagal:', e.message)
  }
  return false
}

const doPull = async () => {
  state.pending = false
  clearTimeout(state.pendingTimer)
  clearTimeout(state.doPullTimer)
  global.autoUpdateSilent = true // bot diam selama jeda pull
  try {
    const ref = await branch()
    await git(['pull', 'origin', ref, '--ff-only'])
    const { stdout } = await git(['log', '--oneline', '-1'])
    
    // Panggil fungsi pemuatan ulang file
    const reloaded = await reloadPlugins()

    await sendOwners(
      `*✅ UPDATE SELESAI*\n\n` +
      `\`${stdout.trim()}\`\n\n` +
      (reloaded 
        ? `🔄 File baru & plugin berhasil dimuat ulang otomatis!` 
        : `⚠️ Pembaruan terunduh. Lakukan restart bot untuk menerapkan perubahan file.`)
    )
  } catch (e) {
    state.pending = false
    console.error('[autoupdate] pull gagal:', e.message)
    await sendOwners(
      `*❌ UPDATE GAGAL*\n\n` +
      `\`\`\`${e.message}\`\`\`\n\n` +
      `Kemungkinan file lokal dimodifikasi. ` +
      `Atasi manual: \`.autoupdate off\` lalu git reset --hard origin/main`
    )
  } finally {
    setTimeout(() => {
      global.autoUpdateSilent = false
    }, state.silentMs)
  }
}

const ensureWatcher = (conn) => {
  state.conn = conn
  if (state.watcher) return
  console.log('[autoupdate] watcher dimulai, cek tiap', state.intervalMin, 'menit')
  state.watcher = setInterval(checkUpdate, state.intervalMin * 60 * 1000)
}

let handler = async (m, { conn, command, args }) => {
  ensureWatcher(conn)

  const cmd = command.toLowerCase()

  // PERBAIKAN LOGIKA: Pastikan hanya memproses manual pull jika perintah murni 'pull' atau 'update'
  if (cmd === 'pull' || cmd === 'update') {
    if (!(m.chat.endsWith('@s.whatsapp.net') || m.isGroup)) return
    state.pending = false
    clearTimeout(state.pendingTimer)
    clearTimeout(state.doPullTimer)
    await m.reply('⏳ Memeriksa & pull pembaruan...')
    try {
      await git(['fetch', 'origin', '--quiet'])
      const ref = await branch()
      const local = await revParse('HEAD')
      const remote = await revParse('origin/' + ref)
      if (local === remote) return m.reply('ℹ️ Sudah versi terbaru.')
      const commits = await newCommits('origin/' + ref)
      await m.reply(`*Pembaruan ditemukan:*\n${commits.map(c => '• ' + c).join('\n')}\n\n_Proses pull..._`)
      await doPull()
    } catch (e) {
      m.reply('❌ Gagal: ' + e.message)
    }
    return
  }

  // Bagian ini hanya akan berjalan jika command adalah 'autoupdate'
  const sub = (args[0] || '').toLowerCase()
  if (sub === 'on') {
    state.enabled = true
    checkUpdate()
    m.reply(`✅ *Auto Update* aktif (cek tiap ${state.intervalMin} menit, notif ${state.notifyMin} menit sebelum pull, pull ${state.delayMin} menit setelah update terlihat)`)
  } else if (sub === 'off') {
    state.enabled = false
    state.pending = false
    clearTimeout(state.pendingTimer)
    clearTimeout(state.doPullTimer)
    m.reply('🚫 Auto update dimatikan.')
  } else if (sub === 'notify') {
    const n = parseInt(args[1])
    if (!n || n < 1 || n >= state.delayMin) return m.reply(`Notif harus ≥1 dan < delay (${state.delayMin}). Contoh: .autoupdate notify 5`)
    state.notifyMin = n
    m.reply(`⏳ Notif dikirim *${n} menit* sebelum pull`)
  } else if (sub === 'delay') {
    const n = parseInt(args[1])
    if (!n || n < 1) return m.reply('Contoh: .autoupdate delay 10 (menit)')
    state.delayMin = n
    m.reply(`⏳ Pull otomatis *${n} menit* setelah update terlihat`)
  } else if (sub === 'interval') {
    const n = parseInt(args[1])
    if (!n || n < 1) return m.reply('Contoh: .autoupdate interval 3 (menit)')
    state.intervalMin = n
    clearInterval(state.watcher)
    state.watcher = null
    ensureWatcher(conn)
    m.reply(`🔁 Cek update tiap *${n} menit*`)
  } else {
    const ref = 'origin/' + (await branch())
    const [local, remote] = await Promise.all([revParse('HEAD'), revParse(ref)])
    m.reply(
      `*📡 STATUS AUTO UPDATE*\n\n` +
      `Status: ${state.enabled ? '✅ Aktif' : '❌ Mati'}\n` +
      `Interval cek: ${state.intervalMin} menit\n` +
      `Notif sebelum pull: ${state.notifyMin} menit\n` +
      `Delay pull: ${state.delayMin} menit\n` +
      `Silent saat pull: ${state.silentMs / 60000} menit\n` +
      `Menunggu pull: ${state.pending ? '⏳ Ya' : '❌ Tidak'}\n\n` +
      `Commit lokal: \`${local || '-'}\`\n` +
      `Commit remote: \`${remote || '-'}\`\n\n` +
      `Sub: on | off | notify <m> | delay <m> | interval <m>`
    )
  }
}

handler.help = ['autoupdate', 'pull']
handler.tags = ['owner']
handler.command = /^(autoupdate|pull|update)$/i
handler.rowner = true

export default handler
