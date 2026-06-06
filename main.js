process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = '1';

import './config.js';
import path, { join } from 'path';
import { platform } from 'process';
import { fileURLToPath, pathToFileURL } from 'url';
import { createRequire } from 'module';
import { readdirSync, statSync, unlinkSync, existsSync, readFileSync, watch } from 'fs';
import yargs from 'yargs/yargs';
import { hideBin } from 'yargs/helpers';
import { spawn } from 'child_process';
import _ from 'lodash';
import syntaxError from 'syntax-error';
import chalk from 'chalk';
import { tmpdir } from 'os';
import readline from 'readline';
import { format } from 'util';
import pino from 'pino';
import ws from 'ws';
import {
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeInMemoryStore,
    makeCacheableSignalKeyStore,
    Browsers
} from '@itsliaaa/baileys';
import { Low, JSONFile } from 'lowdb';
import { makeWASocket, protoType, serialize } from './lib/simple.js';
import cloudDBAdapter from './lib/cloudDBAdapter.js';
import { mongoDB, mongoDBV2 } from './lib/mongoDB.js';

const { chain } = _;
const PORT = process.env.PORT || process.env.SERVER_PORT || 3000;

// Setup global utilities
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '1';
protoType();
serialize();

global.__filename = function filename(fileUrl = import.meta.url, isNotWindows = platform !== 'win32') {
    return isNotWindows 
        ? (/file:\/\/\//.test(fileUrl) ? fileURLToPath(fileUrl) : fileUrl) 
        : pathToFileURL(fileUrl).toString();
};

global.__dirname = function dirname(fileUrl) {
    return path.dirname(global.__filename(fileUrl, true));
};

global.require = function require(fileUrl = import.meta.url) {
    return createRequire(fileUrl);
};

global.API = (name, path = '/', query = {}, apikeyname) => {
    const baseUrl = name in global.APIs ? global.APIs[name] : name;
    const queryString = (query || apikeyname) 
        ? '?' + new URLSearchParams({ ...query, ...(apikeyname ? { [apikeyname]: global.APIKeys[name in global.APIs ? global.APIs[name] : name] } : {}) }) 
        : '';
    return baseUrl + path + queryString;
};

global.timestamp = { start: new Date() };

const __dirname = global.__dirname(import.meta.url);

global.opts = new Object(yargs(hideBin(process.argv)).exitProcess(false).parse());
global.prefix = new RegExp('^[' + (opts.prefix || 'xzXZ/i!#$%+£¢€¥^°=¶∆×÷π√•|~_&').replace(/[|\\{}()[\]^$+*?.\-\^]/g, '\\$&') + ']');

// Database Initialization
global.db = new Low(
    /https?:\/\//.test(opts.db || '') 
        ? new cloudDBAdapter(opts.db) 
        : /mongodb(\+srv)?:\/\//i.test(opts.db) 
            ? opts.v2 ? new mongoDBV2(opts.db) : new mongoDB(opts.db) 
            : new JSONFile((opts._[0] ? opts._[0] + '_' : '') + 'database.json')
);
global.DATABASE = global.db;

global.loadDatabase = async function loadDatabase() {
    if (db.READ) {
        return new Promise(resolve => setInterval(function () {
            if (!db.READ) {
                clearInterval(this);
                resolve(db.data == null ? global.loadDatabase() : db.data);
            }
        }, 1000));
    }
    if (db.data !== null) return;
    db.READ = true;
    await db.read().catch(console.error);
    db.READ = null;
    db.data = {
        users: {},
        chats: {},
        stats: {},
        msgs: {},
        sticker: {},
        settings: {},
        ...(db.data || {})
    };
    global.db.chain = chain(db.data);
};
loadDatabase();

// Terminal Input Setup
const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

const question = (text) => new Promise((resolve) => rl.question(text, resolve));

// Baileys Connection Setup
const { version, isLatest } = await fetchLatestBaileysVersion();
const { state, saveCreds } = await useMultiFileAuthState('sessions');
const store = makeInMemoryStore({ logger: pino({ level: 'silent' }) });

const connectionOptions = {
    version,
    logger: pino({ level: 'fatal' }),
    printQRInTerminal: false,
    browser: Browsers.ubuntu('Chrome'),
    auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, pino().child({ level: 'silent', stream: 'store' }))
    },
    getMessage: async (key) => {
        const msg = await store.loadMessage(key.remoteJid, key.id);
        return msg?.message || undefined;
    },
    generateHighQualityLinkPreview: true,
    patchMessageBeforeSending: (message) => {
        const isViewOnce = !!(message.buttonsMessage || message.templateMessage || message.listMessage);
        if (isViewOnce) {
            message = {
                viewOnceMessage: {
                    message: {
                        messageContextInfo: {
                            deviceListMetadataVersion: 2,
                            deviceListMetadata: {}
                        },
                        ...message
                    }
                }
            };
        }
        return message;
    },
    connectTimeoutMs: 60000,
    defaultQueryTimeoutMs: 0,
    syncFullHistory: false,
    markOnlineOnConnect: true,
    keepAliveIntervalMs: 10000,
    shouldIgnoreJid: (jid) => typeof jid === 'string' && jid.endsWith('@newsletter'),
    transactionOpts: { maxCommitRetries: 3, delayBetweenTriesMs: 100 },
    appStateMacVerification: { patch: true, snapshot: true }
};

global.conn = makeWASocket(connectionOptions);
store.bind(global.conn.ev);
conn.isInit = false;

// Pairing Code Logic
if (!conn.authState.creds.registered) {
    let phoneNumber = (global.pairing || global.number || '').replace(/[^0-9]/g, '');
    if (!phoneNumber) {
        console.log(chalk.black.bgBeta('Masukkan nomor telepon di config terlebih dahulu!'));
        console.log(chalk.red('Contoh: global.pairing = "628xxx"'));
    } else {
        console.log(chalk.black.bgWhite('Menghubungkan menggunakan kode pairing ke nomor: ' + phoneNumber + ' '));
        setTimeout(async () => {
            try {
                let code = await conn.getPairingCode(phoneNumber);
                code = code?.match(/.{1,4}/g)?.join('-') || code;
                console.log(chalk.black.bgGreen('Kode Pairing Anda: '), chalk.black.bgWhite(code));
            } catch (error) {
                console.log(chalk.red('Gagal mendapatkan kode pairing: '), error);
            }
        }, 3500);
    }
}

// Reset Limit Database Automatic (Setiap 24 Jam)
async function resetLimit() {
    try {
        let users = Object.entries(global.db.data.users);
        let defaultLimit = 25;
        users.forEach(([jid, user]) => {
            if (user.limit <= defaultLimit) user.limit = defaultLimit;
        });
        console.log('Limit berhasil direset!');
    } finally {
        setInterval(() => resetLimit(), 8640000);
    }
}

if (!opts.server) {
    (await import('./server.js')).default(PORT);
    setInterval(async () => {
        if (global.db.data) await global.db.write().catch(console.error);
        clearTmp();
    }, 60000);
}

// Function Clear Directory Tmp
function clearTmp() {
    const targetDirs = [tmpdir(), join(__dirname, './tmp')];
    const fileList = [];
    targetDirs.forEach(dir => readdirSync(dir).forEach(file => fileList.push(join(dir, file))));
    
    return fileList.map(filePath => {
        const fileStat = statSync(filePath);
        if (fileStat.isFile() && Date.now() - fileStat.mtimeMs >= 1000 * 60 * 3) {
            return unlinkSync(filePath);
        }
        return false;
    });
}

// Function Clear Directory Sessions
async function clearSessions(sessionPath = 'sessions') {
    try {
        const files = readdirSync(sessionPath);
        const deletedFiles = await Promise.all(files.map(async file => {
            try {
                const filePath = path.join(sessionPath, file);
                const fileStat = statSync(filePath);
                if (fileStat.isFile() && file !== 'creds.json') {
                    unlinkSync(filePath);
                    console.log('Session terhapus:', filePath);
                    return filePath;
                }
            } catch (err) {
                console.error('Gagal menghapus file ' + file + ': ' + err.message);
            }
        }));
        return deletedFiles.filter(file => file !== null);
    } catch (error) {
        console.error('Gagal membersihkan session: ' + error.message);
        return [];
    } finally {
        setTimeout(() => clearSessions(sessionPath), 3600000);
    }
}

// Handle Connection Update
async function connectionUpdate(update) {
    const { receivedPendingNotifications, connection, lastDisconnect, isOnline, isNewLogin } = update;
    if (isNewLogin) conn.isInit = true;
    
    if (connection == 'connecting') {
        console.log(chalk.yellow('Menghubungkan ke WhatsApp...'));
    } else if (connection == 'open') {
        console.log(chalk.green('Koneksi Terbuka (Connected)'));
        conn.isInit = false;
        try {
            const restartMsg = Buffer.from('UkVTVEFSTCBCT1Q=', 'base64').toString(); // "RESTART BOT"
            await conn.sendMessage(restartMsg);
        } catch {}
    }
    
    if (isOnline == true) console.log(chalk.green('Bot Online'));
    else if (isOnline == false) console.log(chalk.red('Bot Offline'));
    
    if (receivedPendingNotifications) {
        console.log(chalk.green('Menyelesaikan notifikasi tertunda...'));
    }
    
    if (connection == 'close') {
        console.log(chalk.red('Koneksi Terputus...'));
        if (lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) {
            console.log(await global.reloadHandler(true));
        }
    }
    
    global.timestamp.connect = new Date();
    if (global.db.data == null) await global.loadDatabase();
}

process.on('uncaughtException', console.error);

let isInit = true;
let handler = await import('./handler.js');

global.reloadHandler = async function (forceRestart) {
    try {
        const currentHandler = await import('./handler.js?update=' + Date.now()).catch(console.error);
        if (Object.keys(currentHandler || {}).length) handler = currentHandler;
    } catch (err) {
        console.error(err);
    }
    
    if (forceRestart) {
        try {
            global.conn.ws.close();
        } catch {}
        conn.ev.removeAllListeners();
        global.conn = makeWASocket(connectionOptions);
        store.bind(global.conn.ev);
        isInit = true;
    }
    
    if (!isInit) {
        conn.ev.off('messages.upsert', conn.handler);
        conn.ev.off('group-participants.update', conn.participantsUpdate);
        conn.ev.off('groups.update', conn.groupsUpdate);
        conn.ev.off('message.delete', conn.onDelete);
        conn.ev.off('presence.update', conn.presenceUpdate);
        conn.ev.off('connection.update', conn.connectionUpdate);
        conn.ev.off('creds.update', conn.credsUpdate);
    }
    
    conn.handler = handler.handler.bind(global.conn);
    conn.participantsUpdate = handler.participantsUpdate.bind(global.conn);
    conn.groupsUpdate = handler.groupsUpdate.bind(global.conn);
    conn.onDelete = handler.deleteTracking.bind(global.conn);
    conn.connectionUpdate = connectionUpdate.bind(global.conn);
    conn.credsUpdate = saveCreds.bind(global.conn);
    
    conn.ev.on('messages.upsert', conn.handler);
    conn.ev.on('group-participants.update', conn.participantsUpdate);
    conn.ev.on('groups.update', conn.groupsUpdate);
    conn.ev.on('message.delete', conn.onDelete);
    conn.ev.on('presence.update', conn.presenceUpdate);
    conn.ev.on('connection.update', conn.connectionUpdate);
    conn.ev.on('creds.update', conn.credsUpdate);
    
    isInit = false;
    return true;
};

const pluginFolder = global.__dirname(join(__dirname, './plugins'));
const pluginFilter = ext => /\.js$/.test(ext);

global.plugins = {};
async function filesInit() {
    for (let file of readdirSync(pluginFolder).filter(pluginFilter)) {
        try {
            let filePath = global.__filename(join(pluginFolder, file));
            const module = await import(filePath);
            global.plugins[file] = module.default || module;
        } catch (err) {
            conn.logger.error(err);
            delete global.plugins[file];
        }
    }
}

filesInit().then(() => console.log(chalk.green(`Berhasil memuat ${Object.keys(global.plugins).length} plugins`))).catch(console.error);

global.reload = async (event, file) => {
    if (pluginFilter(file)) {
        let filePath = global.__filename(join(pluginFolder, file), true);
        if (file in global.plugins) {
            if (existsSync(filePath)) conn.logger.info(`Plugin '${file}' diperbarui.`);
            else {
                conn.logger.warn(`Plugin '${file}' dihapus.`);
                return delete global.plugins[file];
            }
        } else {
            conn.logger.info(`Plugin baru ditemukan: '${file}'`);
        }
        
        let checkSyntax = syntaxError(readFileSync(filePath), file, {
            sourceType: 'module',
            allowAwaitOutsideFunction: true
        });
        
        if (checkSyntax) {
            conn.logger.error(`Syntax Error pada '${file}':\n${format(checkSyntax)}`);
        } else {
            try {
                const module = await import(global.__filename(filePath) + '?update=' + Date.now());
                global.plugins[file] = module.default || module;
            } catch (err) {
                conn.logger.error(`Gagal memuat plugin '${file}':\n${format(err)}`);
            } finally {
                global.plugins = Object.fromEntries(Object.entries(global.plugins).sort(([a], [b]) => a.localeCompare(b)));
            }
        }
    }
};

Object.freeze(global.plugins);
watch(pluginFolder, global.reload);
await global.reloadHandler();

// Quick Test System Dependencies (FFmpeg, ImageMagick, dsb.)
async function _quickTest() {
    let testCommands = await Promise.all([
        spawn('ffmpeg'),
        spawn('ffprobe'),
        spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-filter_complex', 'nullsrc=s=1x1', '-t', '1', '-f', 'null', '-']),
        spawn('convert'),
        spawn('magick'),
        spawn('gm'),
        spawn('find', ['--version'])
    ].map(child => {
        return Promise.race([
            new Promise(resolve => {
                child.on('close', code => resolve(code !== 127));
            }),
            new Promise(resolve => {
                child.on('error', () => resolve(false));
            })
        ]);
    }));
    
    const [ffmpeg, ffprobe, ffmpegWebp, convert, magick, gm, find] = testCommands;
    console.log(testCommands);
    
    let support = global.support = { ffmpeg, ffprobe, ffmpegWebp, convert, magick, gm, find };
    Object.freeze(global.support);
    
    if (!support.ffmpeg) conn.logger.warn('FFmpeg tidak terinstall! Beberapa fitur media tidak akan berfungsi.');
    if (support.ffmpeg && !support.ffmpegWebp) conn.logger.warn('FFmpeg WebP converter tidak optimal.');
    if (!support.convert && !support.magick && !support.gm) conn.logger.warn('ImageMagick atau GraphicsMagick tidak terinstall. Fitur sticker/canvas mungkin bermasalah.');
}

_quickTest().then(() => conn.logger.info('Quick test selesai.')).catch(console.error);