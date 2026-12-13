// Lógica de la conversación. Es una función pura: (estado, mensaje, contexto) -> (nuevo estado, respuestas).
// No depende de Node ni de WhatsApp, así que sirve igual en el servidor, en la consola y en el navegador.

import { negocio } from "./config.js";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const pad = (n) => String(n).padStart(2, "0");

// ---------- utilidades de fecha y hora ----------
export const fmtHora = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
export const fechaISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const partes = (f) => f.split("-").map(Number);
const diaSemana = (f) => { const [y, m, d] = partes(f); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
export function sumarDias(f, n) {
  const [y, m, d] = partes(f);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export function etiquetaDia(f, hoy) {
  const [, m, d] = partes(f);
  const base = `${mayus(DIAS[diaSemana(f)])} ${d} ${MESES[m - 1]}`;
  if (f === hoy) return `Hoy · ${base}`;
  if (f === sumarDias(hoy, 1)) return `Mañana · ${base}`;
  return base;
}
const servicioPorId = (id) => negocio.servicios.find((s) => s.id === id);
const normalizar = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9: ñ]/g, " ").replace(/\s+/g, " ").trim();

// ---------- disponibilidad ----------
// Devuelve las horas de inicio (en minutos) libres para un servicio en una fecha.
export function huecosDelDia(fecha, servicioId, citas = [], ahora = new Date()) {
  const s = servicioPorId(servicioId);
  const hoy = fechaISO(ahora);
  if (!s || fecha < hoy) return [];
  const minAhora = fecha === hoy ? ahora.getHours() * 60 + ahora.getMinutes() + negocio.antelacionMin : -1;
  const delDia = citas.filter((c) => c.fecha === fecha);
  const libres = [];
  for (const [ini, fin] of negocio.horario[diaSemana(fecha)] || []) {
    for (let t = ini; t + s.min <= fin; t += negocio.paso) {
      if (t < minAhora) continue;
      const ocupados = delDia.filter((c) => {
        const dur = (servicioPorId(c.servicio) || { min: negocio.paso }).min;
        return c.min < t + s.min && t < c.min + dur;
      }).length;
      if (ocupados < negocio.puestos) libres.push(t);
    }
  }
  return libres;
}

function diasConHueco(servicioId, citas, ahora) {
  const hoy = fechaISO(ahora);
  const dias = [];
  for (let i = 0; i < negocio.diasVista && dias.length < 10; i++) {
    const f = sumarDias(hoy, i);
    const n = huecosDelDia(f, servicioId, citas, ahora).length;
    if (n) dias.push({ fecha: f, huecos: n });
  }
  return dias;
}

// ---------- mensajes ----------
const texto = (t) => ({ tipo: "texto", texto: t });
const botones = (t, bs) => ({ tipo: "botones", texto: t, botones: bs });
const lista = (t, boton, filas) => ({ tipo: "lista", texto: t, boton, filas });
const BOTONES_MENU = [
  { id: "reservar", titulo: "Reservar cita" },
  { id: "precios", titulo: "Ver precios" },
  { id: "humano", titulo: "Hablar con alguien" },
];
const menu = (t) => botones(t, BOTONES_MENU);
const euros = (n) => `${n} €`;

function textoPrecios() {
  return "Nuestros servicios:\n" + negocio.servicios.map((s) => `• ${s.nombre}: ${euros(s.precio)} (${s.min} min)`).join("\n");
}
function respuestaFaq(item) {
  if (item.id === "precios") return textoPrecios();
  return typeof item.respuesta === "function" ? item.respuesta(negocio) : item.respuesta;
}

export function estadoInicial() {
  return { paso: "inicio", servicio: null, fecha: null, min: null, franja: null, nombre: null };
}

function presentar(e, ctx) {
  const citas = ctx.citas || [];
  const ahora = ctx.ahora || new Date();
  switch (e.paso) {
    case "servicio":
      return [lista("¿Qué servicio quieres reservar?", "Ver servicios", negocio.servicios.map((s) => ({ id: "s:" + s.id, titulo: s.nombre, descripcion: `${s.min} min · ${euros(s.precio)}` })))];
    case "dia": {
      const dias = diasConHueco(e.servicio, citas, ahora);
      if (!dias.length) {
        e.paso = "inicio";
        return [menu("Ahora mismo no queda ningún hueco libre para ese servicio. Llámanos al " + negocio.telefono + " y lo vemos.")];
      }
      const hoy = fechaISO(ahora);
      return [lista("¿Qué día te viene bien?", "Ver días", dias.map((d) => ({ id: "d:" + d.fecha, titulo: etiquetaDia(d.fecha, hoy), descripcion: d.huecos === 1 ? "1 hueco libre" : `${d.huecos} huecos libres` })))];
    }
    case "hora": {
      let horas = huecosDelDia(e.fecha, e.servicio, citas, ahora);
      if (!horas.length) {
        e.paso = "dia";
        e.fecha = null;
        return [texto("Vaya, ese día ya no tiene huecos libres."), ...presentar(e, ctx)];
      }
      const m = horas.filter((h) => h < 900);
      const t = horas.filter((h) => h >= 900);
      if (horas.length > 10 && !e.franja && m.length && t.length) {
        return [botones("Hay bastantes huecos ese día. ¿Prefieres por la mañana o por la tarde?", [{ id: "f:m", titulo: "Por la mañana" }, { id: "f:t", titulo: "Por la tarde" }])];
      }
      if (e.franja === "m" && m.length) horas = m;
      if (e.franja === "t" && t.length) horas = t;
      return [lista("¿A qué hora?", "Ver horas", horas.slice(0, 10).map((h) => ({ id: "h:" + h, titulo: fmtHora(h) })))];
    }
    case "nombre":
      return [texto("¿A nombre de quién pongo la cita?")];
    case "confirmar": {
      const s = servicioPorId(e.servicio);
      const hoy = fechaISO(ahora);
      return [botones(
        `Esto es lo que voy a reservar:\n\n• Servicio: ${s.nombre}\n• Día: ${etiquetaDia(e.fecha, hoy)}\n• Hora: ${fmtHora(e.min)}\n• A nombre de: ${e.nombre}\n• Precio: ${euros(s.precio)}\n\n¿Lo confirmo?`,
        [{ id: "ok", titulo: "Confirmar" }, { id: "no", titulo: "Cancelar" }],
      )];
    }
    default:
      return [menu("¿En qué te puedo ayudar?")];
  }
}

// ---------- intención del texto libre ----------
const RE_HUMANO = /\b(humano|persona|agente|alguien|encargad[oa]|hablar con|operador)\b/;
const RE_RESERVA = /\b(reserv\w*|cita|agendar|turno|pedir hora|quiero (un|una|cortarme|hacerme)|apuntarme)\b/;
const RE_SALUDO = /^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|ey|menu|inicio|empezar)\b/;

function buscarServicio(t) {
  const hay = (re) => re.test(t);
  if (hay(/corte/) && hay(/barba/)) return "completo";
  if (hay(/afeitad/)) return "afeitado";
  if (hay(/barba/)) return "barba";
  if (hay(/corte|pelo|cortar/)) return "corte";
  return null;
}

function parseHora(t) {
  const m = t.match(/\b([01]?\d|2[0-3])(?::|h)?([0-5]\d)?\b/);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = m[2] ? Number(m[2]) : 0;
  return h * 60 + mi;
}

// ---------- el motor ----------
export function responder(estado, entrada, ctx = {}) {
  const citas = ctx.citas || [];
  const ahora = ctx.ahora || new Date();
  const e = { ...estadoInicial(), ...estado };
  if (ctx.nombre && !e.nombre) e.nombre = ctx.nombre;

  if (e.paso === "humano") {
    // El bot calla mientras habla una persona, pero el cliente puede volver a llamarlo.
    if (!(entrada.tipo === "texto" && /^(menu|bot|empezar)$/.test(normalizar(entrada.texto)))) return { estado: e, mensajes: [] };
    e.paso = "inicio";
  }

  const id = entrada.tipo === "boton" ? entrada.id : "";
  const t = entrada.tipo === "texto" ? normalizar(entrada.texto) : "";
  const fin = (...mensajes) => ({ estado: e, mensajes });
  const volver = (...previos) => fin(...previos, ...presentar(e, ctx));

  // 1) Pasar a una persona
  if (id === "humano" || (t && RE_HUMANO.test(t) && e.paso !== "nombre")) {
    e.paso = "humano";
    return fin(texto(`De acuerdo, aviso a una persona del equipo de ${negocio.nombre}. Te escribirá en cuanto pueda. Mientras tanto, yo me quedo en silencio. Si quieres volver conmigo, escribe \"menú\".`));
  }

  // 2) Botones
  if (id) {
    if (id === "precios") { e.paso = "inicio"; return fin(menu(textoPrecios())); }
    if (id === "reservar") { Object.assign(e, { paso: "servicio", servicio: null, fecha: null, min: null, franja: null }); return volver(); }
    if (id.startsWith("s:") && e.paso === "servicio" && servicioPorId(id.slice(2))) {
      e.servicio = id.slice(2); e.paso = "dia"; return volver();
    }
    if (id.startsWith("d:") && e.paso === "dia") {
      e.fecha = id.slice(2); e.paso = "hora"; e.franja = null;
      return volver();
    }
    if (id.startsWith("f:") && e.paso === "hora") { e.franja = id.slice(2); return volver(); }
    if (id.startsWith("h:") && e.paso === "hora") {
      const min = Number(id.slice(2));
      if (!huecosDelDia(e.fecha, e.servicio, citas, ahora).includes(min)) return volver(texto("Ese hueco acaba de ocuparse. Elige otro:"));
      e.min = min;
      e.paso = e.nombre ? "confirmar" : "nombre";
      return volver();
    }
    if (id === "ok" && e.paso === "confirmar") {
      if (!huecosDelDia(e.fecha, e.servicio, citas, ahora).includes(e.min)) {
        e.paso = "hora"; e.min = null; e.franja = null;
        return volver(texto("Vaya, ese hueco acaba de ocuparse justo ahora. Elige otro:"));
      }
      const s = servicioPorId(e.servicio);
      const nuevaCita = { fecha: e.fecha, min: e.min, servicio: e.servicio, nombre: e.nombre, telefono: ctx.telefono || null };
      const hoy = fechaISO(ahora);
      const nombre = e.nombre;
      Object.assign(e, estadoInicial(), { nombre });
      return {
        estado: e,
        nuevaCita,
        mensajes: [menu(`✅ ¡Reserva confirmada!\n\n${s.nombre} · ${etiquetaDia(nuevaCita.fecha, hoy)} a las ${fmtHora(nuevaCita.min)}\n${negocio.nombre}, ${negocio.direccion}\n\nSi necesitas cambiarla, escríbenos y te pasamos con una persona.`)],
      };
    }
    if (id === "no" && e.paso === "confirmar") {
      Object.assign(e, estadoInicial(), { nombre: e.nombre });
      return fin(menu("Vale, no he reservado nada. ¿Quieres hacer otra cosa?"));
    }
    return volver(); // botón antiguo o fuera de turno: se vuelve a mostrar el paso actual
  }

  // 3) Texto libre
  if (e.paso === "nombre") {
    const nombre = String(entrada.texto || "").trim().slice(0, 40);
    if (nombre.length < 2) return volver(texto("Necesito un nombre para la cita."));
    e.nombre = nombre; e.paso = "confirmar";
    return volver();
  }
  if (e.paso === "servicio") {
    const sid = buscarServicio(t);
    if (sid) { e.servicio = sid; e.paso = "dia"; return volver(); }
  }
  if (e.paso === "hora" && t) {
    let min = parseHora(t);
    const libres = huecosDelDia(e.fecha, e.servicio, citas, ahora);
    // "a las 5" quiere decir las 17:00: nadie reserva de madrugada.
    if (min !== null && min < 9 * 60 && !libres.includes(min)) min += 12 * 60;
    if (min !== null && libres.includes(min)) { e.min = min; e.paso = e.nombre ? "confirmar" : "nombre"; return volver(); }
    if (min !== null) return volver(texto(`A las ${fmtHora(min)} no tengo hueco. Elige una de estas horas:`));
  }
  const faq = negocio.faq.find((f) => f.palabras.some((p) => t.includes(p)));
  if (faq) { e.paso = e.paso === "humano" ? "inicio" : e.paso; return fin(botones(respuestaFaq(faq), e.paso === "inicio" ? BOTONES_MENU : [{ id: "reservar", titulo: "Reservar cita" }, { id: "humano", titulo: "Hablar con alguien" }])); }
  if (RE_RESERVA.test(t)) { Object.assign(e, { paso: "servicio", servicio: null, fecha: null, min: null, franja: null }); return volver(); }
  if (RE_SALUDO.test(t) || e.paso === "inicio" && !t) {
    e.paso = "inicio";
    return fin(menu(`¡Hola! Soy el asistente de ${negocio.nombre}. Puedo reservarte cita, contarte precios y horarios o pasarte con una persona. ¿Qué necesitas?`));
  }
  if (e.paso === "inicio") return fin(menu("No te he entendido bien. Elige una opción o escribe, por ejemplo, \"quiero una cita\" o \"¿cuánto cuesta?\"."));
  return volver(texto("No te he entendido. Elige una opción de la lista:"));
}
