const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

const directorio = path.resolve(process.env.INFORMES_DIR || path.join(__dirname, '../data/informes-inversiones'));
const idValido = /^[a-f0-9]{64}$/;

function validar(datos) {
  const titulo = typeof datos?.titulo === 'string' ? datos.titulo.trim() : '';
  const { fecha, texto, fuentes } = datos || {};
  if (!titulo || titulo.length > 250) throw new RangeError('El título debe tener entre 1 y 250 caracteres.');
  const dia = new Date(typeof fecha === 'string' ? fecha : '');
  if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) ||
      Number.isNaN(+dia) || dia.toISOString().slice(0, 10) !== fecha) {
    throw new RangeError('Ingresá una fecha válida (AAAA-MM-DD).');
  }
  if (typeof texto !== 'string' || !texto.trim() || texto.length > 500000) {
    throw new RangeError('Ingresá el texto completo (hasta 500.000 caracteres).');
  }
  if (!Array.isArray(fuentes) || !fuentes.length || fuentes.length > 200 || fuentes.some((fuente) => {
    if (typeof fuente !== 'string' || fuente.length > 4096 || /\s/.test(fuente)) return true;
    try { return !['http:', 'https:'].includes(new URL(fuente).protocol); }
    catch { return true; }
  })) throw new RangeError('Ingresá de 1 a 200 enlaces HTTP o HTTPS válidos.');
  return { titulo, fecha, texto, fuentes: [...new Set(fuentes)] };
}

async function guardar(datos) {
  const informe = validar(datos);
  const id = createHash('sha256').update(JSON.stringify(informe)).digest('hex');
  const registro = { id, ...informe };
  await fs.mkdir(directorio, { recursive: true });
  const temporal = path.join(directorio, randomUUID() + '.tmp');
  try {
    await fs.writeFile(temporal, JSON.stringify(registro), { flag: 'wx' });
    await fs.rename(temporal, path.join(directorio, id + '.json'));
  } finally {
    await fs.rm(temporal, { force: true });
  }
  return registro;
}

async function leer(id) {
  if (typeof id !== 'string' || !idValido.test(id)) return null;
  try {
    return JSON.parse(await fs.readFile(path.join(directorio, id + '.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function listar() {
  let archivos;
  try {
    archivos = await fs.readdir(directorio);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const informes = [];
  for (const archivo of archivos) {
    if (!archivo.endsWith('.json')) continue;
    const informe = await leer(path.basename(archivo, '.json'));
    if (informe) informes.push({ id: informe.id, titulo: informe.titulo, fecha: informe.fecha });
  }
  return informes.sort((a, b) => b.fecha.localeCompare(a.fecha) || a.titulo.localeCompare(b.titulo, 'es'));
}

module.exports = { guardar, leer, listar };
