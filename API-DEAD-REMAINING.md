# Daftar API Mati Tersisa — Nagato-new

Sudah difix: `kompas`, `soundmeme`, `randomname`, `fontsearch`, `playch`, `yta`, `igaudio`, `ytmp4/playvid`, `dlit`, `tebakff`, `tebakbola`, `shareteks`, `proxy`, `npm`, `ghstalk`, `qc`, `brat2`, `bratvid2`, `animebrat`, `animebrat2`, `pixelglitch`, `srtdarksistem`, `sertiftolol`/`sertifikattolol`, `fakexnxx`, `phlogo`, `tweet`, `quote`, `ktp`, `mpls`, `sdmtinggi`, `toblonde`, `fakeml`, `tomp3`.

## ✅ Bisa dibuat manual/lokal (belum dikerjakan)

| Fitur / command | Domain mati | Rencana lokal |
|---|---|---|
| `unblur`, `ocr` | uguu.se, abella.icu, www.abella.icu | sharp/ffmpeg sharpen; tesseract lokal (terpasang) |
| `cekqr` | api.baguss.xyz | decode QR lokal (`jsqr`/sharp) |
| `redirect` | api.nekolabs.my.id | follow redirect HTTP lokal |
| `ascii` | codeshare.cloudku.click (hanya kredit) | tidak terdampak; pakai text-image.com |

## 🟡 Bisa, tapi butuh ganti sumber/aset/API lain

| Fitur / command | Domain mati | Keterangan |
|---|---|---|
| `mikutalk`, `ttsnahida`, `ttsba` | www.sankavolereii.my.id, api.hiuraa.my.id | TTS lokal / API TTS alternatif |
| `wecchi`, `whentai`, `wmaid`, `wmilf`, `woppai`, `woral`, `wpaizuri`, `nsfw2`, `fanart`, `waifu3`, `nsfw`, `nsfwstiker`, `wneko`, `waifunsfw` | api.nekolabs.my.id, api.waifu.pics, api.sxtream.xyz, www.sankavolereii.my.id | ganti sumber gambar (nekos.life/waifu.im) atau aset lokal |
| `tohijab` | api.nekolabs.my.id | perlu model/filter edit gambar alternatif |
| `whatanime` | api.deline.web.id, api.deline.my.id | ganti trace.moe/API publik |
| `pinterest`, `pinterestvideo` | api.deline.web.id, api.codeteam.web.id | scrape Pinterest langsung |
| `sfilesearch` | api.nekorinn.my.id | scrape sfile.mobi |
| `groupsearch` | api.ownblox.biz.id | scrape direktori grup (tidak reliable) |
| `market` | zelapioffciall.koyeb.app (404) | butuh dataset item ML |
| `imgtools` | imagetools.rapikzyeah.biz.id | `colorize/enhance` lokal sharp; `removebg/upscale/restore` butuh model |
| `komiku` | api.nexray.eu.cc/anime/komiku (500) | scrape komiku.org langsung |
| `tourl`, `upload`, `uploadImage` | catbox.moe / files.catbox.moe (timeout) | ganti host upload atau fallback tmpfiles |
| `uploadFile` | storage.restfulapi.my.id | fallback file.io sudah ada; tambah host lain |
| `asupan`, `storyanime` | top4top.io | ganti sumber gambar/aset lokal |
| `trustpositif` | trustpositif.kominfo.go.id | sumber alternatif/daftar lokal |
| `numbgen` | lubansms.com (sempat timeout, cek ulang 200) | pantau; tidak mati permanen |

## ❌ Tidak praktis dibuat manual

| Fitur / command | Domain / endpoint mati | Alasan |
|---|---|---|
| `ai`, `ai2` | api.nekolabs.web.id | butuh LLM/API key |
| `kurumiai` | api.deline.web.id | LLM |
| `kimi` | api.zenzxz.my.id | LLM |
| `ai-muslimai` | api.ootaizumi.web.id | LLM |
| `claila` | zelapioffciall.koyeb.app | LLM |
| `neku` | rgbiz6v.abc-tunnel.us (530) | LLM |
| `nanobanana`/`editimage` | uguu.se + AI API | AI image edit, butuh key/model |
| `hapuswm` | api.snowping.my.id | inpainting watermark butuh model |
| `waifutagger` | api.nekolabs.my.id | model tagger anime |
| `whatmusic` | api.doreso.com/humming (410) | fingerprint audio + database lagu |
| `getcode`, `searchcode` | codeshare.cloudku.click | DB cloud code-sharing, perlu server/DB |
| `dramabox` | dramabox.web.id | situs sumber mati |
| helper lama `sticker1`/`sticker3` | nurutomo.herokuapp.com, api.xteam.xyz | tidak dipakai alur utama; bisa dibersihkan |

## Endpoint mati di host hidup (belum difix)
- `api.doreso.com/humming` → 410 → `whatmusic`
- `api.nexray.eu.cc/anime/komiku/search` → 500 → `komiku`
- `zelapioffciall.koyeb.app/ai/claila`, `/live/market` → 404 → `claila`, `market`
- `rgbiz6v.abc-tunnel.us/v1/chat/completions` → 530 → `neku`
