const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const crearReceptor = require('./recibirProspectos');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const puertoPanel = Number(process.env.DASHBOARD_PORT || 3010);
const clave = randomBytes(24).toString('base64url');
const server = crearReceptor({ clave, puertoPanel }).listen(0, '127.0.0.1', () => {
  const origen = `http://127.0.0.1:${server.address().port}`;
  const tunel = spawn('cloudflared', ['tunnel', '--url', origen, '--no-autoupdate'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  let urlMostrada = false;
  for (const flujo of [tunel.stdout, tunel.stderr]) {
    createInterface({ input: flujo }).on('line', (linea) => {
      const url = linea.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i)?.[0];
      if (url && url !== 'https://api.trycloudflare.com' && !urlMostrada) {
        urlMostrada = true;
        console.log(`URL para ChatGPT Work: ${url}/lote/${clave}`);
      }
      if (/\b(ERR|error)\b|\bfailed to\b/i.test(linea)) console.error(linea);
    });
  }

  for (const senal of ['SIGINT', 'SIGTERM']) {
    process.once(senal, () => tunel.kill());
  }
  tunel.on('error', (error) => {
    console.error(error.code === 'ENOENT' ? 'Instalá cloudflared y volvé a ejecutar el comando.' : error.message);
  });
  tunel.on('close', (codigo, senal) => {
    if (!urlMostrada && !senal) {
      console.error('Cloudflare cerró el túnel antes de generar la URL.');
    }
    process.exitCode = senal ? 0 : codigo || (urlMostrada ? 0 : 1);
    server.close();
  });
});
