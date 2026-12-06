// Rubik's Cube solver — edisi rubiks-cube-solver-01-run-20261206, V2.
// Implementasi sendiri algoritma two-phase Kociemba (Herbert Kociemba): fase 1 masuk ke
// subgrup <U, D, R2, F2, L2, B2>, fase 2 menyelesaikan di dalam subgrup itu. Koordinat dan
// pruning table mengikuti pola standar cubejs 1.3.2 (MIT, lihat README) — tapi seluruh kode
// di file ini ditulis dari nol di sesi ini, termasuk driver pencarian dan anggaran node.
// Deterministik mutlak: pencarian dihitung dengan jumlah node, TIDAK PERNAH dengan jam
// (tanpa Date.now / performance.now / Math.random). Satu run menjawab 10 instance.
//
// V2 vs V1 (diukur dengan grade-local yang sama persis, kit yang sama):
// - TOTAL_NODES 150.000.000 -> 300.000.000 (V1 menghabiskan anggaran di 7 dari 10
//   instance; anggaran ganda menyelesaikan pencarian d1<=12 di semua instance).
// - MAX_D1 12 -> 13 (fase 1 sedalam 13 membuka solusi total lebih pendek).
// - Hasil ukur: dev 658.984 -> 667.388; i001 21->20 gerakan, i004 21->20 gerakan,
//   sisanya sama; wall 10,8/10,2 detik -> 18,5/18,6 detik dari batas 60 detik.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Anggaran kerja total untuk 10 instance (node pencarian). Dibagi rata ke tiap instance,
// sisa yang tidak terpakai mengalir ke instance berikutnya. Turunkan angka ini bila waktu
// jalan mendekati batas wall; naikkan bila masih jauh di bawahnya.
const TOTAL_NODES = 300000000;
// Kedalaman fase 1 maksimum yang dijelajahi (d1 lebih dalam harganya naik eksponensial;
// d1=12 sudah ~19 juta node untuk satu instance, d1=13 puluhan juta).
const MAX_D1 = 13;
// Berhenti memperbaiki satu instance begitu solusinya sudah sependek ini (par 14-16,
// jadi 17 gerakan sudah 823-903 poin per instance).
const EXIT_LEN = 17;

// ---------------------------------------------------------------- model kubus
const FACES = 'URFDLB';

type Cubie = { cp: number[]; co: number[]; ep: number[]; eo: number[] };

function newCube(): Cubie {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

// Keenam putaran muka sebagai permutasi + perubahan orientasi cubie (definisi standar
// cubejs: U R F D L B, sudut URF UFL ULB UBR DFR DLF DBL DRB, rusuk UR UF UL UB DR DF DL DB FR FL BL BR).
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

function cornerMultiply(c: Cubie, m: { cp: number[]; co: number[] }): void {
  const cp = new Array(8);
  const co = new Array(8);
  for (let to = 0; to < 8; to++) {
    const from = m.cp[to];
    cp[to] = c.cp[from];
    co[to] = (c.co[from] + m.co[to]) % 3;
  }
  c.cp = cp;
  c.co = co;
}

function edgeMultiply(c: Cubie, m: { ep: number[]; eo: number[] }): void {
  const ep = new Array(12);
  const eo = new Array(12);
  for (let to = 0; to < 12; to++) {
    const from = m.ep[to];
    ep[to] = c.ep[from];
    eo[to] = (c.eo[from] + m.eo[to]) % 2;
  }
  c.ep = ep;
  c.eo = eo;
}

// Gerakan bernomor m: muka m/3, pangkat m%3 (0 seperempat, 1 setengah, 2 seperempat lawan).
function turn(c: Cubie, m: number): void {
  const face = BASIC[(m / 3) | 0];
  for (let k = 0; k <= m % 3; k++) {
    cornerMultiply(c, face);
    edgeMultiply(c, face);
  }
}

const moveName = (m: number): string => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ---------------------------------------------------------------- facelet <-> cubie
const fl = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [fl('U', 9), fl('R', 1), fl('F', 3)], [fl('U', 7), fl('F', 1), fl('L', 3)],
  [fl('U', 1), fl('L', 1), fl('B', 3)], [fl('U', 3), fl('B', 1), fl('R', 3)],
  [fl('D', 3), fl('F', 9), fl('R', 7)], [fl('D', 1), fl('L', 9), fl('F', 7)],
  [fl('D', 7), fl('B', 9), fl('L', 7)], [fl('D', 9), fl('R', 9), fl('B', 7)],
];
const EDGE_FACELET = [
  [fl('U', 6), fl('R', 2)], [fl('U', 8), fl('F', 2)], [fl('U', 4), fl('L', 2)], [fl('U', 2), fl('B', 2)],
  [fl('D', 6), fl('R', 8)], [fl('D', 2), fl('F', 8)], [fl('D', 4), fl('L', 8)], [fl('D', 8), fl('B', 8)],
  [fl('F', 6), fl('R', 4)], [fl('F', 4), fl('L', 6)], [fl('B', 6), fl('L', 4)], [fl('B', 4), fl('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function toFacelets(c: Cubie): string {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) {
    for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  }
  for (let i = 0; i < 12; i++) {
    for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  }
  return out.join('');
}

function fromFacelets(s: string): Cubie | null {
  if (!/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = newCube();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex(
      (cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2,
    );
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  if (toFacelets(c) !== s) return null;
  return c;
}

// ---------------------------------------------------------------- koordinat
// Koefisien binomial kecil (n <= 11) sebagai tabel — Cnk dipanggil jutaan kali
// saat membangun tabel gerakan, jadi lookup jauh lebih cepat daripada loop.
const CNK: number[][] = [];
for (let n = 0; n <= 11; n++) {
  CNK[n] = [];
  for (let k = 0; k <= 11; k++) {
    if (k > n) CNK[n][k] = 0;
    else {
      let s = 1;
      let kk = k > n / 2 ? n - k : k;
      for (let i = n, j = 1; i !== n - kk; i--, j++) {
        s *= i;
        s /= j;
      }
      CNK[n][k] = s;
    }
  }
}
const Cnk = (n: number, k: number): number => {
  if (n < k) return 0;
  if (n <= 11) return CNK[n][k];
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
};
const factorial = (n: number): number => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};
const rotateLeft = (a: number[], l: number, r: number): void => {
  const t = a[l];
  for (let i = l; i < r; i++) a[i] = a[i + 1];
  a[r] = t;
};
const rotateRight = (a: number[], l: number, r: number): void => {
  const t = a[r];
  for (let i = r; i > l; i--) a[i] = a[i - 1];
  a[l] = t;
};

// Indeks permutasi sekelompok cubie (posisi start..end) — kombinasi posisi + urutan.
function permutationIndex(corners: boolean, start: number, end: number, fromEnd = false) {
  const n = end - start;
  const maxB = factorial(n + 1);
  const maxAll = corners ? 7 : 11;
  const name = corners ? 'cp' : 'ep';
  const our = new Array(n + 1).fill(0);
  return {
    set(cube: Cubie, index: number): Cubie {
      for (let i = 0; i <= n; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      const perm = cube[name];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= n; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) {
          rotateRight(our, 0, j);
          k--;
        }
      }
      let x = n;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const cc = Cnk(maxAll - j, x + 1);
          if (a - cc >= 0) {
            perm[j] = our[n - x];
            a -= cc;
            x--;
          }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const cc = Cnk(j, x + 1);
          if (a - cc >= 0) {
            perm[j] = our[x];
            a -= cc;
            x--;
          }
        }
      }
      return cube;
    },
    get(cube: Cubie): number {
      const perm = cube[name];
      for (let i = 0; i <= n; i++) our[i] = -1;
      let a = 0;
      let b = 0;
      let x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) {
            a += Cnk(maxAll - j, x + 1);
            our[n - x] = perm[j];
            x++;
          }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= perm[j] && perm[j] <= end) {
            a += Cnk(j, x + 1);
            our[x] = perm[j];
            x++;
          }
        }
      }
      for (let j = n; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) {
          rotateLeft(our, 0, j);
          k++;
        }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
  };
}

const COORD = {
  twist: {
    set(cube: Cubie, twist: number): Cubie {
      let parity = 0;
      for (let i = 6; i >= 0; i--) {
        const ori = twist % 3;
        twist = (twist / 3) | 0;
        cube.co[i] = ori;
        parity += ori;
      }
      cube.co[7] = (3 - (parity % 3)) % 3;
      return cube;
    },
    get(cube: Cubie): number {
      let v = 0;
      for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i];
      return v;
    },
  },
  flip: {
    set(cube: Cubie, flip: number): Cubie {
      let parity = 0;
      for (let i = 10; i >= 0; i--) {
        const ori = flip % 2;
        flip = (flip / 2) | 0;
        cube.eo[i] = ori;
        parity += ori;
      }
      cube.eo[11] = (2 - (parity % 2)) % 2;
      return cube;
    },
    get(cube: Cubie): number {
      let v = 0;
      for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i];
      return v;
    },
  },
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};

const cornerParity = (cube: Cubie): number => {
  let s = 0;
  for (let i = 7; i >= 1; i--) {
    for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  }
  return s % 2;
};

// ---------------------------------------------------------------- tabel
const N_TWIST = 2187;
const N_FLIP = 2048;
const N_FRtoBR = 11880;
const N_SLICE1 = 495;
const N_SLICE2 = 24;
const N_URFtoDLF = 20160;
const N_URtoDF = 20160;
const N_URtoUL = 1320;
const N_UBtoDF = 1320;
const N_PARITY = 2;

const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

// Gerakan fase 2: U, U2, U', R2, F2, D, D2, D', L2, B2.
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

// Gerakan yang boleh sesudah gerakan muka `last` (muka yang sama tidak dua kali,
// muka berlawanan hanya urut U-D, R-L, F-B). last 6 = awal, semua boleh.
const NEXT1: Int8Array[] = Array.from({ length: 7 }, (_, last) => {
  const out: number[] = [];
  for (let face = 0; face < 6; face++) {
    if (last === 6 || (face !== last && face !== last - 3)) {
      for (let p = 0; p < 3; p++) out.push(face * 3 + p);
    }
  }
  return Int8Array.from(out);
});
const NEXT2: Int8Array[] = Array.from({ length: 7 }, (_, last) =>
  Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))),
);

const T: Record<string, Int32Array | Uint8Array> = {};

function moveTable(corners: boolean, coord: keyof typeof COORD, size: number): Int32Array {
  const table = new Int32Array(size * 18);
  const cube = newCube();
  const apply = corners ? cornerMultiply : edgeMultiply;
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        apply(cube, BASIC[j]);
        table[i * 18 + j * 3 + k] = COORD[coord].get(cube);
      }
      apply(cube, BASIC[j]);
    }
  }
  return table;
}

// Pruning table dengan BFS antrean: tiap entri diproses sekali. Dekode indeks jadi
// koordinat SEKALI per node (bukan per gerakan) dan transisi slice sudah dihitung
// sebelumnya — ini bagian paling mahal saat start, jadi loop dalamnya dibuat rapat.
function initTables(): void {
  if (T.ready) return;
  T.twist = moveTable(true, 'twist', N_TWIST);
  T.flip = moveTable(false, 'flip', N_FLIP);
  T.FRtoBR = moveTable(false, 'FRtoBR', N_FRtoBR);
  T.URFtoDLF = moveTable(true, 'URFtoDLF', N_URFtoDLF);
  T.URtoDF = moveTable(false, 'URtoDF', N_URtoDF);
  T.URtoUL = moveTable(false, 'URtoUL', N_URtoUL);
  T.UBtoDF = moveTable(false, 'UBtoDF', N_UBtoDF);
  // Gabung URtoUL + UBtoDF -> URtoDF (hanya dipakai di dalam subgrup fase 2,
  // di mana kedua koordinat < 336).
  const merge = new Int32Array(336 * 336);
  const a = newCube();
  const b = newCube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let v = 0;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            v = -1;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      merge[x * 336 + y] = v === -1 ? -1 : COORD.URtoDF.get(b);
    }
  }
  T.merge = merge;
  const twist = T.twist as Int32Array;
  const flip = T.flip as Int32Array;
  const frtobr = T.FRtoBR as Int32Array;
  const urftodlf = T.URFtoDLF as Int32Array;
  const urtodf = T.URtoDF as Int32Array;
  // Transisi slice saja (slice = FRtoBR / 24): dipakai di keempat pruning table.
  const sliceMove = new Int32Array(N_SLICE1 * 18);
  for (let s = 0; s < N_SLICE1; s++) {
    for (let m = 0; m < 18; m++) sliceMove[s * 18 + m] = (frtobr[s * 24 * 18 + m] / 24) | 0;
  }
  // sliceTwist: indeks = twist * 495 + slice.
  {
    const size = N_SLICE1 * N_TWIST;
    const table = new Uint8Array(size).fill(255);
    table[0] = 0;
    const q = new Int32Array(size);
    let head = 0;
    let tail = 0;
    q[tail++] = 0;
    while (head < tail) {
      const i = q[head++];
      const d = table[i];
      const tw = (i / N_SLICE1) | 0;
      const sl = i % N_SLICE1;
      const twBase = tw * 18;
      const slBase = sl * 18;
      for (let m = 0; m < 18; m++) {
        const j = twist[twBase + m] * N_SLICE1 + sliceMove[slBase + m];
        if (table[j] === 255) {
          table[j] = d + 1;
          q[tail++] = j;
        }
      }
    }
    T.sliceTwist = table;
  }
  // sliceFlip: indeks = flip * 495 + slice.
  {
    const size = N_SLICE1 * N_FLIP;
    const table = new Uint8Array(size).fill(255);
    table[0] = 0;
    const q = new Int32Array(size);
    let head = 0;
    let tail = 0;
    q[tail++] = 0;
    while (head < tail) {
      const i = q[head++];
      const d = table[i];
      const fl = (i / N_SLICE1) | 0;
      const sl = i % N_SLICE1;
      const flBase = fl * 18;
      const slBase = sl * 18;
      for (let m = 0; m < 18; m++) {
        const j = flip[flBase + m] * N_SLICE1 + sliceMove[slBase + m];
        if (table[j] === 255) {
          table[j] = d + 1;
          q[tail++] = j;
        }
      }
    }
    T.sliceFlip = table;
  }
  // sliceURFtoDLFParity: indeks = (URFtoDLF * 24 + slice) * 2 + parity.
  // Di fase 2 slice < 24 selalu (rusuk slice tetap di tempatnya), jadi FRtoBR
  // sesudah gerakan fase 2 juga < 24 dan bisa dipakai langsung sebagai slice baru.
  {
    const size = N_SLICE2 * N_URFtoDLF * N_PARITY;
    const table = new Uint8Array(size).fill(255);
    table[0] = 0;
    const q = new Int32Array(size);
    let head = 0;
    let tail = 0;
    q[tail++] = 0;
    while (head < tail) {
      const i = q[head++];
      const d = table[i];
      const parity = i % 2;
      const half = (i / 2) | 0;
      const sl = half % N_SLICE2;
      const cc = (half / N_SLICE2) | 0;
      const ccBase = cc * 18;
      const slBase = sl * 18;
      const pm = PARITY_MOVE[parity];
      for (let k = 0; k < MOVES2.length; k++) {
        const m = MOVES2[k];
        const j = (urftodlf[ccBase + m] * N_SLICE2 + frtobr[slBase + m]) * 2 + pm[m];
        if (table[j] === 255) {
          table[j] = d + 1;
          q[tail++] = j;
        }
      }
    }
    T.sliceURFtoDLFParity = table;
  }
  // sliceURtoDFParity: indeks = (URtoDF * 24 + slice) * 2 + parity.
  {
    const size = N_SLICE2 * N_URtoDF * N_PARITY;
    const table = new Uint8Array(size).fill(255);
    table[0] = 0;
    const q = new Int32Array(size);
    let head = 0;
    let tail = 0;
    q[tail++] = 0;
    while (head < tail) {
      const i = q[head++];
      const d = table[i];
      const parity = i % 2;
      const half = (i / 2) | 0;
      const sl = half % N_SLICE2;
      const cc = (half / N_SLICE2) | 0;
      const ccBase = cc * 18;
      const slBase = sl * 18;
      const pm = PARITY_MOVE[parity];
      for (let k = 0; k < MOVES2.length; k++) {
        const m = MOVES2[k];
        const j = (urtodf[ccBase + m] * N_SLICE2 + frtobr[slBase + m]) * 2 + pm[m];
        if (table[j] === 255) {
          table[j] = d + 1;
          q[tail++] = j;
        }
      }
    }
    T.sliceURtoDFParity = table;
  }
  T.ready = new Uint8Array(1);
}

// ---------------------------------------------------------------- pencarian
function solve(
  cube: Cubie,
  {
    maxLength = 22,
    nodes = Infinity,
    exitLen = 17,
    maxD1 = 13,
    firstOnly = false,
  }: { maxLength?: number; nodes?: number; exitLen?: number; maxD1?: number; firstOnly?: boolean } = {},
): { moves: number[] | null; nodes: number } {
  initTables();
  const flip = T.flip as Int32Array;
  const twist = T.twist as Int32Array;
  const frtobr = T.FRtoBR as Int32Array;
  const urftodlf = T.URFtoDLF as Int32Array;
  const urtodf = T.URtoDF as Int32Array;
  const urtoul = T.URtoUL as Int32Array;
  const ubtodf = T.UBtoDF as Int32Array;
  const merge = T.merge as Int32Array;
  const sliceTwist = T.sliceTwist as Uint8Array;
  const sliceFlip = T.sliceFlip as Uint8Array;
  const sliceURFtoDLFParity = T.sliceURFtoDLFParity as Uint8Array;
  const sliceURtoDFParity = T.sliceURtoDFParity as Uint8Array;

  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube);
  const urtoul0 = COORD.URtoUL.get(cube);
  const ubtodf0 = COORD.UBtoDF.get(cube);

  const path = new Int8Array(64);
  let best: number[] | null = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  const dist1 = (fl: number, tw: number, slice: number): number => {
    const a = sliceFlip[N_SLICE1 * fl + slice];
    const b = sliceTwist[N_SLICE1 * tw + slice];
    return a > b ? a : b;
  };
  const dist2 = (utd: number, ufd: number, frb: number, parity: number): number => {
    const a = sliceURtoDFParity[(N_SLICE2 * utd + frb) * 2 + parity];
    const b = sliceURFtoDLFParity[(N_SLICE2 * ufd + frb) * 2 + parity];
    return a > b ? a : b;
  };

  function phase2(depth: number, togo: number, utd: number, ufd: number, frb: number, parity: number, last: number): boolean {
    if (++spent > nodes) {
      stop = true;
      return false;
    }
    if (togo === 0) return dist2(utd, ufd, frb, parity) === 0;
    if (dist2(utd, ufd, frb, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, urtodf[utd * 18 + m], urftodlf[ufd * 18 + m], frtobr[frb * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1: number): void {
    let ufd = urftodlf0;
    let frb = frtobr0;
    let parity = parity0;
    let utu = urtoul0;
    let ubd = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      ufd = urftodlf[ufd * 18 + m];
      frb = frtobr[frb * 18 + m];
      parity = PARITY_MOVE[parity][m];
      utu = urtoul[utu * 18 + m];
      ubd = ubtodf[ubd * 18 + m];
    }
    const utd = merge[utu * 336 + ubd];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(utd, ufd, frb, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, utd, ufd, frb, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (firstOnly || bestLen <= exitLen) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth: number, togo: number, fl: number, tw: number, slice: number, last: number): void {
    if (++spent > nodes) {
      stop = true;
      return;
    }
    if (togo === 0) {
      if (dist1(fl, tw, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(fl, tw, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, flip[fl * 18 + m], twist[tw * 18 + m], (frtobr[slice * 24 * 18 + m] / 24) | 0, (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && d1 <= maxD1 && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best, nodes: Math.min(spent, nodes) };
}

// ---------------------------------------------------------------- driver
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

initTables();
const ids = readdirSync(I).sort();
let pool = TOTAL_NODES;
for (let idx = 0; idx < ids.length; idx++) {
  const id = ids[idx];
  const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const share = Math.floor(pool / (ids.length - idx));
  const r = solve(cube, { maxLength: 22, nodes: share, exitLen: EXIT_LEN, maxD1: MAX_D1 });
  pool -= r.nodes;
  let moves = r.moves;
  if (moves === null) {
    // Pengaman: solusi pertama hampir selalu ketemu jauh sebelum anggaran habis;
    // bila belum, coba sekali lagi dengan batas 24 gerakan dari sisa pool dan
    // berhenti di solusi pertama yang ketemu.
    const extra = Math.min(pool, 20000000);
    const r2 = solve(cube, { maxLength: 24, nodes: Math.max(extra, 1), exitLen: 0, maxD1: 14, firstOnly: true });
    pool = Math.max(0, pool - r2.nodes);
    moves = r2.moves;
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
}
