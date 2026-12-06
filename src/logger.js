// Logger estructurado: una línea JSON por evento, lista para centralizar
// (docker logs, Dozzle o cualquier recolector que lea stdout).
const NIVELES = { debug: 10, info: 20, warn: 30, error: 40 };

function crearLogger({
  servicio = 'tareas-api',
  nivelMinimo = process.env.LOG_LEVEL || 'info',
  silencioso = process.env.NODE_ENV === 'test',
  salida = linea => process.stdout.write(linea + '\n')
} = {}) {
  const minimo = NIVELES[nivelMinimo] ?? NIVELES.info;

  function registrar(nivel, mensaje, datos = {}) {
    if (silencioso || NIVELES[nivel] < minimo) return;
    salida(JSON.stringify({ ts: new Date().toISOString(), nivel, servicio, mensaje, ...datos }));
  }

  return {
    debug: (mensaje, datos) => registrar('debug', mensaje, datos),
    info: (mensaje, datos) => registrar('info', mensaje, datos),
    warn: (mensaje, datos) => registrar('warn', mensaje, datos),
    error: (mensaje, datos) => registrar('error', mensaje, datos)
  };
}

module.exports = { crearLogger, NIVELES };
