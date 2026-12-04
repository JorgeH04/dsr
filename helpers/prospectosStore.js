/**
 * helpers/prospectosStore.js
 * -----------------------------------------------------------------------
 * Acceso al excel data/prospectos.xlsx (hoja "Prospectos"): una fila por
 * empresa. Las 3 etapas y el envío lo van llenando, y vos lo revisás y
 * aprobás desde Excel.
 *
 * Cada escritura es "leer el excel → cambiar UNA fila → guardar", en el
 * momento. Así, si mientras corre un agente vos editás algo en el excel
 * (ej. marcás Aprobado = SI) y guardás, el agente no te pisa el cambio
 * con una copia vieja. Y si el proceso se corta a la mitad, lo ya
 * procesado queda guardado.
 *
 * IMPORTANTE: con el archivo abierto en Excel, Windows lo bloquea y no se
 * puede guardar. Cerralo antes de correr un agente.
 *
 * Estados de una fila:
 *   Nuevo -> ConContacto | SinContacto -> MensajeListo -> Enviado | ErrorEnvio
 * Los que siguen los ponés VOS a mano en el excel (ningún agente los toca):
 *   Respondio, Interesado, NoInteresado, Descartado
 * -----------------------------------------------------------------------
 */

const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const XLSX = require('xlsx');
const config = require('../config/prospeccionConfig');

const HOJA = 'Prospectos';

const COLUMNAS = [
  'ID', 'Estado', 'Aprobado', 'Empresa', 'Rubro', 'Clasificacion', 'Potencial', 'CanalSugerido',
  'Asunto', 'Mensaje', 'Puesto', 'Necesidad', 'Evidencia', 'Servicio', 'Ubicacion', 'FechaPublicacion',
  'URLAviso', 'URLVerificada', 'Web', 'Email', 'FuenteContacto', 'OtrosEmails', 'Formulario',
  'Instagram', 'WhatsApp', 'Facebook', 'LinkedIn', 'EnviadoEn', 'Respuesta', 'Notas', 'FechaCarga',
  'Provincia', 'Localidad', 'TipoSenal', 'LoteImportacion',
];

const ANCHOS = {
  ID: 6, Estado: 14, Aprobado: 10, Empresa: 28, Rubro: 18, Clasificacion: 14, Potencial: 10, CanalSugerido: 14,
  Asunto: 34, Mensaje: 70, Puesto: 26, Necesidad: 50, Evidencia: 50, Servicio: 34, Ubicacion: 20, FechaPublicacion: 14,
  URLAviso: 40, URLVerificada: 14, Web: 28, Email: 30, FuenteContacto: 36, OtrosEmails: 30, Formulario: 30,
  Instagram: 30, WhatsApp: 22, Facebook: 30, LinkedIn: 30, EnviadoEn: 17, Respuesta: 40, Notas: 50, FechaCarga: 17,
};

function pad(n) {
  return String(n).padStart(2, '0');
}

/** "2026-11-25 20:05" en hora local (la de tu PC). */
function ahoraLocal(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function hoyLocal() {
  return ahoraLocal().slice(0, 10);
}

/** TRUE / SI / 1 / X => verdadero (igual que las columnas Activo y RequiereAprobacion de tus otros excels). */
function esSi(valor) {
  const v = String(valor ?? '').trim().toLowerCase();
  return ['true', 'si', 'sí', '1', 'x'].includes(v);
}

function agregarNota(actual, nueva) {
  const a = String(actual || '').trim();
  if (!nueva) return a;
  return a ? `${a} | ${nueva}` : nueva;
}

function filaVacia() {
  const fila = {};
  COLUMNAS.forEach((c) => {
    fila[c] = '';
  });
  return fila;
}

function leerWorkbook() {
  return fs.existsSync(config.prospectosFile) ? XLSX.readFile(config.prospectosFile) : null;
}

function nombreDeHoja(wb) {
  if (wb && wb.SheetNames.includes(HOJA)) return HOJA;
  if (wb && wb.SheetNames.length) return wb.SheetNames[0]; // excel armado a mano con otro nombre de hoja
  return HOJA;
}

/** Lee todas las filas del excel (lo crea vacío, con encabezados, si todavía no existe). */
function leerFilas() {
  const wb = leerWorkbook();
  if (!wb) {
    escribirFilas([]);
    return [];
  }
  const hoja = wb.Sheets[nombreDeHoja(wb)];
  return XLSX.utils.sheet_to_json(hoja, { defval: '' });
}

function escribirFilas(filas) {
  const hoja = filas.length
    ? XLSX.utils.json_to_sheet(filas, { header: COLUMNAS })
    : XLSX.utils.aoa_to_sheet([COLUMNAS]);
  hoja['!cols'] = COLUMNAS.map((c) => ({ wch: ANCHOS[c] || 14 }));

  // Si el archivo ya existe se conservan las otras hojas que hayas agregado.
  const wb = leerWorkbook() || XLSX.utils.book_new();
  const nombre = nombreDeHoja(wb);
  if (!wb.SheetNames.includes(nombre)) XLSX.utils.book_append_sheet(wb, hoja, nombre);
  else wb.Sheets[nombre] = hoja;

  fs.mkdirSync(path.dirname(config.prospectosFile), { recursive: true });
  const temporal = `${config.prospectosFile}.${randomUUID()}.xlsx`;
  try {
    XLSX.writeFile(wb, temporal);
    fs.renameSync(temporal, config.prospectosFile);
  } catch (err) {
    if (['EBUSY', 'EPERM', 'EACCES'].includes(err.code)) {
      throw new Error(
        `No se pudo guardar "${config.prospectosFile}". ¿Está abierto en Excel? Cerralo y volvé a correr el agente.`
      );
    }
    throw err;
  } finally {
    fs.rmSync(temporal, { force: true });
  }
}

/** Agrega filas nuevas (les asigna ID). Devuelve las filas guardadas. */
function agregar(nuevas) {
  const filas = leerFilas();
  let siguiente = filas.reduce((max, f) => Math.max(max, Number(f.ID) || 0), 0) + 1;
  const guardadas = nuevas.map((n) => ({ ...filaVacia(), ...n, ID: siguiente++ }));
  escribirFilas([...filas, ...guardadas]);
  return guardadas;
}

/** Cambia campos de UNA fila (por ID), tocando solo esa fila. */
function actualizar(id, cambios) {
  const filas = leerFilas();
  const fila = filas.find((f) => String(f.ID) === String(id));
  if (!fila) throw new Error(`No existe la fila con ID ${id} en el excel de prospectos.`);
  Object.assign(fila, cambios);
  escribirFilas(filas);
  return fila;
}

module.exports = {
  COLUMNAS,
  leerFilas,
  agregar,
  actualizar,
  agregarNota,
  esSi,
  ahoraLocal,
  hoyLocal,
};
