const { createApp } = require('./app');
const PORT = process.env.PORT || 3000;
const app = createApp();
const { logger } = app.locals;

const server = app.listen(PORT, () => {
  logger.info('Servidor iniciado', { puerto: server.address().port, entorno: process.env.NODE_ENV || 'development' });
});
server.on('close', app.locals.closeDatabase);

// Apagado ordenado: Docker envía SIGTERM al detener el contenedor.
function apagar(senal) {
  logger.info('Apagando el servidor', { senal });
  server.close(() => logger.info('Servidor detenido'));
}
process.once('SIGTERM', apagar);
process.once('SIGINT', apagar);

module.exports = server;
module.exports.apagar = apagar;
