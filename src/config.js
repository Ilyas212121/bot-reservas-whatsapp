// Datos del negocio. Para adaptar el bot a otro negocio solo hay que tocar este archivo.
// Horas en minutos desde las 00:00 (600 = 10:00). Días de la semana: 0 = domingo ... 6 = sábado.

const MANANA = [600, 840]; // 10:00-14:00
const TARDE = [960, 1200]; // 16:00-20:00

export const negocio = {
  nombre: "Barbería Nórdica",
  direccion: "Calle Mayor 12, Murcia",
  telefono: "968 00 00 00",
  horarioTexto: "Lunes a viernes de 10:00 a 14:00 y de 16:00 a 20:00. Sábados de 10:00 a 14:00. Domingos cerrado.",
  pagos: "Aceptamos efectivo, tarjeta y Bizum.",
  horario: { 0: [], 1: [MANANA, TARDE], 2: [MANANA, TARDE], 3: [MANANA, TARDE], 4: [MANANA, TARDE], 5: [MANANA, TARDE], 6: [MANANA] },
  paso: 30, // cada cuántos minutos empieza un hueco
  puestos: 2, // personas que pueden atender a la vez
  diasVista: 14, // cuántos días hacia delante se ofrecen
  antelacionMin: 60, // no se puede reservar con menos de 1 h de antelación
  servicios: [
    { id: "corte", nombre: "Corte de pelo", min: 30, precio: 15 },
    { id: "barba", nombre: "Arreglo de barba", min: 30, precio: 10 },
    { id: "completo", nombre: "Corte + barba", min: 60, precio: 22 },
    { id: "afeitado", nombre: "Afeitado clásico", min: 30, precio: 14 },
  ],
  // Preguntas frecuentes. "palabras" se busca en el mensaje sin tildes ni mayúsculas.
  faq: [
    { id: "precios", palabras: ["precio", "cuesta", "cuanto", "tarifa", "coste"], respuesta: null /* se genera con los servicios */ },
    { id: "horario", palabras: ["horario", "abris", "abren", "cerrais", "cierran", "a que hora", "que dias"], respuesta: (n) => "Nuestro horario:\n" + n.horarioTexto },
    { id: "direccion", palabras: ["donde", "direccion", "ubicacion", "como llegar", "estais"], respuesta: (n) => `Estamos en ${n.direccion}. Teléfono: ${n.telefono}.` },
    { id: "pagos", palabras: ["pago", "pagar", "tarjeta", "bizum", "efectivo"], respuesta: (n) => n.pagos },
  ],
};
