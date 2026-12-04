const express = require('express');
const informes = require('../helpers/informesInversiones');

const router = express.Router();

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(req.hostname)) {
    return res.status(403).json({ error: 'Usá el panel desde esta computadora.' });
  }
  next();
});

function responder(accion, estado = 200) {
  return async (req, res, next) => {
    try {
      const resultado = await accion(req);
      if (resultado === null) return res.status(404).json({ error: 'Informe no encontrado.' });
      res.status(estado).json(resultado);
    } catch (error) {
      next(error);
    }
  };
}

router.get('/', responder(() => informes.listar()));
router.get('/:id', responder((req) => informes.leer(req.params.id)));
router.post('/', express.json({ limit: '4mb' }), responder((req) => informes.guardar(req.body), 201));
router.use((error, req, res, next) => {
  if (error instanceof RangeError) return res.status(400).json({ error: error.message });
  if (error.status === 400) return res.status(400).json({ error: 'El JSON del informe no es válido.' });
  if (error.status === 413) return res.status(413).json({ error: 'El informe supera el tamaño permitido.' });
  console.error(error);
  res.status(500).json({ error: 'No se pudo acceder a los informes.' });
});

module.exports = router;
