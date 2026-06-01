const express = require('express');
const youtubedl = require('youtube-dl-exec');
const app = express();

app.get('/api/download', async (req, res) => {
    const url = req.query.url;
    
    if (!url) return res.status(400).json({ status: false, message: 'Mana linknya njir?' });

    try {
        // dumpSingleJson buat narik data + link mentahannya tanpa nyimpen file ke server lu
        const data = await youtubedl(url, { dumpSingleJson: true, noWarnings: true });
        
        res.json({
            status: true,
            title: data.title,
            thumbnail: data.thumbnail,
            // Format link video mentahannya biasanya ada di data.url
            media: data.url, 
            platform: data.extractor
        });
    } catch (e) {
        console.error(e);
        res.status(500).json({ status: false, message: 'Gagal narik data. Link di-private atau invalid.' });
    }
});

app.listen(3000, () => {
    console.log('API All-in-One Downloader nyala di port 3000');
});
