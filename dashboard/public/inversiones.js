const form = document.querySelector('#nuevo');
const estado = document.querySelector('#estado');
const lista = document.querySelector('#informes');
const detalle = document.querySelector('#informe');

async function api(ruta = '', opciones) {
  const respuesta = await fetch('/api/inversiones/informes' + ruta, opciones);
  const datos = await respuesta.json();
  if (!respuesta.ok) throw new Error(datos.error);
  return datos;
}

function elemento(etiqueta, texto) {
  const nodo = document.createElement(etiqueta);
  nodo.textContent = texto;
  return nodo;
}

async function listar() {
  const informes = await api();
  lista.replaceChildren(...informes.map(({ id, titulo, fecha }) => {
    const fila = elemento('li', '');
    const enlace = elemento('a', fecha + ' · ' + titulo);
    enlace.href = '#informe=' + id;
    fila.append(enlace);
    return fila;
  }));
  if (!informes.length) lista.append(elemento('li', 'Todavía no hay informes.'));
}

async function mostrar() {
  const hash = location.hash;
  detalle.hidden = true;
  if (!hash.startsWith('#informe=')) return;
  const informe = await api('/' + encodeURIComponent(hash.slice(9)));
  if (hash !== location.hash) return;
  const fuentes = elemento('ul', '');
  for (const url of informe.fuentes) {
    const entrada = elemento('li', '');
    const enlace = elemento('a', url);
    enlace.href = url;
    enlace.target = '_blank';
    enlace.rel = 'noopener noreferrer';
    entrada.append(enlace);
    fuentes.append(entrada);
  }
  detalle.replaceChildren(elemento('h2', informe.titulo), elemento('time', informe.fecha),
    elemento('p', informe.texto), elemento('h3', 'Fuentes'), fuentes);
  detalle.hidden = false;
  detalle.scrollIntoView({ block: 'nearest' });
}

function error(fallo) {
  estado.textContent = fallo.message;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const boton = form.querySelector('button');
  boton.disabled = true;
  estado.textContent = 'Guardando…';
  try {
    const datos = Object.fromEntries(new FormData(form));
    datos.fuentes = datos.fuentes.split(/\r?\n/).map((url) => url.trim()).filter(Boolean);
    const { id } = await api('', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datos)
    });
    form.reset();
    estado.textContent = 'Informe guardado.';
    location.hash = 'informe=' + id;
    await listar();
  } catch (fallo) {
    error(fallo);
  } finally {
    boton.disabled = false;
  }
});

window.addEventListener('hashchange', () => mostrar().catch(error));
listar().catch(error);
mostrar().catch(error);
