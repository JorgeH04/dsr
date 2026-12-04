const nodemailer = require('nodemailer');

const remitente = 'jorgehess@megadev.com.ar';

function crearTransporte() {
  const host = process.env.PROSPECCION_SMTP_HOST?.trim();
  const pass = process.env.PROSPECCION_SMTP_PASS;
  if (!host || !pass?.trim()) {
    throw new Error('Completá PROSPECCION_SMTP_HOST y PROSPECCION_SMTP_PASS en el .env local.');
  }

  return nodemailer.createTransport({
    host,
    port: 465,
    secure: true,
    auth: { user: remitente, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

module.exports = { crearTransporte, remitente };
