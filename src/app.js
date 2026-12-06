const express = require('express');
const path = require('path');
const { openTaskStore } = require('./database');
const { crearLogger } = require('./logger');
const { crearMonitoreo } = require('./monitoring');

function createApp({
  dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'tareas.sqlite'),
  logger = crearLogger(),
  monitoreo: opcionesMonitoreo = {}
} = {}) {
  const app = express();
  const tareas = openTaskStore(dbPath);
  app.locals.closeDatabase = tareas.close;
  app.locals.logger = logger;

  const monitoreo = crearMonitoreo({
    logger,
    verificarBaseDeDatos: tareas.ping,
    contarTareas: tareas.count,
    ...opcionesMonitoreo
  });
  app.locals.monitoreo = monitoreo;

  // Monitoreo primero: mide y registra todas las solicitudes (logs JSON con x-request-id).
  app.use(monitoreo.middleware);
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // /health (200 ok / 503 degradado) y /metrics (JSON o ?formato=prometheus)
  monitoreo.rutas(app);

  app.get('/api/tareas', (req, res) => res.json(tareas.list()));

  app.post('/api/tareas', (req, res) => {
    const titulo = typeof req.body?.titulo === 'string' ? req.body.titulo.trim() : '';
    if (!titulo) return res.status(400).json({ error: 'El título es obligatorio' });
    res.status(201).json(tareas.insert(titulo));
  });

  app.patch('/api/tareas/:id', (req, res) => {
    const tarea = tareas.toggle(Number(req.params.id));
    if (!tarea) return res.status(404).json({ error: 'Tarea no encontrada' });
    res.json(tarea);
  });

  app.delete('/api/tareas/:id', (req, res) => {
    const tarea = tareas.remove(parseInt(req.params.id));
    if (!tarea) return res.status(404).json({ error: 'Tarea no encontrada' });
    res.json({ mensaje: 'Tarea eliminada', tarea });
  });

  // Rutas inexistentes en JSON y, al final, el manejador de excepciones no controladas.
  app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));
  app.use(monitoreo.manejadorErrores);

  return app;
}

module.exports = { createApp };
