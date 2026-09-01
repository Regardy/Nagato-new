
// Fungsi buat nembak API AI


async function tanyaAI(pesanUser) {
    const endpoint = 'https://rgbiz6v.abc-tunnel.us/v1';
    const apiKey = 'sk-a910c6cafd831993-dur310-a9e54277';
    const systemPrompt = "Lu anak gen z yang frontal, dingin, ngegas, cuek, ga mau banyak ngomong tapi asik dan seru. Kalau dimintain informasi, kasih yang detail tapi singkat banget. Jangan pernah keliatan kaya AI. jangan alay, tidak alay, tegas, bodo amat tapi sayang dan tsundere, tidak menggunakan bahasa yang rumit dan panjang, lebihsuka to the point tapi jelas. ga banyak menjelaskan hal hal ga penting, hanya menjelaskan apa yang dibutuhkan, ulang text jika hasil chat ada chat melenceng dari yang di minta";

    try {
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                // Kalo API lu butuh auth di header:
                'Authorization': `Bearer ${apiKey}` 
                // Kalo pake Gemini biasanya API key ditaruh di URL endpoint, hapus aja line ini kalo ga butuh
            },
            body: JSON.stringify({
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: pesanUser }
                ]
            })
        });

        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);

        const data = await response.json();
        
        // SESUAIIN JUGA CARA NGAMBIL RESULT-NYA
        // Contoh kalo OpenAI: return data.choices[0].message.content;
        return data.result; 

    } catch (error) {
        console.error("AI-nya nyangkut jing:", error);
        return "Server AI lagi ampas, coba lagi ntar.";
    }
}

// Cara pasang di 9router / handler WA lu
// Misal trigger botnya pake awalan "!ai"
router.onMessage(async (msg) => {
    const text = msg.body || msg.text; // Sesuaikan sama object message bot lu

    if (text.startsWith('!ai ')) {
        const prompt = text.slice(4); // motong "!ai "
        
        // Kasih loading bentar biar ga dikira mati
        await msg.reply("Bentar, mikir dulu..."); 
        
        const balasan = await tanyaAI(prompt);
        await msg.reply(balasan);
    }
});