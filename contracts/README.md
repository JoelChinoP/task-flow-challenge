# Contratos v1

Congelados al cerrar F01. Un cambio incompatible abre una versión nueva; los números de campo retirados se reservan.

## REST

Base `/api/v1`, JSON en camelCase, fechas ISO 8601 en UTC, identificadores UUID v7. OpenAPI en `/api/v1/docs`.

| Método y ruta | Cuerpo | Éxito | Errores propios |
|---|---|---|---|
| `GET /health` | — | `200 {"status":"ok"}` | `503` sin base de datos |
| `POST /auth/register` | `{email, password}` | `201` Session | `400`, `409 EMAIL_TAKEN` |
| `POST /auth/login` | `{email, password}` | `200` Session | `400`, `401 INVALID_CREDENTIALS` |
| `GET /tasks` | — | `200` TaskPage | `400` |
| `POST /tasks` | `{title, description?, dueAt?}` | `201` Task | `400` |
| `PATCH /tasks/:id` | Al menos uno: `{title, description, dueAt, status}` | `200` Task | `400`, `404 TASK_NOT_FOUND` |
| `DELETE /tasks/:id` | — | `204` | `400`, `404 TASK_NOT_FOUND` |
| `GET /reports/summary` | — | `200` Report | `503 REPORT_UNAVAILABLE` |

Salvo `health` y `auth`, todas exigen `Authorization: Bearer <accessToken>` y responden `401 UNAUTHENTICATED` si falta, es inválido o ha caducado.

- `email`: válido, hasta 254 caracteres; se guarda sin espacios y en minúsculas. `password`: de 8 a 128 caracteres.
- `title`: de 1 a 200 caracteres después de recortar espacios. `status`: `PENDING` o `COMPLETED`.
- `description`: hasta 2000 caracteres. `dueAt`: fecha y hora ISO 8601 **con zona** (`Z` o `-05:00`); sin ella se rechaza. Se guarda como instante y se devuelve en UTC; puede ser pasado. `null` los deja sin valor, igual que una descripción vacía.
- En `PATCH`, lo que no se envía no cambia. Editar sube la versión, pero solo un cambio de estado emite evento: los consumidores pueden ver saltos de versión.
- Las propiedades desconocidas se rechazan con `400`.
- Una tarea ajena responde igual que una inexistente: `404 TASK_NOT_FOUND`.
- Pedir el estado que la tarea ya tiene devuelve `200` sin subir la versión ni emitir evento.
- `DELETE` es un borrado lógico: la fila conserva `deleted_at`, pero la API la trata como inexistente.
- `GET /tasks` admite `status`, `overdue=true` (pendientes ya vencidas), `search` (texto en título o descripción, sin distinguir mayúsculas, hasta 100 caracteres), `sort` (`recent` por defecto, o `due`: antes lo que vence antes y al final lo que no vence), `page` (desde 1) y `pageSize` (10 por defecto, máximo 100). Los filtros se combinan.
- `total` cuenta lo que cumple los filtros; `counts`, todas las tareas del usuario. Si la página pedida no existe, se devuelve la última, y `page` lo indica.

```json
// Session
{"accessToken":"eyJ...","tokenType":"Bearer","expiresIn":3600,
 "user":{"id":"0d7f0f0e-8f0c-4c39-9b1a-2f5a5e6f7a01","email":"ana@example.com"}}

// Task
{"id":"5b0c2f8e-5a59-4a51-a3a5-0c9d3c1b2e11","title":"Preparar demo","description":"Llevar el cable HDMI","dueAt":"2027-01-31T22:30:00.000Z",
 "status":"COMPLETED","version":2,
 "createdAt":"2026-12-29T10:00:00.000Z","updatedAt":"2026-12-29T10:10:00.000Z","completedAt":"2026-12-29T10:10:00.000Z"}

// TaskPage
{"items":[/* Task */],"page":1,"total":12,"counts":{"all":14,"pending":12,"overdue":3,"completed":2}}

// Report (una pendiente; completadas en 10 y 20 minutos)
{"pendingTasks":1,"completedTasks":2,"averageResolutionSeconds":900,"generatedAt":"2026-12-29T11:00:00.000Z"}

// Report sin completadas
{"pendingTasks":1,"completedTasks":0,"averageResolutionSeconds":null,"generatedAt":"2026-12-29T11:00:00.000Z"}

// Error. `details` solo aparece con VALIDATION_ERROR
{"statusCode":400,"code":"VALIDATION_ERROR","message":"Request validation failed",
 "traceId":"9697ba2b7e0362983337b794ca0bb235",
 "details":["title must be longer than or equal to 1 characters"]}
```

## Identificador de traza

Nginx asigna a cada petición un identificador de 32 caracteres hexadecimales. Un valor enviado por el cliente se sustituye.

| Tramo | Dónde viaja |
|---|---|
| Nginx → API | Cabecera `X-Request-Id` |
| API → cliente | Cabecera `X-Request-Id` en toda respuesta y campo `traceId` en los errores |
| API → worker, gRPC | Metadato `x-request-id` |
| API → worker, AMQP | Propiedad `correlation_id` del mensaje; se guarda con el evento en la outbox |

Los tres servicios lo escriben como `traceId` en sus registros, en JSON. El worker descarta un valor mal formado.

Códigos genéricos: `VALIDATION_ERROR` (400), `UNAUTHENTICATED` (401), `NOT_FOUND` (404, ruta), `TOO_MANY_REQUESTS` (429, emitido por Nginx en `/auth`), `INTERNAL_ERROR` (500), `SERVICE_UNAVAILABLE` (503, solo en `health`). Nginx puede devolver 502/504 sin cuerpo JSON.

## JWT

HS256, `iss=taskflow-api`, `aud=taskflow-web`, `sub=<id de usuario>`, `iat`, `exp` a 3600 s. La verificación fija algoritmo, emisor y audiencia. Un token cuyo usuario ya no existe responde `401`.

## gRPC

[`analytics.v1.AnalyticsService/GetReport`](proto/analytics/v1/analytics.proto), sin TLS dentro de la red privada de Compose. La API fija un plazo de 2 s; cualquier fallo o vencimiento se traduce a `503 REPORT_UNAVAILABLE`. El worker sirve también `grpc.health.v1.Health` (servicio `""` y `analytics.v1.AnalyticsService`).

## AMQP

Cuerpo: [`events.v1.TaskEvent`](proto/events/v1/task_event.proto) binario.

| Recurso | Definición |
|---|---|
| Exchange de eventos | `taskflow.events`, topic, durable |
| Rutas | `task.created`, `task.completed`, `task.reopened`, `task.deleted` |
| Cola | `analytics.tasks`, quorum, durable, enlazada con `task.*` |
| Fallidos | exchange `taskflow.dlx` (fanout) → cola `analytics.tasks.dlq` (quorum) |

La topología se declara en `infrastructure/rabbitmq` y RabbitMQ la carga al arrancar. **Los servicios no declaran recursos**: sus usuarios no tienen permiso `configure`. La API solo escribe en `taskflow.events`; el worker solo lee de `analytics.tasks`.

Publicación: persistente, `mandatory`, con confirmación, `message_id` igual a `event_id`, `content_type=application/x-protobuf`, `type` igual a la ruta y `correlation_id` con el identificador de traza, que falta en los eventos sin petición de origen. Un mensaje devuelto o sin confirmar sigue pendiente en la outbox.

Consumo: confirmación manual después del commit. Un mensaje inválido se rechaza sin reencolar (DLQ). Un fallo transitorio se reintenta con espera creciente y un número limitado de intentos; al agotarlos, DLQ.

## Procesos y configuración

| Servicio | Puerto interno | Usuario | Variables |
|---|---|---|---|
| web | 8080 HTTP (publicado) | 101 | — |
| api | 3000 HTTP | 1000 | `DATABASE_URL`, `AMQP_URL`, `JWT_SECRET`, `ANALYTICS_GRPC_URL` (`worker:50051`), `PORT` (3000) |
| worker | 50051 gRPC | 10001 | `DATABASE_URL` (`postgresql+asyncpg://`), `AMQP_URL`, `GRPC_PORT` (50051) |

`DATABASE_URL`, `AMQP_URL` y `JWT_SECRET` también se aceptan como `<NOMBRE>_FILE`, con la ruta de un archivo que contiene el valor; es lo que usa Compose (`/run/taskflow/database_url`, `amqp_url`, `jwt_secret`). El proceso falla al arrancar si falta un valor o `JWT_SECRET` tiene menos de 32 caracteres. Un paso previo aplica las migraciones de cada servicio antes de arrancarlo. Las imágenes se construyen con la raíz del monorepo como contexto.
