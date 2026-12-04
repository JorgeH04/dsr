const express = require('express');

function crearReceptor({ clave, puertoPanel }) {
  const app = express();
  const ruta = `/lote/${clave}`;
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    });
    next();
  });

  app.get(ruta, (req, res) => {
    res.type('html').send(`<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Importar prospectos en Megadev</title>
<main><h1>Importar prospectos en Megadev</h1>
<form method="post" action="${ruta}">
<p><label>Resultados del rastrillaje (JSON)<br><textarea name="lote" rows="12" cols="60" required></textarea></label></p>
<button type="submit">Importar resultados</button></form></main></html>`);
  });

  app.post(ruta, express.urlencoded({ extended: false, limit: '1mb', parameterLimit: 1 }), async (req, res) => {
    let lote;
    try {
      lote = JSON.parse(req.body.lote);
    } catch {
      return res.status(400).json({ error: 'El lote debe ser un JSON válido.' });
    }
    try {
      const respuesta = await fetch(`http://127.0.0.1:${puertoPanel}/api/prospectos/importar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lote),
        signal: AbortSignal.timeout(10000),
        redirect: 'error',
      });
      const datos = await respuesta.json();
      if (!respuesta.ok) {
        const error = respuesta.status === 409 ? 'Esperá a que termine la corrida de prospección.'
          : respuesta.status === 413 ? 'El lote supera el límite de tamaño.'
            : 'El panel no pudo importar el lote. Revisá el formato y el estado del panel local.';
        return res.status(respuesta.status).json({ error });
      }
      return res.json(datos);
    } catch {
      return res.status(503).json({ error: 'El panel local no está disponible. Revisá que siga encendido.' });
    }
  });
  app.use((error, req, res, next) => {
    res.status(error.status || 400).json({ error: 'No se pudo leer el formulario. Revisá el tamaño y el formato.' });
  });
  return app;
}

module.exports = crearReceptor;
