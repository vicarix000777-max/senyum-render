# Senyum — Render (Remotion)

Render video animasi "Di Desaku, Senyum Cuma Boleh Dipakai 3 Kali Sehari... Kenapa?"
gaya cartoon-audio-short. Komposisi `SenyumShort`, 1080x1920, 30 fps, 2043 frame.

## Cara pakai

1. **Uji dulu:** jalankan workflow `Test Render Senyum (1 chunk)` (tab Actions →
   Test Render Senyum → Run workflow). Workflow ini merender 100 frame
   (212-311) dan mengunggah artifact `test-chunk`. Bandingkan detik/frame-nya
   dengan Kaggle TEST B (5,81 detik/frame) dan lokal (~9 detik/frame).
   Kalau test gagal atau lambat, jangan lanjut ke render penuh.
2. **Render penuh:** jalankan workflow `Render Senyum (GitHub part)` (tab Actions →
   Render Senyum → Run workflow). 20 job paralel merender frame 212-2042
   (1831 frame); tiap job mengunggah artifact `chunk-N`.
3. Frame 0-211 dikerjakan di Kaggle (notebook, sesi terpisah).
4. Gabung semua chunk + tempel audio (`mix.wav`) di lokal — lihat `CHUNKS.md`
   untuk perintah ffmpeg-nya. Audio TIDAK ada di repo ini.

## Isi repo

- `src/` — kode Remotion (`src/videos/senyum/` + `src/videos/bridge/`)
- `package.json`, `package-lock.json`, `remotion.config.ts`, `tsconfig.json`
- `.github/workflows/render.yml` — render penuh 20 chunk
- `.github/workflows/test-render.yml` — test 1 chunk (100 frame)
- `CHUNKS.md` — tabel chunk + perintah gabung lokal

Repo ini publik supaya GitHub Actions gratis tanpa batas menit.
