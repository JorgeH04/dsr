/**
 * config/prospeccionConfig.js
 * -----------------------------------------------------------------------
 * Ajustes del sistema de prospección comercial de Megadev. Todo lo que
 * querés tocar seguido (cuántos mails por día, qué modelo usar, la firma)
 * está acá, así no hay que meter mano en los scripts.
 *
 * Variables de .env que usa (todas opcionales salvo la primera):
 *   OPENAI_API_KEY                      -> la misma que ya usan tus agentes
 *   PROSPECCION_MODEL                   -> modelo con búsqueda web (etapa 1)
 *   PROSPECCION_MODEL_CONTACTOS         -> modelo de la etapa 2 (la que más busca: conviene uno más barato)
 *   PROSPECCION_MODEL_MENSAJES          -> modelo para redactar (no busca nada: también puede ser barato)
 *   PROSPECCION_ESFUERZO_BUSQUEDA       -> reasoning effort de la etapa 1 (vacío = el default del modelo)
 *   PROSPECCION_ESFUERZO_CONTACTOS      -> reasoning effort de la etapa 2 (default "low")
 *   PROSPECCION_CONTEXTO_BUSQUEDA       -> search_context_size de la etapa 1 (low | medium | high; vacío = default)
 *   PROSPECCION_CONTEXTO_CONTACTOS      -> search_context_size de la etapa 2 (default "low")
 *   PROSPECCION_DIAS                    -> antigüedad máxima de los avisos (default 10)
 *   PROSPECCION_MAX_POR_CATEGORIA       -> oportunidades por búsqueda y categoría (default 10)
 *   PROSPECCION_MAX_ENVIOS_DIA          -> tope de mails por día (default 15)
 *   PROSPECCION_INSTAGRAM               -> enlace al Instagram de Megadev (para los mensajes por Instagram)
 *
 * Si el modelo que elijas no acepta "reasoning" o "search_context_size",
 * el cliente de OpenAI reintenta solo sin ese parámetro.
 * -----------------------------------------------------------------------
 */

const path = require('path');

try {
  require('dotenv').config();
} catch (_) {
  /* dotenv es opcional: si ya cargás el .env en otro lado, no hace falta */
}

const ROOT = path.join(__dirname, '..');

function numero(valor, porDefecto) {
  if (valor === undefined || valor === '') return porDefecto;
  const n = Number(valor);
  return Number.isFinite(n) ? n : porDefecto;
}

// Modelo que la doc de OpenAI recomienda hoy para integraciones nuevas con web_search.
// Mirá los precios en https://developers.openai.com/api/docs/pricing y, si querés gastar menos,
// poné un modelo más económico en PROSPECCION_MODEL_CONTACTOS y PROSPECCION_MODEL_MENSAJES.
const MODELO_POR_DEFECTO = 'gpt-6.2-astra';

module.exports = {
  openaiApiKey: process.env.OPENAI_API_KEY,

  modeloBusqueda: process.env.PROSPECCION_MODEL || MODELO_POR_DEFECTO,
  modeloContactos: process.env.PROSPECCION_MODEL_CONTACTOS || process.env.PROSPECCION_MODEL || MODELO_POR_DEFECTO,
  modeloMensajes: process.env.PROSPECCION_MODEL_MENSAJES || process.env.PROSPECCION_MODEL || MODELO_POR_DEFECTO,

  // Costo de las búsquedas web. La etapa 2 hace UNA búsqueda por empresa, así que es la que más gasta:
  // se la deja liviana (esfuerzo y contexto "low"). Si ves que encuentra pocos contactos, subilos.
  esfuerzoBusqueda: process.env.PROSPECCION_ESFUERZO_BUSQUEDA || '',
  esfuerzoContactos: process.env.PROSPECCION_ESFUERZO_CONTACTOS || 'low',
  contextoBusqueda: process.env.PROSPECCION_CONTEXTO_BUSQUEDA || '',
  contextoContactos: process.env.PROSPECCION_CONTEXTO_CONTACTOS || 'low',

  // Un solo excel con una fila por empresa: lo van llenando las 3 etapas.
  prospectosFile: path.join(ROOT, 'data', 'prospectos.xlsx'),

  // ETAPA 1 — búsqueda
  categorias: ['Automatizacion', 'Bot'],
  diasMaxAntiguedad: numero(process.env.PROSPECCION_DIAS, 10),
  maxResultadosPorCategoria: numero(process.env.PROSPECCION_MAX_POR_CATEGORIA, 10),
  // Cuántas empresas ya cargadas se listan en el prompt. El control de duplicados real lo hace el código,
  // así que alcanza con pocas (cada nombre cuesta tokens en cada búsqueda).
  maxYaConocidasEnPrompt: 50,

  // ETAPA 2 — contactos (cuántas empresas investiga por corrida)
  maxContactosPorCorrida: 15,
  // Las de potencial Bajo no gastan búsqueda salvo que lo pidas (flag --incluir-bajo o poniendo esto en true).
  contactosIncluirBajo: false,

  // ETAPA 3 — mensajes (cuántos redacta por corrida)
  maxMensajesPorCorrida: 30,

  // ENVÍO por mail
  maxEnviosPorDia: numero(process.env.PROSPECCION_MAX_ENVIOS_DIA, 15),
  pausaEntreEnviosMin: { min: 1, max: 3 }, // minutos aleatorios entre un mail y otro
  agregarLineaBaja: true, // agrega al final de cada mail la línea para darse de baja
  lineaBaja:
    'Si prefieren no recibir más mensajes de nuestra parte, pueden responder este correo con la palabra BAJA.',

  firma: {
    nombre: 'Jorge Hess',
    web: 'https://megadev.com.ar',
    // Si lo completás, los mensajes por Instagram invitan a ver las publicaciones del perfil.
    instagram: process.env.PROSPECCION_INSTAGRAM || '',
  },
};