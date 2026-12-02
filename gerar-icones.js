// Gera icons/icon-192.png e icons/icon-512.png sem precisar de nenhum programa extra.
// Roda sozinho na publicação (Vercel) e também no computador: node gerar-icones.js
// O desenho é o mesmo do icons/icon.svg: uma nota branca com linhas e um círculo com "visto".
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

// ---- Formas (em coordenadas de 0 a 512) ----
function retArredondado(x, y, ax, ay, lx, ly, r) {
  const cx = ax + lx / 2, cy = ay + ly / 2;
  const qx = Math.abs(x - cx) - (lx / 2 - r), qy = Math.abs(y - cy) - (ly / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r <= 0;
}
function circulo(x, y, cx, cy, r) {
  return Math.hypot(x - cx, y - cy) <= r;
}
function traco(x, y, x1, y1, x2, y2, espessura) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) <= espessura / 2;
}

const TEAL = [15, 118, 110], BRANCO = [255, 255, 255], CLARO = [153, 213, 205], AMBAR = [245, 158, 11];

function corNoPonto(x, y) {
  if (traco(x, y, 318, 374, 342, 398, 22) || traco(x, y, 342, 398, 388, 346, 22)) return BRANCO;
  if (circulo(x, y, 352, 372, 72)) return AMBAR;
  if (circulo(x, y, 352, 372, 80)) return TEAL; // contorno
  if (retArredondado(x, y, 176, 168, 160, 22, 11) || retArredondado(x, y, 176, 218, 120, 22, 11) ||
      retArredondado(x, y, 176, 268, 140, 22, 11)) return CLARO;
  if (retArredondado(x, y, 136, 112, 240, 300, 28)) return BRANCO;
  return TEAL;
}

// ---- Desenha com suavização (4x4 amostras por pixel) ----
function desenhar(tamanho) {
  const escala = 512 / tamanho, N = 4;
  const linhas = [];
  for (let py = 0; py < tamanho; py++) {
    const linha = Buffer.alloc(1 + tamanho * 3); // 1º byte: filtro 0
    for (let px = 0; px < tamanho; px++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < N; sy++)
        for (let sx = 0; sx < N; sx++) {
          const c = corNoPonto((px + (sx + 0.5) / N) * escala, (py + (sy + 0.5) / N) * escala);
          r += c[0]; g += c[1]; b += c[2];
        }
      linha[1 + px * 3] = Math.round(r / (N * N));
      linha[2 + px * 3] = Math.round(g / (N * N));
      linha[3 + px * 3] = Math.round(b / (N * N));
    }
    linhas.push(linha);
  }
  return Buffer.concat(linhas);
}

// ---- Monta o arquivo PNG ----
const TABELA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = TABELA_CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function bloco(tipo, dados) {
  const tam = Buffer.alloc(4); tam.writeUInt32BE(dados.length);
  const td = Buffer.concat([Buffer.from(tipo), dados]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([tam, td, crc]);
}
function png(tamanho) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tamanho, 0); ihdr.writeUInt32BE(tamanho, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8 bits, RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco("IHDR", ihdr),
    bloco("IDAT", zlib.deflateSync(desenhar(tamanho), { level: 9 })),
    bloco("IEND", Buffer.alloc(0)),
  ]);
}

const pasta = path.join(__dirname, "icons");
fs.mkdirSync(pasta, { recursive: true });
for (const t of [192, 512]) {
  fs.writeFileSync(path.join(pasta, `icon-${t}.png`), png(t));
  console.log(`icons/icon-${t}.png gerado`);
}
