const config = require('../config/prospeccionConfig');

const plantillas = {
  atencion: {
    asunto: 'Automatización de la atención al cliente por WhatsApp',
    parrafos: [
      'En Megadev desarrollamos soluciones de inteligencia artificial para automatizar la atención por WhatsApp, responder consultas, gestionar turnos, enviar recordatorios y hacer seguimiento comercial las 24 horas. También podemos incorporar atención por voz.',
      'El objetivo es agilizar la atención, reducir la carga de trabajo del personal y evitar la pérdida de potenciales clientes.',
    ],
  },
  administrativa: {
    asunto: 'Automatización de tareas administrativas y contables',
    parrafos: [
      'Vi su aviso de búsqueda de personal para el área administrativa y contable.',
      'Quería comentarles que actualmente ayudamos a empresas a reducir la carga de trabajo manual mediante automatizaciones desarrolladas a medida.',
      'Muchas de las tareas que habitualmente realizan los equipos administrativos pueden automatizarse, como la carga de facturas, ingreso de comprobantes, procesamiento de archivos Excel y PDF, boletas sindicales, conciliaciones, generación de reportes y otras tareas repetitivas.',
      'El objetivo es reducir horas de trabajo operativo, minimizar errores y permitir que el personal pueda dedicar más tiempo a tareas que realmente requieren intervención humana.',
      'Las soluciones se adaptan a la operatoria de cada empresa y a las herramientas que ya utiliza.',
      'Pueden conocer más sobre nosotros en:',
      'https://megadev.com.ar',
      'Si les interesa, podemos evaluar qué tareas de su operatoria podrían optimizarse mediante automatización.',
      'Saludos cordiales,\nJorge Hess',
    ],
  },
};

const horaArgentina = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', hourCycle: 'h23',
});

function tipoMensaje(prospecto) {
  const clasificacion = String(prospecto.Clasificacion || '').toLowerCase().trim();
  return ['bot', 'atención', 'atencion', 'atención con ia', 'atencion con ia'].includes(clasificacion)
    ? 'atencion' : 'administrativa';
}

function prepararMensaje(prospecto, fecha = new Date()) {
  const hora = Number(horaArgentina.format(fecha));
  const saludo = hora < 12 && hora >= 6 ? 'buenos días' : hora < 20 && hora >= 12 ? 'buenas tardes' : 'buenas noches';
  const tipo = tipoMensaje(prospecto);
  const plantilla = plantillas[tipo];
  const porEmail = prospecto.CanalSugerido === 'Email';
  const parrafos = [`Hola, ${saludo}.`, ...plantilla.parrafos];
  if (tipo === 'atencion') {
    parrafos.push(
      'Les comparto nuestra página web, donde podrán encontrar más información sobre nuestros servicios.',
      'Quedo a disposición ante cualquier consulta.',
      ['Saludos cordiales,', config.firma.nombre, config.firma.web].join('\n'),
    );
    if (porEmail && config.agregarLineaBaja) parrafos.push(config.lineaBaja);
  }
  return { Asunto: porEmail ? plantilla.asunto : '', Mensaje: parrafos.join('\n\n') };
}

module.exports = { prepararMensaje, tipoMensaje };
