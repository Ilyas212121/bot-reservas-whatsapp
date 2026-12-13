// Lógica de la conversación. Es una función pura: (estado, mensaje, contexto) -> (nuevo estado, respuestas).
// No depende de Node ni de WhatsApp, así que sirve igual en el servidor, en la consola y en el navegador.

import { negocio as negocioPorDefecto } from "./config.js";
import { interpretar, fechaISO, sumarDias, diaSemana } from "./fechas.js";

export { fechaISO, sumarDias };

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const pad = (n) => String(n).padStart(2, "0");
const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export const fmtHora = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
export function diaCorto(f) {
  const [, m, d] = f.split("-").map(Number);
  return `${mayus(DIAS[diaSemana(f)])} ${d} ${MESES[m - 1]}`;
}
export function etiquetaDia(f, hoy) {
  if (f === hoy) return `Hoy · ${diaCorto(f)}`;
  if (f === sumarDias(hoy, 1)) return `Mañana · ${diaCorto(f)}`;
  return diaCorto(f);
}
const normalizar = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9: ]/g, " ").replace(/\s+/g, " ").trim();
const euros = (n) => `${n} €`;
const minutosDe = (d) => d.getHours() * 60 + d.getMinutes();
const servicioDe = (neg, id) => neg.servicios.find((s) => s.id === id);
const apertura = (neg) => Math.min(...Object.values(neg.horario).flat().map(([ini]) => ini));

// ---------- disponibilidad ----------
// Horas de inicio (en minutos) libres para un servicio en una fecha.
// "excluir" es la cita que se está cambiando: su hueco cuenta como libre.
export function huecosDelDia(fecha, servicioId, citas = [], ahora = new Date(), neg = negocioPorDefecto, excluir = null) {
  const s = servicioDe(neg, servicioId);
  const hoy = fechaISO(ahora);
  if (!s || !fecha || fecha < hoy) return [];
  const minimo = fecha === hoy ? minutosDe(ahora) + neg.antelacionMin : -1;
  const delDia = citas.filter((c) => c.fecha === fecha && (!excluir || c.id !== excluir));
  const libres = [];
  for (const [ini, fin] of neg.horario[diaSemana(fecha)] || []) {
    for (let t = ini; t + s.min <= fin; t += neg.paso) {
      if (t < minimo) continue;
      // Máximo de citas simultáneas en cualquiera de los tramos que ocuparía la nueva.
      let lleno = false;
      for (let tramo = t; tramo < t + s.min && !lleno; tramo += neg.paso) {
        const ocupados = delDia.filter((c) => c.min < tramo + neg.paso && tramo < c.min + (servicioDe(neg, c.servicio)?.min || neg.paso)).length;
        lleno = ocupados >= neg.puestos;
      }
      if (!lleno) libres.push(t);
    }
  }
  return libres;
}

// Citas futuras de un cliente, ordenadas.
export function citasDe(telefono, citas, ahora = new Date()) {
  const hoy = fechaISO(ahora);
  return citas
    .filter((c) => telefono && c.telefono === telefono && c.id && (c.fecha > hoy || (c.fecha === hoy && c.min > minutosDe(ahora))))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.min - b.min);
}

// ---------- mensajes ----------
const texto = (t) => ({ tipo: "texto", texto: t });
const botones = (t, bs) => ({ tipo: "botones", texto: t, botones: bs });
const lista = (t, boton, filas) => ({ tipo: "lista", texto: t, boton, filas });
const BOTONES_MENU = [
  { id: "reservar", titulo: "Reservar cita" },
  { id: "mis", titulo: "Mis citas" },
  { id: "mas", titulo: "Más opciones" },
];
const menu = (t) => botones(t, BOTONES_MENU);
const OPCIONES = [
  { id: "precios", titulo: "Precios", descripcion: "Servicios y duración" },
  { id: "horario", titulo: "Horario", descripcion: "Cuándo abrimos" },
  { id: "direccion", titulo: "Dirección", descripcion: "Dónde estamos" },
  { id: "pagos", titulo: "Formas de pago" },
  { id: "humano", titulo: "Hablar con una persona" },
];

// Preguntas frecuentes: las palabras se buscan en el mensaje sin tildes.
const FAQ = {
  precios: { palabras: ["precio", "cuesta", "cuanto", "tarifa", "coste"], responder: (n) => "Nuestros servicios:\n" + n.servicios.map((s) => `• ${s.nombre}: ${euros(s.precio)} (${s.min} min)`).join("\n") },
  horario: { palabras: ["horario", "abris", "abren", "cerrais", "cierran", "a que hora", "que dias"], responder: (n) => "Nuestro horario:\n" + n.horarioTexto },
  direccion: { palabras: ["donde", "direccion", "ubicacion", "como llegar", "estais"], responder: (n) => `Estamos en ${n.direccion}. Teléfono: ${n.telefono}.` },
  pagos: { palabras: ["pago", "pagar", "tarjeta", "bizum", "efectivo"], responder: (n) => n.pagos },
};

export function estadoInicial() {
  return { paso: "inicio", servicio: null, fecha: null, min: null, franja: null, nombre: null, pedido: null, cambiando: null, citaId: null };
}
const limpiar = (e) => Object.assign(e, estadoInicial(), { nombre: e.nombre });

// ---------- lo que se muestra en cada paso ----------
function presentar(e, x) {
  const { neg, ahora, hoy } = x;
  const libres = (f) => huecosDelDia(f, e.servicio, x.citas, ahora, neg, e.cambiando);
  const miCita = () => x.mias.find((c) => c.id === e.citaId);
  const describir = (c) => `${servicioDe(neg, c.servicio)?.nombre || c.servicio} · ${etiquetaDia(c.fecha, hoy)} a las ${fmtHora(c.min)}`;

  switch (e.paso) {
    case "servicio":
      return [lista("¿Qué servicio quieres reservar?", "Ver servicios", neg.servicios.map((s) => ({ id: "s:" + s.id, titulo: s.nombre, descripcion: `${s.min} min · ${euros(s.precio)}` })))];
    case "dia": {
      const dias = [];
      for (let i = 0; i < neg.diasVista && dias.length < 10; i++) {
        const f = sumarDias(hoy, i);
        const n = libres(f).length;
        if (n) dias.push({ id: "d:" + f, titulo: etiquetaDia(f, hoy), descripcion: n === 1 ? "1 hueco libre" : `${n} huecos libres` });
      }
      if (!dias.length) {
        limpiar(e);
        return [menu(`Ahora mismo no queda ningún hueco libre para ese servicio. Llámanos al ${neg.telefono} y lo vemos.`)];
      }
      return [lista("¿Qué día te viene bien?", "Ver días", dias)];
    }
    case "hora": {
      let horas = libres(e.fecha);
      if (!horas.length) {
        Object.assign(e, { paso: "dia", fecha: null });
        return [texto("Vaya, ese día ya no tiene huecos libres."), ...presentar(e, x)];
      }
      const m = horas.filter((h) => h < 840);
      const t = horas.filter((h) => h >= 840);
      if (horas.length > 10 && !e.franja && m.length && t.length) {
        return [botones(`${diaCorto(e.fecha)}: hay bastantes huecos. ¿Prefieres mañana o tarde?`, [{ id: "f:m", titulo: "Por la mañana" }, { id: "f:t", titulo: "Por la tarde" }])];
      }
      if (e.franja === "m" && m.length) horas = m;
      if (e.franja === "t" && t.length) horas = t;
      return [lista(`${diaCorto(e.fecha)}: ¿a qué hora?`, "Ver horas", horas.slice(0, 10).map((h) => ({ id: "h:" + h, titulo: fmtHora(h) })))];
    }
    case "nombre":
      return [texto("¿A nombre de quién pongo la cita?")];
    case "confirmar": {
      const s = servicioDe(neg, e.servicio);
      return [botones(
        `${e.cambiando ? "Así quedaría tu cita" : "Esto es lo que voy a reservar"}:\n\n• Servicio: ${s.nombre}\n• Día: ${etiquetaDia(e.fecha, hoy)}\n• Hora: ${fmtHora(e.min)}\n• A nombre de: ${e.nombre}\n• Precio: ${euros(s.precio)}\n\n¿Lo confirmo?`,
        [{ id: "ok", titulo: "Confirmar" }, { id: "no", titulo: "Cancelar" }],
      )];
    }
    case "miscitas":
      if (!x.mias.length) {
        limpiar(e);
        return [menu("No tienes ninguna cita pendiente.")];
      }
      return [lista("Estas son tus próximas citas. Elige una para cambiarla o anularla.", "Ver mis citas", x.mias.slice(0, 10).map((c) => ({ id: "c:" + c.id, titulo: `${diaCorto(c.fecha)} · ${fmtHora(c.min)}`, descripcion: servicioDe(neg, c.servicio)?.nombre || c.servicio })))];
    case "gestionar":
    case "anular": {
      const c = miCita();
      if (!c) {
        limpiar(e);
        return [menu("Esa cita ya no está en la agenda.")];
      }
      if (e.paso === "anular") return [botones(`¿Seguro que quieres anular esta cita?\n\n${describir(c)}`, [{ id: "si-anular", titulo: "Sí, anular" }, { id: "volver", titulo: "No, mantenerla" }])];
      return [botones(`Tu cita:\n\n${describir(c)}`, [{ id: "cambiar", titulo: "Cambiar día u hora" }, { id: "anular", titulo: "Anular cita" }, { id: "volver", titulo: "Volver" }])];
    }
    default:
      return [menu("¿En qué te puedo ayudar?")];
  }
}

// Con el servicio ya elegido, avanza hasta donde permita lo que el cliente ha dicho (día, hora, mañana/tarde).
function avanzar(e, x, pedido = {}) {
  const { fecha = null, min = null, franja = null } = pedido || {};
  const avisos = [];
  e.pedido = null;
  Object.assign(e, { paso: "dia", fecha: null, min: null, franja: null });
  if (!fecha) {
    if (min !== null || franja) e.pedido = { min, franja };
    return presentar(e, x);
  }
  const libres = huecosDelDia(fecha, e.servicio, x.citas, x.ahora, x.neg, e.cambiando);
  if (!libres.length) {
    if (min !== null || franja) e.pedido = { min, franja };
    return [texto(`${diaCorto(fecha)} no me quedan huecos.`), ...presentar(e, x)];
  }
  Object.assign(e, { paso: "hora", fecha, franja });
  if (min !== null && libres.includes(min)) {
    e.min = min;
    e.paso = e.nombre ? "confirmar" : "nombre";
  } else if (min !== null) {
    avisos.push(texto(`A las ${fmtHora(min)} no tengo hueco. Elige otra hora:`));
    e.franja = min < 840 ? "m" : "t";
  } else if (franja && !libres.some((h) => (franja === "m" ? h < 840 : h >= 840))) {
    avisos.push(texto(`Ese día no me queda nada por la ${franja === "m" ? "mañana" : "tarde"}.`));
    e.franja = null;
  }
  return [...avisos, ...presentar(e, x)];
}

// ---------- intención del texto libre ----------
const RE_HUMANO = /\b(humano|persona|agente|alguien|encargad[oa]|hablar con|operador)\b/;
const RE_RESERVA = /\b(reserv\w*|cita|agendar|turno|pedir hora|apuntarme)\b/;
const RE_QUIERO = /\b(quiero|quisiera|reservar|reservame|pedir|apuntame|apuntarme|necesito|dame)\b/;
const RE_GESTION = /\b(mis citas|mi cita|anular|anula|cancelar|cancela|cambiar|cambia|mover|modificar)\b/;
const RE_SALUDO = /^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|ey)\b/;
const RE_MENU = /^(menu|inicio|empezar|bot|salir)$/;
const RE_SI = /^(si|vale|ok|okey|confirmo|confirmar|confirmado|perfecto|de acuerdo|claro|adelante)( por favor| gracias)?$/;
const RE_NO = /^(no|cancelar|cancela|mejor no|nada)( gracias)?$/;

function buscarServicio(t, neg) {
  return neg.servicios.find((s) => (s.todas ? s.todas.every((p) => t.includes(p)) : s.palabras?.some((p) => t.includes(p))))?.id || null;
}

// ---------- el motor ----------
export function responder(estado, entrada, ctx = {}) {
  const neg = ctx.negocio || negocioPorDefecto;
  const ahora = ctx.ahora || new Date();
  const citas = ctx.citas || [];
  const x = { neg, ahora, citas, hoy: fechaISO(ahora), mias: citasDe(ctx.telefono, citas, ahora) };

  const e = { ...estadoInicial(), ...estado };
  if (ctx.nombre && !e.nombre) e.nombre = ctx.nombre;

  const id = entrada.tipo === "boton" ? entrada.id : "";
  const t = entrada.tipo === "texto" ? normalizar(entrada.texto) : "";
  const fin = (mensajes, extra = {}) => ({ estado: e, mensajes, ...extra });
  const volver = (...previos) => fin([...previos, ...presentar(e, x)]);
  const saludo = () => fin([menu(`¡Hola! Soy el asistente de ${neg.nombre}. Puedo reservarte cita, cambiarla o anularla, y contarte precios y horarios. ¿Qué necesitas?`)]);

  // Mientras habla una persona, el bot calla; el cliente puede volver a llamarlo.
  if (e.paso === "humano") {
    if (!RE_MENU.test(t)) return fin([]);
    limpiar(e);
    return saludo();
  }
  if (RE_MENU.test(t)) { limpiar(e); return saludo(); }

  const pasarAPersona = () => {
    limpiar(e);
    e.paso = "humano";
    return fin([texto(`De acuerdo, aviso a una persona del equipo de ${neg.nombre}. Te escribirá en cuanto pueda. Mientras tanto, yo me quedo en silencio. Si quieres volver conmigo, escribe "menú".`)]);
  };
  const reservar = () => { limpiar(e); e.paso = "servicio"; return volver(); };
  const misCitas = () => { limpiar(e); e.paso = "miscitas"; return volver(); };
  const confirmar = () => {
    if (!huecosDelDia(e.fecha, e.servicio, citas, ahora, neg, e.cambiando).includes(e.min)) {
      Object.assign(e, { paso: "hora", min: null, franja: null });
      return volver(texto("Vaya, ese hueco acaba de ocuparse. Elige otro:"));
    }
    const s = servicioDe(neg, e.servicio);
    const nuevoId = ctx.nuevoId || (() => "c" + ahora.getTime().toString(36) + Math.random().toString(36).slice(2, 6));
    const nuevaCita = { id: nuevoId(), fecha: e.fecha, min: e.min, servicio: e.servicio, nombre: e.nombre, telefono: ctx.telefono || null };
    const cancelada = e.cambiando;
    limpiar(e);
    return fin(
      [menu(`✅ ¡${cancelada ? "Cita cambiada" : "Reserva confirmada"}!\n\n${s.nombre} · ${etiquetaDia(nuevaCita.fecha, x.hoy)} a las ${fmtHora(nuevaCita.min)}\n${neg.nombre}, ${neg.direccion}\n\nPara cambiarla o anularla, toca "Mis citas".`)],
      { nuevaCita, ...(cancelada ? { cancelada } : {}) },
    );
  };
  const descartar = () => {
    const estabaCambiando = e.cambiando;
    limpiar(e);
    return fin([menu(estabaCambiando ? "Vale, tu cita sigue como estaba." : "Vale, no he reservado nada. ¿Quieres hacer otra cosa?")]);
  };
  const anularCita = () => {
    const c = x.mias.find((m) => m.id === e.citaId);
    limpiar(e);
    if (!c) return fin([menu("Esa cita ya no está en la agenda.")]);
    return fin([menu(`Cita anulada: ${etiquetaDia(c.fecha, x.hoy)} a las ${fmtHora(c.min)}. ¡Gracias por avisar!`)], { cancelada: c.id });
  };
  const informar = (clave) => {
    const respuesta = texto(FAQ[clave].responder(neg));
    // En mitad de una reserva se contesta y se sigue por donde iba.
    if (e.paso !== "inicio") return fin([respuesta, ...presentar(e, x)]);
    return fin([menu(respuesta.texto)]);
  };

  // 1) Botones
  if (id) {
    if (id === "humano") return pasarAPersona();
    if (id === "reservar") return reservar();
    if (id === "mis") return misCitas();
    if (id === "mas") { limpiar(e); return fin([lista("¿Qué quieres saber?", "Ver opciones", OPCIONES)]); }
    if (FAQ[id]) return informar(id);
    if (id.startsWith("s:") && e.paso === "servicio" && servicioDe(neg, id.slice(2))) {
      e.servicio = id.slice(2);
      return fin(avanzar(e, x, e.pedido));
    }
    if (id.startsWith("d:") && e.paso === "dia") return fin(avanzar(e, x, { ...e.pedido, fecha: id.slice(2) }));
    if (id.startsWith("f:") && e.paso === "hora") { e.franja = id.slice(2); return volver(); }
    if (id.startsWith("h:") && e.paso === "hora") {
      const min = Number(id.slice(2));
      if (!huecosDelDia(e.fecha, e.servicio, citas, ahora, neg, e.cambiando).includes(min)) return volver(texto("Ese hueco acaba de ocuparse. Elige otro:"));
      e.min = min;
      e.paso = e.nombre ? "confirmar" : "nombre";
      return volver();
    }
    if (id === "ok" && e.paso === "confirmar") return confirmar();
    if (id === "no" && e.paso === "confirmar") return descartar();
    if (id.startsWith("c:") && e.paso === "miscitas" && x.mias.some((c) => c.id === id.slice(2))) {
      Object.assign(e, { paso: "gestionar", citaId: id.slice(2) });
      return volver();
    }
    if (id === "cambiar" && e.paso === "gestionar") {
      const c = x.mias.find((m) => m.id === e.citaId);
      if (!c) return volver();
      Object.assign(e, { paso: "dia", servicio: c.servicio, cambiando: c.id });
      return volver();
    }
    if (id === "anular" && e.paso === "gestionar") { e.paso = "anular"; return volver(); }
    if (id === "si-anular" && e.paso === "anular") return anularCita();
    if (id === "volver" && (e.paso === "gestionar" || e.paso === "anular")) return misCitas();
    return volver(); // botón antiguo o fuera de turno: se vuelve a mostrar el paso actual
  }

  // 2) Texto libre
  if (e.paso === "nombre") {
    if (RE_NO.test(t)) return descartar();
    const nombre = String(entrada.texto || "").trim().slice(0, 40);
    if (nombre.length < 2) return volver(texto("Necesito un nombre para la cita."));
    Object.assign(e, { nombre, paso: "confirmar" });
    return volver();
  }
  if (RE_HUMANO.test(t)) return pasarAPersona();

  const dicho = interpretar(entrada.texto, x.hoy, { apertura: apertura(neg), soloNumero: e.paso === "hora" });
  const hayMomento = dicho.fecha !== null || dicho.min !== null || dicho.franja !== null;
  const faq = Object.keys(FAQ).find((k) => FAQ[k].palabras.some((p) => t.includes(p)));

  if (e.paso === "confirmar") {
    if (hayMomento) return fin(avanzar(e, x, { ...dicho, fecha: dicho.fecha || e.fecha }));
    if (RE_SI.test(t)) return confirmar();
    if (RE_NO.test(t)) return descartar();
  }
  if (e.paso === "anular") {
    if (RE_SI.test(t)) return anularCita();
    if (RE_NO.test(t)) return misCitas();
  }

  // "quiero cambiar el aceite" o "cambia al viernes" no hablan de una cita ya reservada.
  const hablaDeOtraCosa = !/\bcitas?\b/.test(t) && (buscarServicio(t, neg) !== null || (["dia", "hora"].includes(e.paso) && hayMomento));
  if (RE_GESTION.test(t) && !hablaDeOtraCosa) {
    // "cancelar" en mitad de una reserva nueva significa dejarlo.
    if (["servicio", "dia", "hora"].includes(e.paso) && RE_NO.test(t)) return descartar();
    if (x.mias.length === 1) {
      limpiar(e);
      Object.assign(e, { paso: "gestionar", citaId: x.mias[0].id });
      return volver();
    }
    return misCitas();
  }

  if (e.paso === "hora" || e.paso === "dia") {
    if (hayMomento) {
      const antes = e.paso === "hora" ? { fecha: e.fecha, franja: e.franja } : e.pedido || {};
      return fin(avanzar(e, x, { fecha: dicho.fecha || antes.fecha, min: dicho.min ?? antes.min ?? null, franja: dicho.franja || (dicho.min === null ? antes.franja : null) }));
    }
  }
  if (e.paso === "servicio") {
    const sid = buscarServicio(t, neg);
    if (sid) {
      e.servicio = sid;
      return fin(avanzar(e, x, hayMomento ? { ...e.pedido, ...dicho } : e.pedido));
    }
  }

  if (faq && !RE_QUIERO.test(t)) return informar(faq);

  const sid = buscarServicio(t, neg);
  if (RE_RESERVA.test(t) || (sid && (RE_QUIERO.test(t) || hayMomento)) || (dicho.fecha && dicho.min !== null)) {
    limpiar(e);
    if (sid) {
      e.servicio = sid;
      return fin(avanzar(e, x, dicho));
    }
    Object.assign(e, { paso: "servicio", pedido: hayMomento ? dicho : null });
    return volver();
  }
  if (RE_SALUDO.test(t) || (e.paso === "inicio" && !t)) { limpiar(e); return saludo(); }
  if (e.paso === "inicio") return fin([menu('No te he entendido bien. Elige una opción o escribe, por ejemplo, "quiero cita mañana por la tarde".')]);
  return volver(texto("No te he entendido. Elige una opción:"));
}
