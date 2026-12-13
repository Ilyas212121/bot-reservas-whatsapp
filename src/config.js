// Datos de cada negocio. Para adaptar el bot a otro solo hay que tocar este archivo.
// Horas en minutos desde las 00:00 (600 = 10:00). Días de la semana: 0 = domingo ... 6 = sábado.
// "palabras" y "todas" sirven para reconocer el servicio en un mensaje (sin tildes ni mayúsculas):
// basta una de "palabras", o tienen que aparecer "todas".

const semana = (laborable, sabado = []) => ({ 0: [], 1: laborable, 2: laborable, 3: laborable, 4: laborable, 5: laborable, 6: sabado });

const barberia = {
  id: "barberia",
  nombre: "Barbería Nórdica",
  direccion: "Calle Mayor 12, Murcia",
  telefono: "968 00 00 00",
  horarioTexto: "Lunes a viernes de 10:00 a 14:00 y de 16:00 a 20:00. Sábados de 10:00 a 14:00. Domingos cerrado.",
  pagos: "Aceptamos efectivo, tarjeta y Bizum.",
  horario: semana([[600, 840], [960, 1200]], [[600, 840]]),
  paso: 30, // cada cuántos minutos empieza un hueco
  puestos: 2, // citas que se pueden atender a la vez
  diasVista: 14, // cuántos días hacia delante se ofrecen
  antelacionMin: 60, // no se puede reservar con menos de 1 h de antelación
  servicios: [
    { id: "completo", nombre: "Corte + barba", min: 60, precio: 22, todas: ["corte", "barba"] },
    { id: "afeitado", nombre: "Afeitado clásico", min: 30, precio: 14, palabras: ["afeitad"] },
    { id: "barba", nombre: "Arreglo de barba", min: 30, precio: 10, palabras: ["barba"] },
    { id: "corte", nombre: "Corte de pelo", min: 30, precio: 15, palabras: ["corte", "pelo", "cortar"] },
  ],
};

const clinica = {
  ...barberia,
  id: "clinica",
  nombre: "Clínica Dental Sonrisa",
  direccion: "Avenida de la Libertad 5, Murcia",
  telefono: "968 11 11 11",
  horarioTexto: "Lunes a viernes de 9:00 a 13:30 y de 16:00 a 19:30. Fines de semana cerrado.",
  pagos: "Aceptamos tarjeta, efectivo y financiación sin intereses.",
  horario: semana([[540, 810], [960, 1170]]),
  puestos: 1,
  antelacionMin: 120,
  servicios: [
    { id: "revision", nombre: "Revisión", min: 30, precio: 20, palabras: ["revision", "consulta", "dolor", "duele"] },
    { id: "limpieza", nombre: "Limpieza dental", min: 30, precio: 45, palabras: ["limpieza", "limpiar"] },
    { id: "empaste", nombre: "Empaste", min: 60, precio: 60, palabras: ["empaste", "caries"] },
    { id: "blanqueamiento", nombre: "Blanqueamiento", min: 60, precio: 150, palabras: ["blanque"] },
  ],
};

const taller = {
  ...barberia,
  id: "taller",
  nombre: "Taller Ruedas Sur",
  direccion: "Polígono Oeste, nave 8, Murcia",
  telefono: "968 22 22 22",
  horarioTexto: "Lunes a viernes de 8:00 a 13:00 y de 15:00 a 19:00. Sábados de 9:00 a 13:00.",
  pagos: "Aceptamos efectivo, tarjeta, Bizum y transferencia.",
  horario: semana([[480, 780], [900, 1140]], [[540, 780]]),
  puestos: 3,
  servicios: [
    { id: "aceite", nombre: "Cambio de aceite", min: 30, precio: 55, palabras: ["aceite", "filtro"] },
    { id: "neumaticos", nombre: "Cambio de neumáticos", min: 60, precio: 40, palabras: ["neumatico", "rueda"] },
    { id: "revision", nombre: "Revisión completa", min: 60, precio: 49, palabras: ["revision", "ruido", "averia"] },
    { id: "itv", nombre: "Revisión pre-ITV", min: 30, precio: 25, palabras: ["itv"] },
  ],
};

export const negocios = [barberia, clinica, taller];

// Negocio que usa el servidor. Se elige con la variable de entorno BUSINESS (barberia, clinica o taller).
const elegido = typeof process !== "undefined" ? process.env.BUSINESS : null;
export const negocio = negocios.find((n) => n.id === elegido) || barberia;
