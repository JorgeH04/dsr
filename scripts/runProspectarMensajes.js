const config = require('../config/prospeccionConfig');
const logger = require('../helpers/logger');
const store = require('../helpers/prospectosStore');
const { prepararMensaje } = require('../helpers/mensajesProspeccion');

async function redactar({ ids } = {}) {
  const pendientes = store.leerFilas().filter((fila) =>
    (!ids || ids.has(Number(fila.ID))) &&
    fila.Estado === 'ConContacto' && !String(fila.Mensaje || '').trim()
  ).slice(0, config.maxMensajesPorCorrida);

  for (const prospecto of pendientes) {
    store.actualizar(prospecto.ID, { Estado: 'MensajeListo', ...prepararMensaje(prospecto) });
    logger.ok(`[${prospecto.Empresa}] mensaje listo (${prospecto.CanalSugerido}).`);
  }

  logger.ok(`${pendientes.length} mensaje(s) listo(s) para revisar.`);
  return pendientes.length;
}

module.exports = { redactar };

if (require.main === module) {
  redactar().catch((error) => {
    logger.error(`No se pudieron preparar los mensajes: ${error.message}`);
    process.exitCode = 1;
  });
}
