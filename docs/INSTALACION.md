# Guía de instalación

## 1. Requisitos

| Herramienta | Versión | Para qué |
|---|---|---|
| Git | cualquiera reciente | Clonar el repositorio |
| Node.js | 22.16 o posterior | Ejecutar la app y las pruebas (usa `node:sqlite`) |
| Docker Desktop / Docker Engine | 24+ con Compose v2 | Opcional: contenedor y visor de logs |
| Cuenta de GitHub | — | Pipeline, ghcr.io, Pages e issues de alerta |

## 2. Instalación local (sin Docker)

```bash
git clone https://github.com/richard-dev-st/devops-itla-Hernandez.git
cd devops-itla-Hernandez
npm ci
npm run lint        # ESLint, sin advertencias
npm test            # Jest + Supertest con cobertura mínima del 80 %
npm start           # http://localhost:3000
```

Comprobar que está vivo:

```bash
curl http://localhost:3000/health
curl http://localhost:3000/metrics
curl "http://localhost:3000/metrics?formato=prometheus"
node scripts/monitor.js            # resumen y código de salida 0 = OK, 1 = problema
```

Las tareas se guardan en `data/tareas.sqlite`. Para usar otro archivo: `DB_PATH=/ruta/tareas.sqlite npm start`.

## 3. Variables de entorno

| Variable | Valor por defecto | Descripción |
|---|---|---|
| `PORT` | `3000` | Puerto HTTP |
| `DB_PATH` | `data/tareas.sqlite` | Archivo SQLite |
| `NODE_ENV` | `development` | Entorno; en `test` los logs se silencian |
| `LOG_LEVEL` | `info` | Nivel mínimo de log: `debug`, `info`, `warn`, `error` |
| `ALERTA_ERRORES_5XX` | `1` | Errores 5xx en un minuto que disparan la alerta `errores-5xx` |
| `ALERTA_LATENCIA_MS` | `1000` | p95 de latencia (ms) que dispara la alerta `latencia-alta` |
| `ALERTA_WEBHOOK_URL` | vacío | Opcional: webhook de Discord o Slack para recibir las alertas |

## 4. Instalación con Docker

Solo la aplicación:

```bash
docker build -t tareas-devops .
docker run -d --name tareas -p 3000:3000 -v tareas-data:/app/data tareas-devops
docker ps                 # STATUS muestra (healthy) cuando /health responde
docker logs -f tareas     # logs JSON en vivo
```

Aplicación + visor de logs centralizados (Dozzle):

```bash
docker compose up -d --build
```

- App: http://localhost:3000
- Logs: http://localhost:8080

Detener todo: `docker compose down` (agregar `-v` para borrar también la base de datos).

Usar la imagen publicada por el pipeline:

```bash
docker pull ghcr.io/richard-dev-st/devops-itla-hernandez:latest
docker run -d -p 3000:3000 ghcr.io/richard-dev-st/devops-itla-hernandez:latest
```

> El nombre de la imagen va en minúsculas. Si el paquete es privado, primero `docker login ghcr.io` con un token que tenga `read:packages`, o hacerlo público en GitHub → Packages → Package settings.

## 5. Configuración en GitHub (una sola vez, la hace el dueño del repositorio)

1. **Repositorio público**, para que GitHub Actions sea gratuito.
2. **Settings → Pages → Source: GitHub Actions.**
3. **Settings → Actions → General → Workflow permissions: Read and write permissions.** Lo necesitan la publicación en ghcr.io y los issues de alerta.
4. **Settings → General → Features → Issues** activado.
5. (Opcional) Cada integrante activa **Watch → All Activity** para recibir por correo los issues de alerta.
6. (Opcional) Para alertas en Discord/Slack: definir `ALERTA_WEBHOOK_URL` donde se ejecute el contenedor.

## 6. Verificación final

| Comprobación | Resultado esperado |
|---|---|
| `npm run lint` | Sin errores ni advertencias |
| `npm test` | 28 pruebas en verde y cobertura ≥ 80 % |
| `GET /health` | `200` con `"estado": "ok"` |
| Push a `main` | Workflow **CI/CD** en verde |
| Al terminar CI/CD | Workflow **Monitoreo y alertas** en verde y artefacto `logs-contenedor-N` |
| GitHub → Packages | Imagen con etiquetas `latest` y `sha-…` |
| URL de Pages | Se ve la lista de tareas |
