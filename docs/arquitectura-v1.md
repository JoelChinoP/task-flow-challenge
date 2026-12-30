# TaskFlow Architect — Arquitectura v1

**Fecha de referencia:** 29 de diciembre de 2026 · **Estado:** implementada. Terraform cubre solo la red de AWS; nada está desplegado.

[README](../README.md) · [Requisitos originales](reto-tecnico.md)

La API es la autoridad sobre usuarios y tareas. El worker mantiene una copia de los datos necesarios para calcular métricas. Esta separación permite seguir creando y completando tareas cuando el servicio de reportes está detenido. A cambio, un reporte puede tardar en reflejar el último cambio.

## Servicios y límites

```mermaid
flowchart TB
    Web["Navegador · Svelte"] -->|HTTP| Proxy["Nginx · entrada local"]
    Proxy -->|REST /api/v1| API["API · NestJS y Fastify"]
    API -->|Transacción| Tasks[("PostgreSQL · tareas y outbox")]
    API -.->|Eventos AMQP| MQ["RabbitMQ"]
    MQ -.->|Entrega| Worker["Worker · Python y asyncio"]
    API -->|gRPC GetReport| Worker
    Worker -->|Lectura y escritura| Metrics[("PostgreSQL · analítica")]
```

Vista local. Las flechas continuas indican solicitudes o accesos a datos; las discontinuas, eventos asíncronos. Las respuestas vuelven por la misma conexión. Nginx también entrega los archivos estáticos. Cada almacén es un PostgreSQL propio, con su red, credenciales y migraciones.

### A. API de tareas

NestJS expone REST con JSON y documenta el contrato con OpenAPI. La API valida los datos de entrada, verifica el JWT y obtiene del token la identidad del usuario. Cada consulta y modificación comprueba la propiedad del recurso. Las contraseñas se almacenan con Argon2id.

La API permite crear, listar, editar, cambiar el estado y eliminar tareas. Cada tarea tiene título y, si se quiere, descripción y vencimiento; editarlos no emite evento, porque no afectan a las métricas. También solicita reportes al worker con un plazo máximo de respuesta. Si analítica está caída, la API devuelve un error de disponibilidad para el reporte y mantiene operativo el CRUD.

### B. Worker de analítica

Un proceso Python ejecuta el consumidor `aio-pika` y el servidor `grpc.aio` en el mismo bucle de `asyncio`. El consumidor actualiza las métricas; `GetReport` consulta los datos del usuario indicado por la API. El servicio usa el protocolo de salud de gRPC. No requiere FastAPI, Uvicorn ni un segundo servidor HTTP.

El reporte devuelve tareas pendientes, completadas y tiempo medio de resolución de las completadas, desde su creación hasta su última finalización. Excluye las eliminadas. Si no hay tareas completadas, el promedio es `null` en JSON.

### C. Cliente web

Svelte con Runes gestiona el estado local. Fetch consume la API desde el mismo origen. La interfaz cubre autenticación, lista, creación, cambio de estado, eliminación y generación del reporte. Distingue carga, lista vacía, sesión expirada y errores recuperables. El cliente puede volver a solicitar las métricas sin recargar las tareas.

## Contratos y entrega de eventos

| Canal | Contrato | Motivo |
|---|---|---|
| Navegador → API | REST, JSON y OpenAPI bajo `/api/v1` | Consumo directo y documentación interactiva. |
| API → worker | gRPC y Protobuf, `analytics.v1.AnalyticsService/GetReport` | Consulta con respuesta inmediata y tipos compartidos entre TypeScript y Python. |
| API → RabbitMQ → worker | AMQP 0-9-1 con cuerpos Protobuf | Entrega diferida con los clientes `amqplib` y `aio-pika`. |

Los archivos `.proto` vivirán en `contracts/proto/analytics/v1/` y `contracts/proto/events/v1/`. Se generarán los tipos y clientes durante la construcción. Los números de campo retirados se reservarán. Los cambios incompatibles abrirán una versión de contrato nueva. Mantener esta generación en dos lenguajes es el coste de adoptar gRPC.

### De una tarea al reporte

1. La API guarda el cambio y el evento en la misma transacción de PostgreSQL (**Transactional Outbox**). Responde al confirmar la transacción.
2. Un publicador dentro de la API envía los eventos pendientes a RabbitMQ. Solo marca un envío como publicado tras confirmar su recepción y comprobar que se pudo enrutar. Si falla, lo reintenta.
3. El worker recibe `task.created`, `task.completed`, `task.reopened` o `task.deleted`. Cada evento lleva identificador único, propietario, tarea, versión de la tarea y el estado necesario para recalcular sus métricas.
4. El worker registra el identificador del evento y actualiza la proyección en una sola transacción. Confirma el mensaje después del commit. Ignora duplicados y versiones antiguas; conserva la versión de eliminación para que un evento tardío no restaure la tarea.
5. Los fallos transitorios tienen reintentos limitados. Los mensajes inválidos o que agotan los intentos pasan a una cola de mensajes fallidos (DLQ).

La entrega es **al menos una vez**. Si el publicador se detiene después del envío y antes de registrarlo, puede publicar de nuevo. La idempotencia del consumidor evita contar dos veces una tarea.

## Organización y patrones

Monorepo con `services/api`, `services/worker`, `services/web`, `contracts`, `infrastructure`, `scripts` y `docs`. La API sigue una arquitectura hexagonal organizada por dominio. El worker separa los adaptadores de entrada de las reglas de analítica.

| Decisión | Aplicación concreta |
|---|---|
| Repository | Los casos de uso trabajan con contratos de persistencia pequeños. Prisma y los dobles de prueba deben respetar las mismas reglas. |
| Inyección de dependencias | NestJS conecta los casos de uso con los adaptadores. El dominio se prueba sin levantar PostgreSQL ni RabbitMQ. |
| Adapter y Mapper | Los adaptadores traducen DTO, filas y mensajes cuando sus estructuras difieren del dominio. |
| Eventos de dominio | Los cambios de estado producen hechos que otros consumidores pueden procesar sin modificar el CRUD. |

Así se aplican los principios SOLID: cada caso de uso tiene una responsabilidad, los contratos son específicos, los adaptadores son sustituibles y las dependencias apuntan hacia el dominio. Añadir un consumidor amplía el sistema sin introducir lógica de analítica en la API.

## Modelo de datos

Dos bases PostgreSQL. Las fechas son `timestamptz`. Los identificadores son UUID v7 generados por PostgreSQL con `uuidv7()`: como `DEFAULT` en `users` y `tasks`, y mediante una consulta en la misma transacción para los eventos, porque su id viaja también dentro del mensaje. Empiezan por la fecha, así que el índice crece en orden. La analítica reutiliza los que recibe.

| Tabla | Fechas de auditoría | Índices, además de la clave primaria |
|---|---|---|
| `tasks.users` | `created_at`, `updated_at` | `email` único |
| `tasks.tasks` | `created_at`, `updated_at`, `deleted_at` | `(owner_id, created_at DESC, id DESC)` y `(owner_id, due_at, id)`: los dos órdenes de la lista |
| `tasks.outbox_events` | `created_at`, `published_at` | `id` único; parcial sobre `sequence` con los pendientes de publicar |
| `analytics.task_projection` | `created_at`, `updated_at`, `deleted_at` | `owner_id`: reporte por usuario |
| `analytics.processed_events` | `processed_at` | — |

`deleted_at` existe solo donde se puede eliminar: las tareas. No hay baja de usuarios. Los eventos no se editan, por lo que tampoco llevan `updated_at`; `published_at` y `processed_at` registran su único cambio.

**Vencimiento.** `due_at` guarda un instante. El navegador detecta la zona del usuario, convierte al enviar y al mostrar; la API rechaza fechas sin zona. No se guarda la zona: haría falta para avisos enviados desde el servidor o tareas que se repiten.

**Páginas.** La lista se filtra, ordena y pagina en PostgreSQL, por número de página. Con ese modelo la web refresca solo la página visible tras cada cambio. Con miles de tareas por usuario convendría paginar por cursor y un índice de trigramas para la búsqueda.

## Versiones de referencia

Selección de versiones estables publicada a la fecha de la v1. Son objetivos para la implementación. La compatibilidad completa se comprobará al generar los archivos de bloqueo y construir las imágenes.

### API y herramientas compartidas

| Componente | Versión |
|---|---|
| Node.js LTS · TypeScript estricto · pnpm | 26.15.1 · **7.1.2** · 12.31.0 |
| NestJS (`core`, `platform-fastify`) · Fastify | 12.8.0 · 5.12.10 |
| Prisma CLI, `@prisma/client` y `@prisma/adapter-pg` | 7.10.1 para los tres |
| `@nestjs/jwt` · `argon2` | 12.0.6 · 0.45.3 |
| `class-validator` · `class-transformer` · `@nestjs/swagger` | 0.15.1 · 0.5.1 · 12.2.0 |
| `amqplib` · `@grpc/grpc-js` · `@grpc/proto-loader` · `protobufjs` | 2.4.5 · 1.14.7 · 0.8.1 · 8.8.1 |
| Oxlint · Oxfmt · Jest | 1.100.0 · 0.85.0 · 30.5.2 |

**Prisma:** la CLI ya publicó 8.0.1. Se elige 7.10.1 para coincidir con las versiones estables del cliente y del adaptador PostgreSQL. Los tres se actualizarán juntos.

### Worker

| Componente | Versión |
|---|---|
| Python con `asyncio` · uv | 3.15.3 · 0.14.0 |
| `grpcio`, `grpcio-tools` y `grpcio-health-checking` | 1.86.1 para los tres |
| `protobuf` · `aio-pika` | 7.37.1 · 10.2.8 |
| SQLAlchemy · asyncpg · Alembic | 2.1.10 · 0.32.0 · 1.20.1 |
| Ruff · pytest | 0.17.8 · 9.2.0 |

### Web

| Componente | Versión |
|---|---|
| Svelte · Vite · `@sveltejs/vite-plugin-svelte` | 5.63.0 · 8.4.6 · 7.4.0 |
| Tailwind CSS y `@tailwindcss/vite` | 4.3.5 |
| `shadcn-svelte` (CLI) · `@lucide/svelte` | 1.8.2 · 1.96.0 |
| `svelte-check` · Vitest · Playwright | 4.8.2 · 5.1.2 · 1.66.1 |

La web comparte TypeScript 7 con la API. Se incorporarán solo los componentes de shadcn-svelte necesarios. `svelte-check` comprobará los componentes; la cobertura de Oxlint y Oxfmt sobre `.svelte` se verificará al configurar el proyecto.

### Infraestructura

| Componente | Versión |
|---|---|
| PostgreSQL · RabbitMQ · Nginx (rama estable) | 19.0 · 4.4.2 · 1.30.9 |
| Docker Engine · Docker Compose | 29.10.2 · 5.8.1 |
| Terraform CLI | 1.17.3 |

Fuentes de versiones: [npm](https://www.npmjs.com/), [PyPI](https://pypi.org/), [Node.js](https://nodejs.org/dist/index.json), [Python](https://www.python.org/downloads/), [PostgreSQL](https://www.postgresql.org/support/versioning/), [RabbitMQ](https://github.com/rabbitmq/rabbitmq-server/releases), [Nginx](https://nginx.org/en/download.html), [Docker Engine](https://github.com/moby/moby/releases), [Compose](https://github.com/docker/compose/releases) y [Terraform](https://github.com/hashicorp/terraform/releases).

## Operación y calidad

- **Local:** `docker compose up --build` deberá levantar seis contenedores permanentes: web con Nginx, API, worker, RabbitMQ y un PostgreSQL por servicio. Tres más se ejecutan una vez: credenciales y migraciones de cada base. Solo Nginx publicará un puerto por defecto. RabbitMQ Management se reservará para diagnóstico local.
- **Linux y seguridad:** proxy inverso en Nginx, usuarios sin privilegios, permisos mínimos, secretos fuera de Git, configuración validada al inicio, migraciones automáticas y datos persistentes en volúmenes de Docker. Scripts de Bash y comandos de pnpm facilitan las comprobaciones.
- **Repositorio:** Git, Conventional Commits y EditorConfig. Markdown y Mermaid documentarán la arquitectura; las decisiones posteriores con impacto en los contratos se registrarán mediante ADR.
- **CI:** GitHub Actions ejecutará lint, formato, tipos, pruebas y compilación. Jest cubrirá reglas de negocio y propiedad de tareas; pytest, duplicados y eventos desordenados; Vitest, estados de la interfaz; Playwright, el flujo desde el acceso hasta el reporte.
- **Prueba de recuperación:** detener el worker, completar tareas, reiniciarlo y verificar que las métricas convergen sin duplicados. Repetir con RabbitMQ detenido para comprobar la recuperación desde la outbox.

## Producción propuesta en AWS

```mermaid
flowchart TB
    Browser["Navegador"] -->|HTTPS| CDN["CloudFront y ACM"]
    CDN -->|Archivos| S3["S3 privado"]
    CDN -->|/api/*| ALB["Application Load Balancer"]
    ALB --> API["ECS Fargate · API"]
    API -->|gRPC| Worker["ECS Fargate · worker"]
    API -.->|Eventos| Broker["Amazon MQ · RabbitMQ"]
    Broker -.-> Worker
    API --> Tasks[("RDS PostgreSQL · tareas")]
    Worker --> Metrics[("RDS PostgreSQL · analítica")]
```

CloudFront distribuye la web desde S3 y envía `/api/*` al balanceador sin almacenar respuestas privadas en caché. Las imágenes de los servicios se publican en ECR. ECS, Amazon MQ y RDS se alojan en subredes privadas de la VPC. La API localiza al worker por DNS privado. Los grupos de seguridad limitan el acceso a gRPC, al broker y a las bases de datos.

Cada servicio tiene un rol IAM de mínimo privilegio y obtiene sus secretos desde Secrets Manager. CloudWatch centraliza logs y alertas de errores, antigüedad de mensajes y profundidad de la DLQ.

[Terraform](../infrastructure/terraform/README.md) describe la red y sus reglas de acceso, sin desplegar recursos de pago; el resto está en el [documento técnico](despliegue-aws.md). Antes de un despliegue real se deberán confirmar las versiones disponibles en RDS y Amazon MQ en la región elegida. Las versiones locales no garantizan disponibilidad en AWS.

## Con una semana adicional

Medir la latencia y el tiempo de recuperación bajo carga, ensayar la restauración de datos y evaluar si conviene escalar por separado el consumidor y el servidor gRPC.
