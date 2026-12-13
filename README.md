# Bot de reservas por WhatsApp

[![Tests](https://github.com/Ilyas212121/bot-reservas-whatsapp/actions/workflows/test.yml/badge.svg)](https://github.com/Ilyas212121/bot-reservas-whatsapp/actions/workflows/test.yml)
![Node](https://img.shields.io/badge/node-%E2%89%A5%2020.6-339933)
![Dependencias](https://img.shields.io/badge/dependencias-0-brightgreen)
![Licencia](https://img.shields.io/badge/licencia-MIT-blue)

Asistente que permite a los clientes de un negocio **reservar cita hablando por WhatsApp**, sin descargar ninguna app ni registrarse. Pensado para peluquerías, clínicas, talleres, centros de estética y cualquier negocio que viva de las citas.

### 👉 [Probar la demo en el navegador](https://ilyas212121.github.io/bot-reservas-whatsapp/)

> La demo usa un negocio **ficticio** (Barbería Nórdica). El simulador ejecuta exactamente la misma lógica de conversación que el bot conectado a WhatsApp.

> **In English:** an appointment booking bot for WhatsApp (Meta Cloud API). Customers book, reschedule or cancel by chatting ("tomorrow afternoon", "Thursday at 5"), and a browser demo shows the business panel. Plain Node.js and vanilla JavaScript, no dependencies, with tests.

![Demo: a la izquierda el chat del cliente, a la derecha la agenda del negocio](docs/capturas/demo.png)

## Qué hace

**Para el cliente**
- **Reserva guiada con botones y listas:** servicio → día → hora → confirmación.
- **Entiende frases normales** como «quiero un corte mañana por la tarde» o «el jueves a las 5», y salta al paso que toca. Son reglas en español, sin IA.
- **Mis citas:** cambiar de día u hora, o anular, desde el propio chat.
- **Preguntas frecuentes** (precios, horario, dirección, pagos), también en mitad de una reserva.
- **Hablar con una persona:** el bot calla hasta que el cliente escribe «menú».

**Para el negocio** (en la demo del navegador)
- Agenda por días con la ocupación de cada hueco y anulación de citas.
- Bandeja de clientes que esperan a una persona, para responder y devolver la conversación al bot.
- Resumen con citas, ingresos previstos, ocupación y servicios más pedidos.

**Por dentro**
- Huecos calculados según el horario, la duración de cada servicio y el número de puestos. El hueco se vuelve a comprobar al confirmar.
- Tres negocios de ejemplo (barbería, clínica dental y taller): cambiar de negocio es cambiar datos, no código.
- Verificación del webhook, firma de Meta (`X-Hub-Signature-256`), descarte de mensajes duplicados y mensajes dentro de los límites de botones y listas de WhatsApp.
- Sin dependencias: Node.js y JavaScript del navegador.

## Diseño

El bot es **estructurado, no un chat libre con IA**: cada paso ofrece opciones concretas. Es el tipo de bot de reservas y soporte que admite la política de WhatsApp Business, y es predecible, barato y fácil de auditar.

```
Cliente (WhatsApp) ──► Webhook (src/server.js) ──► Lógica (src/flow.js) ──► Respuesta (src/whatsapp.js)
                                                         │
                                          función pura: estado + mensaje → nuevo estado + respuestas
```

`src/flow.js` no depende de Node ni de WhatsApp. Por eso la misma lógica se usa en el servidor, en la consola (`npm run chat`) y en el simulador web, y se puede probar con tests unitarios.

## Probarlo en local sin coste

Necesitas [Node.js](https://nodejs.org) 20.6 o superior. No hay que instalar nada más.

```bash
git clone https://github.com/Ilyas212121/bot-reservas-whatsapp.git
cd bot-reservas-whatsapp

npm run chat   # conversa con el bot en la terminal
npm run demo   # demo web en http://localhost:4180
npm test       # ejecuta los tests
```

## Conectarlo a WhatsApp (gratis para probar)

Meta ofrece un **número de prueba** al crear una app en [Meta for Developers](https://developers.facebook.com/): permite enviar mensajes gratis a un máximo de 5 números verificados, sin método de pago. Es suficiente para desarrollar y hacer demos. Para atender a clientes reales hace falta un número propio y la verificación del negocio, y Meta cobra por mensajes (consulta su [tarifa de precios](https://developers.facebook.com/docs/whatsapp/pricing)).

1. Crea una app de tipo *Business* en Meta for Developers y añade el producto **WhatsApp**.
2. En *API Setup* copia el token temporal y el *Phone number ID*, y añade tu móvil como destinatario.
3. Copia `.env.example` a `.env` y rellena los valores.
4. Arranca el servidor: `npm start`. Con Docker: `docker build -t bot-reservas .` y `docker run --env-file .env -p 3000:3000 bot-reservas`. En producción `APP_SECRET` es obligatorio: sin él se rechazan los mensajes.
5. Expón el puerto con un túnel gratuito (por ejemplo Cloudflare Tunnel o ngrok), porque Meta necesita una URL HTTPS pública.
6. En *Configuration* de la app, define el webhook `https://TU-URL/webhook` con tu `VERIFY_TOKEN` y suscríbete al campo `messages`.
7. Escribe "hola" al número de prueba.

Notas: el token temporal caduca a las 24 horas (se puede generar uno permanente con un usuario del sistema) y las plantillas creadas con el número de prueba no se trasladan a un número real.

## Adaptarlo a otro negocio

Todo lo específico está en [`src/config.js`](src/config.js): nombre, dirección, horario, servicios (con las palabras que los identifican) y número de puestos. El servidor usa el negocio indicado en la variable `BUSINESS`.

## Guardar las citas

Por defecto están en memoria. Con `DATA_FILE=./data/citas.json` se guardan en un archivo (con Docker, monta esa carpeta como volumen y da permisos de escritura al usuario `node`).

## Estructura

```
src/flow.js        Lógica de la conversación (función pura)
src/fechas.js      Entiende días y horas en español
src/config.js      Datos de los negocios
src/server.js      Webhook: verificación, firma, mensajes entrantes
src/whatsapp.js    Envío de mensajes con la Cloud API
src/store.js       Citas y conversaciones
src/consola.js     Chat de prueba en la terminal
web/               Demo: chat y panel del negocio
index.html         Página de la demo
test/              Tests (node:test)
```

## Siguientes pasos

- [ ] Base de datos en lugar de un archivo.
- [ ] Recordatorios 24 h antes con plantillas aprobadas de WhatsApp.
- [ ] Llevar el panel del negocio al servidor, con inicio de sesión (ahora solo está en la demo).
- [ ] Avisar al equipo cuando un cliente pide una persona.
- [ ] Festivos y vacaciones.

## Autor

**Ilyas Benbraitit Karim**, estudiante de Desarrollo de Aplicaciones Web (2º DAW). Busco empresa para hacer las prácticas.

- GitHub: [@Ilyas212121](https://github.com/Ilyas212121)

Proyecto desarrollado con ayuda de herramientas de inteligencia artificial.

## Licencia

[MIT](LICENSE)
