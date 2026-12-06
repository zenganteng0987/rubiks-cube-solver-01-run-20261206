# Rubik's Cube Solver — edisi 6 Desember 2026

[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/zenganteng0987/rubiks-cube-solver-01-run-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![score](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/zenganteng0987/rubiks-cube-solver-01-run-20261206/score.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![entries](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/zenganteng0987/rubiks-cube-solver-01-run-20261206/entries.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

Solver Rubik's Cube 3x3 untuk kompetisi `rubiks-cube-solver-01-run-20261206`: satu program
(`main.ts`, Node 22, stdlib saja) menjawab 10 instance dalam satu run, di bawah wall 60 detik.

## Cara kerja

Algoritma two-phase Kociemba: fase 1 membawa kubus ke subgrup `<U, D, R2, F2, L2, B2>`
dengan iterative deepening dan pruning table (flip/twist/slice), fase 2 menyelesaikan di
dalam subgrup itu dengan pruning table permutasi sudut/rusuk + paritas. Semua tabel
(gerakan, gabung, pruning) dibangun saat start dengan BFS antrean — tiap entri diproses
sekali, tanpa pindai-ulang per kedalaman.

Pencarian dihitung dengan **jumlah node, bukan jam** (tanpa `Date.now` /
`performance.now` / `Math.random`), jadi dua eksekusi menulis byte yang sama persis.
Anggaran node total 150 juta dibagi rata ke 10 instance; sisa yang tidak terpakai mengalir
ke instance berikutnya. Begitu sebuah instance mencapai 17 gerakan, pencarian berhenti
memperbaikinya dan node dialihkan ke instance lain.

## Keputusan teknis (ADR-lite)

1. **Two-phase + anggaran node, bukan jam.** Pelajaran edisi lalu: V2 dev 710.690 tapi
   FINAL TIMEOUT karena runtime lokal 33 detik dari wall 60 detik. Maka solver ini
   time-boxed berbasis kerja (node budget + batas kedalaman fase 1 `maxD1 = 12`) dan
   selalu mengembalikan solusi terbaik yang sudah ditemukan sebelum batas.
2. **Pruning table BFS antrean, bukan pindai-ulang.** Membangun tabel dengan antrean
   memangkas waktu start dari ~2 detik menjadi di bawah 1 detik, memberi ruang lebih
   besar untuk pencarian di dalam wall yang sama.
3. **Satu file, tanpa dependensi.** `main.ts` saja (+ `LICENSE`): semua tabel dibangun
   saat runtime, tidak ada file tabel yang dikirim, sehingga repo jauh di bawah batas
   1 MiB dan tidak ada kode yang dibaca dari luar repo.
4. **Fallback berlapis.** Bila pencarian utama tidak menemukan solusi dalam anggarannya
   (hampir tidak pernah terjadi — solusi pertama biasanya ketemu di bawah 3 juta node),
   satu percobaan lagi dijalankan dengan batas 24 gerakan dan berhenti di solusi
   pertama; sebuah instance tidak pernah dibiarkan tanpa jawaban.

## Hasil ukur (practice set, `grade-local --driver process`)

| Varian | Skor | Wall (lokal) | Gerakan rata-rata |
|---|---|---|---|
| House baseline (two-phase 1.0.0, solusi pertama ≤22) | 585.405 | 2,3 dtk | 21,7 |
| Varian B — 40 jt node, maxD1 11 | 632.291 | 3,3 dtk | 20,4 |
| **Varian terpilih (A) — 150 jt node, maxD1 12** | **658.984** | **11,3 dtk** | **19,9** |
| Varian A2 — 220 jt node, maxD1 12 | 663.744 | 13,8 dtk | 19,8 |

Varian A2 hanya +4.760 poin dari A dengan waktu 2,5 detik lebih lama, jadi A yang
dipilih: skor hampir sama dengan margin wall yang lebih aman. Skor per instance varian
terpilih: i001 664.399 (21 gerakan), i002 592.000 (20), i003 650.000 (20),
i004 555.556 (21), i005 767.313 (19), i006 592.000 (20), i007 664.399 (21),
i008 755.556 (18), i009 698.615 (19), i010 650.000 (20). Semua 10 instance terjawab
(`passed: 1`).

## Atribusi

Algoritma two-phase oleh Herbert Kociemba; koordinat dan pruning table mengikuti pola
standar cubejs 1.3.2 (MIT) — seluruh kode di `main.ts` ditulis dari nol di sesi ini.
Lisensi MIT di `LICENSE`.
