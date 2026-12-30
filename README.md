# TaskFlow Architect

Sistema distribuido de gestión de tareas con autenticación JWT y reportes por usuario

| Servicio | Tecnología | Responsabilidad |
|---|---|---|
| [API](services/api/README.md) | TypeScript, NestJS y Fastify | Cuentas, tareas y publicación de eventos |
| [Worker](services/worker/README.md) | Python con asyncio | Consumo de eventos y cálculo del reporte |
| [Web](services/web/README.md) | TypeScript y Svelte | Interfaz que consume la API |

![Lista de tareas con filtros, vencimientos y reporte de progreso](docs/images/workspace.png)

## <img src="docs/images/icons/start.png" width="28" alt=""> Levantar el proyecto

Requisitos

- Docker Engine 25 o superior con Compose v2
- Puerto 8080 libre
- Ninguna dependencia local ni archivo `.env`

```bash
docker compose up --build
```

| Dirección | Contenido |
|---|---|
| <http://localhost:8080> | Aplicación web |
| <http://localhost:8080/api/v1/docs> | OpenAPI interactivo |
| <http://localhost:8080/api/v1/health> | Salud de la API |

| Acción | Comando |
|---|---|
| Usar otro puerto | `WEB_PORT=9090 docker compose up --build` |
| Detener conservando los datos | `docker compose down` |
| Empezar de cero | `docker compose down` y después `sudo rm -r .volumes` |
| Ejecutar en Windows | Clonar el repositorio dentro de WSL 2 |

Las contraseñas se generan en el primer arranque y todo el estado local queda en `.volumes/`, fuera de Git

## <img src="docs/images/icons/flow.png" width="28" alt=""> Probar en tres minutos

1. Crear una cuenta y añadir tres tareas, alguna con vencimiento
2. Completar una y pulsar «Generar reporte»
3. Detener el worker con `docker compose stop worker` y completar otra tarea
4. Comprobar que la lista sigue funcionando y que el reporte avisa de que no está disponible
5. Esperar cinco segundos y ejecutar `scripts/metrics.sh` para ver el evento en cola
6. Arrancar el worker con `docker compose start worker` y actualizar el reporte
7. Comprobar que las cifras se recuperan sin duplicados

| Calendario | Detalle |
|---|---|
| ![Calendario para elegir el vencimiento](docs/images/calendar.png) | ![Detalle de una tarea](docs/images/detail.png) |

## <img src="docs/images/icons/tests.png" width="28" alt=""> Qué pide el reto y dónde está

| Requisito | Dónde revisarlo |
|---|---|
| API con CRUD de tareas y JWT | [services/api](services/api/README.md) |
| SOLID y al menos dos patrones de diseño | [Patrones de la API](services/api/README.md) |
| Worker en Python con eventos y reporte | [services/worker](services/worker/README.md) |
| Frontend con manejo de estados y errores | [services/web](services/web/README.md) |
| Arranque con un único comando | [compose.yaml](compose.yaml) |
| Manejo de Linux, permisos y Nginx | [infrastructure](infrastructure/README.md) |
| AWS con diagrama e infraestructura como código | [Despliegue en AWS](docs/despliegue-aws.md) y [Terraform](infrastructure/terraform/README.md) |
| Cero credenciales en el código | [Secretos](infrastructure/README.md) |
| Tests unitarios en el servicio principal | [Pruebas de la API](services/api/README.md) |

## <img src="docs/images/icons/architecture.png" width="28" alt=""> Arquitectura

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

Las líneas continuas son peticiones con respuesta y las discontinuas son eventos asíncronos

| Problema | Decisión | Alternativa descartada | Coste asumido |
|---|---|---|---|
| Las tareas no deben depender de la analítica | Eventos por RabbitMQ para alimentar las métricas | Llamada HTTP directa al worker en cada cambio, que haría fallar el CRUD cuando el worker cae | El reporte puede ir unos segundos por detrás |
| Guardar la tarea y publicar el evento no puede ser atómico | Transactional Outbox, con tarea y evento en la misma transacción | Publicar después de guardar, que pierde el evento si el proceso muere en medio | Una tabla más y un publicador |
| Un evento puede llegar repetido o desordenado | Deduplicación por identificador y control por versión de la tarea | Confiar en entrega única, que RabbitMQ no garantiza | Dos tablas pequeñas en el worker |
| El reporte es una consulta con respuesta inmediata | gRPC con contrato tipado entre dos lenguajes | REST sin contrato compartido | Generar código desde `.proto` |
| El worker no debe leer ni romper los datos de la API | Un PostgreSQL por servicio en redes separadas | Una base compartida con esquemas | Datos duplicados en la proyección |

Detalle en [Arquitectura](docs/arquitectura-v1.md) y en [Contratos REST, gRPC y AMQP](contracts/README.md)

![Modelo de datos con las dos bases y sus relaciones por eventos](docs/images/modelo-de-datos.png)

## <img src="docs/images/icons/patterns.png" width="28" alt=""> Patrones de diseño y SOLID

| Patrón | Problema que resuelve | Evidencia |
|---|---|---|
| Repository | Tarea y evento deben guardarse juntos y toda consulta debe filtrar por propietario | [`TaskRepository`](services/api/src/tasks/application/task.repository.ts) |
| Inyección de dependencias | Los casos de uso deben poder probarse sin base de datos ni broker | [`tasks.module.ts`](services/api/src/tasks/tasks.module.ts) |
| Adapter | RabbitMQ y gRPC traen reconexiones y plazos que no pertenecen al negocio | [`AmqpEventPublisher`](services/api/src/outbox/infrastructure/amqp-event.publisher.ts) y [`GrpcReportGateway`](services/api/src/reports/infrastructure/grpc-report.gateway.ts) |
| Transactional Outbox | Un cambio y su evento deben ocurrir los dos o ninguno | [`OutboxRelay`](services/api/src/outbox/application/outbox-relay.ts) |
| Eventos de dominio | Cada transición debe dejar constancia de lo ocurrido | [`Task`](services/api/src/tasks/domain/task.ts) |

| Principio | Cómo se cumple |
|---|---|
| Responsabilidad única | `Task` decide transiciones, `TasksService` coordina, el repositorio persiste y el controlador traduce HTTP |
| Abierto y cerrado | Un consumidor nuevo, por ejemplo de notificaciones, se añade con otra cola y sin tocar la API |
| Sustitución de Liskov | Los dobles de prueba cumplen el mismo contrato que los adaptadores reales |
| Segregación de interfaces | `OutboxStore`, `EventPublisher` y `ReportGateway` tienen entre uno y tres métodos |
| Inversión de dependencias | El dominio no importa NestJS, Prisma, RabbitMQ ni gRPC |

Cada patrón con su alternativa descartada en el [README de la API](services/api/README.md)

## <img src="docs/images/icons/security.png" width="28" alt=""> Qué diferencia esta entrega

| Aspecto | Qué se hizo | Cómo comprobarlo |
|---|---|---|
| Recuperación ante fallos | Las métricas convergen tras detener el worker y RabbitMQ | `scripts/smoke.sh --recovery` |
| Aislamiento de datos | El worker no puede resolver el nombre de la base de tareas | `docker compose exec web wget -T2 tasks-db:5432` |
| Secretos | Ninguno en el repositorio y cada servicio recibe solo los suyos con permisos `0400` | `sudo ls -ln .volumes/secrets/api` |
| Imágenes mínimas | API y worker en distroless, sin shell ni gestor de paquetes | `docker compose exec api sh` |
| Trazabilidad | Un identificador sigue cada petición por HTTP, gRPC y RabbitMQ | `docker compose logs \| grep <traceId>` |
| Privacidad en registros | Nginx no registra parámetros de búsqueda ni en accesos ni en errores | [nginx.conf](infrastructure/nginx/nginx.conf) |
| Concurrencia | Veinte cambios simultáneos sobre una tarea conservan sus versiones | `pnpm test:integration` |
| Infraestructura validada | Terraform con pruebas que fallan si el balanceador queda abierto a Internet | [Terraform](infrastructure/terraform/README.md) |

## <img src="docs/images/icons/cicd.png" width="28" alt=""> Pruebas

Un comando por comprobación desde la raíz, con Node 26, pnpm 12 y uv

| Comando | Qué comprueba | Resultado actual |
|---|---|---|
| `pnpm lint` | oxlint en API y web y Ruff en el worker | Sin avisos |
| `pnpm typecheck` | Tipos de API y web | Sin errores |
| `pnpm test:api` | Reglas, propiedad, outbox y errores | 82 pruebas |
| `pnpm test:web` | Estados de la interfaz | 53 pruebas |
| `pnpm test:worker` | Eventos, duplicados y gRPC | 53 pruebas |
| `pnpm test:integration` | API y worker contra un PostgreSQL desechable | 7 y 62 pruebas |
| `pnpm coverage` | Cobertura de los tres servicios | API 82 %, web 96 %, worker 84 % |

Con el proyecto en marcha

| Comando | Qué comprueba | Resultado actual |
|---|---|---|
| `pnpm test:smoke` | Tareas, reporte, traza y aislamiento entre cuentas | 29 comprobaciones |
| `pnpm test:recovery` | Lo anterior más la caída del worker y de RabbitMQ | 37 comprobaciones |
| `pnpm test:e2e` | Recorrido en Chromium con `playwright-cli` 0.1.21 | 12 pasos |

`scripts/smoke.sh` solo necesita Bash, curl y Docker

El flujo de [GitHub Actions](.github/workflows/ci.yml) ejecuta estas comprobaciones y las de Terraform en cada pull request y en cada cambio de `main`

## <img src="docs/images/icons/containers.png" width="28" alt=""> Documentación

| Documento | Contenido |
|---|---|
| [API](services/api/README.md) | Capas, patrones con su fundamento, errores, seguridad y pruebas |
| [Worker](services/worker/README.md) | Recorrido de un evento, garantías y cálculo del reporte |
| [Web](services/web/README.md) | Consumo de la API, estados, errores y accesibilidad |
| [Infraestructura](infrastructure/README.md) | Compose, imágenes, redes, secretos, Nginx y observabilidad |
| [Contratos](contracts/README.md) | REST, gRPC, AMQP y formato de errores |
| [Arquitectura](docs/arquitectura-v1.md) | Decisiones, modelo de datos y versiones |
| [Despliegue en AWS](docs/despliegue-aws.md) | Diagrama, red, IAM, secretos y secuencia de despliegue |
| [Terraform](infrastructure/terraform/README.md) | Red y reglas de acceso validadas sin cuenta de AWS |
| [Presentación](docs/taskflow-architect.pdf) | Resumen visual en PDF y en [PowerPoint editable](docs/taskflow-architect.pptx) |
| [Enunciado](docs/reto-tecnico.md) | Texto original del reto |

## <img src="docs/images/icons/observability.png" width="28" alt=""> Límites conocidos

- Una caída de PostgreSQL de más de 35 segundos envía los eventos a la cola de fallidos y hay que reenviarlos a mano, sin pérdida de tareas
- La búsqueda distingue acentos, de modo que «diseno» no encuentra «diseño»
- El entorno local usa HTTP y por eso solo escucha en `127.0.0.1`
- En local cada servicio administra su propio PostgreSQL y en AWS debe usar un rol sin privilegios
- El JWT no se puede revocar antes de que caduque
- Terraform cubre la red y el resto de AWS está en el documento técnico

## <img src="docs/images/icons/roadmap.png" width="28" alt=""> Con una semana más

| Mejora | Motivo |
|---|---|
| Reenvío automático de la cola de fallidos y reconstrucción de la proyección | Recuperar métricas sin intervención manual |
| Terraform de cómputo, datos, CDN e IAM | Completar lo descrito en el documento de AWS |
| OpenTelemetry sobre el identificador de traza actual | Ver tiempos por tramo y alertar sobre la outbox y la cola de fallidos |
| Refresco y revocación de sesiones | Cerrar una sesión antes de que caduque el token |
| Pruebas de carga | Decidir con datos si separar el consumidor del servidor gRPC |
