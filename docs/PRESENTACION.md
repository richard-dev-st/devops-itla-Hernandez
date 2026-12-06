# Guion de presentación (10–12 minutos)

| Min | Quién | Tema | Qué mostrar |
|---|---|---|---|
| 0–1 | Todos | Presentación del equipo y del objetivo | Diagrama de `docs/PIPELINE.md` |
| 1–3 | Integrante 1 (Angel) | App, SQLite, ESLint y pruebas | `npm run lint` y `npm test` con la tabla de cobertura |
| 3–6 | Integrante 2 (Richard) | Pipeline CI/CD y ghcr.io | Pestaña Actions en verde, imagen en Packages, página en Pages |
| 6–9 | Integrante 3 (Brayan) | Monitoreo, alertas y documentación | `/health`, `/metrics`, logs JSON en Dozzle, issue de alerta, `docs/` |
| 9–10 | Todos | Lecciones aprendidas y cierre | `docs/LECCIONES.md` |

## Demo de monitoreo (Brayan, 3 minutos)

1. `docker compose up -d --build` → abrir http://localhost:3000 y crear dos tareas.
2. Abrir http://localhost:8080 (Dozzle): mostrar las líneas JSON con `idSolicitud`, estado y `ms`.
3. Abrir `/health` y `/metrics`; mostrar `porRuta`, `latenciaMs` y `alertasActivas: []`.
4. Mostrar `/metrics?formato=prometheus`.
5. En GitHub → Issues: mostrar el issue `alerta-pipeline` generado cuando el pipeline falló.
6. En Actions → "Monitoreo y alertas": mostrar la verificación del contenedor y el artefacto de logs.

> Antes de presentar: provocar una vez el pipeline en rojo para tener un issue de alerta de muestra, y dejarlo cerrado con el commit de la corrección.

## Preguntas probables

- **¿Por qué las alertas son issues y no correos?** Son gratis, quedan registradas, se asignan y GitHub ya las envía por correo a quien sigue el repositorio. Además se puede conectar un webhook de Discord o Slack.
- **¿Qué pasa si falla una prueba?** El job `build-test` termina en rojo, no se publica la imagen ni la página, y se abre un issue de alerta.
- **¿Cómo vuelven a una versión anterior?** Cada imagen tiene la etiqueta `sha-<commit>`; se despliega esa etiqueta (ver `docs/OPERACIONES.md`, sección 3).
- **¿Para qué sirve el `x-request-id`?** Para seguir una solicitud concreta en los logs, por ejemplo cuando un usuario reporta un error.
- **¿Por qué 503 y no 500 en `/health`?** 503 significa "servicio no disponible por ahora": el proceso vive pero una dependencia (la base de datos) falla, y los orquestadores lo entienden así.
