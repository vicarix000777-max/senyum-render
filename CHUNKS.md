# Pembagian Chunk Render Senyum — GitHub saja

Total 2043 frame (komposisi `SenyumShort`, 1080x1920, 30 fps). Semua frame
dirender di GitHub Actions, 20 job paralel, workflow
`.github/workflows/render.yml`. Kaggle tidak dipakai (sesi Kaggle ditinggalkan
atas perintah Klip).

## Chunk GitHub (20 job)

Perkiraan durasi memakai 4,89 detik/frame (terukur dari test GitHub
100 frame, run sukses).

| Chunk | Frame | Jumlah frame | Perkiraan durasi |
|---|---|---|---|
| 0 | 0-102 | 103 | ~8.4 |
| 1 | 103-205 | 103 | ~8.4 |
| 2 | 206-308 | 103 | ~8.4 |
| 3 | 309-411 | 103 | ~8.4 |
| 4 | 412-514 | 103 | ~8.4 |
| 5 | 515-617 | 103 | ~8.4 |
| 6 | 618-720 | 103 | ~8.4 |
| 7 | 721-823 | 103 | ~8.4 |
| 8 | 824-926 | 103 | ~8.4 |
| 9 | 927-1029 | 103 | ~8.4 |
| 10 | 1030-1132 | 103 | ~8.4 |
| 11 | 1133-1235 | 103 | ~8.4 |
| 12 | 1236-1338 | 103 | ~8.4 |
| 13 | 1339-1441 | 103 | ~8.4 |
| 14 | 1442-1544 | 103 | ~8.4 |
| 15 | 1545-1647 | 103 | ~8.4 |
| 16 | 1648-1750 | 103 | ~8.4 |
| 17 | 1751-1853 | 103 | ~8.4 |
| 18 | 1854-1956 | 103 | ~8.4 |
| 19 | 1957-2042 | 86 | ~7.0 |

Total: 2043 frame, perkiraan ~166 menit CPU (~9 menit wall-clock bila
20 job jalan bareng, belum termasuk `npm ci` + `browser ensure` ±1 menit
per job). Repo publik = GitHub Actions tanpa batas menit.

## Gabung hasil (dijalankan di lokal, setelah semua chunk selesai)

```bash
# 1. Unduh 20 artifact GitHub (chunk-0.mp4 ... chunk-19.mp4).
# 2. Buat daftar concat (urutan frame harus 0 -> 2042):
for i in $(seq 0 19); do printf "file 'chunk-%s.mp4'\n" "$i" >> concat.txt; done

# 3. Gabung video saja (tanpa audio):
ffmpeg -f concat -safe 0 -i concat.txt -c copy senyum-video-only.mp4

# 4. Tempel audio (mix.wav ada di lokal, TIDAK ada di repo):
ffmpeg -i senyum-video-only.mp4 -i mix.wav -c:v copy -c:a aac -shortest \
  senyum-cartoon-preview.mp4

# 5. Cek hasil: ffprobe senyum-cartoon-preview.mp4  (harus 68,10 detik, 1080x1920, 30 fps)
```
