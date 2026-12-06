# Manual de operaciones

## 1. Operación diaria

| Tarea | Comando |
|---|---|
| Ver si la app está sana | `curl http://localhost:3000/health` o `node scripts/monitor.js` |
| Ver métricas | `curl http://localhost:3000/metrics` |
| Ver logs en vivo | `docker logs -f tareas-app` o Dozzle en http://localhost:8080 |
| Filtrar solo errores | `docker logs tareas-app \| grep '"nivel":"error"'` |
| Seguir una solicitud | `docker logs tareas-app \| grep '<x-request-id>'` |
| Reiniciar | `docker compose restart app` |
| Actualizar a la última imagen | `docker pull ghcr.io/richard-dev-st/devops-itla-hernandez:latest` y recrear el contenedor |
| Respaldar la base de datos | `docker cp tareas-app:/app/data/tareas.sqlite ./respaldo-$(date +%F).sqlite` |

Estados del contenedor en `docker ps`: `(healthy)` = `/health` responde; `(unhealthy)` = falló 3 veces seguidas.

## 2. Alertas y qué hacer

### 2.1 Issue `alerta-pipeline` — Pipeline en rojo

1. Abrir el enlace de la ejecución que trae el issue y ver qué etapa falló.
2. Según la etapa:
   - **npm ci:** `package-lock.json` desactualizado → `npm install` en local y subir el lock.
   - **ESLint:** `npm run lint` en local y corregir.
   - **Pruebas o cobertura:** `npm test` en local; si bajó la cobertura, agregar pruebas al código nuevo.
   - **docker build:** `docker build .` en local para ver el error.
3. Corregir en una rama, abrir pull request y esperar el CI en verde antes del merge.
4. Cerrar el issue con el enlace al commit que lo corrigió.

### 2.2 Issue `alerta-monitoreo` — El contenedor no pasó la verificación

1. Descargar el artefacto `logs-contenedor-N` de la ejecución.
2. Buscar líneas con `"nivel":"error"`.
3. Si `/health` está `degradado`: revisar la base de datos (sección 2.4).
4. Si la app no arrancó: revisar variables de entorno y el `Dockerfile`.
5. Reproducir en local con `docker compose up --build` y `node scripts/monitor.js`.

### 2.3 Log `Alerta disparada` — `errores-5xx`

1. Buscar las líneas `"nivel":"error"` de `Excepción no controlada`: traen `idSolicitud`, ruta y `stack`.
2. Revisar `/metrics` → `porRuta` para ver qué endpoint falla.
3. Si empezó tras un despliegue, volver a la imagen anterior (sección 3).
4. La alerta se resuelve sola cuando pasa un minuto sin errores 5xx (log `Alerta resuelta`).

### 2.4 `/health` responde 503 "degradado"

La verificación de la base de datos falló.

1. Revisar espacio en disco y que el volumen `tareas-data` esté montado.
2. Revisar permisos de `/app/data` (el contenedor corre como usuario `node`).
3. Si el archivo está dañado, detener la app y restaurar el último respaldo.

### 2.5 Log `Alerta disparada` — `latencia-alta`

1. Ver `/metrics` → `latenciaMs` y `memoriaMB`.
2. Revisar si hay mucho tráfico (`solicitudes`) o una ruta lenta (`porRuta`).
3. Reiniciar el contenedor si la memoria sigue creciendo y abrir un issue para investigar.

## 3. Volver a una versión anterior (rollback)

Cada imagen se publica también con la etiqueta del commit (`sha-xxxxxxx`):

```bash
docker pull ghcr.io/richard-dev-st/devops-itla-hernandez:sha-<commit-anterior>
docker stop tareas && docker rm tareas
docker run -d --name tareas -p 3000:3000 -v tareas-data:/app/data ghcr.io/richard-dev-st/devops-itla-hernandez:sha-<commit-anterior>
```

En el código: `git revert <commit>` y push a `main`; el pipeline vuelve a publicar.

## 4. Probar las alertas (para la demo)

| Qué probar | Cómo |
|---|---|
| `alerta-pipeline` | Subir a una rama una prueba que falle, hacer merge a `main` y ver el issue creado. Luego revertir. |
| `latencia-alta` | `ALERTA_LATENCIA_MS=-1 npm start`, hacer una solicitud y ejecutar `node scripts/monitor.js` → termina con código 1. |
| `errores-5xx` | La prueba automática "una excepción no controlada responde 500" la dispara; ver `npm test`. |
| Webhook | Definir `ALERTA_WEBHOOK_URL` con un webhook de Discord y repetir la prueba de latencia. |

## 5. Datos sensibles

Los logs nunca incluyen el cuerpo de las solicitudes, tokens ni secretos. El `GITHUB_TOKEN` del pipeline lo genera GitHub en cada ejecución y no se guarda en el repositorio.
