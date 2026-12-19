/**
 ╔══════════════════════
      ⧉  [proxy] — [tools]
╚══════════════════════

  ✺ Type     : Plugin ESM
  ✺ Source   : https://whatsapp.com/channel/0029VbAXhS26WaKugBLx4E05
  ✺ Creator  : SXZnightmare
*/

const headers = { 'User-Agent': 'Mozilla/5.0' }

async function fromGeonode() {
    const res = await fetch('https://proxylist.geonode.com/api/proxy-list?limit=50&page=1&sort_by=lastChecked&sort_type=desc&protocols=http%2Chttps', { headers })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    const list = data.data || []
    if (!list.length) throw new Error('Data proxy kosong')
    const p = list[Math.floor(Math.random() * list.length)]
    return {
        ip: p.ip,
        port: p.port,
        country: p.country || '-',
        org: p.org || p.isp || '-',
        latency: Math.round(p.latency ?? p.responseTime ?? 0) || '-',
        anonymity: p.anonymityLevel || '-',
        full: `${(p.protocols && p.protocols[0]) || 'http'}://${p.ip}:${p.port}`
    }
}

async function fromProxifly() {
    const res = await fetch('https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/all/data.txt', { headers })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const lines = (await res.text()).split('\n').map(s => s.trim()).filter(s => /^(http|https|socks4|socks5):\/\//.test(s))
    if (!lines.length) throw new Error('Data proxy kosong')
    const line = lines[Math.floor(Math.random() * lines.length)]
    const url = new URL(line)
    return {
        ip: url.hostname,
        port: url.port,
        country: '-',
        org: '-',
        latency: '-',
        anonymity: '-',
        full: line
    }
}

let handler = async (m, { conn, usedPrefix, command }) => { 
    try {
        await conn.sendMessage(m.chat, { react: { text: '⏳', key: m.key } });

        let proxy
        try {
            proxy = await fromGeonode()
        } catch {
            proxy = await fromProxifly()
        }

        const message = `
✅ *PROXY BERHASIL DITEMUKAN!*

📍 *IP Address:* ${proxy.ip}
🚪 *Port:* ${proxy.port}
🌍 *Country:* ${proxy.country}
🏢 *Organization:* ${proxy.org}
⚡ *Latency:* ${proxy.latency} ms
🕵️ *Anonymity:* ${proxy.anonymity}
🔗 *Full Address:* ${proxy.full}
        `.trim();

        await conn.reply(m.chat, message, m);

    } catch (error) {
        await conn.reply(m.chat, `🍂 *Gagal mengambil proxy!*\nError: ${error.message}`, m);
    } finally {
        await conn.sendMessage(m.chat, { react: { text: '', key: m.key } });
    }
};

handler.help = ['proxy'];
handler.tags = ['tools'];
handler.command = /^(proxy)$/i;
handler.limit = true;
handler.register = false;

export default handler;
