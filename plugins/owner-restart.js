import { spawn } from 'child_process'
let handler = async (m, { conn }) => {
    if (!process.send) throw 'Dont: node main.js\nDo: node index.js'
    
    if (global.conn.user.jid == conn.user.jid) {
        await m.reply('```R E S T A R T . . .```')
        await new Promise(resolve => setTimeout(resolve, 2000)) // Delay 2 detik biar soket WA sempet nyelesaiin pengiriman
        process.send('reset')
    } else throw '_eeeeeiiittsssss..._'
}
handler.help = ['restart']
handler.tags = ['owner']
handler.command = /^(res(tart)?)$/i

handler.rowner = true

export default handler
