const path = require('path');
const { MongoClient } = require('mongodb');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

function crearHistorial() {
  const uri = process.env.MONGODB_URI?.trim();
  let client;
  let collection;
  let indice;

  async function preparar() {
    if (!collection) {
      client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
      collection = client.db(process.env.MONGODB_DB || 'agentesautonomos').collection('ejecuciones');
    }
    indice ??= collection.createIndex({ inicio: -1 }).catch((error) => {
      indice = undefined;
      throw error;
    });
    await indice;
  }

  return {
    configurado: Boolean(uri),
    async guardar(ejecucion) {
      if (!uri) return;
      await preparar();
      const { _id, ...datos } = ejecucion;
      await collection.updateOne({ _id }, { $set: datos }, { upsert: true });
    },
    async listar() {
      await preparar();
      return collection.find().sort({ inicio: -1 }).limit(100).toArray();
    },
    async cerrar() {
      await client?.close();
    },
  };
}

module.exports = crearHistorial;
