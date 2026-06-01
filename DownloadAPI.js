import express from 'express';
import youtubedl from 'youtube-dl-exec';

const app = express();

app.get('/api/download', async (req, res) => {
    const url = req.query.url;
    
    if (!url) return res.status(400).json({ status: false, message: 'Mana linknya njir?' });

    try {
        // dumpSingleJson buat narik data + link mentahannya tanpa nyimpen file
        const data = await youtubedl(url, { dumpSingleJson: true, noWarnings: true });
        
        res.json({
            status: true,
            title: data.title,
            thumbnail: data.thumbnail,
            media: data.url, 
            platform: data.extractor
        });
    } catch (e) {
        console.error(e);
        res.status(500).json({ status: false, message: 'Gagal narik data. Link di-private atau invalid.' });
    }
});

// Otomatis ngebaca port dari panel Pterodactyl lu
const port = process.env.PORT || process.env.SERVER_PORT || 3000;
app.listen(port, () => {
    console.log(`API Downloader nyala di port ${port}`);
});
