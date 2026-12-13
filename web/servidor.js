// Servidor mínimo para ver la demo en local: npm run demo
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png" };
const PERMITIDO = /^(index\.html|(web|src)\/[\w.-]+)$/;
const puerto = process.env.PORT || 4180;

http.createServer(async (req, res) => {
  const ruta = new URL(req.url, "http://localhost").pathname.slice(1) || "index.html";
  const tipo = TIPOS[path.extname(ruta)];
  try {
    if (req.method !== "GET" || !tipo || !PERMITIDO.test(ruta)) throw new Error("no permitido");
    const datos = await readFile(path.join(raiz, ruta));
    res.writeHead(200, { "Content-Type": tipo });
    res.end(datos);
  } catch {
    res.writeHead(404);
    res.end("No encontrado");
  }
}).listen(puerto, "127.0.0.1", () => console.log(`Demo en http://localhost:${puerto}`));
