// Almacenamiento de citas, estados de conversación y mensajes ya procesados.
// En memoria por defecto. Si defines DATA_FILE, las citas y estados se guardan en un JSON.
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function crearStore(archivo = process.env.DATA_FILE || null) {
  let datos = { citas: [], estados: {} };
  const vistos = new Set(); // ids de mensajes (Meta reintenta los envíos)

  if (archivo && existsSync(archivo)) {
    try { datos = { citas: [], estados: {}, ...JSON.parse(readFileSync(archivo, "utf8")) }; } catch { /* archivo corrupto: se empieza de cero */ }
  }
  function guardar() {
    if (!archivo) return;
    mkdirSync(dirname(archivo), { recursive: true });
    writeFileSync(archivo + ".tmp", JSON.stringify(datos, null, 2));
    renameSync(archivo + ".tmp", archivo);
  }

  return {
    citas: () => datos.citas,
    anadirCita(c) { datos.citas.push(c); guardar(); },
    anularCita(id) { datos.citas = datos.citas.filter((c) => c.id !== id); guardar(); },
    estado: (tel) => datos.estados[tel] || null,
    guardarEstado(tel, e) { datos.estados[tel] = e; guardar(); },
    yaVisto(id) {
      if (vistos.has(id)) return true;
      vistos.add(id);
      if (vistos.size > 5000) vistos.delete(vistos.values().next().value);
      return false;
    },
  };
}
