// Demo en el navegador: el chat usa la misma lógica que el bot (src/flow.js) y el panel
// muestra lo que vería el negocio. Todo vive en memoria: al recargar se pierde.
import { responder, estadoInicial, huecosDelDia, citasDe, diaCorto, fmtHora, fechaISO, sumarDias } from "../src/flow.js";
import { negocios } from "../src/config.js";

const CLIENTE = "demo";
const NOMBRES = ["Lucía", "Mario", "Carmen", "Pablo", "Sara", "Hugo", "Nerea", "Diego", "Marta", "Iván"];
const SUGERENCIAS = {
  barberia: ["Quiero un corte mañana por la tarde", "¿Cuánto cuesta?", "Mis citas", "Quiero hablar con alguien"],
  clinica: ["Necesito una limpieza el viernes", "¿Dónde estáis?", "Mis citas", "Quiero hablar con alguien"],
  taller: ["Quiero cambiar el aceite el lunes a las 9", "¿Qué horario tenéis?", "Mis citas", "Quiero hablar con alguien"],
};

const $ = (id) => document.getElementById(id);
function el(etiqueta, props = {}, ...hijos) {
  const nodo = Object.assign(document.createElement(etiqueta), props);
  nodo.append(...hijos);
  return nodo;
}
const horaActual = () => new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });

let negocio = negocios[0];
let estado, citas, historial, diaElegido, temporizadores = [];
const servicio = (id) => negocio.servicios.find((s) => s.id === id);

// ---------- chat ----------
function bajar() { $("chat").scrollTop = $("chat").scrollHeight; }
function burbuja(quien, texto) {
  const hora = horaActual();
  historial.push({ quien, texto, hora });
  $("chat").append(el("div", { className: "burbuja " + quien }, texto, el("time", { textContent: hora })));
  bajar();
}
const desactivar = () => $("chat").querySelectorAll(".acciones button").forEach((b) => (b.disabled = true));

function pintarMensaje(m) {
  burbuja("bot", m.texto);
  if (m.tipo === "texto") return;
  const caja = el("div", { className: "acciones" });
  if (m.tipo === "botones") {
    for (const b of m.botones) caja.append(el("button", { type: "button", textContent: b.titulo, onclick: () => enviar({ tipo: "boton", id: b.id }, b.titulo) }));
  } else {
    caja.append(el("button", { type: "button", textContent: "☰ " + m.boton, onclick: () => abrirHoja(m) }));
  }
  $("chat").append(caja);
  bajar();
}

function abrirHoja(m) {
  $("hoja-titulo").textContent = m.boton;
  $("hoja-filas").replaceChildren(...m.filas.map((f) => {
    const fila = el("button", { type: "button", className: "fila", onclick: () => { cerrarHoja(); enviar({ tipo: "boton", id: f.id }, f.titulo); } }, f.titulo);
    if (f.descripcion) fila.append(el("small", { textContent: f.descripcion }));
    return fila;
  }));
  $("hoja").hidden = false;
  $("hoja-filas").querySelector("button")?.focus();
}
function cerrarHoja() { $("hoja").hidden = true; }

function enviar(entrada, etiqueta) {
  desactivar();
  cerrarHoja();
  burbuja("yo", etiqueta);
  const r = responder(estado, entrada, { negocio, citas, nombre: "Alex", telefono: CLIENTE });
  estado = r.estado;
  if (r.cancelada) citas = citas.filter((c) => c.id !== r.cancelada);
  if (r.nuevaCita) { citas.push(r.nuevaCita); diaElegido = r.nuevaCita.fecha; }
  pintarPanel();
  if (!r.mensajes.length) return;
  const escribiendo = el("div", { className: "burbuja bot escribiendo", textContent: "escribiendo…" });
  $("chat").append(escribiendo);
  bajar();
  temporizadores.push(setTimeout(() => { escribiendo.remove(); desactivar(); r.mensajes.forEach(pintarMensaje); pintarPanel(); }, 400));
}

// ---------- panel: agenda ----------
function diasAbiertos() {
  const hoy = fechaISO(new Date());
  return Array.from({ length: 14 }, (_, i) => sumarDias(hoy, i))
    .filter((f) => negocio.horario[new Date(f + "T12:00").getDay()].length)
    .slice(0, 7);
}

function anularDesdeElNegocio(cita) {
  citas = citas.filter((c) => c.id !== cita.id);
  if (cita.telefono === CLIENTE && estado.paso !== "humano") {
    estado = estadoInicial();
    desactivar();
    pintarMensaje({ tipo: "botones", texto: `Hemos tenido que anular tu cita del ${diaCorto(cita.fecha)} a las ${fmtHora(cita.min)}. Disculpa las molestias.`, botones: [{ id: "reservar", titulo: "Reservar cita" }, { id: "humano", titulo: "Hablar con alguien" }] });
  }
  pintarPanel();
}

function pintarAgenda() {
  const dias = diasAbiertos();
  if (!dias.includes(diaElegido)) diaElegido = dias[0];
  $("dias").replaceChildren(...dias.map((f) => {
    const n = citas.filter((c) => c.fecha === f).length;
    const b = el("button", { type: "button", onclick: () => { diaElegido = f; pintarPanel(); } }, diaCorto(f), el("small", { textContent: n === 1 ? "1 cita" : `${n} citas` }));
    b.setAttribute("aria-pressed", String(f === diaElegido));
    return b;
  }));

  const delDia = citas.filter((c) => c.fecha === diaElegido);
  const filas = [];
  for (const [ini, fin] of negocio.horario[new Date(diaElegido + "T12:00").getDay()]) {
    for (let t = ini; t < fin; t += negocio.paso) {
      const ocupan = delDia.filter((c) => c.min <= t && t < c.min + servicio(c.servicio).min);
      const huecos = el("div", { className: "huecos" });
      for (const c of ocupan) {
        if (c.min !== t) { huecos.append(el("span", { className: "sigue", textContent: `↳ ${c.nombre}` })); continue; }
        const boton = el("button", { type: "button", textContent: "✕", title: "Anular cita", onclick: () => anularDesdeElNegocio(c) });
        boton.setAttribute("aria-label", `Anular la cita de ${c.nombre} a las ${fmtHora(t)}`);
        huecos.append(el("span", { className: "cita" + (c.telefono === CLIENTE ? " mia" : "") }, `${c.nombre} · ${servicio(c.servicio).nombre}`, boton));
      }
      if (!ocupan.length) huecos.append(el("span", { className: "libre", textContent: "libre" }));
      filas.push(el("li", { className: ocupan.length >= negocio.puestos ? "completo" : "" },
        el("b", { textContent: fmtHora(t) }), huecos, el("span", { textContent: `${ocupan.length}/${negocio.puestos}` })));
    }
  }
  $("agenda").replaceChildren(...filas);
}

// Reserva un hueco libre a nombre de otra persona, para ver cómo cambia la disponibilidad.
function reservarOtro(fecha, indice) {
  const s = negocio.servicios[indice % negocio.servicios.length];
  const libres = huecosDelDia(fecha, s.id, citas, new Date(), negocio);
  if (!libres.length) return false;
  citas.push({ id: "x" + Math.random().toString(36).slice(2, 9), fecha, min: libres[(indice * 5) % libres.length], servicio: s.id, nombre: NOMBRES[indice % NOMBRES.length], telefono: "otro" });
  return true;
}

// ---------- panel: conversaciones ----------
function pintarConversaciones() {
  const esperando = estado.paso === "humano";
  $("globo").hidden = !esperando;
  $("estado-chat").textContent = esperando ? "te atiende una persona" : "en línea";
  const vista = $("v-conversaciones");
  if (!esperando) {
    vista.replaceChildren(el("p", { className: "vacio", textContent: "Nadie está esperando. Escribe en el chat “quiero hablar con alguien” y la conversación aparecerá aquí para que la atienda una persona." }));
    return;
  }
  const escrito = vista.querySelector("input")?.value || "";
  const caja = el("div", { className: "historial" }, ...historial.slice(-12).map((h) =>
    el("div", { className: "burbuja " + (h.quien === "yo" ? "bot" : "yo") }, h.texto, el("time", { textContent: h.hora }))));
  const campo = el("input", { placeholder: "Responde como el negocio", maxLength: 200, value: escrito });
  campo.setAttribute("aria-label", "Respuesta del negocio");
  const form = el("form", { className: "responder", autocomplete: "off" }, campo, el("button", { className: "principal", textContent: "Enviar" }));
  form.onsubmit = (ev) => {
    ev.preventDefault();
    const t = campo.value.trim();
    if (!t) return;
    campo.value = "";
    burbuja("negocio", t);
    pintarConversaciones();
  };
  const devolver = el("button", { type: "button", className: "secundario", textContent: "Devolver al bot", onclick: () => {
    estado = estadoInicial();
    pintarMensaje({ tipo: "botones", texto: "Vuelvo a estar contigo. ¿Necesitas algo más?", botones: [{ id: "reservar", titulo: "Reservar cita" }, { id: "mis", titulo: "Mis citas" }, { id: "mas", titulo: "Más opciones" }] });
    pintarPanel();
  } });
  vista.replaceChildren(caja, form, devolver);
  caja.scrollTop = caja.scrollHeight;
}

// ---------- panel: resumen ----------
const barras = (datos) => {
  const maximo = Math.max(1, ...datos.map(([, n]) => n));
  return el("div", { className: "barras" }, ...datos.map(([nombre, n]) => {
    const barra = el("i");
    barra.style.width = `${(n / maximo) * 100}%`;
    return el("div", { className: "barra-dato" }, el("span", { textContent: nombre }), el("span", {}, barra), el("b", { textContent: n }));
  }));
};

function pintarResumen() {
  const dias = diasAbiertos();
  const semana = citas.filter((c) => dias.includes(c.fecha));
  const ingresos = semana.reduce((s, c) => s + servicio(c.servicio).precio, 0);
  const capacidad = dias.reduce((s, f) => s + negocio.horario[new Date(f + "T12:00").getDay()].reduce((a, [i, j]) => a + (j - i), 0) * negocio.puestos, 0);
  const ocupado = semana.reduce((s, c) => s + servicio(c.servicio).min, 0);
  const cifra = (valor, nombre) => el("div", { className: "cifra" }, el("b", { textContent: valor }), el("small", { textContent: nombre }));
  $("v-resumen").replaceChildren(
    el("div", { className: "cifras" },
      cifra(String(semana.length), "citas (próximos 7 días abiertos)"),
      cifra(`${ingresos} €`, "ingresos previstos"),
      cifra(`${Math.round((ocupado / capacidad) * 100)} %`, "ocupación")),
    el("h3", { textContent: "Citas por día" }),
    barras(dias.map((f) => [diaCorto(f), semana.filter((c) => c.fecha === f).length])),
    el("h3", { textContent: "Servicios más pedidos" }),
    barras(negocio.servicios.map((s) => [s.nombre, semana.filter((c) => c.servicio === s.id).length]).sort((a, b) => b[1] - a[1])),
  );
}

function pintarPanel() {
  pintarAgenda();
  pintarConversaciones();
  pintarResumen();
}

// ---------- arranque ----------
function iniciar() {
  temporizadores.forEach(clearTimeout);
  temporizadores = [];
  estado = estadoInicial();
  citas = [];
  historial = [];
  diaElegido = null;
  cerrarHoja();
  $("chat").replaceChildren();
  $("nombre-negocio").textContent = negocio.nombre;
  $("avatar").textContent = negocio.nombre.split(" ").slice(-2).map((p) => p[0]).join("");
  $("sugerencias").replaceChildren(...SUGERENCIAS[negocio.id].map((t) => el("button", { type: "button", textContent: t, onclick: () => enviar({ tipo: "texto", texto: t }, t) })));
  $("negocios").replaceChildren(...negocios.map((n) => {
    const b = el("button", { type: "button", textContent: n.nombre, onclick: () => { negocio = n; iniciar(); } });
    b.setAttribute("aria-pressed", String(n === negocio));
    return b;
  }));
  // Algunas citas de ejemplo para que la agenda no empiece vacía.
  diasAbiertos().slice(0, 5).forEach((f, d) => { for (let i = 0; i < 6 - d; i++) reservarOtro(f, d * 3 + i); });
  pintarPanel();
  diaElegido = diasAbiertos().find((f) => citas.some((c) => c.fecha === f)) || diaElegido;
  pintarPanel();
  enviar({ tipo: "texto", texto: "hola" }, "Hola");
}

$("formulario").onsubmit = (ev) => {
  ev.preventDefault();
  const t = $("texto").value.trim();
  if (!t) return;
  $("texto").value = "";
  enviar({ tipo: "texto", texto: t }, t);
};
$("hoja-cerrar").onclick = cerrarHoja;
$("hoja").onclick = (ev) => { if (ev.target === $("hoja")) cerrarHoja(); };
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") cerrarHoja(); });
$("reiniciar").onclick = iniciar;
$("otro-cliente").onclick = () => {
  const n = citas.length;
  for (let i = 0; i < negocio.servicios.length; i++) if (reservarOtro(diaElegido, n + i)) break;
  pintarPanel();
};
const pestanas = [...document.querySelectorAll('[role="tab"]')];
pestanas.forEach((p) => (p.onclick = () => pestanas.forEach((q) => {
  q.setAttribute("aria-selected", String(q === p));
  $(q.getAttribute("aria-controls")).hidden = q !== p;
})));
iniciar();
