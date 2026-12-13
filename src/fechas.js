// Entiende fechas y horas escritas en español ("mañana por la tarde", "el jueves a las 5").
// Son reglas, no IA: el resultado es predecible y se puede probar con tests.

const pad = (n) => String(n).padStart(2, "0");
const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const NUMEROS = ["una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce"];

export const fechaISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const utc = (f) => { const [y, m, d] = f.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const isoUTC = (t) => `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
export const diaSemana = (f) => utc(f).getUTCDay();
export function sumarDias(f, n) {
  const t = utc(f);
  t.setUTCDate(t.getUTCDate() + n);
  return isoUTC(t);
}

// Fecha del día "dia" del mes "mes" (0-11) si existe; si no, null (31 de febrero).
function fechaValida(anio, mes, dia) {
  const t = new Date(Date.UTC(anio, mes, dia));
  return t.getUTCDate() === dia ? isoUTC(t) : null;
}

function proximoDiaDelMes(hoy, dia, mes) {
  const t = utc(hoy);
  const anio = t.getUTCFullYear();
  if (mes !== null) {
    const f = fechaValida(anio, mes, dia);
    return f && f >= hoy ? f : fechaValida(anio + 1, mes, dia);
  }
  for (let i = 0; i < 3; i++) {
    const f = fechaValida(anio, t.getUTCMonth() + i, dia);
    if (f && f >= hoy) return f;
  }
  return null;
}

const limpiar = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9:/. ]/g, " ").replace(/\s+/g, " ").trim();

// apertura: primer minuto en que abre el negocio; "a las 5" con apertura a las 10:00 son las 17:00.
// soloNumero: en el paso de elegir hora, un "17" suelto también es una hora.
export function interpretar(texto, hoy, { apertura = 540, soloNumero = false } = {}) {
  let t = limpiar(texto).replace(/\bbuen[oa]s? (dias?|tardes|noches)\b/g, " ");
  let fecha = null, min = null, franja = null;

  // Franja primero: "por la mañana" no significa el día de mañana.
  if (/\besta (manana|tarde)\b/.test(t)) fecha = hoy;
  if (/\b(por|de|en) la manana\b|\besta manana\b/.test(t)) franja = "m";
  else if (/\b(tarde|noche)\b/.test(t)) franja = "t";
  t = t.replace(/\b(por|de|en) la (manana|tarde|noche)\b|\besta (manana|tarde)\b/g, " ");

  // Hora
  const palabra = t.match(new RegExp(`\\ba las? (${NUMEROS.join("|")})\\b( y media| y cuarto)?`));
  const cifra =
    t.match(/\ba las? (\d{1,2})(?:[:.h](\d{2}))?( y media| y cuarto)?/) ||
    t.match(/\b(\d{1,2}):(\d{2})\b/) ||
    t.match(/\b(\d{1,2}) ?h(\d{2})?\b/) ||
    (soloNumero ? t.match(/^(?:las )?(\d{1,2})(?:\.(\d{2}))?( y media| y cuarto)?$/) : null);
  if (cifra || palabra) {
    const h = cifra ? Number(cifra[1]) : NUMEROS.indexOf(palabra[1]) + 1;
    const extra = cifra ? cifra[3] : palabra[2];
    const m = cifra && cifra[2] ? Number(cifra[2]) : extra === " y media" ? 30 : extra === " y cuarto" ? 15 : 0;
    if (h < 24 && m < 60) {
      min = h * 60 + m;
      if (h < 12 && (franja === "t" || min < apertura)) min += 12 * 60;
    }
    t = t.replace((cifra || palabra)[0], " ");
  }

  // Día
  const conMes = t.match(new RegExp(`\\b(\\d{1,2}) de (${MESES.join("|")})\\b`));
  const conBarra = t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  const suelto = t.match(/\b(?:el|dia) (\d{1,2})\b/);
  const semana = t.match(new RegExp(`\\b(${DIAS.join("|")})\\b`));
  if (/\bpasado manana\b/.test(t)) fecha = sumarDias(hoy, 2);
  else if (/\bmanana\b/.test(t)) fecha = sumarDias(hoy, 1);
  else if (/\bhoy\b/.test(t)) fecha = hoy;
  else if (conMes) fecha = proximoDiaDelMes(hoy, Number(conMes[1]), MESES.indexOf(conMes[2]));
  else if (conBarra) fecha = proximoDiaDelMes(hoy, Number(conBarra[1]), Number(conBarra[2]) - 1);
  else if (suelto) fecha = proximoDiaDelMes(hoy, Number(suelto[1]), null);
  else if (semana) {
    let dif = (DIAS.indexOf(semana[1]) - diaSemana(hoy) + 7) % 7;
    if (dif === 0 && /\b(que viene|proximo)\b/.test(t)) dif = 7;
    fecha = sumarDias(hoy, dif);
  }

  return { fecha, min, franja };
}
