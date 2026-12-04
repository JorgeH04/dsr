/**
 * dashboard/server.js
 * -----------------------------------------------------------------------
 * Mismo patrón que src/dashboard/server.js de arcaheroku: cada agente
 * definido en automations.js aparece como tarjeta clickeable, "Correr"
 * lo lanza como proceso hijo y el log se transmite en vivo por
 * WebSocket. La única diferencia real es que acá cada automatización
 * puede tener "args" (argumentos de línea de comandos) además del
 * script — algunos agentes los necesitan (ej. qué misión correr).
 *
 * Las aprobaciones por consola de los agentes ("¿Aprobar esta acción?
 * s/n") funcionan SIN cambios: llegan por stdin del proceso hijo, y el
 * formulario "corrida-stdin-form" que ya tenías en el panel le escribe
 * texto a ese mismo stdin — es exactamente el mismo mecanismo que
 * usabas para los "apretá ENTER para continuar" de tus scripts viejos.
 *
 * Uso: npm run dashboard   (o dashboard:dev con nodemon)
 * -----------------------------------------------------------------------
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');
const { spawn } = require('child_process');

const express = require('express');
const multer = require('multer');
const XLSX = require('xlsx');
const { WebSocketServer } = require('ws');

const automations = require('./automations');
const crearHistorial = require('./historial');
const { tipoMensaje } = require('../helpers/mensajesProspeccion');

const PORT = process.env.DASHBOARD_PORT || 3010;
// Raíz del proyecto = un nivel arriba de este archivo (dashboard/server.js)
const PROJECT_ROOT = path.join(__dirname, '..');
const TMP_UPLOADS_DIR = path.join(PROJECT_ROOT, 'tmp-uploads');

function log(mensaje) {
  console.log(`[${new Date().toISOString()}] [PANEL] ${mensaje}`);
}

function buscarAutomatizacion(id) {
  return automations.find((a) => a.id === id);
}

function resolverRuta(rutaConfigurada) {
  return path.isAbsolute(rutaConfigurada)
    ? rutaConfigurada
    : path.join(PROJECT_ROOT, rutaConfigurada);
}

function iniciarServidor() {
  const app = express();
  const historial = crearHistorial();
  app.get('/empleos', (req, res) => res.sendFile(path.join(__dirname, 'public', 'empleos.html')));
  app.get('/inversiones', (req, res) => res.sendFile(path.join(__dirname, 'public', 'inversiones.html')));
  app.use('/api/inversiones/informes', require('./inversiones'));
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/historial', async (req, res) => {
    if (!historial.configurado) {
      return res.status(503).json({ error: 'Configurá MONGODB_URI para habilitar el historial.' });
    }
    try {
      const ejecuciones = await historial.listar();
      res.json(ejecuciones.map((ejecucion) => ({
        ...ejecucion,
        estado: ejecucion.estado === 'En curso' && !corridasActivas.has(ejecucion._id)
          ? 'Sin cierre registrado'
          : ejecucion.estado,
      })));
    } catch {
      res.status(503).json({ error: 'No se pudo consultar el historial en MongoDB.' });
    }
  });

  app.get('/api/automations', (req, res) => {
    res.json(
      automations.map(({ id, name, description, dataFile, dataFileInfo, outputFile, outputFileInfo, category }) => ({
        id,
        name,
        description,
        dataFile: dataFile || null,
        dataFileInfo: dataFileInfo || null,
        hasOutput: Boolean(outputFile),
        outputFileInfo: outputFileInfo || null,
        category: category || 'Otras',
      }))
    );
  });

  app.get('/api/automations/:id/data', (req, res) => {
    const automation = buscarAutomatizacion(req.params.id);
    if (!automation) {
      return res.status(404).json({ error: `Automatizacion desconocida: "${req.params.id}"` });
    }
    if (!automation.dataFile) {
      return res.status(400).json({ error: 'Este agente no usa un archivo excel.' });
    }

    const filePath = resolverRuta(automation.dataFile);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({
        error: `Todavía no hay ningún excel cargado en "${automation.dataFile}". Subí uno primero.`,
        filePath: automation.dataFile,
      });
    }

    try {
      const workbook = XLSX.readFile(filePath);
      const sheets = {};
      workbook.SheetNames.forEach((nombreHoja) => {
        const filas = XLSX.utils.sheet_to_json(workbook.Sheets[nombreHoja], { defval: '' });
        sheets[nombreHoja] = automation.id === 'importar-prospectos' && nombreHoja === 'Prospectos'
          ? filas.map((fila) => ({ ...fila, TipoMensaje: tipoMensaje(fila) }))
          : filas;
      });
      res.json({ filePath: automation.dataFile, sheets });
    } catch (err) {
      res.status(500).json({ error: `No se pudo leer el excel: ${err.message}` });
    }
  });

  if (!fs.existsSync(TMP_UPLOADS_DIR)) {
    fs.mkdirSync(TMP_UPLOADS_DIR, { recursive: true });
  }
  const upload = multer({ dest: TMP_UPLOADS_DIR });

  app.get('/api/prospectos/plantilla', (req, res) => {
    res.download(resolverRuta('data/plantilla-prospectos.xlsx'));
  });

  app.post('/api/prospectos/importar', express.json({ limit: '512kb' }), (req, res) => {
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
    if (!local) return res.status(403).json({ error: 'La importación directa está disponible en el panel local.' });
    if (!req.is('application/json')) return res.status(415).json({ error: 'Enviá los prospectos como JSON.' });
    if (prospeccionActiva()) return res.status(409).json({ error: 'Esperá a que termine la corrida de prospección.' });
    try {
      const { importarResultados } = require('../helpers/importarProspectos');
      return res.json(importarResultados(req.body?.prospectos));
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
  }, (error, req, res, next) => {
    res.status(error.status || 400).json({
      error: error.status === 413 ? 'El lote supera el límite de 512 KB.' : 'El JSON del lote no es válido.',
    });
  });

  const uploadProspectos = multer({ dest: TMP_UPLOADS_DIR, limits: { fileSize: 5 * 1024 * 1024 } }).single('file');
  app.post('/api/automations/importar-prospectos/upload', (req, res) => {
    uploadProspectos(req, res, (error) => {
      if (error) return res.status(400).json({ error: 'No se pudo recibir el Excel. El límite es 5 MB.' });
      if (!req.file) return res.status(400).json({ error: 'Seleccioná un archivo .xlsx.' });
      try {
        if (prospeccionActiva()) return res.status(409).json({ error: 'Esperá a que termine la corrida de prospección.' });
        if (path.extname(req.file.originalname).toLowerCase() !== '.xlsx') {
          return res.status(400).json({ error: 'Seleccioná un archivo .xlsx.' });
        }
        const { importarProspectos } = require('../helpers/importarProspectos');
        return res.json(importarProspectos(req.file.path));
      } catch (err) {
        return res.status(400).json({ error: err.message });
      } finally {
        fs.unlink(req.file.path, () => {});
      }
    });
  });

  app.post('/api/automations/:id/upload', upload.single('file'), (req, res) => {
    const automation = buscarAutomatizacion(req.params.id);

    if (!automation || !automation.dataFile || automation.dataFile === 'data/prospectos.xlsx') {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: 'Este agente no acepta un excel.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No se recibió ningún archivo.' });
    }

    const destino = resolverRuta(automation.dataFile);
    fs.mkdirSync(path.dirname(destino), { recursive: true });

    fs.rename(req.file.path, destino, (err) => {
      if (err) {
        return res.status(500).json({ error: `No se pudo guardar el excel: ${err.message}` });
      }
      log(`Excel actualizado para "${automation.name}": ${automation.dataFile}`);
      res.json({ ok: true, filePath: automation.dataFile });
    });
  });

  app.get('/api/automations/:id/output', (req, res) => {
    const automation = buscarAutomatizacion(req.params.id);
    if (!automation) {
      return res.status(404).json({ error: `Automatizacion desconocida: "${req.params.id}"` });
    }
    if (!automation.outputFile) {
      return res.status(400).json({ error: 'Este agente no genera un archivo de salida.' });
    }

    const filePath = resolverRuta(automation.outputFile);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Todavía no se generó el archivo de salida. Corré el agente primero.' });
    }

    res.download(filePath, (err) => {
      if (err) log(`Error sirviendo el archivo de salida de "${automation.name}": ${err.message}`);
    });
  });

  const server = app.listen(PORT, () => {
    log(`Panel de agentes disponible en http://localhost:${PORT}`);
  });

  const wss = new WebSocketServer({ server });
  const escriturasHistorial = new Set();
  const corridasActivas = new Map(); // runId -> { proceso, ws }
  const prospeccionActiva = () => [...corridasActivas.values()].some((corrida) => corrida.esProspeccion);
  server.on('close', () => {
    Promise.allSettled(escriturasHistorial).then(() => historial.cerrar()).catch(() => {});
  });

  function enviar(ws, mensaje) {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(mensaje));
    }
  }

  wss.on('connection', (ws, req) => {
    log('Cliente conectado al panel.');

    ws.on('message', (raw) => {
      let data;
      try {
        data = JSON.parse(raw.toString());
      } catch (err) {
        return;
      }

      if (data.type === 'run') {
        iniciarAutomatizacion(ws, data.automationId);
      } else if (data.type === 'send-selected') {
        const origenLocal = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) &&
          [`http://localhost:${server.address().port}`, `http://127.0.0.1:${server.address().port}`].includes(req.headers.origin);
        const ids = data.ids;
        if (!origenLocal || !Array.isArray(ids) || !ids.length || ids.length > 100 ||
            !ids.every((id) => Number.isSafeInteger(id) && id > 0) ||
            !['administrativa', 'atencion'].includes(data.categoria)) {
          enviar(ws, { type: 'selection-error', message: 'Seleccioná entre 1 y 100 prospectos desde el panel local.' });
          return;
        }
        if (prospeccionActiva()) {
          enviar(ws, { type: 'selection-error', message: 'Ya hay una corrida de prospección activa.' });
          return;
        }
        iniciarAutomatizacion(ws, 'prospeccion-enviar', { ids: [...new Set(ids)], categoria: data.categoria });
      } else if (data.type === 'stdin') {
        const corrida = corridasActivas.get(data.runId);
        if (corrida) corrida.proceso.stdin.write(`${data.text || ''}\n`);
      } else if (data.type === 'stop') {
        const corrida = corridasActivas.get(data.runId);
        if (corrida?.proceso.kill()) corrida.detencionSolicitada = true;
      }
    });
  });

  function iniciarAutomatizacion(ws, automationId, seleccion) {
    const automation = buscarAutomatizacion(automationId);
    if (!automation?.script) {
      enviar(ws, { type: 'error', message: `Automatizacion desconocida: "${automationId}"` });
      return;
    }
    const esProspeccion = automationId.startsWith('prospeccion-');
    if (esProspeccion && prospeccionActiva()) {
      enviar(ws, { type: 'error', message: 'Ya hay una corrida de prospección activa.' });
      return;
    }

    const runId = crypto.randomUUID();
    const ejecucion = { _id: runId, automationId, nombre: automation.name, inicio: new Date() };
    function registrar(datos) {
      if (!historial.configurado) return Promise.resolve();
      const escritura = historial.guardar({ ...ejecucion, ...datos })
        .then(() => {
          for (const cliente of wss.clients) enviar(cliente, { type: 'history-updated' });
        })
        .catch(() => log(`No se pudo guardar la ejecución ${runId} en MongoDB.`));
      escriturasHistorial.add(escritura);
      escritura.then(() => escriturasHistorial.delete(escritura));
      return escritura;
    }
    const scriptPath = path.join(PROJECT_ROOT, automation.script);
    const args = seleccion
      ? [`--seleccion=${seleccion.ids.join(',')}`, `--categoria=${seleccion.categoria}`]
      : automation.args || [];

    log(`Iniciando "${automation.name}" (runId ${runId})... ${args.length ? `args: ${args.join(' ')}` : ''}`);
    enviar(ws, {
      type: 'started',
      runId,
      automationId,
      name: automation.name,
      hasOutput: Boolean(automation.outputFile),
      desdeBusquedas: Boolean(seleccion),
    });

    const proceso = spawn(process.execPath, [scriptPath, ...args], {
      cwd: PROJECT_ROOT,
      env: process.env,
    });

    const corrida = { proceso, ws, esProspeccion, detencionSolicitada: false };
    corridasActivas.set(runId, corrida);
    const registroInicial = registrar({ estado: 'En curso', fin: null, codigoSalida: null });
    let falloInicio = false;

    const rlOut = readline.createInterface({ input: proceso.stdout });
    rlOut.on('line', (line) => enviar(ws, { type: 'log', runId, stream: 'stdout', line }));

    const rlErr = readline.createInterface({ input: proceso.stderr });
    rlErr.on('line', (line) => enviar(ws, { type: 'log', runId, stream: 'stderr', line }));

    proceso.on('close', (code) => {
      const estado = falloInicio ? 'Error al iniciar'
        : corrida.detencionSolicitada ? 'Detenida'
          : code === 0 ? 'Completada' : 'Fallida';
      const resultado = { estado, fin: new Date(), codigoSalida: code };
      registroInicial.then(() => registrar(resultado));
      log(`"${automation.name}" (runId ${runId}) terminó con código ${code}.`);
      enviar(ws, { type: 'finished', runId, code, automationId });
      corridasActivas.delete(runId);
    });

    proceso.on('error', (err) => {
      falloInicio = true;
      log(`Error lanzando "${automation.name}" (runId ${runId}): ${err.message}`);
      enviar(ws, { type: 'error', runId, message: err.message });
      corridasActivas.delete(runId);
    });
  }

  return server; 
}

if (require.main === module) {
  iniciarServidor();
}

module.exports = iniciarServidor;
