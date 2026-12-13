// Chat de prueba en la terminal: npm run chat
import readline from "node:readline/promises";
import { responder, estadoInicial } from "./flow.js";
import { negocio } from "./config.js";

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
let citas = [];
let estado = estadoInicial();
let pendiente = null; // opciones numeradas del último mensaje

function mostrar(m) {
  console.log("\n🤖 " + m.texto.replace(/\n/g, "\n   "));
  pendiente = null;
  if (m.tipo === "botones") pendiente = m.botones;
  if (m.tipo === "lista") pendiente = m.filas;
  if (pendiente) pendiente.forEach((o, i) => console.log(`   [${i + 1}] ${o.titulo}${o.descripcion ? " — " + o.descripcion : ""}`));
}
function paso(entrada) {
  const r = responder(estado, entrada, { citas, nombre: "Cliente", telefono: "consola" });
  estado = r.estado;
  if (r.cancelada) citas = citas.filter((c) => c.id !== r.cancelada);
  if (r.nuevaCita) citas.push(r.nuevaCita);
  r.mensajes.forEach(mostrar);
}

console.log(`${negocio.nombre} — chat de prueba (escribe "salir" para terminar; elige opciones con su número)`);
paso({ tipo: "texto", texto: "hola" });
for (;;) {
  const linea = (await rl.question("\n> ").catch(() => "salir")).trim();
  if (linea.toLowerCase() === "salir") break;
  const n = Number(linea);
  if (pendiente && Number.isInteger(n) && n >= 1 && n <= pendiente.length) paso({ tipo: "boton", id: pendiente[n - 1].id });
  else paso({ tipo: "texto", texto: linea });
}
rl.close();
