# Lecciones aprendidas

Basadas en lo que realmente pasó en el historial del repositorio.

| # | Qué pasó | Lección |
|---|---|---|
| 1 | El proyecto se subió primero dentro de una subcarpeta (`plantilla-devops-itla/`), con el workflow en `plantilla-devops-itla/.github/workflows`, y GitHub no lo ejecutaba. Hubo que mover todo a la raíz (commit "mover workflow de GitHub Actions a la raíz del repositorio"). | GitHub Actions solo lee workflows de `.github/workflows/` en la raíz. Verificar en la pestaña Actions que el workflow aparece. |
| 2 | Provocamos a propósito una prueba fallida y el pipeline se puso en rojo; al corregirla volvió a verde. | El pipeline protege `main`: un error no llega a la imagen ni al despliegue. Romperlo a propósito es la mejor forma de comprobar que funciona. |
| 3 | El caché de npm de `setup-node` falló porque no existía `package-lock.json` ("quitar cache npm por ausencia de package-lock.json"). Luego se agregó el lock y se usa `npm ci`. | Versionar el `package-lock.json`: hace las instalaciones reproducibles y permite el caché. |
| 4 | Con SQLite, Jest 29 no podía cargar `node:sqlite` con `require()` y hubo que usar `process.getBuiltinModule`. | Las funciones nuevas o experimentales de Node pueden chocar con las herramientas. Fijar la versión mínima (`engines`) y probar en el pipeline con la misma versión. |
| 5 | Una prueba comparaba la respuesta de `/health` completa (`{ estado: 'ok' }`); al enriquecer el endpoint con versión y verificaciones, esa prueba se rompió. | Las pruebas deben comprobar el contrato que importa (`estado`), no cada campo, para que el código pueda crecer sin romperlas. |
| 6 | El umbral de cobertura del 80 % obligó a escribir pruebas para el monitoreo, las alertas y el apagado del servidor. | Un umbral en el pipeline convierte "deberíamos probar" en una regla. Hoy la cobertura está sobre el 98 %. |
| 7 | Las alertas se diseñaron con estado: se notifican al dispararse y al resolverse, no en cada solicitud. | Una alerta que se repite sin parar se termina ignorando. Menos ruido = alertas que sí se atienden. |
| 8 | El workflow de monitoreo usa `workflow_run`, que solo se activa con la versión del archivo que está en `main`. | Algunos disparadores de GitHub no se pueden probar desde una rama; por eso también tiene `workflow_dispatch` para lanzarlo a mano. |
| 9 | Cada integrante trabajó su parte por separado y la integración se atrasó por permisos de colaborador en el repositorio. | Definir desde el día 1 los accesos, las ramas (`feature/...`) y los pull requests. La integración continua también es organizativa. |

## Qué haríamos distinto

- Proteger `main` para exigir pull request con el CI en verde.
- Agregar un despliegue real del contenedor (por ejemplo, un servicio gratuito) y que el monitoreo lo consulte periódicamente con `schedule`.
- Llevar las métricas a Prometheus + Grafana usando el formato que ya expone `/metrics?formato=prometheus`.
