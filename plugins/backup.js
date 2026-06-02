import cron from 'node-cron';
import fs from 'fs';

// Menjadwalkan backup otomatis setiap jam 12 malam
cron.schedule('0 0 * * *', async () => {
    let nomorOwner = '6285794209006@s.whatsapp.net'; // Ganti nomor kamu
    let fileDatabase = './database.json'; // Jalur ke file database botmu

    if (fs.existsSync(fileDatabase)) {
        // Perintah bot untuk mengirim dokumen ke nomor kamu
        await conn.sendMessage(nomorOwner, { 
            document: fs.readFileSync(fileDatabase), 
            mimetype: 'application/json', 
            fileName: 'backup-database.json' 
        });
        console.log('Database berhasil dikirim ke Owner!');
    }
});