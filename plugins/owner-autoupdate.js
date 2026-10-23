import { execFile } from 'child_process'
import { promisify } from 'util'
import { fileURLToPath } from 'url'
import fs from 'fs'
import path from 'path'

const exec = promisify(execFile)
const REPO = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

/**
 * State disimpan di global: fs.watch(plugins/) re-import modul ini setiap file berubah,
 * jadi state lokal akan hilang (pending approval ikut hilang).
 */
const state = global.__autoupdateState || (global.__autoupdateState = {
  conn: null,
  enabled: true,
  intervalMin: 5,
  approvalMin: 30,     // batas waktu owner harus approve sebelum request kedaluwarsa
  silentMs: 2 * 60 * 1000,
  pending: null,       // { id, commits, files, requestMsgId, timer }
  checking: false,
  watcher: null
})

const ownerJids = () => Array.isArray(global.owner)
  ? global.owner.filter(([id]) => id).map(([id]) => id.replace(/[^0-9]/g, '') + '@s.whatsapp.net')
  : []

const git = (args) => exec('git', args, {
  cwd: REPO,
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  timeout: 60000
})

/**
 * Server private repo: origin tak menyimpan kredensial.
 * Kalau GITHUB_TOKEN / GH_TOKEN di-set di environment panel, pakai header Authorization
 * saat fetch/pull (tidak ditulis ke .git/config, tidak muncul di log).
 * PENTING: tetap pakai remote name 'origin' supaya refs/remotes/origin/* ikut ter-update.
 */
const authArgs = () => {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN
  if (!token) return []
  const basic = Buffer.from(`x-access-token:${token}`).toString('base64')
  return ['-c', `http.extraheader=Authorization: Basic ${basic}`]
}

const fetchRemote = async () => git([...authArgs(), 'fetch', 'origin', '--quiet'])

const pullRemote = async (br) => git([...authArgs(), 'pull', 'origin', br, '--ff-only'])

const branch = async () => {
  try { return (await git(['rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim() || 'main' }
  catch { return 'main' }
}

const revParse = async (ref) => {
  try { return (await git(['rev-parse', ref])).stdout.trim() }
  catch { return '' }
}

const newCommits = async (ref) => {
  try {
    return (await git(['log', '--oneline', '-n 20', `HEAD..${ref}`])).stdout.trim().split('\n').filter(Boolean)
  } catch { return [] }
}

const changedFiles = async (ref) => {
  try {
    return (await git(['diff', '--name-only', 'HEAD', ref])).stdout.trim().split('\n').filter(Boolean)
  } catch { return [] }
}

const sendOwners = async (text) => {
  const conn = state.conn || global.conn
  if (!conn) return console.log('[autoupdate] conn belum siap:', text)
  for (const jid of ownerJids()) {
    try { await conn.sendMessage(jid, { text }) }
    catch (e) { console.error('[autoupdate] gagal kirim ke', jid, e.message) }
  }
}

/** Kirim permintaan izin ke owner pakai tombol interaktif ourin (quick_reply). */
const askApproval = async (req) => {
  const conn = state.conn || global.conn
  if (!conn) return console.log('[autoupdate] conn belum siap, request tidak terkirim')
  const text =
    `*🔄 UPDATE TERSEDIA — BUTUH IZIN* 🔄\n\n` +
    `📦 *File berubah (${req.files.length}):*\n` +
    (req.files.length ? req.files.slice(0, 25).map(f => '▸ ' + f).join('\n') : '▸ (tidak ada)') +
    (req.files.length > 25 ? `\n▸ …dan ${req.files.length - 25} lainnya` : '') +
    `\n\n📜 *Commit baru (${req.commits.length}):*\n` +
    (req.commits.length ? req.commits.map(c => '▸ ' + c).join('\n') : '▸ (tidak ada)') +
    `\n\n> Pull hanya jalan kalau owner setuju.\n> Berlaku ${state.approvalMin} menit.`

  // teks + tombol; id tombol = command yang diproses handler seperti pesan biasa
  const buttons = [
    {
      name: 'quick_reply',
      buttonParamsJson: JSON.stringify({ display_text: '✅ Setujui & Pull', id: `.autoupdate approve ${req.id}` })
    },
    {
      name: 'quick_reply',
      buttonParamsJson: JSON.stringify({ display_text: '❌ Tolak', id: `.autoupdate reject ${req.id}` })
    }
  ]

  for (const jid of ownerJids()) {
    try {
      const msg = await conn.sendMessage(jid, {
        interactiveMessage: { title: text, footer: global.namebot || 'NAGATO', header: '', buttons }
      })
      if (!req.requestMsgId) req.requestMsgId = msg?.key?.id
    } catch (e) {
      console.error('[autoupdate] gagal kirim tombol ke', jid, e.message)
      try { await conn.sendMessage(jid, { text }) } catch {}
    }
  }
}

/** Cek remote. Kalau ada commit baru -> minta izin owner (tidak pull sendiri). */
const checkUpdate = async ({ silent = true } = {}) => {
  if (state.checking || !state.enabled) return null
  if (state.pending) return silent ? null : 'pending'
  state.checking = true
  try {
    const br = await branch()
    const ref = 'origin/' + br
    await fetchRemote()
    const [local, remote] = await Promise.all([revParse('HEAD'), revParse(ref)])
    if (!local || !remote || local === remote) return null

    const [commits, files] = await Promise.all([newCommits(ref), changedFiles(ref)])
    const req = {
      id: 'upd_' + Date.now(),
      branch: br,
      commits,
      files,
      requestMsgId: null,
      timer: null
    }
    // kalau tidak ada owner terdaftar, jangan pull apa pun
    if (!ownerJids().length) {
      console.log('[autoupdate] update ada tapi global.owner kosong — pull dibatalkan')
      return null
    }
    req.timer = setTimeout(() => {
      if (state.pending?.id !== req.id) return
      state.pending = null
      sendOwners(`*⏱️ REQUEST KEDALUWARSA*\n\nUpdate tidak di-pull karena tidak ada izin owner dalam ${state.approvalMin} menit.`)
    }, state.approvalMin * 60 * 1000)

    state.pending = req
    console.log('[autoupdate] update terdeteksi, menunggu izin owner. id=' + req.id)
    await askApproval(req)
    return req
  } catch (e) {
    console.error('[autoupdate] cek gagal:', e.message)
    return null
  } finally {
    state.checking = false
  }
}

/** Pull setelah owner setuju. */
const doPull = async () => {
  const req = state.pending
  if (!req) return false
  clearTimeout(req.timer)
  state.pending = null

  const pluginsBefore = Object.keys(global.plugins || {}).length
  global.autoUpdateSilent = true
  try {
    await pullRemote(req.branch)
    const { stdout } = await git(['log', '--oneline', '-1'])
    // fs.watch(plugins/) di main.js otomatis re-import file yang berubah
    await new Promise(r => setTimeout(r, 3000))
    const pluginsAfter = Object.keys(global.plugins || {}).length

    await sendOwners(
      `*✅ UPDATE SELESAI*\n\n` +
      `\`${stdout.trim()}\`\n\n` +
      `📦 ${req.files.length} file diperbarui\n` +
      `🔌 Plugin: ${pluginsBefore} → ${pluginsAfter}` +
      (pluginsAfter !== pluginsBefore
        ? '\n\n> Plugin baru/berubah sudah dimuat otomatis.'
        : '\n\n> Plugin tak berubah jumlahnya. Restart kalau ada perubahan inti (index.js/main.js).')
    )
    return true
  } catch (e) {
    console.error('[autoupdate] pull gagal:', e.message)
    const authHint = /could not read Username|Authentication failed|403/.test(e.message)
      ? '\n\n🔑 Repo private: set env `GITHUB_TOKEN` (PAT repo) di panel server, lalu ulangi.'
      : ''
    await sendOwners(
      `*❌ PULL GAGAL*\n\n\`\`\`${e.message}\`\`\`${authHint}\n\n` +
      `Kemungkinan konflik file lokal atau kredensial git server belum ada.\n` +
      `Perbaiki manual: \`git status\` → \`git stash\` → \`git pull --ff-only\``
    )
    return false
  } finally {
    setTimeout(() => { global.autoUpdateSilent = false }, state.silentMs)
  }
}

const ensureWatcher = (conn) => {
  state.conn = conn
  // fs.watch(plugins/) re-import modul ini tiap file berubah -> cegah interval ganda
  if (global.__autoupdateWatcher) return
  global.__autoupdateWatcher = setInterval(() => checkUpdate(), state.intervalMin * 60 * 1000)
  state.watcher = global.__autoupdateWatcher
  console.log('[autoupdate] watcher aktif, cek tiap', state.intervalMin, 'menit (pull butuh izin owner)')
  checkUpdate()
}

/**
 * Bootstrap: plugin di-load sebelum socket terhubung (global.conn ada, user belum).
 * Tunggu sampai socket siap, lalu nyalakan watcher tanpa perlu owner memicu command dulu.
 */
const boot = () => {
  const ready = global.conn?.user?.id
  if (!ready) return setTimeout(boot, 15000).unref?.()
  ensureWatcher(global.conn)
}
boot()

const statusText = async () => {
  const ref = 'origin/' + (await branch())
  const [local, remote] = await Promise.all([revParse('HEAD'), revParse(ref)])
  const p = state.pending
  return (
    `*📡 STATUS AUTO UPDATE*\n\n` +
    `Status: ${state.enabled ? '✅ Aktif' : '❌ Mati'}\n` +
    `Mode: *butuh izin owner* sebelum pull\n` +
    `Interval cek: ${state.intervalMin} menit\n` +
    `Batas approve: ${state.approvalMin} menit\n` +
    `Menunggu izin: ${p ? `⏳ ${p.id} (${p.commits.length} commit)` : '❌ Tidak'}\n\n` +
    `Commit lokal: \`${local || '-'}\`\n` +
    `Commit remote: \`${remote || '-'}\`\n` +
    `${local && remote && local === remote ? '✅ Sudah versi terbaru' : '⚠️ Ada update, owner belum setuju'}\n\n` +
    `Sub: on | off | check | approve <id> | reject <id> | interval <m> | approve-min <m>`
  )
}

let handler = async (m, { conn, command, args }) => {
  ensureWatcher(conn)
  const cmd = command.toLowerCase()
  const sub = (args[0] || '').toLowerCase()

  // .pull / .update -> cek & minta izin (bukan pull langsung)
  if (cmd === 'pull' || cmd === 'update') {
    if (state.pending) return m.reply(`⏳ Menunggu izin owner untuk ${state.pending.id}. Ketik \`.${cmd} approve\` untuk menyetujui.`)
    await m.reply('🔍 Memeriksa update...')
    const req = await checkUpdate({ silent: false })
    if (req === 'pending') return m.reply('⏳ Masih menunggu izin owner sebelumnya.')
    if (!req && !state.pending) return m.reply('ℹ️ Sudah versi terbaru.')
    return
  }

  if (sub === 'on') {
    state.enabled = true
    ensureWatcher(conn)
    checkUpdate()
    m.reply(`✅ Auto update aktif — cek tiap ${state.intervalMin} menit, pull *hanya setelah owner setuju*.`)
    return
  }

  if (sub === 'off') {
    state.enabled = false
    if (state.pending) {
      clearTimeout(state.pending.timer)
      state.pending = null
    }
    m.reply('🚫 Auto update dimatikan.')
    return
  }

  if (sub === 'check') {
    await m.reply('🔍 Memeriksa update...')
    const req = await checkUpdate({ silent: false })
    if (req === 'pending') return m.reply('⏳ Masih ada request menunggu izin.')
    if (!req) return m.reply('ℹ️ Sudah versi terbaru.')
    return
  }

  if (sub === 'approve') {
    const id = args[1]
    if (!state.pending) return m.reply('ℹ️ Tidak ada request update yang menunggu izin.')
    if (id && id !== state.pending.id) return m.reply(`❌ ID tidak cocok. Yang menunggu: \`${state.pending.id}\``)
    await m.reply(`✅ Izin diterima. Pull \`${state.pending.branch}\`...`)
    await doPull()
    return
  }

  if (sub === 'reject') {
    if (!state.pending) return m.reply('ℹ️ Tidak ada request yang menunggu.')
    const id = state.pending.id
    clearTimeout(state.pending.timer)
    state.pending = null
    m.reply(`❌ Update \`${id}\` ditolak. Bot tidak di-pull.`)
    return
  }

  if (sub === 'interval') {
    const n = parseInt(args[1])
    if (!n || n < 1) return m.reply('Contoh: .autoupdate interval 5 (menit)')
    state.intervalMin = n
    clearInterval(state.watcher)
    state.watcher = null
    global.__autoupdateWatcher = null
    ensureWatcher(conn)
    m.reply(`🔁 Cek update tiap *${n} menit*`)
    return
  }

  if (sub === 'approve-min') {
    const n = parseInt(args[1])
    if (!n || n < 1) return m.reply('Contoh: .autoupdate approve-min 30 (menit)')
    state.approvalMin = n
    m.reply(`⏳ Batas waktu approve: *${n} menit*`)
    return
  }

  m.reply(await statusText())
}

handler.help = ['autoupdate', 'pull']
handler.tags = ['owner']
handler.command = /^(autoupdate|pull|update)$/i
handler.rowner = true

export default handler
export { checkUpdate, doPull, state }
