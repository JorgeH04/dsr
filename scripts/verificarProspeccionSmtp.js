require('dotenv').config();

const { crearTransporte, remitente } = require('../helpers/prospeccionSmtp');

async function verificar() {
  const transporte = crearTransporte();
  try {
    await transporte.verify();
    console.log(`Conexión TLS y autenticación SMTP correctas para ${remitente}.`);
  } finally {
    transporte.close();
  }
}

verificar().catch((error) => {
  console.error(error.code ? `Falló la verificación SMTP (${error.code}).` : error.message);
  process.exitCode = 1;
});
