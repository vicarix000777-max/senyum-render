# Pembagian Chunk Render Senyum

Total 2043 frame (komposisi `SenyumShort`, 1080x1920, 30 fps).

| Bagian | Frame | Jumlah | Pekerja |
|---|---|---|---|
| Kaggle | 0-211 | 212 | Notebook Kaggle (sesi masih jalan) |
| GitHub (20 job paralel) | 212-2042 | 1831 | Workflow `.github/workflows/render.yml` |

## Chunk GitHub (20 job)

Perkiraan durasi memakai 11.5 detik/frame (perkiraan dari biaya CPU per frame
di Kaggle TEST B; belum diukur di runner GitHub — angka sebenarnya bisa beda).

| Chunk | Frame | Jumlah frame | Perkiraan durasi |
|---|---|---|---|
| 0 | 212-303 | 92 | ~17.6 |
| 1 | 304-395 | 92 | ~17.6 |
| 2 | 396-487 | 92 | ~17.6 |
| 3 | 488-579 | 92 | ~17.6 |
| 4 | 580-671 | 92 | ~17.6 |
| 5 | 672-763 | 92 | ~17.6 |
| 6 | 764-855 | 92 | ~17.6 |
| 7 | 856-947 | 92 | ~17.6 |
| 8 | 948-1039 | 92 | ~17.6 |
| 9 | 1040-1131 | 92 | ~17.6 |
| 10 | 1132-1223 | 92 | ~17.6 |
| 11 | 1224-1315 | 92 | ~17.6 |
| 12 | 1316-1407 | 92 | ~17.6 |
| 13 | 1408-1499 | 92 | ~17.6 |
| 14 | 1500-1591 | 92 | ~17.6 |
| 15 | 1592-1683 | 92 | ~17.6 |
| 16 | 1684-1775 | 92 | ~17.6 |
| 17 | 1776-1867 | 92 | ~17.6 |
| 18 | 1868-1959 | 92 | ~17.6 |
| 19 | 1960-2042 | 83 | ~15.9 |

Total GitHub: 1831 frame, perkiraan ~351 menit CPU
(~18 menit wall-clock bila 20 job jalan bareng,
belum termasuk `npm ci` + `browser ensure` ±3 menit per job).

## Gabung hasil (dijalankan di lokal, setelah semua chunk selesai)

```bash
# 1. Unduh 20 artifact GitHub (chunk-0.mp4 ... chunk-19.mp4)
#    dan chunk Kaggle frame 0-211 (mis. kaggle.mp4).
# 2. Buat daftar concat (urutan frame harus 0 -> 2042):
printf "file 'kaggle.mp4'\n" > concat.txt
for i in $(seq 0 19); do printf "file 'chunk-%s.mp4'\n" "$i" >> concat.txt; done

# 3. Gabung video saja (tanpa audio):
ffmpeg -f concat -safe 0 -i concat.txt -c copy senyum-video-only.mp4

# 4. Tempel audio (mix.wav ada di lokal, TIDAK ada di repo):
ffmpeg -i senyum-video-only.mp4 -i mix.wav -c:v copy -c:a aac -shortest \
  senyum-cartoon-preview.mp4

# 5. Cek hasil: ffprobe senyum-cartoon-preview.mp4  (harus 68,10 detik, 1080x1920, 30 fps)
```
