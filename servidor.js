// Servidor simples para testar o app no computador: node servidor.js
// Depois abra http://localhost:5173
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORTA = 5173;
const PASTA = __dirname;
const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
};

http
  .createServer((req, res) => {
    const url = decodeURIComponent(req.url.split("?")[0]);
    let arquivo = path.normalize(path.join(PASTA, url === "/" ? "index.html" : url));
    if (!arquivo.startsWith(PASTA)) {
      res.writeHead(403);
      return res.end();
    }
    fs.readFile(arquivo, (erro, dados) => {
      if (erro) {
        res.writeHead(404);
        return res.end("Não encontrado");
      }
      res.writeHead(200, { "Content-Type": TIPOS[path.extname(arquivo)] || "application/octet-stream" });
      res.end(dados);
    });
  })
  .listen(PORTA, () => console.log(`Abra http://localhost:${PORTA}`));
