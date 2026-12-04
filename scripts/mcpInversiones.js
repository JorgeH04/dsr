const express = require('express');
const informes = require('../helpers/informesInversiones');

const app = express();
const protocolos = ['2025-03-26', '2025-06-18', '2025-11-25'];
const herramientas = [
  {
    name: 'search',
    description: 'Busca informes de inversión guardados por título o fecha. Una consulta vacía lista los informes.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    annotations: { readOnlyHint: true, openWorldHint: false }
  },
  {
    name: 'fetch',
    description: 'Lee el texto completo, la fecha y las fuentes de un informe de inversión por ID.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    annotations: { readOnlyHint: true, openWorldHint: false }
  },
  {
    name: 'guardar_informe',
    description: 'Guarda una investigación de inversión terminada con su texto completo y los enlaces de sus fuentes.',
    inputSchema: {
      type: 'object',
      properties: {
        titulo: { type: 'string' },
        fecha: { type: 'string', description: 'AAAA-MM-DD' },
        texto: { type: 'string' },
        fuentes: { type: 'array', items: { type: 'string' } }
      },
      required: ['titulo', 'fecha', 'texto', 'fuentes']
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }
];

const urlInforme = (id) => new URL('/inversiones#informe=' + id,
  process.env.INFORMES_PANEL_URL || 'http://localhost:' + (process.env.DASHBOARD_PORT || 3010)).href;

async function ejecutar(nombre, argumentos) {
  switch (nombre) {
    case 'search': {
      if (typeof argumentos?.query !== 'string') throw new RangeError('Ingresá una consulta de texto.');
      const consulta = argumentos.query.trim().toLocaleLowerCase('es');
      const encontrados = (await informes.listar()).filter(({ titulo, fecha }) =>
        (titulo + ' ' + fecha).toLocaleLowerCase('es').includes(consulta));
      return { results: encontrados.slice(0, 30).map(({ id, titulo, fecha }) =>
        ({ id, title: titulo, url: urlInforme(id), date: fecha })) };
    }
    case 'fetch': {
      const informe = await informes.leer(argumentos?.id);
      if (!informe) throw new RangeError('Informe no encontrado.');
      return {
        id: informe.id,
        title: informe.titulo,
        text: informe.texto + '\n\nFuentes\n' + informe.fuentes.join('\n'),
        url: urlInforme(informe.id),
        metadata: { fecha: informe.fecha }
      };
    }
    case 'guardar_informe': {
      const { id, titulo, fecha } = await informes.guardar(argumentos);
      return { id, titulo, fecha, url: urlInforme(id) };
    }
  }
}

app.post('/mcp', (req, res, next) => {
  const origen = req.get('Origin');
  if (origen && origen !== 'http://127.0.0.1:' + puerto && origen !== 'http://localhost:' + puerto) {
    return res.sendStatus(403);
  }
  next();
}, express.json({ limit: '4mb' }), async (req, res) => {
  const { jsonrpc, id, method, params } = req.body || {};
  res.set('Cache-Control', 'no-store');
  const responder = (result) => res.json({ jsonrpc: '2.0', id, result });
  const errorRpc = (code, message) => res.json({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
  if (jsonrpc !== '2.0' || typeof method !== 'string') return errorRpc(-32600, 'Solicitud inválida.');
  if (id === undefined) return res.status(202).end();
  switch (method) {
    case 'initialize':
      return responder({
        protocolVersion: protocolos.includes(params?.protocolVersion) ? params.protocolVersion : protocolos.at(-1),
        capabilities: { tools: {} },
        serverInfo: { name: 'informes-inversiones', version: '1.0.0' }
      });
    case 'ping':
      return responder({});
    case 'tools/list':
      return responder({ tools: herramientas });
    case 'tools/call':
      if (!herramientas.some(({ name }) => name === params?.name)) {
        return errorRpc(-32602, 'Herramienta desconocida.');
      }
      try {
        const datos = await ejecutar(params.name, params.arguments);
        return responder({ content: [{ type: 'text', text: JSON.stringify(datos) }] });
      } catch (error) {
        if (!(error instanceof RangeError)) console.error(error);
        const mensaje = error instanceof RangeError ? error.message : 'No se pudo acceder a los informes.';
        return responder({ isError: true, content: [{ type: 'text', text: mensaje }] });
      }
    default:
      return errorRpc(-32601, 'Método desconocido.');
  }
});
app.get('/mcp', (req, res) => res.set('Allow', 'POST').sendStatus(405));

const puerto = Number(process.env.INFORMES_MCP_PORT || 3011);
app.listen(puerto, '127.0.0.1', () => console.log('MCP Inversiones en http://127.0.0.1:' + puerto + '/mcp'));
