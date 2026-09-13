import { execFile } from 'child_process';
import util from 'util';
import path from 'path';
import fs from 'fs';

const execFilePromise = util.promisify(execFile);

let handler = async (m, { conn, text, usedPrefix, command }) => {
    if (!text) return m.reply(`Penggunaan: *${usedPrefix + command}* <judul lagu/artist>`);

    await m.reply(`🔍 Sedang mencari & memproses FLAC: *${text}*...`);

    try {
        const cliPath = path.join(process.cwd(), 'flacidal-cli');
        
        // Eksekusi binary Go
        const { stdout, stderr } = await execFilePromise(cliPath, [
            '-query', text,
            '-output', './downloads'
        ]);

        if (stderr && !stdout) throw new Error(stderr);

        const filePath = stdout.trim();

        if (!fs.existsSync(filePath)) {
            throw new Error('File hasil download tidak ditemukan');
        }

        // Kirim dokumen FLAC ke chat WA
        await conn.sendMessage(m.chat, {
            document: { url: filePath },
            mimetype: 'audio/flac',
            fileName: `${text}.flac`
        }, { quoted: m });

    } catch (err) {
        console.error('FLAC Plugin Error:', err);
        m.reply('❌ Gagal mendownload lagu FLAC.');
    }
};

handler.help = ['flac <judul>'];
handler.tags = ['downloader'];
handler.command = /^(flac|playflac)$/i;

export default handler;
