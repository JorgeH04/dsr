/**
 * scripts/runProspectarEnviar.js
 * -----------------------------------------------------------------------
 * ENVÍO de los mensajes aprobados, por email.
 *
 * Manda SOLO las filas que cumplen todo esto:
 *   - Estado = "MensajeListo"
 *   - Aprobado = SI (o TRUE / 1 / X)  <- lo marcás vos en el excel
 *   - CanalSugerido = "Email", con Email cargado
 * La selección de Búsquedas también admite prospectos en ConContacto.
 * El asunto y el texto se toman de la plantilla al momento de enviar.
 *
 * Usa el transporte SMTP de prospección y la casilla de Megadev.
 *
 * Cuidados para no quemar tu dominio:
 *   - Tope diario (config.maxEnviosPorDia): cuenta lo ya enviado hoy.
 *   - Pausa aleatoria de 1 a 3 minutos entre un mail y otro.
 *
 * Los aprobados de otros canales (Instagram, WhatsApp, formulario...)
 * NO se mandan solos: el script te los lista con su enlace para que los
 * mandes a mano; cuando lo hagas, poné Estado = Enviado en el excel.
 *
 * Opciones:
 *   --simular       muestra qué mandaría, sin enviar nada
 *   --sin-espera    no hace pausas entre mails (solo para pruebas)
 *   --max=N         tope para esta corrida (en vez del tope diario)
 *
 * Uso: node scripts/runProspectarEnviar.js [--simular]
 * -----------------------------------------------------------------------
 */

const config = require('../config/prospeccionConfig');
const logger = require('../helpers/logger');
const store = require('../helpers/prospectosStore');
const { prepararMensaje, tipoMensaje } = require('../helpers/mensajesProspeccion');

const simular = process.argv.includes('--simular');
const sinEspera = process.argv.includes('--sin-espera');
const maxArg = process.argv.find((a) => a.startsWith('--max='));
const seleccionArg = process.argv.find((a) => a.startsWith('--seleccion='));
const categoria = process.argv.find((a) => a.startsWith('--categoria='))?.slice('--categoria='.length);

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

function pausaAleatoriaMs() {
  const { min, max } = config.pausaEntreEnviosMin;
  return Math.round((min + Math.random() * (max - min)) * 60 * 1000);
}

function enlaceDe(f) {
  const porCanal = { Instagram: f.Instagram, WhatsApp: f.WhatsApp, Facebook: f.Facebook, LinkedIn: f.LinkedIn, Formulario: f.Formulario };
  return porCanal[f.CanalSugerido] || '';
}

async function enviar() {
  const filas = store.leerFilas();
  const ids = seleccionArg ? new Set(seleccionArg.slice('--seleccion='.length).split(',').map(Number)) : null;
  const hoy = store.hoyLocal();
  const enviadosHoy = filas.filter((f) => f.Estado === 'Enviado' && String(f.EnviadoEn).startsWith(hoy)).length;
  const tope = maxArg ? parseInt(maxArg.split('=')[1], 10) : config.maxEnviosPorDia;
  const cupo = Math.max((Number.isFinite(tope) ? tope : config.maxEnviosPorDia) - (maxArg ? 0 : enviadosHoy), 0);
  const aprobadas = filas.filter((f) => ids
    ? ids.has(Number(f.ID)) && ['ConContacto', 'MensajeListo'].includes(f.Estado) &&
      (!categoria || tipoMensaje(f) === categoria)
    : f.Estado === 'MensajeListo' && store.esSi(f.Aprobado));
  const porMail = aprobadas.filter((f) => f.CanalSugerido === 'Email' && f.Email);
  const otrosCanales = aprobadas.filter((f) => !porMail.includes(f));

  if (otrosCanales.length) {
    logger.warn(`${otrosCanales.length} aprobado(s) requieren gestión manual. Mandalos a mano y después poné Estado = Enviado:`);
    for (const f of otrosCanales) {
      logger.warn(`  - ${f.Empresa} → ${f.CanalSugerido || 'sin canal'}${enlaceDe(f) ? `: ${enlaceDe(f)}` : ''}`);
    }
  }

  logger.info(`Aprobados por email: ${porMail.length}. Ya enviados hoy: ${enviadosHoy}. Cupo de esta corrida: ${cupo}.`);
  if (porMail.length === 0) {
    logger.info('No hay nada para enviar. Revisá el excel: Estado = MensajeListo y Aprobado = SI.');
    return 0;
  }
  if (cupo === 0) {
    logger.warn('Se alcanzó el tope diario de envíos. Los demás quedan para mañana.');
    return 0;
  }

  // La importación va acá adentro para que el modo --simular funcione aunque no esté configurado el mail.
  const smtp = simular ? null : require('../helpers/prospeccionSmtp');
  const transporte = smtp?.crearTransporte();

  const lote = porMail.slice(0, cupo);
  let enviados = 0;

  for (let i = 0; i < lote.length; i++) {
    const f = lote[i];
    const { Asunto, Mensaje } = prepararMensaje(f);

    if (simular) {
      logger.info(`[SIMULACRO] Mandaría a ${f.Email} (${f.Empresa}) — asunto: "${Asunto}"`);
      continue;
    }

    store.actualizar(f.ID, { Estado: 'Enviando', Asunto, Mensaje });
    let aceptado = false;
    try {
      await transporte.sendMail({ from: smtp.remitente, to: f.Email, subject: Asunto, text: Mensaje });
      aceptado = true;
    } catch (err) {
      logger.error(`No se pudo enviar a ${f.Email} (${f.Empresa}): ${err.message}`);
      store.actualizar(f.ID, { Estado: 'ErrorEnvio', Notas: store.agregarNota(f.Notas, `Error de envío: ${err.message}`) });
    }
    if (aceptado) {
      store.actualizar(f.ID, { Estado: 'Enviado', EnviadoEn: store.ahoraLocal() });
      enviados++;
      logger.ok(`Enviado a ${f.Email} (${f.Empresa}).`);
    }

    if (i < lote.length - 1 && !sinEspera) {
      const ms = pausaAleatoriaMs();
      logger.info(`Pausa de ${(ms / 60000).toFixed(1)} min antes del próximo mail...`);
      await dormir(ms);
    }
  }

  if (simular) logger.ok(`Simulacro terminado: se mandarían ${lote.length} mail(s). No se envió nada.`);
  else logger.ok(`Envío terminado: ${enviados} mail(s) enviado(s).`);
  return enviados;
}

module.exports = { enviar };

if (require.main === module) {
  enviar()
    .then(() => process.exit(0))
    .catch((err) => {
      logger.error(`Error fatal en runProspectarEnviar: ${err.message}`);
      process.exit(1);
    });
}
