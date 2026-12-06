const request = require('supertest');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createApp } = require('../src/app');
const { crearLogger } = require('../src/logger');
const { crearMonitoreo, percentil } = require('../src/monitoring');

function loggerEnMemoria() {
  const lineas = [];
  const logger = crearLogger({ silencioso: false, nivelMinimo: 'debug', salida: l => lineas.push(JSON.parse(l)) });
  return { logger, lineas };
}

describe('logger JSON', () => {
  test('escribe una línea JSON con ts, nivel, servicio y datos', () => {
    const { logger, lineas } = loggerEnMemoria();
    logger.info('hola', { ruta: '/x' });
    expect(lineas[0]).toMatchObject({ nivel: 'info', servicio: 'tareas-api', mensaje: 'hola', ruta: '/x' });
    expect(new Date(lineas[0].ts).toString()).not.toBe('Invalid Date');
  });

  test('respeta el nivel mínimo y el modo silencioso', () => {
    const lineas = [];
    const logger = crearLogger({ silencioso: false, nivelMinimo: 'warn', salida: l => lineas.push(l) });
    logger.debug('no');
    logger.info('no');
    logger.warn('sí');
    logger.error('sí');
    expect(lineas).toHaveLength(2);

    const mudo = [];
    crearLogger({ silencioso: true, salida: l => mudo.push(l) }).error('nada');
    expect(mudo).toHaveLength(0);
  });

  test('usa info si el nivel mínimo no existe y escribe en stdout por defecto', () => {
    const escribir = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    crearLogger({ silencioso: false, nivelMinimo: 'inventado' }).info('stdout');
    expect(escribir).toHaveBeenCalledWith(expect.stringContaining('"mensaje":"stdout"'));
    escribir.mockRestore();
  });
});

describe('percentil', () => {
  test('calcula el p95 y devuelve 0 sin datos', () => {
    expect(percentil([], 95)).toBe(0);
    const valores = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentil(valores, 95)).toBe(95);
  });
});

describe('monitoreo integrado en la API', () => {
  let app;
  let directorio;
  let lineas;

  beforeEach(() => {
    directorio = mkdtempSync(join(tmpdir(), 'monitoreo-'));
    const memoria = loggerEnMemoria();
    lineas = memoria.lineas;
    app = createApp({ dbPath: join(directorio, 'tareas.sqlite'), logger: memoria.logger });
  });

  afterEach(() => {
    app.locals.closeDatabase();
    rmSync(directorio, { recursive: true, force: true });
  });

  test('/health informa versión, entorno y base de datos', async () => {
    const r = await request(app).get('/health').expect(200);
    expect(r.body).toMatchObject({ estado: 'ok', verificaciones: { baseDeDatos: 'ok' } });
    expect(r.body.version).toBeDefined();
    expect(typeof r.body.verificaciones.memoriaMB).toBe('number');
  });

  test('cada solicitud genera un log JSON con x-request-id', async () => {
    const r = await request(app).get('/api/tareas').set('x-request-id', 'abc-123').expect(200);
    expect(r.headers['x-request-id']).toBe('abc-123');
    const log = lineas.find(l => l.mensaje === 'solicitud');
    expect(log).toMatchObject({ nivel: 'info', idSolicitud: 'abc-123', metodo: 'GET', estado: 200 });
    expect(typeof log.ms).toBe('number');
  });

  test('genera un x-request-id si no viene en la solicitud', async () => {
    const r = await request(app).get('/health');
    expect(r.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('/metrics separa errores 4xx, cuenta por ruta y mide latencia', async () => {
    await request(app).post('/api/tareas').send({ titulo: 'Medir' }).expect(201);
    await request(app).post('/api/tareas').send({}).expect(400);
    await request(app).get('/no-existe').expect(404);
    const r = await request(app).get('/metrics').expect(200);
    expect(r.body).toMatchObject({ errores5xx: 0, errores4xx: 2, tareas: 1, alertasActivas: [] });
    expect(r.body.porRuta['/api/tareas']).toBe(2);
    expect(r.body.porClase['4xx']).toBe(2);
    expect(r.body.latenciaMs).toEqual(expect.objectContaining({ promedio: expect.any(Number), p95: expect.any(Number) }));
    expect(lineas.some(l => l.nivel === 'warn' && l.estado === 400)).toBe(true);
  });

  test('/metrics?formato=prometheus devuelve texto Prometheus', async () => {
    const r = await request(app).get('/metrics?formato=prometheus').expect(200);
    expect(r.headers['content-type']).toMatch(/text\/plain/);
    expect(r.text).toContain('tareas_solicitudes_total');
    expect(r.text).toContain('tareas_alertas_activas 0');
  });

  test('una ruta inexistente responde 404 en JSON', async () => {
    const r = await request(app).get('/api/nada').expect(404);
    expect(r.body.error).toBe('Ruta no encontrada');
  });
});

describe('estado degradado y excepciones', () => {
  let directorio;
  beforeEach(() => { directorio = mkdtempSync(join(tmpdir(), 'degradado-')); });
  afterEach(() => rmSync(directorio, { recursive: true, force: true }));

  test('/health responde 503 degradado si la base de datos falla', async () => {
    const { logger, lineas } = loggerEnMemoria();
    const app = createApp({
      dbPath: join(directorio, 't.sqlite'),
      logger,
      monitoreo: {
        verificarBaseDeDatos: () => { throw new Error('disco lleno'); },
        contarTareas: () => { throw new Error('disco lleno'); }
      }
    });
    const r = await request(app).get('/health').expect(503);
    expect(r.body).toMatchObject({ estado: 'degradado', verificaciones: { baseDeDatos: 'error' } });
    const m = await request(app).get('/metrics').expect(200);
    expect(m.body.tareas).toBeNull();
    expect(lineas.some(l => l.mensaje === 'Falló la verificación de la base de datos')).toBe(true);
    app.locals.closeDatabase();
  });

  test('/health también se degrada si la verificación devuelve false', async () => {
    const app = createApp({ dbPath: join(directorio, 't.sqlite'), monitoreo: { verificarBaseDeDatos: () => false } });
    await request(app).get('/health').expect(503);
    app.locals.closeDatabase();
  });

  test('una excepción no controlada responde 500 JSON y queda en el log', async () => {
    const { logger, lineas } = loggerEnMemoria();
    const app = createApp({ dbPath: join(directorio, 't.sqlite'), logger });
    app.locals.closeDatabase(); // la base cerrada provoca un error real en la ruta
    const r = await request(app).get('/api/tareas').expect(500);
    expect(r.body).toEqual({ error: 'Error interno del servidor', idSolicitud: expect.any(String) });
    expect(lineas.some(l => l.mensaje === 'Excepción no controlada' && l.stack)).toBe(true);
    expect(lineas.some(l => l.mensaje === 'Alerta disparada' && l.alerta === 'errores-5xx')).toBe(true);
  });
});

describe('alertas', () => {
  function monitoreoDePrueba(opciones = {}) {
    const { logger, lineas } = loggerEnMemoria();
    let reloj = 1_000_000;
    const enviar = jest.fn().mockResolvedValue({ ok: true });
    const monitoreo = crearMonitoreo({ logger, enviar, ahora: () => reloj, umbralErrores5xx: 2, ...opciones });
    return { monitoreo, lineas, enviar, avanzar: ms => { reloj += ms; } };
  }

  function simular(monitoreo, estado) {
    const eventos = {};
    const res = { statusCode: estado, set: jest.fn(), on: (nombre, fn) => { eventos[nombre] = fn; } };
    const req = { get: () => undefined, method: 'GET', path: '/x', originalUrl: '/x' };
    monitoreo.middleware(req, res, () => {});
    eventos.finish();
  }

  test('errores-5xx se dispara al pasar el umbral, notifica al webhook y se resuelve tras un minuto', async () => {
    const { monitoreo, lineas, enviar, avanzar } = monitoreoDePrueba({ webhookUrl: 'https://hook.test' });
    simular(monitoreo, 500);
    expect(monitoreo.metricas().alertasActivas).toHaveLength(0);
    simular(monitoreo, 503);
    expect(monitoreo.metricas().alertasActivas.map(a => a.nombre)).toEqual(['errores-5xx']);
    await Promise.resolve();
    expect(enviar).toHaveBeenCalledWith('https://hook.test', expect.objectContaining({ content: expect.stringContaining('[DISPARADA] errores-5xx') }));

    avanzar(61_000);
    expect(monitoreo.metricas().alertasActivas).toHaveLength(0);
    expect(lineas.some(l => l.mensaje === 'Alerta resuelta' && l.alerta === 'errores-5xx')).toBe(true);
  });

  test('latencia-alta se dispara cuando el p95 supera el umbral', () => {
    const { monitoreo } = monitoreoDePrueba({ umbralLatenciaMs: -1 });
    simular(monitoreo, 200);
    expect(monitoreo.metricas().alertasActivas.map(a => a.nombre)).toContain('latencia-alta');
  });

  test('un webhook caído no rompe la app y queda registrado', async () => {
    const { logger, lineas } = loggerEnMemoria();
    const enviar = jest.fn().mockRejectedValue(new Error('sin red'));
    const monitoreo = crearMonitoreo({ logger, enviar, webhookUrl: 'https://hook.test', umbralErrores5xx: 1 });
    simular(monitoreo, 500);
    await new Promise(resolve => setImmediate(resolve));
    expect(lineas.some(l => l.mensaje === 'No se pudo enviar la alerta al webhook')).toBe(true);
  });

  test('funciona con los valores por defecto', () => {
    const { logger } = loggerEnMemoria();
    const monitoreo = crearMonitoreo({ logger });
    expect(monitoreo.estadoSalud().codigo).toBe(200);
    expect(monitoreo.metricas().tareas).toBe(0);
  });
});

test('el servidor se apaga de forma ordenada al recibir SIGTERM', async () => {
  const directorio = mkdtempSync(join(tmpdir(), 'apagado-'));
  const entorno = process.env;
  process.env = { ...entorno, PORT: '0', DB_PATH: join(directorio, 't.sqlite') };
  let server;
  jest.isolateModules(() => { server = require('../src/server'); });
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
  const cerrado = new Promise(resolve => server.once('close', resolve));
  server.apagar('SIGTERM');
  await cerrado;
  expect(server.listening).toBe(false);
  process.env = entorno;
  rmSync(directorio, { recursive: true, force: true });
});
