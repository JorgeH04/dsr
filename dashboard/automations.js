/**
 * dashboard/automations.js
 * -----------------------------------------------------------------------
 * Lista de agentes disponibles en el panel — mismo formato que ya usás
 * en arcaheroku, con UN campo nuevo: "args" (opcional), porque a
 * diferencia de tus scripts deterministas, algunos de estos agentes
 * necesitan un argumento de línea de comandos (ej. qué misión correr).
 *
 * "script": ruta relativa a la raíz del proyecto (agente-autonomo/).
 * "args": array de argumentos que se le pasan al script, en orden
 *   (equivalente a "node scripts/runAgent.js negociarAuto" → args: ['negociarAuto']).
 * "dataFile" / "dataFileInfo" / "outputFile": igual que en arcaheroku.
 * -----------------------------------------------------------------------
 */

module.exports = [
  {
    id: 'importar-prospectos',
    name: 'Importar prospectos',
    description: 'Importá un lote de ChatGPT Work o subí una planilla. Los prospectos válidos se agregan al histórico.',
    dataFile: 'data/prospectos.xlsx',
    dataFileInfo: 'Descargá la plantilla y conservá los encabezados. Las empresas sin correo quedan para seguimiento manual.',
    category: 'Prospección',
  },
  {
    id: 'prospeccion-mensajes',
    name: 'Preparar borradores con plantilla',
    description: 'Prepara borradores de atención con IA o automatización administrativa según la clasificación.',
    script: 'scripts/runProspectarMensajes.js',
    outputFile: 'data/prospectos.xlsx',
    category: 'Prospección',
  },
  {
    id: 'prospeccion-enviar-simulacro',
    name: 'Prospección · Enviar aprobados (SIMULACRO)',
    description: 'Muestra los destinatarios y los asuntos de los correos aprobados antes de enviarlos.',
    script: 'scripts/runProspectarEnviar.js',
    args: ['--simular'],
    category: 'Prospección',
  },
  {
    id: 'prospeccion-enviar',
    name: 'Prospección · Enviar aprobados por email',
    description: 'Envía los correos aprobados por Zoho y registra el resultado en el histórico.',
    script: 'scripts/runProspectarEnviar.js',
    dataFile: 'data/prospectos.xlsx',
    dataFileInfo: 'Se envían las filas con Estado = MensajeListo, Aprobado = SI y CanalSugerido = Email.',
    outputFile: 'data/prospectos.xlsx',
    category: 'Prospección',
  },
];
