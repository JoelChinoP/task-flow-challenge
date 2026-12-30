# TaskFlow Architect

Gestor de tareas distribuido con autenticación JWT y reportes por usuario. Una API en TypeScript gestiona las tareas y publica eventos; un worker en Python los convierte en métricas; una web en Svelte consume la API.

![Lista de tareas con filtros, vencimientos y reporte de progreso](docs/images/workspace.png)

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

## Demostración en tres minutos

1. Crea una cuenta y añade dos o tres tareas, alguna con vencimiento.
2. Completa una y pulsa «Generar reporte». Las métricas llegan por eventos, así que pueden tardar un par de segundos en reflejar el último cambio.
3. Detén el worker con `docker compose stop worker` y completa otra tarea: la lista sigue funcionando y el reporte avisa de que no está disponible.
4. Espera unos cinco segundos, lo que tarda RabbitMQ en actualizar sus cifras, y mira el evento en cola con `scripts/metrics.sh`.
5. Arranca el worker con `docker compose start worker` y actualiza el reporte: las cifras se recuperan sin duplicados.

| Calendario | Detalle |
|---|---|
| ![Calendario para elegir el vencimiento](docs/images/calendar.png) | ![Detalle de una tarea](docs/images/detail.png) |

No hace falta un `.env`: las contraseñas se generan en el primer arranque. Todo el estado local queda en `.volumes/`, fuera de Git:

```text
.volumes/
├── postgres/tasks       # base de la API
├── postgres/analytics   # base del worker
├── rabbitmq
└── secrets              # una carpeta por servicio
```

`docker compose down` detiene todo y conserva los datos. Para empezar de cero, detén el proyecto y borra `.volumes` entera con `sudo`, porque sus archivos pertenecen a los usuarios de los contenedores. En Windows, clona el repositorio dentro de WSL 2: PostgreSQL no puede usar carpetas de Windows.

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

- **Secretos:** no hay ninguno en el repositorio. En el primer arranque, [`init-secrets.sh`](infrastructure/setup/init-secrets.sh) genera valores aleatorios y entrega a cada servicio solo los suyos, en una carpeta propia con permisos `0400` y el UID de ese servicio.
- **Imágenes:** API y worker usan *distroless*: sin shell ni gestor de paquetes. La web usa Nginx sobre Alpine.
- **Contenedores:** API, worker y web corren sin root, con el sistema de archivos en solo lectura, sin *capabilities* y con `no-new-privileges`.
- **Red:** solo la web publica un puerto. No comparte red con las bases de datos ni con RabbitMQ, y esa red interna no sale a Internet.
- **Bases de datos:** un PostgreSQL por servicio, en redes separadas: el worker ni siquiera resuelve el nombre de la base de tareas. Docker crea cada base; Prisma y Alembic crean las tablas en un paso previo al arranque.
- **RabbitMQ:** la API solo publica y el worker solo consume; ninguno puede crear colas.
- **Nginx** ([configuración](infrastructure/nginx/nginx.conf)): sirve la web, reenvía `/api`, limita la frecuencia de `/auth` y aplica una CSP estricta.
- **Cuentas:** contraseñas con Argon2id y JWT de una hora con algoritmo, emisor y audiencia fijos. Una tarea ajena responde `404`, igual que una inexistente.

Para comprobarlo:

```bash
docker compose exec api sh                      # no existe: la imagen no tiene shell
sudo ls -ln .volumes/secrets/api                # -r-------- 1000
docker compose exec web wget -T2 tasks-db:5432  # bad address
```

## Pruebas

Un comando por comprobación, desde la raíz. Hacen falta Node 26, pnpm 12 y uv; `pnpm install` prepara el resto.

| Comando | Qué comprueba |
|---|---|
| `pnpm lint` | oxlint en API y web, Ruff en el worker |
| `pnpm format:check` | Formato de los tres servicios |
| `pnpm typecheck` | Tipos de API y web |
| `pnpm test:api` | Jest: reglas, propiedad, outbox y errores |
| `pnpm test:web` | Vitest: estados de la interfaz |
| `pnpm test:worker` | pytest: eventos, duplicados y gRPC |
| `pnpm test:integration` | API y worker contra un PostgreSQL desechable, que se crea y se borra solo |
| `pnpm coverage` | Cobertura de los tres, integración incluida. También `coverage:api`, `coverage:web` y `coverage:worker` |

Con el proyecto en marcha:

| Comando | Qué comprueba |
|---|---|
| `pnpm test:smoke` | Tareas, cifras del reporte y aislamiento entre dos cuentas |
| `pnpm test:recovery` | Lo anterior, y además detiene el worker y RabbitMQ y verifica que las métricas se recuperan |
| `pnpm test:e2e` | Recorrido en Chromium. Necesita `playwright-cli` 0.1.21 |

Los de humo y recuperación solo usan Bash, curl y Docker: `scripts/smoke.sh` funciona sin Node.

[GitHub Actions](.github/workflows/ci.yml) está configurado para ejecutar estas comprobaciones y las de Terraform en cada *pull request* y en cada cambio de `main`. No calcula cobertura.

## Observabilidad

- **Registros:** los tres servicios escriben JSON. Nginx anota ruta, estado y duración, pero nunca los parámetros, porque una búsqueda puede contener datos privados.
- **Traza:** cada petición recibe un identificador que viaja por HTTP, gRPC y RabbitMQ. Aparece en la cabecera `X-Request-Id`, en el campo `traceId` de los errores y en los registros de los tres servicios:

  ```bash
  docker compose logs | grep 9697ba2b7e0362983337b794ca0bb235
  ```

  Con el de una tarea creada, la búsqueda muestra la petición en Nginx y el evento procesado en el worker.
- **Eventos acumulados:** `scripts/metrics.sh` muestra los pendientes en la outbox, la antigüedad del primero y la profundidad de cada cola, incluida la DLQ.

## Límites conocidos

- Si PostgreSQL cae más de unos 35 segundos mientras llegan eventos, estos pasan a la cola de fallidos (`analytics.tasks.dlq`) y las métricas de esas tareas quedan atrasadas hasta reenviarlos a mano. Las tareas no se pierden.
- La búsqueda distingue acentos: «diseno» no encuentra «diseño».
- El entorno local usa HTTP, por eso solo escucha en `127.0.0.1`. En producción, TLS termina en CloudFront y el balanceador.
- En local, cada servicio es administrador de su propio PostgreSQL, porque la imagen oficial crea así su usuario. En AWS debe usar un rol sin privilegios.
- El JWT no se puede revocar antes de que caduque.

## Con una semana más

1. **Recuperar métricas sin intervención:** reenvío de la DLQ y reconstrucción de la proyección desde las tareas.
2. **Terraform del resto de AWS:** hoy cubre [la red y sus reglas de acceso](infrastructure/terraform/README.md); faltan cómputo, datos, CDN e IAM.
3. **Observabilidad:** OpenTelemetry sobre el identificador de traza actual, para ver tiempos por tramo, y alertas sobre la outbox y la DLQ.
4. **Refresco y revocación de sesiones**, y pruebas de carga para decidir si separar el consumidor del servidor gRPC.
