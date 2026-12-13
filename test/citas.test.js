import test from "node:test";
import assert from "node:assert/strict";
import { responder, estadoInicial, huecosDelDia } from "../src/flow.js";
import { interpretar } from "../src/fechas.js";
import { negocios } from "../src/config.js";
import { procesar } from "../src/server.js";
import { crearStore } from "../src/store.js";

// Lunes 5 enero 2026, 09:00
const AHORA = new Date(2026, 0, 5, 9, 0);
const HOY = "2026-01-05";
const MANANA = "2026-01-06";
const JUEVES = "2026-01-08";
const txt = (texto) => ({ tipo: "texto", texto });
const btn = (id) => ({ tipo: "boton", id });
const cita = (extra = {}) => ({ id: "c1", fecha: JUEVES, min: 600, servicio: "corte", nombre: "Alex", telefono: "t", ...extra });

// Conversación completa: aplica los cambios en la agenda igual que hacen el servidor y la demo.
function chat(citas = [], negocio = negocios[0]) {
  let estado = estadoInicial();
  const todos = [];
  const yo = {
    citas,
    get estado() { return estado; },
    todos,
    di(entrada) {
      const r = responder(estado, typeof entrada === "string" ? txt(entrada) : entrada, { citas: yo.citas, ahora: AHORA, nombre: "Alex", telefono: "t", negocio });
      estado = r.estado;
      if (r.cancelada) yo.citas = yo.citas.filter((c) => c.id !== r.cancelada);
      if (r.nuevaCita) yo.citas = [...yo.citas, r.nuevaCita];
      todos.push(...r.mensajes);
      return r.mensajes.map((m) => m.texto).join("\n");
    },
  };
  return yo;
}

test("entiende días y horas en español", () => {
  const casos = [
    ["mañana", { fecha: MANANA, min: null, franja: null }],
    ["por la mañana", { fecha: null, min: null, franja: "m" }],
    ["mañana por la tarde", { fecha: MANANA, min: null, franja: "t" }],
    ["pasado mañana a las 5", { fecha: "2026-01-07", min: 1020, franja: null }],
    ["el jueves a las 17:30", { fecha: JUEVES, min: 1050, franja: null }],
    ["el 20", { fecha: "2026-01-20", min: null, franja: null }],
    ["a las 11 y media", { fecha: null, min: 690, franja: null }],
    ["a las cinco", { fecha: null, min: 1020, franja: null }],
    ["3 de febrero", { fecha: "2026-02-03", min: null, franja: null }],
    ["12/1", { fecha: "2026-01-12", min: null, franja: null }],
    ["buenas tardes", { fecha: null, min: null, franja: null }],
    ["31 de febrero", { fecha: null, min: null, franja: null }],
  ];
  for (const [frase, esperado] of casos) assert.deepEqual(interpretar(frase, HOY), esperado, frase);
});

test("una sola frase llega hasta la confirmación", () => {
  const c = chat();
  c.di("quiero un corte el jueves a las 5");
  assert.equal(c.estado.paso, "confirmar");
  assert.equal(c.estado.fecha, JUEVES);
  assert.equal(c.estado.min, 1020);
  c.di("sí");
  assert.equal(c.citas.length, 1);
});

test("recuerda el día y la franja mientras se elige el servicio", () => {
  const c = chat();
  c.di("quiero cita mañana por la tarde");
  assert.equal(c.estado.paso, "servicio");
  c.di(btn("s:corte"));
  assert.equal(c.estado.fecha, MANANA);
  assert.ok(c.todos.at(-1).filas.every((f) => f.titulo >= "16:00"));
});

test("si la hora pedida no está libre lo dice y ofrece otras", () => {
  const c = chat([cita({ id: "a", telefono: "x" }), cita({ id: "b", telefono: "y" })]);
  const r = c.di("quiero un corte el jueves a las 10");
  assert.match(r, /no tengo hueco/);
  assert.equal(c.estado.paso, "hora");
});

test("anula una cita desde el chat", () => {
  const c = chat([cita()]);
  c.di("quiero anular mi cita");
  assert.equal(c.estado.paso, "gestionar");
  c.di(btn("anular"));
  c.di(btn("si-anular"));
  assert.deepEqual(c.citas, []);
});

test("cambia una cita: la antigua desaparece y no estorba a la nueva", () => {
  // Con un solo puesto, mover media hora una cita de 1 h solo es posible si la propia no cuenta.
  const unPuesto = { ...negocios[0], puestos: 1 };
  const c = chat([cita({ servicio: "completo" })], unPuesto);
  c.di(btn("mis"));
  c.di(btn("c:c1"));
  c.di(btn("cambiar"));
  c.di(btn("d:" + JUEVES));
  c.di(btn("h:630"));
  c.di(btn("ok"));
  assert.equal(c.citas.length, 1);
  assert.equal(c.citas[0].min, 630);
  assert.notEqual(c.citas[0].id, "c1");
});

test("no enseña ni deja tocar citas de otro cliente", () => {
  const c = chat([cita({ telefono: "otro" })]);
  assert.match(c.di(btn("mis")), /No tienes ninguna cita/);
  c.di(btn("c:c1"));
  c.di(btn("si-anular"));
  assert.equal(c.citas.length, 1);
});

test("responde dudas en mitad de la reserva sin perder el paso", () => {
  const c = chat();
  c.di("quiero un corte");
  assert.match(c.di("¿cuánto cuesta?"), /Corte de pelo: 15 €/);
  assert.equal(c.estado.paso, "dia");
});

test("cada negocio reconoce sus servicios", () => {
  const casos = [["barberia", "quiero corte y barba", "completo"], ["clinica", "necesito una limpieza", "limpieza"], ["taller", "quiero cambiar el aceite", "aceite"]];
  for (const [id, frase, servicio] of casos) {
    const c = chat([], negocios.find((n) => n.id === id));
    c.di(frase);
    assert.equal(c.estado.servicio, servicio, frase);
  }
});

test("un servicio largo no supera el número de puestos en ningún tramo", () => {
  // Dos citas seguidas de 30 min ocupan un puesto cada una en momentos distintos: aún cabe otra de 1 h.
  const seguidas = [cita({ id: "a", min: 600 }), cita({ id: "b", min: 630 })];
  assert.ok(huecosDelDia(JUEVES, "completo", seguidas, AHORA).includes(600));
});

test("todos los mensajes respetan los límites de WhatsApp", () => {
  for (const negocio of negocios) {
    const c = chat([cita({ servicio: negocio.servicios[0].id })], negocio);
    const pasos = ["hola", btn("mas"), btn("precios"), btn("mis"), btn("c:c1"), btn("anular"), btn("volver"), btn("reservar"), btn("s:" + negocio.servicios[0].id), btn("d:" + JUEVES), btn("h:600"), btn("no"), "quiero cita el viernes"];
    pasos.forEach((p) => c.di(p));
    for (const m of c.todos) {
      if (m.tipo === "botones") {
        assert.ok(m.botones.length <= 3, m.texto);
        m.botones.forEach((b) => assert.ok(b.titulo.length <= 20, b.titulo));
      }
      if (m.tipo === "lista") {
        assert.ok(m.filas.length >= 1 && m.filas.length <= 10, m.texto);
        assert.ok(m.boton.length <= 20, m.boton);
        m.filas.forEach((f) => {
          assert.ok(f.titulo.length <= 24, f.titulo);
          assert.ok((f.descripcion || "").length <= 72, f.descripcion);
        });
      }
    }
  }
});

test("el servidor quita la cita anulada de la agenda", async () => {
  const store = crearStore(null);
  store.anadirCita(cita({ fecha: "2099-01-05", telefono: "34600" }));
  let n = 0;
  const enviar = (entrada) => procesar({ id: "m" + n++, de: "34600", nombre: "Ana", entrada }, store, async () => {});
  await enviar(btn("mis"));
  await enviar(btn("c:c1"));
  await enviar(btn("anular"));
  await enviar(btn("si-anular"));
  assert.deepEqual(store.citas(), []);
});

test('"cambia al viernes" en mitad de una reserva cambia el día, no abre mis citas', () => {
  const c = chat([cita()]);
  c.di(btn("reservar"));
  c.di(btn("s:corte"));
  c.di("mejor cambia al viernes");
  assert.equal(c.estado.paso, "hora");
  assert.equal(c.estado.fecha, "2026-01-09");
});
