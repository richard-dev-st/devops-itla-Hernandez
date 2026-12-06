const request = require('supertest');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createApp } = require('../src/app');

describe('API de tareas', () => {
  let app;
  let directory;
  let dbPath;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'tareas-'));
    dbPath = join(directory, 'tareas.sqlite');
    app = createApp({ dbPath });
  });

  afterEach(() => {
    app?.locals.closeDatabase();
    app = undefined;
    rmSync(directory, { recursive: true, force: true });
  });

  test('GET /health responde ok', async () => {
    const r = await request(app).get('/health');
    expect(r.status).toBe(200);
    expect(r.body.estado).toBe('ok');
  });

  test('POST /api/tareas crea una tarea', async () => {
    const r = await request(app).post('/api/tareas').send({ titulo: 'Configurar pipeline' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ id: 1, titulo: 'Configurar pipeline', completada: false });
  });

  test('POST /api/tareas sin título devuelve 400', async () => {
    const r = await request(app).post('/api/tareas').send({});
    expect(r.status).toBe(400);
  });

  test('PATCH /api/tareas/:id alterna completada', async () => {
    await request(app).post('/api/tareas').send({ titulo: 'Escribir pruebas' });
    const r = await request(app).patch('/api/tareas/1');
    expect(r.body.completada).toBe(true);
  });

  test('PATCH de una tarea inexistente devuelve 404', async () => {
    const r = await request(app).patch('/api/tareas/99');
    expect(r.status).toBe(404);
  });

  test('SQLite conserva títulos, estado e IDs al reabrir la base', async () => {
    await request(app).post('/api/tareas').send({ titulo: "  Revisar O'Brien  " }).expect(201);
    await request(app).patch('/api/tareas/1').expect(200);
    app.locals.closeDatabase();
    app = undefined;

    app = createApp({ dbPath });
    const result = await request(app).get('/api/tareas').expect(200);
    expect(result.body).toEqual([{ id: 1, titulo: "Revisar O'Brien", completada: true }]);
    await request(app).post('/api/tareas').send({ titulo: 'Segunda tarea' }).expect(201, {
      id: 2, titulo: 'Segunda tarea', completada: false
    });
  });

  test('GET /metrics cuenta solicitudes y tareas', async () => {
    await request(app).post('/api/tareas').send({ titulo: 'Medir' });
    const r = await request(app).get('/metrics');
    expect(r.body.tareas).toBe(1);
    expect(r.body.solicitudes).toBeGreaterThanOrEqual(2);
  });

  test('DELETE /api/tareas/:id elimina una tarea existente', async () => {
    await request(app).post('/api/tareas').send({ titulo: 'Tarea a eliminar' });
    const r = await request(app).delete('/api/tareas/1');
    expect(r.status).toBe(200);
    expect(r.body.mensaje).toBe('Tarea eliminada');
    expect(r.body.tarea.id).toBe(1);
  });

  test('DELETE de una tarea inexistente devuelve 404', async () => {
    const r = await request(app).delete('/api/tareas/99');
    expect(r.status).toBe(404);
    expect(r.body.error).toBe('Tarea no encontrada');
  });

});

test('el servidor inicia con DB_PATH y sirve la API', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tareas-servidor-'));
  const dbPath = join(directory, 'tareas.sqlite');
  const originalEnv = process.env;
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  let server;

  try {
    process.env = { ...originalEnv, PORT: '0', DB_PATH: dbPath, NODE_ENV: 'development' };
    server = require('../src/server');
    const salud = await request(server).get('/health').expect(200);
    expect(salud.body.estado).toBe('ok');
    await request(server).get('/api/tareas').expect(200, []);
  } finally {
    if (server?.listening) {
      await new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
    process.env = originalEnv;
    log.mockRestore();
    rmSync(directory, { recursive: true, force: true });
  }
});
