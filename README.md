# Panel de prospección

La búsqueda se hace en ChatGPT Work. El panel recibe los resultados, los
agrega al histórico y permite preparar borradores y enviar correos aprobados.

Para instalar las dependencias y levantar el panel, ejecutá `npm install` y
`npm run dev` (`npm.cmd` en PowerShell si la ejecución de scripts está bloqueada).

### Entregar el rastrillaje desde ChatGPT Work

Iniciá el panel con `npm run dev` y abrí ChatGPT Work en la aplicación de
escritorio con acceso al navegador local. Agregá esta instrucción al final
de tu pedido de búsqueda, ajustando el puerto si cambiaste `DASHBOARD_PORT`.

> Cuando termines el rastrillaje, usá mi navegador local para abrir
> http://localhost:3010/empleos. En Prospección → Importar prospectos, completá
> Resultados de ChatGPT Work (JSON) con el lote y pulsá Importar resultados.
> Usá un objeto con una clave prospectos que contenga hasta 100 objetos por
> lote. Cada objeto debe tener Empresa, TipoSenal, Necesidad, URLAviso
> (enlace a la evidencia) y Servicio (automatización propuesta). Cuando
> tengas datos verificados, incluí Provincia, Localidad, Web, Email,
> FuenteContacto, Formulario, Instagram, LinkedIn, Facebook o WhatsApp.
> Usá valores de texto e incluí FuenteContacto si cargás un Email.
> Omití los campos desconocidos. Tomá los sitios consultados como fuentes
> de datos. Informame cuántos se importaron, cuántos eran duplicados y
> qué filas tuvieron errores.

El panel valida los resultados y escribe directamente en el histórico que
leen los scripts. Esta carga no llama a la API de OpenAI ni aprueba envíos.
El envío se inicia desde la pestaña Búsquedas.

### Entregar desde Work en la nube mediante un túnel

Con el panel local encendido y `cloudflared` instalado, ejecutá
`npm run tunel:prospectos` (`npm.cmd` en PowerShell si corresponde).
El comando muestra un enlace HTTPS privado y temporal. Mantené
el comando y el panel abiertos durante la corrida.

En el pedido a Work, reemplazá el paso de abrir localhost por este:

> Al terminar la búsqueda, abrí la URL HTTPS que te pasé. En el formulario
> Importar prospectos en Megadev, ingresá el lote
> JSON con la clave prospectos. Pulsá Importar resultados y leé la
> respuesta para informar cuántos registros se importaron, cuántos eran
> duplicados y qué filas dieron error. Limitá la acción a cargar el lote.

El túnel expone únicamente el formulario de recepción. El formulario
reenvía el lote al importador del panel local. Al cerrar el comando,
se desactiva el enlace. Al abrirlo de nuevo se genera otro.

### Historial del panel

Guardá la URI de Atlas en `MONGODB_URI` en el `.env` local y reiniciá el
panel con `npm run dev`. Por defecto se usa la base `agentesautonomos`.
Podés definir `MONGODB_DB` para usar otro nombre. El usuario de Atlas
necesita permisos de lectura y escritura en esa base.

La pestaña **Historial** muestra las últimas 100 ejecuciones iniciadas
desde el panel, con su estado, fechas y código de salida. Los mensajes y
los logs de la consola en vivo quedan fuera del historial.


### Revisar y enviar

En **Búsquedas**, marcá los prospectos y pulsá **Enviar seleccionados**.
El envío usa la configuración `PROSPECCION_SMTP_*` del `.env`. El texto
se elige entre dos plantillas fijas según la clasificación y el saludo
se calcula al momento del envío con la hora de Argentina. El envío
registra en `data/prospectos.xlsx` la versión que utilizó.

Usá **Enviar aprobados (SIMULACRO)** para revisar el lote antes de enviarlo.
Los contactos por redes quedan para seguimiento manual.

## Informes de inversiones

Desde http://localhost:3010, **Empleos** abre el panel de prospección y
**Inversiones** abre la biblioteca de informes. Cada informe guarda título,
fecha de investigación, texto completo y fuentes en `data/informes-inversiones`.

Si usás Work con acceso al navegador local, agregá esto a tu pedido:

> Cuando termines la investigación, abrí http://localhost:3010/inversiones
> en mi navegador local. Completá el título, la fecha, el informe completo
> y los enlaces de las fuentes (uno por línea). Pulsá Guardar informe y
> confirmame el título y el enlace guardado.

### Leer informes desde el chat de asesoría

1. En otra terminal, iniciá `npm run mcp:inversiones` (`npm.cmd` en PowerShell
   si corresponde). El servidor usa `http://127.0.0.1:3011/mcp` y comparte
   los informes con el panel.
2. Configurá un [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)
   con esa URL como upstream y asocialo al espacio de ChatGPT donde vas a usarlo.
   Mantené en ejecución el servidor MCP y el cliente del túnel.
3. En ChatGPT web, agregá un [servidor MCP personalizado](https://help.openai.com/es-419/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)
   llamado **Inversiones**, elegí **Tunnel** y seleccioná el túnel.
   La disponibilidad depende del plan y los permisos del espacio.
4. En el chat de asesoría, seleccioná el plugin y pedí: «Buscá el informe
   [título o fecha], leelo completo y usalo como contexto para seguir».

Si Work tiene acceso al plugin con permisos de escritura, también podés
pedirle que use `guardar_informe` al terminar. La investigación profunda en
ChatGPT usa apps personalizadas para lectura, así que para guardar podés
usar el formulario con el navegador local o invocar la herramienta desde
una conversación que admita escritura.
