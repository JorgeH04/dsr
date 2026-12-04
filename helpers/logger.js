/**
 * helpers/logger.js
 * -----------------------------------------------------------------------
 * Logger mínimo con timestamp ISO, mismo estilo que usás en tus otros
 * proyectos (logger.info / logger.ok / logger.error).
 * -----------------------------------------------------------------------
 */

function timestamp() {
  return new Date().toISOString();
}

module.exports = {
  info: (msg) => console.log(`[${timestamp()}] ${msg}`),
  ok: (msg) => console.log(`[${timestamp()}] ✔ ${msg}`),
  warn: (msg) => console.warn(`[${timestamp()}] ⚠ ${msg}`),
  error: (msg) => console.error(`[${timestamp()}] ✖ ${msg}`),
};
