/**
 * helpers/openaiResponses.js
 * -----------------------------------------------------------------------
 * Llamadas a la Responses API de OpenAI para la prospección. Usa fetch
 * directo (Node 18+) en vez del SDK, para no depender de qué versión de
 * "openai" tengas instalada. Soporta la herramienta hosted "web_search"
 * (la que usan las etapas 1 y 2) y devuelve el texto de la respuesta.
 *
 * Para controlar el costo de las búsquedas:
 *   - esfuerzo ("low" | "medium" | "high"): reasoning effort del modelo.
 *   - contextoBusqueda ("low" | "medium" | "high"): search_context_size de
 *     web_search, o sea cuánto contenido de los resultados ve el modelo.
 * Si el modelo no acepta alguno de los dos (error 400), se reintenta
 * solo sin ese parámetro.
 *
 * pedirJSON() además parsea la respuesta de forma tolerante: aunque el
 * modelo agregue ```json o algún texto alrededor, rescata el JSON.
 * -----------------------------------------------------------------------
 */

const config = require('../config/prospeccionConfig');

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

function extraerTexto(data) {
  if (typeof data.output_text === 'string' && data.output_text.trim()) return data.output_text.trim();
  const partes = [];
  for (const item of data.output || []) {
    if (item.type !== 'message') continue;
    for (const c of item.content || []) {
      if (c.type === 'output_text' && c.text) partes.push(c.text);
    }
  }
  return partes.join('\n').trim();
}

/**
 * @param {object} opts
 * @param {string} opts.modelo
 * @param {string} opts.input               prompt del usuario
 * @param {string} [opts.instrucciones]     prompt de sistema
 * @param {boolean} [opts.conBusqueda]      habilita web_search
 * @param {string} [opts.esfuerzo]          reasoning effort (opcional)
 * @param {string} [opts.contextoBusqueda]  search_context_size (opcional)
 * @param {number} [opts.timeoutMs]         default 5 min (las búsquedas con razonamiento tardan)
 * @param {number} [opts.reintentos]        default 2 (429 / 5xx / cortes de red)
 * @returns {Promise<string>} texto de la respuesta
 */
async function llamarResponses({
  modelo,
  input,
  instrucciones,
  conBusqueda = false,
  esfuerzo = '',
  contextoBusqueda = '',
  timeoutMs = 300000,
  reintentos = 2,
}) {
  if (!config.openaiApiKey) throw new Error('Falta OPENAI_API_KEY en el .env');

  const body = { model: modelo, input };
  if (instrucciones) body.instructions = instrucciones;
  if (conBusqueda) {
    const herramienta = { type: 'web_search' };
    if (contextoBusqueda) herramienta.search_context_size = contextoBusqueda;
    body.tools = [herramienta];
  }
  if (esfuerzo) body.reasoning = { effort: esfuerzo };

  // Si el modelo rechaza un parámetro opcional, lo sacamos y seguimos (no cuenta como reintento).
  const quitarParametroRechazado = (mensaje) => {
    if (body.reasoning && /reasoning/i.test(mensaje)) {
      delete body.reasoning;
      return true;
    }
    if (body.tools?.[0]?.search_context_size && /search_context_size|context size/i.test(mensaje)) {
      delete body.tools[0].search_context_size;
      return true;
    }
    return false;
  };

  let ultimoError;
  for (let intento = 0; intento <= reintentos; intento++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.openaiApiKey}` },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      const data = await resp.json().catch(() => ({}));

      if (!resp.ok) {
        const err = new Error(`OpenAI: ${data?.error?.message || `HTTP ${resp.status}`}`);
        err.status = resp.status;
        throw err;
      }

      const texto = extraerTexto(data);
      if (!texto) {
        const razon = data?.incomplete_details?.reason;
        throw new Error(`OpenAI devolvió una respuesta vacía${razon ? ` (${razon})` : ''}`);
      }
      return texto;
    } catch (err) {
      ultimoError = err;
      if (err.status === 400 && quitarParametroRechazado(err.message)) {
        intento--; // reintenta sin el parámetro que el modelo no soporta
        continue;
      }
      // Errores del pedido en sí (400, 401, 404...) no se arreglan reintentando.
      const reintentable = !err.status || [429, 500, 502, 503, 504].includes(err.status);
      if (!reintentable || intento === reintentos) break;
      await dormir(3000 * (intento + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw ultimoError;
}

function extraerJSON(texto) {
  if (!texto) return null;
  let t = String(texto).trim();

  const cerca = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (cerca) t = cerca[1].trim();

  const intentar = (s) => {
    try {
      return JSON.parse(s);
    } catch (_) {
      return undefined;
    }
  };

  let r = intentar(t);
  if (r !== undefined) return r;

  // A veces la búsqueda web deja citas tipo ([sitio](https://...)) dentro del texto.
  t = t.replace(/\s*\(\[[^\]]+\]\(https?:[^)]+\)\)/g, '');
  r = intentar(t);
  if (r !== undefined) return r;

  const inicios = [t.indexOf('['), t.indexOf('{')].filter((i) => i >= 0);
  if (inicios.length === 0) return null;
  const ini = Math.min(...inicios);
  const cierre = t[ini] === '[' ? ']' : '}';
  const fin = t.lastIndexOf(cierre);
  if (fin <= ini) return null;
  r = intentar(t.slice(ini, fin + 1));
  return r === undefined ? null : r;
}

/** Igual que llamarResponses, pero devuelve el JSON ya parseado (o tira error con el texto recibido). */
async function pedirJSON(opts) {
  const texto = await llamarResponses(opts);
  const json = extraerJSON(texto);
  if (json === null) {
    throw new Error(`No se pudo interpretar la respuesta como JSON. Empieza con: ${texto.slice(0, 200)}`);
  }
  return json;
}

module.exports = { llamarResponses, pedirJSON, extraerJSON };