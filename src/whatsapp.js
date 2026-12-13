// Envío de mensajes con la WhatsApp Cloud API (Graph API de Meta).
const VERSION = process.env.GRAPH_VERSION || "v21.0";

const recortar = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + "…" : String(s));

// Convierte un mensaje del motor en el cuerpo JSON que espera la API.
export function aPayload(para, m) {
  const base = { messaging_product: "whatsapp", to: para };
  if (m.tipo === "texto") return { ...base, type: "text", text: { body: m.texto } };
  if (m.tipo === "botones") {
    return { ...base, type: "interactive", interactive: {
      type: "button",
      body: { text: m.texto },
      action: { buttons: m.botones.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: recortar(b.titulo, 20) } })) },
    } };
  }
  if (m.tipo === "lista") {
    return { ...base, type: "interactive", interactive: {
      type: "list",
      body: { text: m.texto },
      action: { button: recortar(m.boton, 20), sections: [{ title: "Opciones", rows: m.filas.slice(0, 10).map((f) => ({
        id: f.id, title: recortar(f.titulo, 24), ...(f.descripcion ? { description: recortar(f.descripcion, 72) } : {}),
      })) }] },
    } };
  }
  throw new Error("Tipo de mensaje desconocido: " + m.tipo);
}

export async function enviar(para, mensaje, { token = process.env.WHATSAPP_TOKEN, phoneId = process.env.PHONE_NUMBER_ID, fetchFn = fetch } = {}) {
  if (!token || !phoneId) throw new Error("Faltan WHATSAPP_TOKEN o PHONE_NUMBER_ID");
  const res = await fetchFn(`https://graph.facebook.com/${VERSION}/${phoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(aPayload(para, mensaje)),
  });
  if (!res.ok) throw new Error(`WhatsApp API ${res.status}: ${await res.text()}`);
}
