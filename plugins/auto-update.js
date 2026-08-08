/*
 * AUTO UPDATE FROM GITHUB
 * - Poll `git fetch` tiap 3 menit
 * - Update terdeteksi -> notify 5 menit kemudian (daftar file & commit)
 * - Pull otomatis 10 menit setelah deteksi (git pull --ff-only, hanya file yang berubah)
 * - Saat pull: global.autoUpdateSilent = true, bot diam 2 menit
 * - Bot TIDAK restart setelah update, tetap berjalan
 */
import { exec } from 'child_process'
import { promisify } from 'util'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const execAsync = promisify(exec)
// root repo = dirname dari folder plugins/ (lokasi file ini), kebal dari beda CWD
const CWD = dirname(dirname(fileURLToPath(import.meta.url)))

const POLL_INTERVAL = 3 * 60 * 1000   // cek github tiap 3 menit
const DELAY_NOTIFY = 5 * 60 * 1000    // notify 5 menit sebelum update
const DELAY_PULL = 10 * 60 * 1000     // update 10 menit setelah update terlihat
const SILENT_DURATION = 2 * 60 * 1000 // bot diam 2 menit saat/ setelah pull

let scheduled = false
let busy = false

const git = (cmd) => execAsync(cmd, { cwd: CWD })

const ownerJids = () => (global.owner || [])
  .filter(([n]) => n)
  .map(([n]) => n.replace(/[^0-9]/g, '') + '@s.whatsapp.net')

async function sendText(text) {
  const conn = global.conn
  if (!conn) return
  for (const jid of ownerJids()) {
    try {
      await conn.sendMessage(jid, { text })
    } catch (e) {
      console.error('[AutoUpdate] gagal kirim ke', jid, e)
    }
  }
}

async function getInfo() {
  const [{ stdout: log }, { stdout: files }] = await Promise.all([
    git('git log --oneline HEAD..@{u} --max-count=20'),
    git('git diff --name-only HEAD @{u}')
  ])
  const commitList = log.trim().split('\n').filter(Boolean)
  const fileList = files.trim().split('\n').filter(Boolean)
  return { commitList, fileList }
}

async function notifyUpdate() {
  try {
    const { commitList, fileList } = await getInfo()
    const msg =
      '🔄 *UPDATE TERDETEKSI* 🔄\n\n' +
      'Bot akan update otomatis dalam ±5 menit.\n\n' +
      '📦 *File yang berubah:*\n' +
      (fileList.length ? fileList.map(f => '▸ ' + f).join('\n') : '▸ (tidak ada)') +
      '\n\n📜 *Commit dari GitHub:*\n' +
      (commitList.length ? commitList.map(c => '▸ ' + c).join('\n') : '▸ (tidak ada)') +
      '\n\n⏳ Bot akan diam 2 menit selama update.'
    await sendText(msg)
  } catch (e) {
    console.error('[AutoUpdate] notify gagal:', e)
  }
}

async function doPull() {
  busy = true
  scheduled = false
  global.autoUpdateSilent = true // bot diam 2 menit
  try {
    await git('git pull --ff-only')
    const { stdout } = await git('git log --oneline -1')
    await sendText('✅ *UPDATE SELESAI*\n\n' + stdout.trim() + '\n\nBot tetap berjalan. Restart manual jika perubahan butuh dimuat ulang penuh.')
  } catch (e) {
    await sendText('⚠️ *AUTO-UPDATE GAGAL*\n\n' + (e.stderr || e.message).trim() + '\n\nFile lokal termodifikasi? Reset manual: `git reset --hard origin/main`')
  } finally {
    setTimeout(() => {
      global.autoUpdateSilent = false
      busy = false
    }, SILENT_DURATION)
  }
}

async function checkUpdate() {
  if (busy || scheduled) return
  try {
    await git('git fetch origin --quiet')
    const { stdout } = await git('git rev-parse HEAD')
    const { stdout: upstream } = await git('git rev-parse @{u}')
    if (stdout.trim() === upstream.trim()) return // tidak ada update
    scheduled = true
    console.log('[AutoUpdate] Update terdeteksi! Pull dalam 10 menit.')
    setTimeout(notifyUpdate, DELAY_NOTIFY)
    setTimeout(doPull, DELAY_PULL)
  } catch (e) {
    console.error('[AutoUpdate] cek gagal:', e.message || e)
  }
}

setTimeout(checkUpdate, 60 * 1000) // cek pertama setelah 1 menit
setInterval(checkUpdate, POLL_INTERVAL)

export default {}
