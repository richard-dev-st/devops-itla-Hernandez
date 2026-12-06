const { mkdirSync } = require('node:fs');
const { dirname } = require('node:path');
// Jest 29 no resuelve el módulo integrado node:sqlite mediante require().
const { DatabaseSync } = process.getBuiltinModule('node:sqlite');

function toTask({ id, titulo, completada }) {
  return { id, titulo, completada: Boolean(completada) };
}

function openTaskStore(filename) {
  mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename, { timeout: 5000 });
  db.exec(`
    CREATE TABLE IF NOT EXISTS tareas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      titulo TEXT NOT NULL,
      completada INTEGER NOT NULL DEFAULT 0 CHECK (completada IN (0, 1))
    )
  `);

  const list = db.prepare('SELECT id, titulo, completada FROM tareas ORDER BY id');
  const count = db.prepare('SELECT COUNT(*) AS total FROM tareas');
  const insert = db.prepare('INSERT INTO tareas (titulo) VALUES (?) RETURNING id, titulo, completada');
  const toggle = db.prepare(
    'UPDATE tareas SET completada = 1 - completada WHERE id = ? RETURNING id, titulo, completada'
  );
  const remove = db.prepare('DELETE FROM tareas WHERE id = ? RETURNING id, titulo, completada');
  const ping = db.prepare('SELECT 1 AS ok');

  return {
    list: () => list.all().map(toTask),
    count: () => count.get().total,
    insert: titulo => toTask(insert.get(titulo)),
    toggle: id => {
      const row = toggle.get(id);
      return row && toTask(row);
    },
    remove: id => {
      const row = remove.get(id);
      return row && toTask(row);
    },
    ping: () => ping.get().ok === 1,
    close: () => db.close()
  };
}

module.exports = { openTaskStore };
