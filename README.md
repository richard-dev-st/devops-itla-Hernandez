# devops-itla-Hernandez — Pipeline DevOps de la lista de tareas

Proyecto final de **Electiva 1: Introducción a DevOps** (ITLA 2026-C-3) — *Diseño e Implementación de Pipeline DevOps*.
Sección: Miércoles 4:00 PM – 6:00 PM – Grupo 2.

## Equipo

| # | Integrante | Matrícula | Responsabilidad |
|---|---|---|---|
| 1 | Angel Gabriel Morillo Rosario | 2023-0554 | Backend con SQLite, ESLint y umbral de cobertura en Jest |
| 2 | Richard José Hernández Valdez | 2025-1191 | Pipeline CI/CD (`ci.yml`), Dockerfile y publicación en ghcr.io |
| 3 | Brayan Manuel Beltre Pérez | 2021-1634 | Monitoreo (`/health`, `/metrics`, logs JSON), alertas y documentación |

## Arquitectura

```
 Desarrollador ── git push ──► GitHub (main)
                                  │
                                  ▼
                 GitHub Actions: CI/CD (ci.yml)
       ┌──────────── Build y pruebas ────────────┐
       │ npm ci → ESLint → Jest + cobertura 80 %   │
       │ → docker build                            │
       └───────────────┬──────────────────────────┘
                       │ (solo si todo pasa, en push a main)
         ┌─────────────┴──────────────┐
         ▼                            ▼
 Publicar imagen en ghcr.io    Desplegar frontend en GitHub Pages
                       │
                       ▼
       GitHub Actions: Monitoreo y alertas (monitoreo.yml)
  ├─ Pipeline en rojo  → abre issue "alerta-pipeline"
  └─ Pipeline en verde → levanta el contenedor, revisa /health y /metrics,
     guarda los logs JSON como artefacto; si algo falla → issue "alerta-monitoreo"
```

| Pieza | Archivo | Para qué sirve |
|---|---|---|
| Backend Node.js/Express | `src/app.js`, `src/server.js` | API REST de tareas con apagado ordenado |
| Base de datos | `src/database.js` | SQLite (`node:sqlite`) en `data/tareas.sqlite` |
| Monitoreo | `src/monitoring.js`, `src/logger.js` | `/health`, `/metrics`, logs JSON, alertas |
| Frontend | `public/index.html` | Interfaz web; se publica en GitHub Pages |
| Pruebas | `tests/` | Jest + Supertest (28 pruebas, cobertura > 98 %) |
| Contenedor | `Dockerfile`, `docker-compose.yml` | Imagen con *healthcheck*; entorno local con visor de logs (Dozzle) |
| Pipeline | `.github/workflows/ci.yml` | Lint → pruebas → build → ghcr.io + GitHub Pages |
| Alertas | `.github/workflows/monitoreo.yml`, `scripts/monitor.js` | Issues automáticos y verificación de salud |

## Inicio rápido

```bash
git clone https://github.com/richard-dev-st/devops-itla-Hernandez.git
cd devops-itla-Hernandez
npm ci
npm run lint      # análisis estático
npm test          # pruebas + cobertura
npm start         # http://localhost:3000
```

Con Docker (incluye el visor de logs en http://localhost:8080):

```bash
docker compose up -d --build
```

## API

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/tareas` | Lista las tareas |
| POST | `/api/tareas` | Crea una tarea. Cuerpo: `{ "titulo": "..." }` |
| PATCH | `/api/tareas/:id` | Marca o desmarca una tarea como completada |
| DELETE | `/api/tareas/:id` | Elimina una tarea |
| GET | `/health` | Estado del servicio y de la base de datos (200 ok / 503 degradado) |
| GET | `/metrics` | Métricas en JSON (`?formato=prometheus` para Prometheus) |

## Etapas del pipeline (CI/CD)

1. **Checkout** (`actions/checkout@v4`): clona el código en un runner limpio de Ubuntu.
2. **Node.js 22** (`actions/setup-node@v4`): la misma versión que usa la imagen.
3. **Dependencias** (`npm ci`): instalación reproducible desde `package-lock.json`.
4. **Análisis estático** (ESLint): sin errores ni advertencias.
5. **Pruebas y cobertura** (Jest): pruebas unitarias y de integración con un mínimo del 80 %.
6. **Imagen Docker** (`docker build`): empaqueta la app para producción.
7. **Publicación en ghcr.io**: en cada push a `main`, con etiquetas `latest` y `sha-…`.
8. **GitHub Pages**: publica la interfaz web.
9. **Monitoreo y alertas** (`monitoreo.yml`): issue automático si el pipeline falla; verificación del contenedor si pasa.

## Monitoreo y alertas (resumen)

- **Logs centralizados:** cada solicitud genera una línea JSON con `ts`, `nivel`, `idSolicitud`, método, ruta, estado y duración. Se ven con `docker logs`, en Dozzle o como artefacto del workflow de monitoreo.
- **Métricas:** solicitudes, errores 5xx y 4xx, conteo por ruta y por clase de estado, latencia promedio / p95 / máxima, memoria, tareas y alertas activas.
- **Alertas de la app:** `errores-5xx` (errores del servidor en el último minuto) y `latencia-alta` (p95 sobre el umbral). Se registran al dispararse y al resolverse, con webhook opcional a Discord o Slack.
- **Alertas del pipeline:** issues `alerta-pipeline` y `alerta-monitoreo`.

## Documentación

| Documento | Contenido |
|---|---|
| [Guía de instalación](docs/INSTALACION.md) | Requisitos, instalación local y con Docker, variables, configuración de GitHub |
| [Diseño del pipeline](docs/PIPELINE.md) | Etapas, decisiones de diseño, monitoreo y alertas |
| [Manual de operaciones](docs/OPERACIONES.md) | Operación diaria, qué hacer con cada alerta, rollback |
| [Lecciones aprendidas](docs/LECCIONES.md) | Problemas reales del proyecto y qué aprendimos |
| [Guion de presentación](docs/PRESENTACION.md) | Reparto de la exposición, demo y preguntas probables |
| [Informe final (PDF)](docs/entrega/Informe_Final_Pipeline_DevOps.pdf) | Documento de entrega del proyecto |
| [Presentación (PPTX)](docs/entrega/Presentacion_Pipeline_DevOps.pptx) | Diapositivas de la exposición |

## Evidencias

La carpeta `Imagenes con resultados/` contiene capturas del pipeline en rojo provocado a propósito y luego en verde.
