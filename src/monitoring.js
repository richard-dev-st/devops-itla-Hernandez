// Monitoreo de la API: métricas, /health, /metrics y alertas simples.
const { randomUUID } = require('node:crypto');
const { version } = require('../package.json');

const VENTANA_ERRORES_MS = 60_000; // errores 5xx contados en el último minuto
const MUESTRAS_LATENCIA = 100; // p95 calculado sobre las últimas 100 solicitudes

function percentil(valores, p) {
  if (valores.length === 0) return 0;
  const ordenados = [...valores].sort((a, b) => a - b);
  const indice = Math.min(ordenados.length - 1, Math.ceil((p / 100) * ordenados.length) - 1);
  return ordenados[indice];
}

function crearMonitoreo({
  logger,
  verificarBaseDeDatos = () => true,
  contarTareas = () => 0,
  umbralErrores5xx = Number(process.env.ALERTA_ERRORES_5XX || 1),
  umbralLatenciaMs = Number(process.env.ALERTA_LATENCIA_MS || 1000),
  webhookUrl = process.env.ALERTA_WEBHOOK_URL,
  enviar = (url, cuerpo) => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo)
  }),
  ahora = () => Date.now()
}) {
  const inicio = ahora();
  const m = {
    solicitudes: 0,
    errores5xx: 0,
    errores4xx: 0,
    porRuta: {},
    porClase: { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 },
    latencias: [],
    latenciaMax: 0,
    marcasErrores: []
  };
  const alertasActivas = new Map();

  function notificar(evento, alerta) {
    const datos = { alerta: alerta.nombre, detalle: alerta.detalle, evento };
    if (evento === 'disparada') logger.error('Alerta disparada', datos);
    else logger.warn('Alerta resuelta', datos);
    if (!webhookUrl) return;
    const texto = `[${evento.toUpperCase()}] ${alerta.nombre}: ${alerta.detalle}`;
    Promise.resolve()
      .then(() => enviar(webhookUrl, { content: texto, text: texto }))
      .catch(error => logger.warn('No se pudo enviar la alerta al webhook', { error: error.message }));
  }

  function evaluarAlertas() {
    const t = ahora();
    m.marcasErrores = m.marcasErrores.filter(marca => t - marca < VENTANA_ERRORES_MS);
    const p95 = percentil(m.latencias, 95);
    const reglas = [
      {
        nombre: 'errores-5xx',
        activa: m.marcasErrores.length >= umbralErrores5xx,
        detalle: `${m.marcasErrores.length} errores 5xx en el último minuto (umbral ${umbralErrores5xx})`
      },
      {
        nombre: 'latencia-alta',
        activa: m.latencias.length > 0 && p95 > umbralLatenciaMs,
        detalle: `latencia p95 de ${p95} ms (umbral ${umbralLatenciaMs} ms)`
      }
    ];
    for (const regla of reglas) {
      if (regla.activa && !alertasActivas.has(regla.nombre)) {
        alertasActivas.set(regla.nombre, { nombre: regla.nombre, detalle: regla.detalle, desde: new Date(t).toISOString() });
        notificar('disparada', regla);
      } else if (!regla.activa && alertasActivas.has(regla.nombre)) {
        alertasActivas.delete(regla.nombre);
        notificar('resuelta', regla);
      }
    }
  }

  function middleware(req, res, next) {
    const idSolicitud = req.get('x-request-id') || randomUUID();
    req.idSolicitud = idSolicitud;
    res.set('x-request-id', idSolicitud);
    const t0 = process.hrtime.bigint();
    m.solicitudes++;

    res.on('finish', () => {
      const ms = Number((process.hrtime.bigint() - t0) / 1_000_000n);
      const estado = res.statusCode;
      const clase = `${Math.floor(estado / 100)}xx`;
      const ruta = req.route ? req.baseUrl + req.route.path : req.path;
      m.porClase[clase] = (m.porClase[clase] || 0) + 1;
      m.porRuta[ruta] = (m.porRuta[ruta] || 0) + 1;
      m.latencias.push(ms);
      if (m.latencias.length > MUESTRAS_LATENCIA) m.latencias.shift();
      m.latenciaMax = Math.max(m.latenciaMax, ms);
      if (estado >= 500) {
        m.errores5xx++;
        m.marcasErrores.push(ahora());
      } else if (estado >= 400) {
        m.errores4xx++;
      }
      const nivel = estado >= 500 ? 'error' : estado >= 400 ? 'warn' : 'info';
      logger[nivel]('solicitud', { idSolicitud, metodo: req.method, ruta: req.originalUrl, estado, ms });
      evaluarAlertas();
    });
    next();
  }

  function estadoSalud() {
    let baseDeDatos = 'ok';
    try {
      if (!verificarBaseDeDatos()) baseDeDatos = 'error';
    } catch (error) {
      baseDeDatos = 'error';
      logger.error('Falló la verificación de la base de datos', { error: error.message });
    }
    const memoria = process.memoryUsage();
    const cuerpo = {
      estado: baseDeDatos === 'ok' ? 'ok' : 'degradado',
      version,
      entorno: process.env.NODE_ENV || 'development',
      segundosActivo: Math.round((ahora() - inicio) / 1000),
      verificaciones: {
        baseDeDatos,
        memoriaMB: Math.round(memoria.rss / 1024 / 1024)
      }
    };
    return { codigo: baseDeDatos === 'ok' ? 200 : 503, cuerpo };
  }

  function metricas() {
    evaluarAlertas();
    const suma = m.latencias.reduce((total, ms) => total + ms, 0);
    let tareas = null;
    try {
      tareas = contarTareas();
    } catch (error) {
      logger.error('No se pudieron contar las tareas', { error: error.message });
    }
    return {
      solicitudes: m.solicitudes,
      errores: m.errores5xx,
      errores5xx: m.errores5xx,
      errores4xx: m.errores4xx,
      porClase: m.porClase,
      porRuta: m.porRuta,
      latenciaMs: {
        promedio: m.latencias.length ? Math.round(suma / m.latencias.length) : 0,
        p95: percentil(m.latencias, 95),
        maxima: m.latenciaMax
      },
      memoriaMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
      tareas,
      segundosActivo: Math.round((ahora() - inicio) / 1000),
      alertasActivas: [...alertasActivas.values()]
    };
  }

  function formatoPrometheus(datos) {
    const lineas = [
      '# HELP tareas_solicitudes_total Solicitudes HTTP atendidas',
      '# TYPE tareas_solicitudes_total counter',
      `tareas_solicitudes_total ${datos.solicitudes}`,
      '# HELP tareas_errores_5xx_total Respuestas con error del servidor',
      '# TYPE tareas_errores_5xx_total counter',
      `tareas_errores_5xx_total ${datos.errores5xx}`,
      '# HELP tareas_errores_4xx_total Respuestas con error del cliente',
      '# TYPE tareas_errores_4xx_total counter',
      `tareas_errores_4xx_total ${datos.errores4xx}`,
      '# HELP tareas_latencia_p95_ms Latencia p95 en milisegundos',
      '# TYPE tareas_latencia_p95_ms gauge',
      `tareas_latencia_p95_ms ${datos.latenciaMs.p95}`,
      '# HELP tareas_total Tareas guardadas',
      '# TYPE tareas_total gauge',
      `tareas_total ${datos.tareas ?? 0}`,
      '# HELP tareas_alertas_activas Alertas activas',
      '# TYPE tareas_alertas_activas gauge',
      `tareas_alertas_activas ${datos.alertasActivas.length}`
    ];
    return lineas.join('\n') + '\n';
  }

  function rutas(app) {
    app.get('/health', (req, res) => {
      const { codigo, cuerpo } = estadoSalud();
      res.status(codigo).json(cuerpo);
    });
    app.get('/metrics', (req, res) => {
      const datos = metricas();
      if (req.query.formato === 'prometheus') {
        return res.type('text/plain; version=0.0.4').send(formatoPrometheus(datos));
      }
      res.json(datos);
    });
  }

  // Último middleware: cualquier excepción no controlada responde JSON y queda en el log.
  // eslint-disable-next-line no-unused-vars
  function manejadorErrores(error, req, res, next) {
    logger.error('Excepción no controlada', {
      idSolicitud: req.idSolicitud,
      ruta: req.originalUrl,
      error: error.message,
      stack: error.stack
    });
    res.status(500).json({ error: 'Error interno del servidor', idSolicitud: req.idSolicitud });
  }

  return { middleware, rutas, manejadorErrores, metricas, estadoSalud, evaluarAlertas };
}

module.exports = { crearMonitoreo, percentil };
