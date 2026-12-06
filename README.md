# Rubik's Cube Solver — V2

[![Rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/zenganteng0987/rubiks-cube-solver-01-run-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![Rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/zenganteng0987/rubiks-cube-solver-01-run-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![Rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/zenganteng0987/rubiks-cube-solver-01-run-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

Solver Rubik's Cube 3x3x3 untuk bounty make.fun
"Build the best Rubik's Cube solver, 6 December 2026"
(`rubiks-cube-solver-01-run-20261206`).

## Cara kerja

Implementasi sendiri algoritma two-phase Kociemba (Herbert Kociemba), ditulis
dari nol di TypeScript:

- **Fase 1** mencari jalan masuk ke subgrup `<U, D, R2, F2, L2, B2>` dengan
  pruning table slice+twist dan slice+flip.
- **Fase 2** menyelesaikan di dalam subgrup itu dengan pruning table
  slice+URFtoDLF+paritas dan slice+URtoDF+paritas.
- Koordinat dan pruning table mengikuti pola standar cubejs 1.3.2 (MIT);
  seluruh kode, termasuk driver pencarian dan anggaran node, ditulis dari nol.

## Determinisme

Pencarian dihitung dengan **jumlah node, bukan jam** — tanpa `Date.now`,
`performance.now`, atau `Math.random`. Dua eksekusi pada input yang sama
menghasilkan byte yang identik.

## Anggaran (V2)

- `TOTAL_NODES = 300.000.000` node untuk 10 instance, dibagi rata; sisa yang
  tidak terpakai mengalir ke instance berikutnya.
- `MAX_D1 = 13` — kedalaman fase 1 maksimum.
- `EXIT_LEN = 17` — berhenti memperbaiki satu instance begitu solusinya
  sudah 17 gerakan atau kurang.

## Hasil ukur (practice set kit, `grade-local`, driver process)

| | V1 | V2 |
| --- | --- | --- |
| Dev score | 658.984 | **667.388** |
| Wall time (2 eksekusi) | 10,8 / 10,2 detik | 18,5 / 18,6 detik dari batas 60 detik |

Gerakan per instance (par, V1, V2): i001 (16, 21, **20**), i002 (14, 20, 20),
i003 (15, 20, 20), i004 (14, 21, **20**), i005 (16, 19, 19), i006 (14, 20, 20),
i007 (16, 21, 21), i008 (15, 18, 18), i009 (15, 19, 19), i010 (15, 20, 20).

## Menjalankan

```sh
node main.ts
```

Membaca cube dari `$MAKEFUN_INPUT_DIR/<id>/cube.txt` (default `/input`) dan
menulis solusi ke `$MAKEFUN_OUTPUT_DIR/<id>/solution.txt` (default `/output`).
Butuh Node 22.

## Lisensi

MIT — lihat `LICENSE`.
