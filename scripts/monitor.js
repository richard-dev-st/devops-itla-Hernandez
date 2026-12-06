#!/usr/bin/env node
// Verificación de salud desde la terminal o el pipeline.
// Uso: node scripts/monitor.js [URL]   (por defecto http://localhost:3000)
// Termina con código 1 si /health no está "ok" o si hay alertas activas.
const base = (process.argv[2] || process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');

async function main() {
  const salud = await fetch(`${base}/health`);
  const cuerpoSalud = await salud.json();
  const metricas = await (await fetch(`${base}/metrics`)).json();

  console.log(JSON.stringify({ url: base, salud: cuerpoSalud, metricas }, null, 2));

  const problemas = [];
  if (salud.status !== 200 || cuerpoSalud.estado !== 'ok') problemas.push(`/health respondió ${salud.status} (${cuerpoSalud.estado})`);
  for (const alerta of metricas.alertasActivas || []) problemas.push(`alerta activa: ${alerta.nombre} – ${alerta.detalle}`);

  if (problemas.length) {
    console.error('\nMONITOREO: PROBLEMAS DETECTADOS');
    problemas.forEach(p => console.error(` - ${p}`));
    process.exit(1);
  }
  console.log('\nMONITOREO: OK');
}

main().catch(error => {
  console.error(`MONITOREO: no se pudo contactar ${base} – ${error.message}`);
  process.exit(1);
});
