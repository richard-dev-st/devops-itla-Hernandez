# Diseño del pipeline DevOps

## Vista general

```
 Desarrollador ── git push / pull request ──► GitHub
                                                │
                                                ▼
                     Workflow "CI/CD" (.github/workflows/ci.yml)
        ┌─────────────────── build-test ───────────────────┐
        │ checkout → Node 22 → npm ci → ESLint → Jest       │
        │ (cobertura ≥ 80 %) → docker build                 │
        └──────────────────────┬───────────────────────────┘
                               │ solo en push a main y si todo pasa
                 ┌─────────────┴──────────────┐
                 ▼                            ▼
       publish-ghcr: imagen a ghcr.io   deploy-pages: frontend a GitHub Pages
       (etiquetas latest y sha-xxxx)
                               │
                               ▼
          Workflow "Monitoreo y alertas" (.github/workflows/monitoreo.yml)
     ├─ CI/CD en rojo  → issue "alerta-pipeline" (o comentario si ya hay uno abierto)
     └─ CI/CD en verde → levanta el contenedor, prueba /health, /metrics y la API,
                         ejecuta scripts/monitor.js y guarda los logs JSON como artefacto;
                         si algo falla → issue "alerta-monitoreo"
```

## Etapas

| # | Etapa | Herramienta | Qué valida | Si falla |
|---|---|---|---|---|
| 1 | Checkout | `actions/checkout@v4` | Código del commit exacto | — |
| 2 | Entorno | `actions/setup-node@v4` (Node 22) | Misma versión que producción | — |
| 3 | Dependencias | `npm ci` | Instalación reproducible desde `package-lock.json` | Pipeline rojo |
| 4 | Análisis estático | ESLint (`--max-warnings 0`) | Errores comunes, `===`, `const` | Pipeline rojo |
| 5 | Pruebas | Jest + Supertest | 28 pruebas unitarias y de integración; umbral de cobertura 80 % | Pipeline rojo |
| 6 | Build | `docker build` | El Dockerfile construye | Pipeline rojo |
| 7 | Registro | `docker/build-push-action` → ghcr.io | Publica `latest` y `sha-…` | No se publica |
| 8 | Despliegue | GitHub Pages | Publica `public/` | No se despliega |
| 9 | Monitoreo | `monitoreo.yml` | Contenedor sano, sin alertas activas | Issue de alerta |

## Decisiones de diseño

- **Las pruebas y el lint van antes del build y de la publicación.** Una imagen que no pasa las pruebas nunca llega a ghcr.io.
- **Las etapas 7 y 8 solo corren en `push` a `main`.** Los pull requests se validan sin publicar nada.
- **El monitoreo es un workflow aparte (`workflow_run`).** Así una alerta no se pierde aunque el CI/CD falle, y el monitoreo se puede lanzar a mano (`workflow_dispatch`).
- **Las alertas son issues de GitHub.** No requieren servicios pagos y llegan por correo a quien siga el repositorio.
- **Imagen ligera:** `node:22-alpine`, solo dependencias de producción, usuario sin privilegios (`node`) y `HEALTHCHECK` contra `/health`.

## Monitoreo de la aplicación

| Endpoint | Contenido |
|---|---|
| `GET /health` | `estado` (ok/degradado), versión, entorno, segundos activo, verificación de la base de datos y memoria. **503** si la base de datos falla. |
| `GET /metrics` | Solicitudes, errores 5xx y 4xx, conteo por ruta y por clase, latencia promedio / p95 / máxima, memoria, tareas y alertas activas. |
| `GET /metrics?formato=prometheus` | Las mismas métricas en formato de texto de Prometheus. |

**Logs:** una línea JSON por evento (`ts`, `nivel`, `servicio`, `mensaje`, `idSolicitud`, método, ruta, estado, `ms`). Cada respuesta lleva el encabezado `x-request-id` para rastrear una solicitud de punta a punta.

**Alertas de la app:**

| Alerta | Se dispara cuando | Se resuelve cuando |
|---|---|---|
| `errores-5xx` | Hay `ALERTA_ERRORES_5XX` (por defecto 1) errores 5xx en el último minuto | Pasa un minuto sin alcanzar el umbral |
| `latencia-alta` | El p95 de las últimas 100 solicitudes supera `ALERTA_LATENCIA_MS` (1000 ms) | El p95 vuelve a estar bajo el umbral |

Cada alerta se registra una vez al dispararse (nivel `error`) y otra al resolverse (nivel `warn`), y se envía al webhook si `ALERTA_WEBHOOK_URL` está definido.
