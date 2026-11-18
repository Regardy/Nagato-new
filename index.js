process.env.TMPDIR = '/home/container/tmp'
process.env.TMP = '/home/container/tmp'
process.env.TEMP = '/home/container/tmp'

import os from 'os'

console.log('[TMP DIR]', os.tmpdir())


import { ensureDependencies } from './lib/ensure-dependencies.js';

ensureDependencies();
const [{ default: yargs }, { default: cfonts }] = await Promise.all([
  import('yargs'),
  import('cfonts')
]);
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';
import { createRequire } from 'module';
import { createInterface } from 'readline';
import { setupMaster, fork } from 'cluster';
import { watchFile, unwatchFile } from 'fs';

// Setup console output
const { say } = cfonts;
const rl = createInterface(process.stdin, process.stdout);
const __dirname = dirname(fileURLToPath(import.meta.url));
const require = createRequire(__dirname);
const { name, author } = require(join(__dirname, './package.json'));

say('Lightweight\nWhatsApp Bot', { font: 'chrome', align: 'center', gradient: ['red', 'magenta'] });
say(`'${name}' By @${author.name || author}`, { font: 'console', align: 'center', gradient: ['red', 'magenta'] });

console.log('🐾 Starting...'); 
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

// Menentukan __dirname untuk lingkungan ESM
const __filename = fileURLToPath(import.meta.url);
const __lk = path.dirname(__filename);

// Konfigurasi Repository & Identitas Git
const REPO_URL = "https://github.com/Regardy/Nagato-new.git";
const GIT_NAME = "Regardy";
const GIT_EMAIL = "regaf5780@gmail.com";

function ensureGitSetup() {
  try {
    // 1. Cek apakah folder .git sudah ada
    if (!fs.existsSync(path.join(__lk, '.git'))) {
      console.log('[GitSetup] Folder .git tidak ditemukan. Memulai setup awal Git...');
      execSync('git init', { stdio: 'inherit' });
      execSync(`git remote add origin ${REPO_URL}`, { stdio: 'inherit' });
      execSync('git fetch origin', { stdio: 'inherit' });
      execSync('git checkout -f main || git checkout -f master', { stdio: 'inherit' });
      console.log('[GitSetup] Inisialisasi Git berhasil!');
    }

    // 2. Set konfigurasi user & amankan database.json agar tidak bentrok
    execSync(`git config user.name "${GIT_NAME}"`);
    execSync(`git config user.email "${GIT_EMAIL}"`);
    
    if (fs.existsSync(path.join(__lk, 'database.json'))) {
      execSync('git update-index --assume-unchanged database.json', { stdio: 'ignore' });
    }

  } catch (error) {
    console.error('[GitSetup] Gagal melakukan setup Git otomatis:', error.message);
  }
}

// Jalankan fungsi setup sebelum bot dinyalakan
ensureGitSetup();


var isRunning = false;

/**
 * Start a js file
 * @param {String} file `path/to/file`
 */
function start(file) {
  if (isRunning) return;
  isRunning = true;

  let args = [join(__dirname, file), ...process.argv.slice(2)];
  say([process.argv[0], ...args].join(' '), { font: 'console', align: 'center', gradient: ['red', 'magenta'] });
  
  setupMaster({ exec: args[0], args: args.slice(1) });
  let p = fork();

  p.on('message', data => {
    console.log('[✅RECEIVED]', data);
    switch (data) {
      case 'reset':
        p.kill(); // Change here
        isRunning = false;
        start(file);
        break;
      case 'uptime':
        p.send(process.uptime());
        break;
      default:
          console.warn('[⚠️ UNRECOGNIZED MESSAGE]', data);
    }
  });

  p.on('exit', (_, code) => {
    isRunning = false;
    console.error('[❗] Exited with code:', code);
    if (code !== 0) {
      console.log('[🔄 Restarting worker due to non-zero exit code...');
      return start(file);
    }
    
    watchFile(args[0], () => {
      unwatchFile(args[0]);
      start(file);
    });
  });

  let opts = yargs(process.argv.slice(2)).exitProcess(false).parse();
  
  if (!opts['test']) {
    if (!rl.listenerCount()) {
      rl.on('line', line => {
        p.emit('message', line.trim());
      });
    }
  }
}

start('main.js');
