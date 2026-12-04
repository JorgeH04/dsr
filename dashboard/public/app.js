/**
 * dashboard/public/app.js
 * -----------------------------------------------------------------------
 * Idéntico en funcionamiento a src/dashboard/public/app.js de arcaheroku
 * — no depende de nada específico de los agentes, así que se reusa tal
 * cual. Pide la lista de agentes al servidor, las agrupa por categoría,
 * abre WebSocket para lanzarlas y ver su log en vivo (incluidas las
 * aprobaciones que piden los agentes por consola).
 * -----------------------------------------------------------------------
 */

const tarjetasContainer = document.getElementById('tarjetas');
const corridasContainer = document.getElementById('corridas');
const categoriaTemplate = document.getElementById('categoria-template');
const tarjetaTemplate = document.getElementById('tarjeta-template');
const corridaTemplate = document.getElementById('corrida-template');

const ORDEN_CATEGORIAS = ['Agentes IA', 'Otras'];

const corridasPorId = new Map();
const automatizacionesPorId = new Map();

let ws = null;
let wsConectado = false;

const panelAgentes = document.getElementById('panel-agentes');
const panelHistorial = document.getElementById('panel-historial');
const botonAgentes = document.getElementById('ver-agentes');
const botonHistorial = document.getElementById('ver-historial');
const panelBusquedas = document.getElementById('panel-busquedas');
const botonBusquedas = document.getElementById('ver-busquedas');
const estadoBusquedas = document.getElementById('estado-busquedas');
const lotesBusquedas = document.getElementById('lotes-busquedas');
const botonEnviarSeleccion = document.getElementById('enviar-seleccion');
const estadoSeleccion = document.getElementById('estado-seleccion');
const corridasBusquedas = document.getElementById('corridas-busquedas');
const categoriasBusquedas = {
  administrativa: document.getElementById('busquedas-administrativa'),
  atencion: document.getElementById('busquedas-atencion'),
};
let categoriaBusqueda = 'administrativa';
const idsSeleccionados = new Set();
let envioSeleccion = null;
let consultaBusquedas = 0;
let vistaBusquedas;
const estadoHistorial = document.getElementById('estado-historial');
const tablaHistorial = document.getElementById('historial-tabla');
const filasHistorial = document.getElementById('historial-filas');
const formatoHistorial = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'medium' });
let consultaHistorial = 0;

function admiteEnvio(fila) {
  return fila.CanalSugerido === 'Email' && Boolean(fila.Email) &&
    ['ConContacto', 'MensajeListo'].includes(fila.Estado);
}

function actualizarSeleccion() {
  botonEnviarSeleccion.disabled = !wsConectado || !idsSeleccionados.size || Boolean(envioSeleccion);
  estadoSeleccion.textContent = envioSeleccion
    ? 'Envío en curso…'
    : `${idsSeleccionados.size} seleccionados · Envío automático por correo`;
}

async function cargarHistorial() {
  const consulta = ++consultaHistorial;
  estadoHistorial.textContent = 'Consultando historial…';
  try {
    const respuesta = await fetch('/api/historial', { cache: 'no-store' });
    const datos = await respuesta.json();
    if (!respuesta.ok) throw new Error(datos.error);
    if (consulta !== consultaHistorial) return;
    filasHistorial.replaceChildren();
    for (const ejecucion of datos) {
      const fila = filasHistorial.insertRow();
      const inicio = formatoHistorial.format(new Date(ejecucion.inicio));
      const fin = ejecucion.fin ? formatoHistorial.format(new Date(ejecucion.fin)) : '—';
      for (const valor of [ejecucion.nombre, ejecucion.estado, inicio, fin, ejecucion.codigoSalida ?? '—']) {
        fila.insertCell().textContent = valor;
      }
    }
    tablaHistorial.hidden = datos.length === 0;
    estadoHistorial.textContent = datos.length ? '' : 'Todavía no hay ejecuciones registradas.';
  } catch (error) {
    if (consulta !== consultaHistorial) return;
    tablaHistorial.hidden = true;
    estadoHistorial.textContent = error.message || 'No se pudo cargar el historial.';
  }
}

async function cargarBusquedas() {
  const consulta = ++consultaBusquedas;
  if (vistaBusquedas === undefined) estadoBusquedas.textContent = 'Cargando prospectos…';
  try {
    const respuesta = await fetch('/api/automations/importar-prospectos/data', { cache: 'no-store' });
    const datos = await respuesta.json();
    if (consulta !== consultaBusquedas || panelBusquedas.hidden) return;
    if (!respuesta.ok && respuesta.status !== 404) throw new Error(datos.error);
    const filas = (datos.sheets?.Prospectos ?? []).filter((fila) => fila.TipoMensaje === categoriaBusqueda);
    const vista = JSON.stringify(filas);
    estadoBusquedas.textContent = filas.length ? '' : 'Todavía no hay prospectos en esta categoría.';
    if (vista === vistaBusquedas) return;
    const disponibles = new Set(filas.filter(admiteEnvio).map((fila) => Number(fila.ID)));
    for (const id of idsSeleccionados) {
      if (!disponibles.has(id)) idsSeleccionados.delete(id);
    }

    const lotes = new Map();
    for (const fila of [...filas].reverse()) {
      const fecha = fila.FechaCarga || 'Sin fecha de carga';
      const clave = fila.LoteImportacion || `anterior:${fecha}`;
      if (!lotes.has(clave)) lotes.set(clave, { fecha, registros: [] });
      lotes.get(clave).registros.push(fila);
    }
    const columnas = [
      ['Empresa', 'Empresa'], ['Provincia', 'Provincia'], ['Localidad', 'Localidad'],
      ['Necesidad', 'Necesidad observada'], ['URLAviso', 'Fuente de la señal'],
      ['CanalSugerido', 'Canal'], ['Email', 'Correo'], ['Formulario', 'Formulario'],
      ['Instagram', 'Instagram'], ['LinkedIn', 'LinkedIn'], ['WhatsApp', 'WhatsApp'],
      ['Estado', 'Estado'],
    ];
    lotesBusquedas.replaceChildren(...Array.from(lotes.values(), ({ fecha, registros }) => {
      const resumen = registros.map((fila) =>
        Object.fromEntries(columnas.map(([campo, titulo]) => [titulo, fila[campo] ?? ''])));
      const cantidad = registros.length === 1 ? '1 prospecto' : `${registros.length} prospectos`;
      return construirTablaDeHoja(`${fecha} · ${cantidad}`, resumen, (indice) => {
        const prospecto = registros[indice];
        if (!admiteEnvio(prospecto)) return document.createTextNode('—');
        const casilla = document.createElement('input');
        casilla.type = 'checkbox';
        casilla.setAttribute('aria-label', `Seleccionar ${prospecto.Empresa}`);
        const id = Number(prospecto.ID);
        casilla.checked = idsSeleccionados.has(id);
        casilla.addEventListener('change', () => {
          if (casilla.checked) idsSeleccionados.add(id);
          else idsSeleccionados.delete(id);
          actualizarSeleccion();
        });
        return casilla;
      });
    }));
    vistaBusquedas = vista;
    actualizarSeleccion();
  } catch (error) {
    if (consulta === consultaBusquedas && !panelBusquedas.hidden) {
      estadoBusquedas.textContent = error.message || 'No se pudieron cargar los prospectos.';
    }
  }
}

function mostrarVista(panel) {
  for (const [vista, boton] of [
    [panelAgentes, botonAgentes], [panelHistorial, botonHistorial], [panelBusquedas, botonBusquedas],
  ]) {
    vista.hidden = vista !== panel;
    boton.setAttribute('aria-pressed', String(vista === panel));
  }
  if (panel === panelHistorial) cargarHistorial();
  if (panel === panelBusquedas) cargarBusquedas();
}

botonAgentes.addEventListener('click', () => mostrarVista(panelAgentes));
botonHistorial.addEventListener('click', () => mostrarVista(panelHistorial));
botonBusquedas.addEventListener('click', () => mostrarVista(panelBusquedas));
document.getElementById('actualizar-historial').addEventListener('click', cargarHistorial);
document.getElementById('actualizar-busquedas').addEventListener('click', cargarBusquedas);
for (const [categoria, boton] of Object.entries(categoriasBusquedas)) {
  boton.addEventListener('click', () => {
    if (categoria === categoriaBusqueda) return;
    categoriaBusqueda = categoria;
    for (const [valor, control] of Object.entries(categoriasBusquedas)) {
      control.setAttribute('aria-pressed', String(valor === categoria));
    }
    idsSeleccionados.clear();
    lotesBusquedas.replaceChildren();
    vistaBusquedas = undefined;
    actualizarSeleccion();
    cargarBusquedas();
  });
}
botonEnviarSeleccion.addEventListener('click', () => {
  if (botonEnviarSeleccion.disabled) return;
  if (idsSeleccionados.size > 100) {
    alert('Seleccioná hasta 100 prospectos por corrida.');
    return;
  }
  envioSeleccion = 'pendiente';
  actualizarSeleccion();
  enviarAlServidor({ type: 'send-selected', ids: [...idsSeleccionados], categoria: categoriaBusqueda });
});
setInterval(() => {
  if (!document.hidden && !panelBusquedas.hidden) cargarBusquedas();
}, 8000);

function conectarWebSocket() {
  ws = new WebSocket(`ws://${location.host}`);

  ws.addEventListener('open', () => {
    wsConectado = true;
    actualizarEstadoBotones();
    actualizarSeleccion();
  });

  ws.addEventListener('close', () => {
    wsConectado = false;
    if (envioSeleccion) envioSeleccion = null;
    actualizarEstadoBotones();
    actualizarSeleccion();
    setTimeout(conectarWebSocket, 1500);
  });

  ws.addEventListener('error', () => {
    ws.close();
  });

  ws.addEventListener('message', (event) => {
    const data = JSON.parse(event.data);

    if (data.type === 'history-updated') {
      if (!panelHistorial.hidden) cargarHistorial();
    } else if (data.type === 'selection-error') {
      envioSeleccion = null;
      actualizarSeleccion();
      estadoSeleccion.textContent = data.message;
    } else if (data.type === 'started') {
      if (data.desdeBusquedas) {
        envioSeleccion = data.runId;
        idsSeleccionados.clear();
        for (const casilla of lotesBusquedas.querySelectorAll('input[type="checkbox"]')) casilla.checked = false;
        actualizarSeleccion();
      }
      crearPanelDeCorrida(data.runId, data.name, data.automationId, data.hasOutput, data.desdeBusquedas);
    } else if (data.type === 'log') {
      agregarLinea(data.runId, data.line, data.stream);
    } else if (data.type === 'finished') {
      marcarFinalizada(data.runId, data.code);
      if (envioSeleccion === data.runId) {
        envioSeleccion = null;
        actualizarSeleccion();
        cargarBusquedas();
      }
    } else if (data.type === 'error') {
      if (data.runId) {
        agregarLinea(data.runId, `ERROR: ${data.message}`, 'stderr');
        marcarFinalizada(data.runId, null, true);
      } else {
        alert(data.message);
      }
    }
  });
}

function actualizarEstadoBotones() {
  document.querySelectorAll('.tarjeta-boton').forEach((boton) => {
    boton.disabled = !wsConectado;
    boton.textContent = wsConectado ? 'Correr' : 'Reconectando...';
  });
}

function enviarAlServidor(mensaje) {
  if (!wsConectado || ws.readyState !== WebSocket.OPEN) {
    alert('Se perdió la conexión con el panel. Esperá un instante a que reconecte (el botón dice "Reconectando...") y probá de nuevo.');
    return;
  }
  ws.send(JSON.stringify(mensaje));
}

function ordenDeCategoria(categorias) {
  return [...categorias].sort((a, b) => {
    const ia = ORDEN_CATEGORIAS.indexOf(a);
    const ib = ORDEN_CATEGORIAS.indexOf(b);
    if (ia === -1 && ib === -1) return a.localeCompare(b);
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
}

async function cargarAutomatizaciones() {
  const respuesta = await fetch('/api/automations');
  const automatizaciones = await respuesta.json();

  const grupos = new Map();
  automatizaciones.forEach((automation) => {
    const categoria = automation.category || 'Otras';
    if (!grupos.has(categoria)) grupos.set(categoria, []);
    grupos.get(categoria).push(automation);
  });

  ordenDeCategoria([...grupos.keys()]).forEach((categoria) => {
    const nodoCategoria = categoriaTemplate.content.cloneNode(true);
    nodoCategoria.querySelector('.categoria-titulo').textContent = categoria;
    const grid = nodoCategoria.querySelector('.tarjetas');

    grupos.get(categoria).forEach((automation) => {
      automatizacionesPorId.set(automation.id, automation);

      const nodo = tarjetaTemplate.content.cloneNode(true);
      nodo.querySelector('.tarjeta-nombre').textContent = automation.name;
      nodo.querySelector('.tarjeta-descripcion').textContent = automation.description;

      if (automation.dataFile) {
        configurarSeccionDeDatos(nodo, automation);
      }

      const boton = nodo.querySelector('.tarjeta-boton');
      if (automation.id === 'importar-prospectos') boton.hidden = true;
      boton.addEventListener('click', () => {
        enviarAlServidor({ type: 'run', automationId: automation.id });
      });

      grid.appendChild(nodo);
    });

    tarjetasContainer.appendChild(nodoCategoria);
  });

  actualizarEstadoBotones();
}

function configurarSeccionDeDatos(nodo, automation) {
  const seccion = nodo.querySelector('.tarjeta-datos');
  seccion.hidden = false;

  nodo.querySelector('.tarjeta-datos-ruta').textContent = `Archivo: ${automation.dataFile}`;
  nodo.querySelector('.tarjeta-datos-info').textContent = automation.dataFileInfo || '';

  const botonVer = nodo.querySelector('.tarjeta-ver-datos');
  const preview = nodo.querySelector('.tarjeta-datos-preview');
  const importa = automation.id === 'importar-prospectos';
  let solicitud = 0;
  let vistaAnterior;

  async function actualizarDatos() {
    const actual = ++solicitud;
    try {
      const respuesta = await fetch(`/api/automations/${automation.id}/data`, { cache: 'no-store' });
      const data = await respuesta.json();
      if (actual !== solicitud || preview.hidden) return;

      if (!respuesta.ok) {
        vistaAnterior = undefined;
        preview.textContent = data.error || 'No se pudo leer el excel.';
        return;
      }

      const hojas = Object.entries(data.sheets);
      const vista = JSON.stringify(hojas);
      if (vista === vistaAnterior) return;
      vistaAnterior = vista;
      preview.replaceChildren(...hojas.map(([nombre, filas]) => construirTablaDeHoja(nombre, filas)));
    } catch (err) {
      if (actual !== solicitud || preview.hidden) return;
      vistaAnterior = undefined;
      preview.textContent = `Error consultando los datos: ${err.message}`;
    }
  }

  function mostrarDatos() {
    preview.hidden = false;
    if (!vistaAnterior) preview.textContent = 'Cargando…';
    actualizarDatos();
  }

  botonVer.addEventListener('click', () => {
    if (importa) mostrarVista(panelBusquedas);
    else if (preview.hidden) mostrarDatos();
    else preview.hidden = true;
  });

  const inputArchivo = nodo.querySelector('.tarjeta-subir-input');
  function mostrarResultado(data) {
    seccion.querySelector('.resultado-importacion').textContent = [
      `Importadas: ${data.importadas} · Duplicadas: ${data.duplicadas} · Sin correo: ${data.sinEmail}`,
      ...data.errores,
    ].join('\n');
  }
  if (importa) {
    botonVer.textContent = 'Ver búsquedas';
    inputArchivo.accept = '.xlsx';
    const plantilla = document.createElement('a');
    plantilla.href = '/api/prospectos/plantilla';
    plantilla.textContent = 'Descargar plantilla';
    const resultado = document.createElement('p');
    resultado.className = 'resultado-importacion';
    resultado.setAttribute('role', 'status');
    resultado.style.whiteSpace = 'pre-line';
    const formulario = document.createElement('form');
    formulario.className = 'importar-work';
    const etiqueta = document.createElement('label');
    etiqueta.htmlFor = 'prospectos-work';
    etiqueta.textContent = 'Resultados de ChatGPT Work (JSON)';
    const entrada = document.createElement('textarea');
    entrada.id = 'prospectos-work';
    entrada.rows = 5;
    entrada.required = true;
    const boton = document.createElement('button');
    boton.type = 'submit';
    boton.className = 'tarjeta-ver-datos';
    boton.textContent = 'Importar resultados';
    formulario.append(etiqueta, entrada, boton);
    formulario.addEventListener('submit', async (event) => {
      event.preventDefault();
      boton.disabled = true;
      resultado.textContent = 'Importando…';
      try {
        const respuesta = await fetch('/api/prospectos/importar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: entrada.value,
        });
        const data = await respuesta.json();
        if (!respuesta.ok) throw new Error(data.error);
        mostrarResultado(data);
        if (!data.errores.length) entrada.value = '';
      } catch (error) {
        resultado.textContent = error.message;
      } finally {
        boton.disabled = false;
      }
    });
    seccion.append(plantilla, formulario, resultado);
  } else if (automation.dataFile === 'data/prospectos.xlsx') {
    inputArchivo.closest('label').hidden = true;
  }
  inputArchivo.addEventListener('change', async () => {
    const archivo = inputArchivo.files[0];
    if (!archivo) return;

    const formData = new FormData();
    formData.append('file', archivo);

    try {
      const respuesta = await fetch(`/api/automations/${automation.id}/upload`, {
        method: 'POST',
        body: formData,
      });
      const data = await respuesta.json();

      if (!respuesta.ok) {
        alert(data.error || 'No se pudo subir el excel.');
        return;
      }

      if (importa) {
        mostrarResultado(data);
      } else {
        alert(`Excel actualizado: ${data.filePath}`);
        if (!preview.hidden) actualizarDatos();
      }
    } catch (err) {
      alert(`Error subiendo el archivo: ${err.message}`);
    } finally {
      inputArchivo.value = '';
    }
  });
}

function construirTablaDeHoja(nombreHoja, filas, crearCasilla) {
  const contenedor = document.createElement('div');
  contenedor.className = 'hoja-preview';

  const titulo = document.createElement('h4');
  titulo.textContent = nombreHoja;
  contenedor.appendChild(titulo);

  if (filas.length === 0) {
    const vacio = document.createElement('p');
    vacio.className = 'hoja-vacia';
    vacio.textContent = '(sin filas de datos)';
    contenedor.appendChild(vacio);
    return contenedor;
  }

  const tabla = document.createElement('table');
  const columnas = Object.keys(filas[0]);

  const filaEncabezado = document.createElement('tr');
  if (crearCasilla) {
    const encabezado = document.createElement('th');
    encabezado.textContent = 'Enviar';
    filaEncabezado.appendChild(encabezado);
  }
  columnas.forEach((col) => {
    const th = document.createElement('th');
    th.textContent = col;
    filaEncabezado.appendChild(th);
  });
  tabla.appendChild(filaEncabezado);

  filas.forEach((fila, indice) => {
    const tr = document.createElement('tr');
    if (crearCasilla) tr.insertCell().appendChild(crearCasilla(indice));
    columnas.forEach((col) => {
      const td = document.createElement('td');
      td.textContent = fila[col];
      tr.appendChild(td);
    });
    tabla.appendChild(tr);
  });

  contenedor.appendChild(tabla);
  return contenedor;
}

function crearPanelDeCorrida(runId, nombre, automationId, hasOutput, desdeBusquedas) {
  const nodo = corridaTemplate.content.cloneNode(true);
  const articulo = nodo.querySelector('.corrida');

  articulo.querySelector('.corrida-nombre').textContent = nombre;
  const log = articulo.querySelector('.corrida-log');
  const estado = articulo.querySelector('.corrida-estado');
  const botonDetener = articulo.querySelector('.corrida-detener');
  const linkDescargar = articulo.querySelector('.corrida-descargar');
  const form = articulo.querySelector('.corrida-stdin-form');
  const input = articulo.querySelector('.corrida-stdin-input');

  linkDescargar.href = `/api/automations/${automationId}/output`;

  botonDetener.addEventListener('click', () => {
    enviarAlServidor({ type: 'stop', runId });
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    enviarAlServidor({ type: 'stdin', runId, text: input.value });
    input.value = '';
  });

  (desdeBusquedas ? corridasBusquedas : corridasContainer).prepend(articulo);
  corridasPorId.set(runId, { articulo, log, estado, botonDetener, linkDescargar, automationId, hasOutput });
}

function agregarLinea(runId, texto, stream) {
  const corrida = corridasPorId.get(runId);
  if (!corrida) return;

  const linea = document.createElement('div');
  if (stream === 'stderr') linea.className = 'stderr';
  linea.textContent = texto;

  corrida.log.appendChild(linea);
  corrida.log.scrollTop = corrida.log.scrollHeight;
}

function marcarFinalizada(runId, code, huboError = false) {
  const corrida = corridasPorId.get(runId);
  if (!corrida) return;

  corrida.estado.textContent = huboError
    ? 'error'
    : code === 0
    ? 'terminado (ok)'
    : `terminado (código ${code})`;
  corrida.estado.className = `corrida-estado ${huboError || code !== 0 ? 'error' : 'ok'}`;
  corrida.botonDetener.disabled = true;

  if (!huboError && code === 0 && corrida.hasOutput) {
    corrida.linkDescargar.hidden = false;
  }
}

conectarWebSocket();
cargarAutomatizaciones();
