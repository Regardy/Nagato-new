<div align="center">

<img src="./assets/nagato-banner.jpg" alt="IJN Nagato (長門), flagship of the Sakura Empire from Azur Lane — official anime website artwork" width="920">

<h1>NAGATO MD</h1>

<p><strong>Sakura Empire Flagship WhatsApp Multi-Device Bot</strong></p>
<p>Sail with Nagato: a modular WhatsApp assistant for AI, media, games, and group management.</p>

<p>
  <img src="./assets/badges/nodejs.svg" alt="Node.js: engines not set in package.json">
  <img src="./assets/badges/esm.svg" alt="JavaScript: ES Module">
  <img src="./assets/badges/baileys.svg" alt="Baileys: Multi-Device">
  <img src="./assets/badges/plugins.svg" alt="Plugins: 686 JavaScript files">
  <img src="./assets/badges/architecture.svg" alt="Architecture: LID and PN identity separation, queued database transactions">
</p>

<p><a href="#english">English</a> · <a href="#zh">中文</a></p>

<p><a href="#key-features">Features</a> · <a href="#architecture-highlights">Architecture</a> · <a href="#local-installation">Installation</a> · <a href="#pterodactyl-deployment">Pterodactyl</a> · <a href="#credits--thanks">Credits</a></p>

</div>

<a id="english"></a>

## About the Project

**NAGATO MD** is a Multi-Device WhatsApp bot built with JavaScript ES Modules, themed after **IJN Nagato from Azur Lane**. Its plugin system covers AI chat, downloaders, sticker makers, games and RPG, utilities, and group administration.

- **686 `.js` plugin files** are available in `plugins/`, including automatic hooks and answer handlers. This is **not** a claim of 686 unique commands or 686 successfully loaded plugins.
- `package.json` uses `"type": "module"`, and the `baileys` dependency is an alias for `@whiskeysockets/baileys@7.0.0-rc14`.
- Runtime storage uses **lowdb / JSONFile**, with the user transaction service in [`lib/user-service.js`](./lib/user-service.js).

> The plugin count is a snapshot of the repository contents. One file may expose several aliases, have no command, or fail to import. The authoritative reference for actually active plugins is the `Successfully Loaded … Plugins` log at startup. An audit found a syntax error in `plugins/ai-hutao.js`; that file is still counted as a source file, not treated as active.

## Key Features

The examples below use the `.` prefix. Access, limits, API keys, and external service availability depend on each plugin.

| Category | Scope | Example commands |
| :--- | :--- | :--- |
| **AI** | Conversations and assistants powered by AI services | `.ai hello`, `.openai help plan an idea` |
| **Downloader** | TikTok, Instagram media, and song search | `.tiktok <url>`, `.ig <url>`, `.play <title>` |
| **Sticker / Media & Maker** | Image stickers, audio stickers, and creative text | `.sticker`, `.audiosticker`, `.brat <text>` |
| **Group Admin** | Manage members, mentions, and group welcomes | `.kick @user`, `.promote @user`, `.hidetag <text>`, `.enable welcome` |
| **Mini Games & RPG** | Guess-the-image, tic-tac-toe, and adventure | `.tebakgambar`, `.tictactoe`, `.adventure` |
| **Tools** | Calculator, QR generator, and translation | `.calc 2+2`, `.qr <text>`, `.translate <text>` |
| **Islamic** | Prayer times, surahs, and prophet stories | `.jadwalsholat jakarta`, `.surah`, `.kisahnabi adam` |
| **Owner / Panel** | Limit management and Pterodactyl provisioning | `.addlimit @user <amount>`, `.1gb <username>` |

Send `.menu` to view the menu built from runtime plugins. Admin/owner/panel commands require the appropriate permissions; a command appearing in this table does not mean all of its external services have been tested or are available.

<details>
<summary><strong>Audio Sticker: usage and media limits</strong></summary>

- Send/reply with a **photo, GIF, or sticker** using `.audiosticker`, then send **audio, a voice note, or a video** to the same chat within **60 seconds**. Sessions are separate per sender, including in groups.
- Videos up to **25 seconds** can be turned directly into animated stickers with sound. A video without an audio track opens a session for a separate voice input.
- A photo replied to with audio, or audio replied to with a photo, can be combined directly.
- Longer audio is trimmed to **25 seconds**. Input limit **20 MB**; output limit **880 KiB**.
- Custom pack: `.audiosticker Pack Name|Author`. Cancel: `.audiosticker cancel`.
- Aliases include `.stikeraudio`, `.stickeraudio`, `.figurinhasom`, and `.saudio`. Cost is **1 limit per command**; follow-up media without a command does not consume an extra limit.
- Requires `ffmpeg` / `ffprobe`, `libwebp` / `libopus` encoders, plus `sharp` and `node-webpmux`.

Available offline checks:

```bash
npm run test:audiosticker
```

This format uses extra protobuf fields through a send shim, not a library replacement or edits to `node_modules`. Local tests do not replace visual and audio playback testing in the recipient's WhatsApp app.

</details>

## Architecture Highlights

### WhatsApp Identity: LID and PN Remain Separate

WhatsApp can deliver either **LID** (`@lid`) or **PN** (`@s.whatsapp.net`) identities. The dispatcher in [`handler.js`](./handler.js) keeps `m.sender` as the transport identity, while `m.userJid` / the `userJid` context is used as the database identity.

- If the socket's official mapping is available, `findUserId()` in [`lib/simple.js`](./lib/simple.js) uses `signalRepository.lidMapping.getPNForLID()` to find the PN.
- If no mapping is available, the LID stays in the `@lid` namespace; LID digits are **not** treated as a phone number.
- [`lib/user-jid.js`](./lib/user-jid.js) provides the resolver for user lookups. This separation keeps message/mention identities intact without forcing a JID suffix replacement.

### Atomic Database Transactions for Limits and Resets

[`lib/user-service.js`](./lib/user-service.js) centralizes user transactions behind **per-JID queues and a global commit queue within a single process**. Permission checks and limit debits (`authorizeAndUseLimit`) happen together before a paid command runs, so two requests using this path cannot both spend the last balance.

- `transactUser()` works on a copy of the data and validates the balance before commit.
- Commit waits for `db.write()`; a write failure triggers a rollback of changes managed by the helper.
- `resetLimits()` persists limit changes and the `lastReset` marker together. Resets follow the **Asia/Jakarta** date, refill the daily limit to **50**, and skip owners as well as active/permanent premium users.
- [`main.js`](./main.js) checks resets at startup and every **60 seconds**. A reset that is actually due waits for protected handler activity to finish; a reset already satisfied does not need to hold up new messages.
- Periodic database flushes also use the same service queue so they do not persist partial changes in the middle of a commit.

> **Guarantee boundary:** this race-condition protection applies to operations routed through the service and coordinated activity. It is not a cross-process transaction or a guarantee that every legacy plugin uses the helper. Direct writes, detached tasks, and other processes are outside this boundary. Run **one writer instance** per `database.json`.

## Local Installation

### 1. Prerequisites

- **Node.js ≥20**, following the Baileys `engines` recorded in `package-lock.json`. The project's `package.json` **does not set `engines.node`**, so the badge intentionally avoids inventing a minimum version for the project. `Dockerfile` currently uses `node:26`; that is not proof that every Node version has been tested.
- **npm** and **Git**.
- **FFmpeg + ffprobe**, especially for media conversion and audio stickers. Make sure the FFmpeg build includes the `libwebp` and `libopus` encoders.
- **ImageMagick / WebP tools** if the media features you use require them; those packages are also installed by `Dockerfile`.
- A WhatsApp account to link and network access to WhatsApp plus the APIs required by plugins.

Check the executables before starting:

```bash
node --version
npm --version
git --version
ffmpeg -version
ffprobe -version
```

### 2. Clone and Install Dependencies

```bash
git clone https://github.com/Regardy/Nagato-new.git
cd Nagato-new
npm install
```

Run all following commands from the project directory. Do not run `main.js` alongside `npm start`.

### 3. Adjust Configuration

Edit [`config.js`](./config.js) before startup:

| Setting | What to adjust |
| :--- | :--- |
| `global.owner`, `global.nomorown`, `global.nameown` | Your own owner identity and number |
| `global.pairingNumber`, `global.nomorbot` | Bot number in international format, without `+`, spaces, or punctuation |
| `global.namebot`, `global.stickpack`, `global.stickauth` | Bot name and sticker pack identity |
| `global.APIs`, `global.APIKeys` | Providers and credentials for plugins that need them |
| `global.domain`, `global.apikey`, `global.capikey`, `global.egg`, `global.nestid`, `global.loc` | Only if using Pterodactyl provisioning features |

**Environment variables:** the current configuration code does not map `process.env`, and the entrypoint does not automatically load `.env`. Having `dotenv` installed as a dependency does not activate it. If you want to keep secrets in the environment, change the relevant assignments in `config.js` to read them, for example:

```js
// Example manual adaptation in config.js, not a built-in configuration.
global.apikey = process.env.PANEL_API_KEY || ''
global.capikey = process.env.PANEL_CLIENT_API_KEY || ''
```

Set those variables through the shell environment or panel **before** startup. Do not paste real keys into README, screenshots, logs, or commits. `.env` is ignored by Git, but `config.js` is tracked: do not commit local changes containing credentials. Renaming panel variables without mapping them in code has no effect.

### 4. Run and Link WhatsApp

```bash
npm start
```

**Pairing Code — the currently available flow:**

1. Fill `global.pairingNumber` in `config.js` with the bot's own number.
2. Start the bot and wait for the pairing code to print in the terminal/panel console.
3. On WhatsApp for that number, open **Linked devices → Link a device → Link with phone number**; menu names may differ by app version.
4. Enter the code from the console. Once connected, credentials are saved in `sessions/` and reused on restart.

**QR — not yet available as a ready-to-use mode:** `connectionUpdate` in `main.js` currently requests a Pairing Code and does not render QR events. `global.pairing` is not used as a mode switch, and there is no `--qr` flag wired to the login flow. Do not rely on a flag change to show a QR code; QR mode requires a code change of its own.

Keep `sessions/` and `database.json` persistent and private. Do not share session contents or delete a still-valid session just to restart.

## Pterodactyl Deployment

1. Use a Node.js egg/container that meets the requirements above and provides **FFmpeg + ffprobe**. Having a panel plugin is not a replacement for runtime dependencies.
2. Upload/clone the project into the server working directory, then run `npm install` through the installation mechanism provided by the egg.
3. Fill in the owner, pairing number, and API configuration you use. Panel environment variables only work after `process.env` assignments are mapped as shown above.
4. Set startup to **`npm start`**, or **`node index.js`** if the egg requires a direct entrypoint. Use only one startup path.
5. Open the console to read the Pairing Code. Preserve `sessions/` and `database.json` across restarts/redeploys; do not run two servers writing to the same database.

**Hosting a bot is different from creating a panel server:** `global.domain`, panel API keys, and egg/nest/location are required by provisioning commands such as `.1gb`, not for simply running the bot on Pterodactyl. Restrict access to those features to authorized operators.

## Operational Notes

- Use the bot responsibly; do not spam, disrupt other users, or send broadcasts without permission.
- Baileys is not the official WhatsApp Business Platform. Do not assume bot usage is free from account-restriction risk.
- Downloader/AI APIs may change or stop serving. An API failure does not always mean the bot installation is broken.
- The repository also contains adult-category plugins; review and disable anything unsuitable before exposing the bot to groups or general users.
- Back up the database and sessions privately before maintenance. Do not include either in commits or public packages.
- This README documents the existing code; it is not proof that pairing, every plugin, or live deployment has been tested.

## Credits & Thanks

- **Regardy** — owner and maintainer of the [NAGATO MD repository](https://github.com/Regardy/Nagato-new).
- **ShirokamiRyzen** — base [Nao-MD](https://github.com/ShirokamiRyzen/Nao-MD), per the previous README credit.
- **Hilman / himanackerman** — author listed in `package.json` and the origin repository recorded in project metadata.
- **WhiskeySockets / Baileys** and dependency maintainers — the connectivity foundation and library ecosystem.
- **Manjuu, Yongshi, Yostar, and the Azur Lane anime production committee** — the character and artwork of **Nagato (長門)**. The local banner comes from the [official Azur Lane THE ANIMATION character page](https://azurlane-anime.jp/character/30.html), [official source image](https://azurlane-anime.jp/character/images/30_m.jpg), stored unmodified. The artwork remains the property of its respective rights holders; it is not a GPL-licensed asset and does not imply official affiliation.
- **[Shields.io](https://shields.io/)** — badge generator; SVG copies are stored locally so all README images use relative paths. Update the plugin badge if the inventory changes.

Code licensing follows [`LICENSE`](./LICENSE) and the `GPL-3.0-or-later` metadata in `package.json`; artwork rights are separate from the code license.

---

<a id="zh"></a>

## 中文版

> 以下为中文翻译，位于英文正文之后。技术细节、数字和限制与英文版保持一致。

### 项目简介

**NAGATO MD** 是一个基于 JavaScript ES Module 的 WhatsApp 多设备机器人，主题取自 **Azur Lane 中的 IJN Nagato（長門）**。其插件系统涵盖 AI 对话、下载器、贴纸制作、游戏与 RPG、实用工具以及群组管理。

- `plugins/` 中提供 **686 个 `.js` 插件文件**，包括自动钩子和回答处理器。这**并不**表示有 686 个唯一命令或 686 个成功加载的插件。
- `package.json` 使用 `"type": "module"`，`baileys` 依赖通过别名指向 `@whiskeysockets/baileys@7.0.0-rc14`。
- 运行时存储使用 **lowdb / JSONFile**，用户事务服务位于 [`lib/user-service.js`](./lib/user-service.js)。

> 插件数量是仓库内容的快照。单个文件可能包含多个别名、没有命令，或者导入失败。真正有效的插件以启动时的 `Successfully Loaded … Plugins` 日志为准。审计发现 `plugins/ai-hutao.js` 存在语法错误；该文件仍计入源文件数量，但不视为已激活插件。

### 主要功能

以下示例使用 `.` 前缀。权限、限额、API key 以及外部服务可用性取决于各个插件。

| 类别 | 范围 | 命令示例 |
| :--- | :--- | :--- |
| **AI** | 基于 AI 服务的对话与助手 | `.ai halo`, `.openai bantu susun ide` |
| **下载器** | TikTok、Instagram 媒体与歌曲搜索 | `.tiktok <url>`, `.ig <url>`, `.play <judul>` |
| **贴纸 / 媒体与制作** | 图片贴纸、音频贴纸与创意文字 | `.sticker`, `.audiosticker`, `.brat <teks>` |
| **群组管理** | 管理成员、提及与群欢迎 | `.kick @user`, `.promote @user`, `.hidetag <teks>`, `.enable welcome` |
| **小游戏与 RPG** | 猜图、井字棋与冒险 | `.tebakgambar`, `.tictactoe`, `.adventure` |
| **工具** | 计算器、二维码生成器与翻译 | `.calc 2+2`, `.qr <teks>`, `.translate <teks>` |
| **伊斯兰** | 礼拜时间、古兰经章节与先知故事 | `.jadwalsholat jakarta`, `.surah`, `.kisahnabi adam` |
| **Owner / Panel** | 限额管理与 Pterodactyl 开通 | `.addlimit @user <jumlah>`, `.1gb <username>` |

发送 `.menu` 可查看由运行时插件生成的菜单。管理/owner/panel 命令需要对应权限；命令出现在表格中并不代表其全部外部服务都已经过测试或可用。

<details>
<summary><strong>音频贴纸：使用方式与媒体限制</strong></summary>

- 使用 `.audiosticker` 发送或回复 **图片、GIF 或贴纸**，然后在 **60 秒**内向同一聊天发送 **音频、语音消息或视频**。每个发送者拥有独立会话，群组中也是如此。
- 最长 **25 秒**的视频可直接转换为带声音的动态贴纸。没有音轨的视频会开启一个等待单独语音输入的会话。
- 回复音频的图片，或回复图片的音频，可以直接合并。
- 更长的音频会被裁剪到 **25 秒**。输入限制 **20 MB**；输出上限 **880 KiB**。
- 自定义包名：`.audiosticker Nama Pack|Author`。取消：`.audiosticker batal`。
- 别名包括 `.stikeraudio`、`.stickeraudio`、`.figurinhasom` 和 `.saudio`。每个命令消耗 **1 次限额**；没有命令的后续媒体不会额外扣除限额。
- 需要 `ffmpeg` / `ffprobe`、`libwebp` / `libopus` 编码器，以及 `sharp` 和 `node-webpmux` 依赖。

可用的离线检查：

```bash
npm run test:audiosticker
```

该格式通过发送 shim 添加额外的 protobuf 字段，而不是替换库或修改 `node_modules`。本地测试不能替代在接收方 WhatsApp 应用中的显示与音频播放测试。

</details>

### 架构亮点

#### WhatsApp 身份：LID 与 PN 保持分离

WhatsApp 可能传递 **LID**（`@lid`）或 **PN**（`@s.whatsapp.net`）身份。[`handler.js`](./handler.js) 中的 dispatcher 将 `m.sender` 保留为传输身份，而 `m.userJid` / `userJid` 上下文用作数据库身份。

- 如果 socket 的官方映射可用，[`lib/simple.js`](./lib/simple.js) 中的 `findUserId()` 会使用 `signalRepository.lidMapping.getPNForLID()` 查找 PN。
- 如果映射不可用，LID 会保留在 `@lid` 命名空间中；LID 的数字**不会**被当作电话号码处理。
- [`lib/user-jid.js`](./lib/user-jid.js) 提供用户查询解析器。这种分离在不强制替换 JID 后缀的情况下，保持消息/提及身份的完整性。

#### 限额与重置的原子数据库事务

[`lib/user-service.js`](./lib/user-service.js) 在**单进程内的按 JID 队列和全局提交队列**之后集中处理用户事务。权限检查和限额扣减（`authorizeAndUseLimit`）会在付费命令运行前一起完成，因此使用该路径的两个请求不会同时花掉最后一次余额。

- `transactUser()` 在数据副本上操作，并在提交前校验余额。
- 提交会等待 `db.write()`；写入失败会触发 helper 所管理变更的回滚。
- `resetLimits()` 将限额变化和 `lastReset` 标记一起保存。重置遵循 **Asia/Jakarta** 日期，将每日限额补足为 **50**，并跳过 owner 以及有效/永久 premium 用户。
- [`main.js`](./main.js) 在启动时以及每隔 **60 秒**检查一次重置。真正到期的重置会等待受保护的处理活动结束；已满足的重置无需阻塞新消息。
- 定期数据库刷新也使用同一服务队列，避免在提交过程中保存中间状态。

> **保证边界：** 这种竞态保护适用于通过该服务和协调活动进行的操作，不是跨进程事务，也不保证所有旧插件都使用了 helper。直接写入、脱管任务和其他进程不在保护范围内。每个 `database.json` 只运行**一个写入实例**。

### 本地安装

#### 1. 前置要求

- **Node.js ≥20**，遵循 `package-lock.json` 中记录的 Baileys `engines`。项目的 `package.json` **未设置 `engines.node`**，因此 badge 故意不虚构项目的最低版本。`Dockerfile` 当前使用 `node:26`；这不能证明所有 Node 版本都已经过测试。
- **npm** 和 **Git**。
- **FFmpeg + ffprobe**，尤其用于媒体转换和音频贴纸。请确保 FFmpeg 构建包含 `libwebp` 和 `libopus` 编码器。
- **ImageMagick / WebP tools**，如果所用媒体功能需要它们；`Dockerfile` 也会安装这些软件包。
- 用于绑定的 WhatsApp 账号，以及访问 WhatsApp 和插件所需 API 的网络连接。

启动前检查可执行文件：

```bash
node --version
npm --version
git --version
ffmpeg -version
ffprobe -version
```

#### 2. 克隆并安装依赖

```bash
git clone https://github.com/Regardy/Nagato-new.git
cd Nagato-new
npm install
```

从项目目录运行后续命令。不要同时运行 `main.js` 和 `npm start`。

#### 3. 调整配置

启动前编辑 [`config.js`](./config.js)：

| 设置 | 需要调整的内容 |
| :--- | :--- |
| `global.owner`, `global.nomorown`, `global.nameown` | 你自己的 owner 身份与号码 |
| `global.pairingNumber`, `global.nomorbot` | 国际格式的机器人号码，不带 `+`、空格或标点符号 |
| `global.namebot`, `global.stickpack`, `global.stickauth` | 机器人名称与贴纸包身份 |
| `global.APIs`, `global.APIKeys` | 需要它们的插件所使用的提供商和凭据 |
| `global.domain`, `global.apikey`, `global.capikey`, `global.egg`, `global.nestid`, `global.loc` | 仅在使用 Pterodactyl 开通功能时需要 |

**环境变量：** 当前配置代码不会映射 `process.env`，入口点也不会自动加载 `.env`。仅将 `dotenv` 安装为依赖并不会启用它。如果希望通过环境保存密钥，请修改 `config.js` 中对应赋值以读取环境变量，例如：

```js
// 手动适配示例，不是内置配置。
global.apikey = process.env.PANEL_API_KEY || ''
global.capikey = process.env.PANEL_CLIENT_API_KEY || ''
```

在启动**之前**通过 shell 环境或面板设置这些变量。不要把真实 key 粘贴到 README、截图、日志或提交记录中。`.env` 会被 Git 忽略，但 `config.js` 被 Git 跟踪：不要提交包含凭据的本地修改。只改变量名而不在代码中映射不会生效。

#### 4. 运行并绑定 WhatsApp

```bash
npm start
```

**配对码 — 当前可用的流程：**

1. 在 `config.js` 中将 `global.pairingNumber` 填写为机器人自己的号码。
2. 启动机器人，等待配对码输出到终端/面板控制台。
3. 在该号码的 WhatsApp 中打开 **已关联的设备 → 关联设备 → 使用电话号码关联**；菜单名称可能因应用版本不同而不同。
4. 输入控制台显示的配对码。连接成功后，凭据保存在 `sessions/` 中，并在重启时复用。

**二维码 — 尚不可用作现成模式：** `main.js` 中的 `connectionUpdate` 当前请求 Pairing Code，且不会渲染 QR 事件。`global.pairing` 未被用作模式开关，也没有连接到登录流程的 `--qr` 标志。不要依赖修改标志来显示二维码；QR 模式需要单独修改代码。

请以持久且私密的方式保存 `sessions/` 和 `database.json`。不要分享会话内容，也不要为了单纯重启而删除仍然有效的会话。

### Pterodactyl 部署

1. 使用满足上述要求并提供 **FFmpeg + ffprobe** 的 Node.js egg/容器。面板插件的存在不能替代运行时依赖。
2. 将项目上传/克隆到服务器工作目录，然后通过 egg 提供的安装机制运行 `npm install`。
3. 填写你使用的 owner、配对号码和 API 配置。面板环境变量只有在按照上面的示例映射 `process.env` 后才会生效。
4. 将启动命令设置为 **`npm start`**，或者如果 egg 需要直接入口点则设置为 **`node index.js`**。只使用一种启动路径。
5. 打开控制台读取 Pairing Code。在重启/重新部署时保留 `sessions/` 和 `database.json`；不要运行两个写入同一数据库的服务器。

**运行机器人与创建面板服务器是两件事：** `global.domain`、面板 API key、egg/nest/location 是 `.1gb` 等开通命令需要的配置，而不是仅仅在 Pterodactyl 上运行机器人所必需。请将这些功能限制给有权限的操作员。

### 运行注意事项

- 请负责任地使用机器人；不要刷屏、干扰其他用户，或未经许可发送广播。
- Baileys 不是官方 WhatsApp Business Platform。不要认为使用机器人就没有账号被限制的风险。
- 下载器/AI API 可能变更或停止服务。API 失败不一定意味着机器人安装损坏。
- 仓库也包含成人分类插件；在将机器人开放给群组或普通用户之前，请审查并禁用不合适的内容。
- 维护前请私密备份数据库和会话。不要将它们包含在提交或公开包中。
- 本 README 记录的是现有代码，并不证明配对、所有插件或线上部署已经过测试。

### 致谢

- **Regardy** — [NAGATO MD 仓库](https://github.com/Regardy/Nagato-new) 的所有者与维护者。
- **ShirokamiRyzen** — [Nao-MD](https://github.com/ShirokamiRyzen/Nao-MD) 基础，依据此前 README 的致谢。
- **Hilman / himanackerman** — `package.json` 中列出的作者，也是项目元数据记录的来源仓库作者。
- **WhiskeySockets / Baileys** 及依赖维护者 — 连接基础与库生态。
- **Manjuu、Yongshi、Yostar 及 Azur Lane 动画制作委员会** — **Nagato（長門）**角色与插画。本地横幅来自 [Azur Lane THE ANIMATION 官方角色页面](https://azurlane-anime.jp/character/30.html) 的 [官方源图](https://azurlane-anime.jp/character/images/30_m.jpg)，未经修改保存。插画版权归各自权利人所有；并非 GPL 授权素材，也不代表官方关联。
- **[Shields.io](https://shields.io/)** — badge 生成器；SVG 副本保存在本地，使 README 所有图片都使用相对路径。如果插件清单变化，请更新插件 badge。

代码许可证遵循 [`LICENSE`](./LICENSE) 以及 `package.json` 中的 `GPL-3.0-or-later` 元数据；插画权利独立于代码许可证。

---

<div align="center">
<p><em>NAGATO MD · Sakura Empire, modular by design.</em></p>
</div>
