// Webhook de WhatsApp: verificación, comprobación de firma, mensajes entrantes.
import http from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { responder, estadoInicial } from "./flow.js";
import { crearStore } from "./store.js";
import { enviar } from "./whatsapp.js";

const { VERIFY_TOKEN, APP_SECRET, ADMIN_TOKEN, PORT = 3000 } = process.env;

export function firmaValida(cuerpo, cabecera, secreto) {
  // Sin APP_SECRET solo se admiten mensajes en pruebas locales, nunca en producción.
  if (!secreto) return process.env.NODE_ENV !== "production";
  if (!cabecera || !cabecera.startsWith("sha256=")) return false;
  const esperada = createHmac("sha256", secreto).update(cuerpo).digest();
  const recibida = Buffer.from(cabecera.slice(7), "hex");
  return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
}

// Extrae {id, de, nombre, entrada} de cada mensaje del payload de Meta.
export function extraerMensajes(payload) {
  const salida = [];
  for (const entry of payload?.entry || []) for (const ch of entry.changes || []) {
    const v = ch.value || {};
    for (const m of v.messages || []) {
      const nombre = (v.contacts || []).find((c) => c.wa_id === m.from)?.profile?.name || null;
      let entrada = null;
      if (m.type === "text") entrada = { tipo: "texto", texto: m.text?.body || "" };
      else if (m.type === "interactive") {
        const r = m.interactive?.button_reply || m.interactive?.list_reply;
        if (r) entrada = { tipo: "boton", id: r.id };
      }
      salida.push({ id: m.id, de: m.from, nombre, entrada: entrada || { tipo: "texto", texto: "" } });
    }
  }
  return salida;
}

export async function procesar(msg, store, enviarFn = enviar) {
  if (store.yaVisto(msg.id)) return;
  const estado = store.estado(msg.de) || estadoInicial();
  const r = responder(estado, msg.entrada, { citas: store.citas(), nombre: msg.nombre, telefono: msg.de });
  store.guardarEstado(msg.de, r.estado);
  if (r.cancelada) store.anularCita(r.cancelada);
  if (r.nuevaCita) store.anadirCita(r.nuevaCita);
  for (const m of r.mensajes) await enviarFn(msg.de, m);
}

export function crearServidor(store = crearStore(), enviarFn = enviar) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "GET" && url.pathname === "/") { res.end("Bot de reservas activo"); return; }

    if (req.method === "GET" && url.pathname === "/webhook") {
      if (url.searchParams.get("hub.mode") === "subscribe" && VERIFY_TOKEN && url.searchParams.get("hub.verify_token") === VERIFY_TOKEN) {
        res.end(url.searchParams.get("hub.challenge"));
      } else { res.statusCode = 403; res.end(); }
      return;
    }

    if (req.method === "POST" && url.pathname === "/webhook") {
      const trozos = [];
      let tam = 0;
      for await (const t of req) { tam += t.length; if (tam > 1e6) { res.statusCode = 413; res.end(); return; } trozos.push(t); }
      const cuerpo = Buffer.concat(trozos);
      if (!firmaValida(cuerpo, req.headers["x-hub-signature-256"], APP_SECRET)) { res.statusCode = 401; res.end(); return; }
      res.statusCode = 200; res.end("ok"); // Meta exige responder rápido
      try {
        for (const m of extraerMensajes(JSON.parse(cuerpo.toString("utf8")))) await procesar(m, store, enviarFn);
      } catch (err) { console.error("Error procesando mensaje:", err.message); }
      return;
    }

    // Agenda para el negocio (protegida con ADMIN_TOKEN)
    if (req.method === "GET" && url.pathname === "/admin/citas" && ADMIN_TOKEN) {
      if (req.headers.authorization !== `Bearer ${ADMIN_TOKEN}`) { res.statusCode = 401; res.end(); return; }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(store.citas()));
      return;
    }
    res.statusCode = 404; res.end();
  });
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("server.js")) {
  crearServidor().listen(PORT, () => console.log(`Bot escuchando en el puerto ${PORT}`));
}
