import slsk from 'slsk-client';
import fs from 'fs';
import path from 'path';

let handler = async (m, { conn, text, usedPrefix, command }) => {
    if (!text) return m.reply(`Penggunaan: *${usedPrefix + command}* <judul lagu/artist>`);

    await m.reply(`🔍 Mencari file FLAC untuk *${text}* di jaringan Soulseek...`);

    // Pastikan folder downloads ada
    const downloadDir = path.join(process.cwd(), 'downloads');
    if (!fs.existsSync(downloadDir)) {
        fs.mkdirSync(downloadDir, { recursive: true });
    }

    // Connect ke Soulseek P2P Network
    slsk.connect({
        user: 'slsk_user_' + Math.floor(Math.random() * 10000),
        pass: 'slsk_pass_' + Math.floor(Math.random() * 10000)
    }, (err, client) => {
        if (err) {
            console.error('Soulseek Connect Error:', err);
            return m.reply('❌ Gagal terhubung ke jaringan Soulseek.');
        }

        // Cari file berdasarkan query
        client.search({ req: text, timeout: 6000 }, async (err, res) => {
            if (err || !res || res.length === 0) {
                return m.reply('❌ Lagu tidak ditemukan di jaringan Soulseek.');
            }

            // Filter hasil pencarian khusus file .flac dengan speed > 0
            const flacFiles = res.filter(file => 
                file.file && 
                file.file.toLowerCase().endsWith('.flac') && 
                file.speed > 0
            );

            if (flacFiles.length === 0) {
                return m.reply('❌ File berformat FLAC tidak ditemukan untuk lagu ini.');
            }

            // Urutkan dari ketersediaan/kecepatan terbaik (slots free dulu)
            flacFiles.sort((a, b) => (b.slots ? 1 : 0) - (a.slots ? 1 : 0) || b.speed - a.speed);
            const targetFile = flacFiles[0];

            const safeFileName = text.replace(/[^a-zA-Z0-9]/g, '_') + '.flac';
            const outputPath = path.join(downloadDir, safeFileName);

            await m.reply(`⏳ Mendownload *${path.basename(targetFile.file)}* (${(targetFile.size / (1024 * 1024)).toFixed(2)} MB)...`);

            // Download file dari peer Soulseek
            client.download({ file: targetFile, path: outputPath }, async (err, data) => {
                if (err) {
                    console.error('Download Error:', err);
                    return m.reply('❌ Gagal mendownload file dari peer Soulseek.');
                }

                try {
                    // Kirim file FLAC ke WhatsApp
                    await conn.sendMessage(m.chat, {
                        document: { url: outputPath },
                        mimetype: 'audio/flac',
                        fileName: `${text}.flac`
                    }, { quoted: m });

                } catch (sendErr) {
                    console.error('Send WA Error:', sendErr);
                    m.reply('❌ Gagal mengirim file audio ke WhatsApp.');
                }
            });
        });
    });
};

handler.help = ['flac <judul>'];
handler.tags = ['downloader'];
handler.command = /^(flac|playflac)$/i;

export default handler;
