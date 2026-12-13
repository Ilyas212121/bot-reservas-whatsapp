import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { responder, estadoInicial, huecosDelDia, sumarDias, fechaISO } from "../src/flow.js";
import { negocio } from "../src/config.js";
import { aPayload } from "../src/whatsapp.js";
import { firmaValida, extraerMensajes, procesar } from "../src/server.js";
import { crearStore } from "../src/store.js";

// Lunes 5 enero 2026, 09:00 (fecha fija para que los tests no dependan del día)
const AHORA = new Date(2026, 0, 5, 9, 0);
const HOY = fechaISO(AHORA);
const ctx = (citas = []) => ({ citas, ahora: AHORA, nombre: "Alex", telefono: "t" });
const txt = (texto) => ({ tipo: "texto", texto });
const btn = (id) => ({ tipo: "boton", id });

function correr(entradas, citas = []) {
  let estado = estadoInicial(), r, nueva = null;
  for (const e of entradas) { r = responder(estado, e, ctx(citas)); estado = r.estado; if (r.nuevaCita) nueva = r.nuevaCita; }
  return { estado, r, nueva };
}

test("saluda con botones", () => {
  const { r } = correr([txt("hola")]);
  assert.equal(r.mensajes[0].tipo, "botones");
});

test("reserva completa genera una cita", () => {
  const { nueva } = correr([txt("hola"), btn("reservar"), btn("s:corte"), btn("d:" + sumarDias(HOY, 1)), btn("h:600"), btn("ok")]);
  const { id, ...resto } = nueva;
  assert.ok(id);
  assert.deepEqual(resto, { fecha: sumarDias(HOY, 1), min: 600, servicio: "corte", nombre: "Alex", telefono: "t" });
});

test("no ofrece el domingo ni horas pasadas", () => {
  assert.deepEqual(huecosDelDia("2026-01-11", "corte", [], AHORA), []); // domingo
  const hoy = huecosDelDia(HOY, "corte", [], AHORA);
  assert.ok(hoy.every((m) => m >= 10 * 60)); // con 1 h de antelación, desde las 10:00
  assert.ok(!huecosDelDia(HOY, "corte", [], new Date(2026, 0, 5, 13, 30)).includes(840 - 30));
});

test("respeta el número de puestos", () => {
  const f = sumarDias(HOY, 1);
  const una = [{ fecha: f, min: 600, servicio: "corte" }];
  assert.ok(huecosDelDia(f, "corte", una, AHORA).includes(600)); // 2 puestos: aún cabe
  const dos = [...una, { fecha: f, min: 600, servicio: "barba" }];
  assert.ok(!huecosDelDia(f, "corte", dos, AHORA).includes(600));
});

test("la duración del servicio bloquea huecos solapados", () => {
  const f = sumarDias(HOY, 1);
  const citas = [{ fecha: f, min: 600, servicio: "completo" }, { fecha: f, min: 600, servicio: "completo" }];
  const libres = huecosDelDia(f, "corte", citas, AHORA);
  assert.ok(!libres.includes(600) && !libres.includes(630) && libres.includes(660));
});

test("el servicio largo no sobrepasa el cierre", () => {
  const f = sumarDias(HOY, 1);
  assert.ok(!huecosDelDia(f, "completo", [], AHORA).includes(810)); // 13:30 + 60 min > 14:00
});

test("recomprueba el hueco al confirmar", () => {
  const f = sumarDias(HOY, 1);
  let r = correr([btn("reservar"), btn("s:corte"), btn("d:" + f), btn("h:600")]);
  const ocupadas = [{ fecha: f, min: 600, servicio: "corte" }, { fecha: f, min: 600, servicio: "corte" }];
  const fin = responder(r.estado, btn("ok"), ctx(ocupadas));
  assert.equal(fin.nuevaCita, undefined);
  assert.match(fin.mensajes[0].texto, /ocuparse/);
});

test("responde preguntas frecuentes", () => {
  assert.match(correr([txt("¿cuánto cuesta?")]).r.mensajes[0].texto, /Corte de pelo/);
  assert.match(correr([txt("¿dónde estáis?")]).r.mensajes[0].texto, /Calle Mayor/);
});

test("pasa a una persona y el bot calla", () => {
  const a = correr([txt("quiero hablar con una persona")]);
  assert.equal(a.estado.paso, "humano");
  assert.deepEqual(responder(a.estado, txt("hola"), ctx()).mensajes, []);
});

test("cancelar la confirmación no crea cita", () => {
  const f = sumarDias(HOY, 1);
  const { nueva, estado } = correr([btn("reservar"), btn("s:corte"), btn("d:" + f), btn("h:600"), btn("no")]);
  assert.equal(nueva, null);
  assert.equal(estado.paso, "inicio");
});

test("los mensajes cumplen los límites de WhatsApp", () => {
  const f = sumarDias(HOY, 1);
  const pasos = [[btn("reservar")], [btn("reservar"), btn("s:corte")], [btn("reservar"), btn("s:corte"), btn("d:" + f)]];
  for (const p of pasos) for (const m of correr(p).r.mensajes) {
    if (m.tipo === "botones") { assert.ok(m.botones.length <= 3); m.botones.forEach((b) => assert.ok(b.titulo.length <= 20)); }
    if (m.tipo === "lista") { assert.ok(m.filas.length <= 10); m.filas.forEach((x) => { assert.ok(x.titulo.length <= 24); assert.ok((x.descripcion || "").length <= 72); }); }
  }
  assert.equal(aPayload("34600", { tipo: "texto", texto: "x" }).text.body, "x");
  assert.ok(negocio.servicios.length > 0);
});

test("firma HMAC de Meta", () => {
  const cuerpo = Buffer.from('{"a":1}');
  const buena = "sha256=" + createHmac("sha256", "secreto").update(cuerpo).digest("hex");
  assert.ok(firmaValida(cuerpo, buena, "secreto"));
  assert.ok(!firmaValida(cuerpo, "sha256=00", "secreto"));
  assert.ok(!firmaValida(cuerpo, undefined, "secreto"));
});

test("el servidor descarta mensajes duplicados", async () => {
  const payload = { entry: [{ changes: [{ value: { contacts: [{ wa_id: "34600", profile: { name: "Ana" } }], messages: [{ id: "m1", from: "34600", type: "text", text: { body: "hola" } }] } }] }] };
  const [msg] = extraerMensajes(payload);
  assert.equal(msg.nombre, "Ana");
  const store = crearStore(null);
  const enviados = [];
  await procesar(msg, store, async (p, m) => enviados.push(m));
  await procesar(msg, store, async (p, m) => enviados.push(m));
  assert.equal(enviados.length, 1);
});

test('"vale" no se confunde con preguntar el precio', () => {
  const f = sumarDias(HOY, 1);
  const { r } = correr([btn("reservar"), btn("s:corte"), btn("d:" + f), txt("vale")]);
  assert.doesNotMatch(r.mensajes[0].texto, /Nuestros servicios/);
});

test('"a las 5" se entiende como las 17:00', () => {
  const f = sumarDias(HOY, 1);
  const { estado } = correr([btn("reservar"), btn("s:corte"), btn("d:" + f), txt("a las 5")]);
  assert.equal(estado.min, 17 * 60);
});

test('tras pedir una persona, "menú" devuelve la conversación al bot', () => {
  const { estado, r } = correr([txt("quiero hablar con una persona"), txt("menú")]);
  assert.equal(estado.paso, "inicio");
  assert.equal(r.mensajes[0].tipo, "botones");
});

test("en producción se rechazan mensajes si falta APP_SECRET", () => {
  const antes = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    assert.equal(firmaValida(Buffer.from("{}"), undefined, undefined), false);
  } finally {
    if (antes === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = antes;
  }
});
