const XLSX = require('xlsx');
const { randomUUID } = require('node:crypto');
const store = require('./prospectosStore');

const HOJA = 'Prospectos';
const ENCABEZADOS = [
  'Empresa', 'Provincia', 'Localidad', 'Tipo de señal', 'Necesidad observada',
  'URL de la fuente', 'Automatización propuesta', 'Sitio web', 'Email comercial',
  'WhatsApp público', 'Formulario', 'Fuente del contacto',
];
const CAMPOS = [
  'Empresa', 'Provincia', 'Localidad', 'TipoSenal', 'Necesidad', 'URLAviso',
  'Servicio', 'Web', 'Email', 'WhatsApp', 'Formulario', 'FuenteContacto',
  'Instagram', 'LinkedIn', 'Facebook',
];

const limpiar = (valor) => String(valor ?? '').trim();
const normalizar = (valor) => limpiar(valor).toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();
const empresaClave = (valor) => normalizar(valor).replace(/\s+(?:s a s|s r l|s a|sas|srl|sa)$/, '');
const esUrl = (valor) => {
  try {
    const url = new URL(valor);
    return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname);
  } catch {
    return false;
  }
};

function importarProspectos(archivo) {
  const hoja = XLSX.readFile(archivo, { cellFormula: false }).Sheets[HOJA];
  if (!hoja) throw new Error('El archivo debe incluir la hoja Prospectos.');

  const [encabezados = [], ...filas] = XLSX.utils.sheet_to_json(hoja, {
    header: 1, defval: '', blankrows: true, raw: false,
  });
  if (encabezados.length !== ENCABEZADOS.length ||
      ENCABEZADOS.some((nombre, indice) => limpiar(encabezados[indice]) !== nombre)) {
    throw new Error('Los encabezados deben coincidir con la plantilla de importación.');
  }

  return importarFilas(filas.map((fila) => Object.fromEntries(
    ENCABEZADOS.map((_, columna) => [CAMPOS[columna], fila[columna]])
  )), 2);
}

function importarResultados(prospectos) {
  if (!Array.isArray(prospectos) || prospectos.length === 0 || prospectos.length > 100) {
    throw new Error('Incluí entre 1 y 100 prospectos en la lista.');
  }
  return importarFilas(prospectos, 1);
}

function importarFilas(filas, primeraFila) {
  const LoteImportacion = randomUUID();
  const FechaCarga = store.ahoraLocal();
  const historico = store.leerFilas();
  const empresas = new Set(historico.map((fila) => empresaClave(fila.Empresa)));
  const correos = new Set(historico.map((fila) => limpiar(fila.Email).toLowerCase()).filter(Boolean));
  const errores = [];
  const nuevas = [];
  let duplicadas = 0;
  let sinEmail = 0;

  for (const [indice, fila] of filas.entries()) {
    if (!fila || typeof fila !== 'object' || Array.isArray(fila) ||
        CAMPOS.some((campo) => fila[campo] != null && typeof fila[campo] !== 'string')) {
      errores.push(`Fila ${indice + primeraFila}: usá un objeto con valores de texto.`);
      continue;
    }
    if (primeraFila === 2 && !CAMPOS.some((campo) => limpiar(fila[campo]))) continue;
    const [Empresa, Provincia, Localidad, TipoSenal, Necesidad, URLAviso, Servicio, Web,
      email, WhatsApp, Formulario, FuenteContacto, Instagram, LinkedIn, Facebook] =
      CAMPOS.map((campo) => limpiar(fila[campo]));
    const Email = email.toLowerCase();
    const clave = empresaClave(Empresa);
    const problemas = [];
    if (!clave || !TipoSenal || !Necesidad || !Servicio) {
      problemas.push('completá empresa, tipo de señal, necesidad y automatización');
    }
    if (!esUrl(URLAviso)) problemas.push('la fuente debe tener una URL http o https');
    if (Email && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(Email)) problemas.push('email comercial inválido');
    if (Email && !FuenteContacto) problemas.push('falta la fuente del contacto');
    if (Formulario && !esUrl(Formulario)) problemas.push('formulario inválido');
    for (const [canal, enlace] of Object.entries({ Instagram, LinkedIn, Facebook })) {
      if (enlace && !esUrl(enlace)) problemas.push(`enlace de ${canal} inválido`);
    }
    if (problemas.length) {
      errores.push(`Fila ${indice + primeraFila}: ${problemas.join(', ')}`);
      continue;
    }
    if (empresas.has(clave) || (Email && correos.has(Email))) {
      duplicadas++;
      continue;
    }
    empresas.add(clave);
    if (Email) correos.add(Email);
    else sinEmail++;
    const CanalSugerido = Email ? 'Email' : Formulario ? 'Formulario' : Instagram ? 'Instagram'
      : WhatsApp ? 'WhatsApp' : Facebook ? 'Facebook' : LinkedIn ? 'LinkedIn' : '';
    nuevas.push({
      Empresa, Provincia, Localidad, TipoSenal, Necesidad, URLAviso, Servicio, Web,
      Email, WhatsApp, Formulario, FuenteContacto, Instagram, LinkedIn, Facebook,
      Ubicacion: [Localidad, Provincia].filter(Boolean).join(', '),
      Clasificacion: /whatsapp|bot|atencion|consultas|turnos/.test(normalizar(Servicio)) ? 'Bot' : 'Automatizacion',
      Estado: CanalSugerido ? 'ConContacto' : 'SinContacto',
      CanalSugerido,
      Aprobado: '',
      FechaCarga, LoteImportacion,
      Notas: Email ? '' : 'Sin correo comercial. Seguimiento manual.',
    });
  }

  if (nuevas.length) store.agregar(nuevas);
  return { importadas: nuevas.length, duplicadas, sinEmail, errores };
}

module.exports = { importarProspectos, importarResultados, ENCABEZADOS, HOJA };
