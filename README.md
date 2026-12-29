# TaskFlow Architect

Gestor de tareas distribuido con autenticación JWT y reportes por usuario. Una API en TypeScript gestiona las tareas y publica eventos; un worker en Python los convierte en métricas; una web en Svelte consume la API.

## Arranque

Requisitos: Docker Engine 25 o posterior, con Compose v2, y el puerto 8080 libre. No hace falta instalar nada más ni crear un `.env`.

```bash
docker compose up --build
```

| URL | Contenido |
|---|---|
| <http://localhost:8080> | Aplicación web |
| <http://localhost:8080/api/v1/docs> | OpenAPI interactivo |
| <http://localhost:8080/api/v1/health> | Salud de la API |

Si el 8080 está ocupado: `WEB_PORT=9090 docker compose up --build`.

**Demostración:** crea una cuenta, añade tareas, completa alguna y pulsa «Generar reporte». Las métricas llegan por eventos, así que pueden tardar un par de segundos en reflejar el último cambio.

`docker compose down` detiene todo y conserva los datos. Con `-v` borra también cuentas, tareas y credenciales locales.

## Arquitectura

```mermaid
flowchart TB
    Browser["Navegador · Svelte"] -->|HTTP| Nginx["Nginx · web y proxy inverso"]
    Nginx -->|"REST /api/v1"| API["API · NestJS y Fastify"]
    API -->|"Tarea + evento en una transacción"| Tasks[("PostgreSQL · tareas y outbox")]
    API -.->|Eventos Protobuf| MQ["RabbitMQ"]
    MQ -.-> Worker["Worker · Python asyncio"]
    MQ -.->|Fallidos| DLQ["DLQ"]
    API -->|gRPC GetReport| Worker
    Worker --> Metrics[("PostgreSQL · analítica")]
```

| Decisión | Por qué | Qué cuesta |
|---|---|---|
| Eventos para las métricas | Las tareas siguen funcionando aunque caiga la analítica o el broker | El reporte puede ir unos segundos por detrás |
| gRPC para pedir el reporte | Es una consulta con respuesta inmediata y contrato tipado entre dos lenguajes | Generar código desde `.proto` |
| Transactional Outbox | Guardar la tarea y publicar en RabbitMQ no puede ser atómico; guardar tarea y evento juntos, sí | Una tabla y un publicador |
| Una base por servicio | El worker no puede leer ni romper los datos de la API | Datos duplicados en la proyección |

La entrega es **al menos una vez**. El worker descarta eventos repetidos por su identificador y los atrasados por la versión de la tarea. Una tarea eliminada deja una marca para que un evento tardío no la restaure.

[Arquitectura y versiones](docs/arquitectura-v1.md) · [Contratos REST, gRPC y AMQP](contracts/README.md) · [Despliegue en AWS](docs/despliegue-aws.md) · [Enunciado](docs/reto-tecnico.md)

## Patrones y SOLID

| Patrón | Dónde | Qué resuelve |
|---|---|---|
| Repository | [`TaskRepository`](services/api/src/tasks/application/task.repository.ts) y su [versión Prisma](services/api/src/tasks/infrastructure/prisma-task.repository.ts) | Obliga a que tarea y evento se guarden juntos y a que toda consulta filtre por propietario |
| Inyección de dependencias | [`tasks.module.ts`](services/api/src/tasks/tasks.module.ts), [`outbox.module.ts`](services/api/src/outbox/outbox.module.ts) | Los casos de uso reciben contratos; las pruebas usan dobles sin base de datos ni broker |
| Adapter | [`AmqpEventPublisher`](services/api/src/outbox/infrastructure/amqp-event.publisher.ts), [`GrpcReportGateway`](services/api/src/reports/infrastructure/grpc-report.gateway.ts) | Aísla RabbitMQ y gRPC, con sus reconexiones y plazos |
| Eventos de dominio | [`Task`](services/api/src/tasks/domain/task.ts) | Cada transición devuelve el estado nuevo y el hecho ocurrido |

- **Responsabilidad única:** `Task` decide transiciones, `TasksService` coordina, el repositorio persiste y el controlador traduce HTTP.
- **Abierto/cerrado:** otro consumidor, por ejemplo de notificaciones, se añade con una cola nueva y sin tocar la API.
- **Sustitución:** los dobles de prueba respetan el mismo contrato que los adaptadores reales.
- **Segregación de interfaces:** `OutboxStore`, `EventPublisher` y `ReportGateway` tienen entre uno y tres métodos.
- **Inversión de dependencias:** el dominio no importa NestJS, Prisma, RabbitMQ ni gRPC.

## Seguridad, Linux y Nginx

- **Secretos:** no hay ninguno en el repositorio. En el primer arranque, [`init-secrets.sh`](infrastructure/setup/init-secrets.sh) genera valores aleatorios y entrega a cada servicio solo los suyos, en un volumen propio con permisos `0400` y el UID de ese servicio.
- **Contenedores:** API, worker y web corren sin root, con el sistema de archivos en solo lectura, sin *capabilities* y con `no-new-privileges`.
- **Red:** solo la web publica un puerto. No comparte red con las bases de datos ni con RabbitMQ, y esa red interna no sale a Internet.
- **PostgreSQL y RabbitMQ:** cada servicio tiene un rol que no puede conectarse a la base ajena. La API solo publica y el worker solo consume; ninguno puede crear colas.
- **Nginx** ([configuración](infrastructure/nginx/nginx.conf)): sirve la web, reenvía `/api`, limita la frecuencia de `/auth` y aplica una CSP estricta.
- **Cuentas:** contraseñas con Argon2id y JWT de una hora con algoritmo, emisor y audiencia fijos. Una tarea ajena responde `404`, igual que una inexistente.

Para comprobarlo:

```bash
docker compose exec api id                      # uid=1000
docker compose exec api ls -ln /run/taskflow    # -r-------- 1000
docker compose exec web wget -T2 postgres:5432  # bad address
```

## Pruebas

Con el proyecto en marcha, este script de Bash comprueba tareas, cifras del reporte y aislamiento entre dos cuentas:

```bash
scripts/smoke.sh
scripts/smoke.sh --recovery   # además detiene el worker y RabbitMQ, y verifica que las métricas se recuperan
```

Las pruebas de cada servicio necesitan sus herramientas locales:

```bash
pnpm install                       # Node 26 y pnpm 12
pnpm --filter @taskflow/api test   # Jest: reglas, propiedad, outbox y errores
pnpm --filter @taskflow/web test   # Vitest: estados de la interfaz

cd services/worker                 # uv
scripts/generate_protos.sh && uv run pytest
```

Las de integración requieren un PostgreSQL vacío en `TEST_DATABASE_URL`; sin esa variable, pytest las omite. En la API se ejecutan con `test:integration`, tras aplicar las migraciones, y demuestran que un fallo al guardar el evento revierte la tarea.

## Límites conocidos

- Si PostgreSQL cae más de unos 35 segundos mientras llegan eventos, estos pasan a la cola de fallidos (`analytics.tasks.dlq`) y las métricas de esas tareas quedan atrasadas hasta reenviarlos a mano. Las tareas no se pierden.
- La búsqueda distingue acentos: «diseno» no encuentra «diseño».
- El entorno local usa HTTP, por eso solo escucha en `127.0.0.1`. En producción, TLS termina en CloudFront y el balanceador.
- El JWT no se puede revocar antes de que caduque.

## Con una semana más

1. **Recuperar métricas sin intervención:** reenvío de la DLQ y reconstrucción de la proyección desde las tareas.
2. **CI en GitHub Actions** con las comprobaciones actuales, el script de humo y pruebas de navegador.
3. **Terraform** de lo descrito en el documento de AWS.
4. **Observabilidad:** trazas desde la petición hasta el evento, y métricas de antigüedad de la outbox y profundidad de la DLQ.
5. **Refresco y revocación de sesiones**, y pruebas de carga para decidir si separar el consumidor del servidor gRPC.
