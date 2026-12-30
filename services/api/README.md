# API

Servicio principal en TypeScript con NestJS y Fastify

- Registrar cuentas y emitir JWT
- Crear, listar, cambiar y eliminar tareas del propietario
- Guardar cada cambio junto con su evento y publicarlo en RabbitMQ
- Pedir el reporte al worker por gRPC

[Volver al inicio](../../README.md)

## <img src="../../docs/images/icons/architecture.png" width="28" alt=""> Estructura

```text
src/
├── tasks/
│   ├── domain/          reglas de la tarea, sin framework
│   ├── application/     caso de uso y puerto TaskRepository
│   ├── http/            controlador y validación de entrada
│   └── infrastructure/  repositorio Prisma y codificación del evento
├── auth/                mismo reparto para cuentas y tokens
├── outbox/              relay, puertos y publicador AMQP
├── reports/             puerto ReportGateway y adaptador gRPC
├── http/                filtro global de errores
├── shared/              errores de aplicación e identificador de traza
└── config/              configuración validada al arrancar
```

Las dependencias apuntan hacia dentro, de `http` e `infrastructure` hacia `application` y de ahí hacia `domain`

## <img src="../../docs/images/icons/flow.png" width="28" alt=""> Recorrido de una petición

Completar una tarea con `PATCH /api/v1/tasks/:id`

1. Nginx asigna el identificador de traza y reenvía la petición
2. El guard valida el JWT y obtiene el usuario
3. El DTO valida la forma de la entrada
4. `TasksService` pide al repositorio aplicar la transición
5. El repositorio abre una transacción y bloquea la fila con `FOR UPDATE`
6. `Task.change` devuelve el estado nuevo y el evento `completed`
7. La transacción guarda la tarea y el evento en la outbox
8. El relay publica el evento y lo marca solo tras la confirmación de RabbitMQ

## <img src="../../docs/images/icons/patterns.png" width="28" alt=""> Patrones de diseño

### Repository

| Aspecto                | Detalle                                                                                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problema               | Tarea y evento deben guardarse juntos y ninguna consulta debe olvidar el filtro por propietario                                                      |
| Decisión               | Puerto `TaskRepository` cuyo `update` recibe la transición y ejecuta bloqueo, cambio y evento en una transacción                                     |
| Alternativa descartada | Usar Prisma desde el servicio, que reparte la regla de atomicidad y obliga a probar con base de datos                                                |
| Evidencia              | [`task.repository.ts`](src/tasks/application/task.repository.ts) y [`prisma-task.repository.ts`](src/tasks/infrastructure/prisma-task.repository.ts) |

### Inyección de dependencias

| Aspecto                | Detalle                                                                                         |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| Problema               | Los casos de uso deben probarse sin PostgreSQL, RabbitMQ ni el worker                           |
| Decisión               | Los módulos de NestJS enlazan cada puerto abstracto con su adaptador                            |
| Alternativa descartada | Instanciar adaptadores dentro de los servicios, que impide sustituirlos                         |
| Evidencia              | [`tasks.module.ts`](src/tasks/tasks.module.ts) y los dobles de [`test/fakes.ts`](test/fakes.ts) |

### Adapter

| Aspecto                | Detalle                                                                                                                                                                                                                                |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problema               | RabbitMQ, gRPC, JWT y Argon2 traen reconexiones, plazos y formatos ajenos al negocio                                                                                                                                                   |
| Decisión               | Un adaptador por tecnología detrás de un puerto de uno a tres métodos                                                                                                                                                                  |
| Alternativa descartada | Llamar a las bibliotecas desde los casos de uso, que mezcla reglas con detalles de red                                                                                                                                                 |
| Evidencia              | [`amqp-event.publisher.ts`](src/outbox/infrastructure/amqp-event.publisher.ts), [`grpc-report.gateway.ts`](src/reports/infrastructure/grpc-report.gateway.ts) y [`jwt-token.service.ts`](src/auth/infrastructure/jwt-token.service.ts) |

### Transactional Outbox

| Aspecto                | Detalle                                                                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Problema               | Una base de datos y un broker no comparten transacción                                                                              |
| Decisión               | Guardar el evento en la misma transacción que la tarea y publicarlo después con confirmación                                        |
| Alternativa descartada | Publicar tras guardar, que pierde el evento si el proceso muere entre ambos pasos                                                   |
| Evidencia              | [`outbox-relay.ts`](src/outbox/application/outbox-relay.ts) y la prueba de integración que revierte la tarea cuando falla el evento |

### Eventos de dominio en una entidad inmutable

| Aspecto                | Detalle                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| Problema               | Un cambio de estado y su evento pueden desalinearse si se construyen en lugares distintos |
| Decisión               | Cada transición de `Task` devuelve el estado nuevo y el hecho ocurrido                    |
| Alternativa descartada | Emitir el evento desde el servicio, que permite cambiar el estado sin evento              |
| Evidencia              | [`task.ts`](src/tasks/domain/task.ts)                                                     |

## <img src="../../docs/images/icons/tests.png" width="28" alt=""> SOLID

| Principio                 | Cómo se cumple                                                                                                  | Evidencia                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Responsabilidad única     | Transiciones en `Task`, coordinación en `TasksService`, persistencia en el repositorio y HTTP en el controlador | [`tasks/`](src/tasks)                                                                  |
| Abierto y cerrado         | Un consumidor nuevo se añade con otra cola sin modificar la API                                                 | [`definitions.template.json`](../../infrastructure/rabbitmq/definitions.template.json) |
| Sustitución de Liskov     | Los dobles en memoria pasan por los mismos casos que los adaptadores reales                                     | [`test/fakes.ts`](test/fakes.ts)                                                       |
| Segregación de interfaces | Puertos pequeños y separados por consumidor                                                                     | [`outbox/application/ports.ts`](src/outbox/application/ports.ts)                       |
| Inversión de dependencias | El dominio no importa NestJS, Prisma, RabbitMQ ni gRPC                                                          | [`tasks/domain`](src/tasks/domain)                                                     |

## <img src="../../docs/images/icons/observability.png" width="28" alt=""> Errores y validación

Un filtro global convierte cualquier fallo al mismo formato

```json
{
  "statusCode": 404,
  "code": "TASK_NOT_FOUND",
  "message": "Task not found",
  "traceId": "9697ba2b7e0362983337b794ca0bb235"
}
```

| Código                                    | HTTP | Origen                                               |
| ----------------------------------------- | ---- | ---------------------------------------------------- |
| `VALIDATION_ERROR`                        | 400  | DTO, reglas de dominio o cuerpo mal formado          |
| `UNAUTHENTICATED` e `INVALID_CREDENTIALS` | 401  | Token ausente o inválido y acceso fallido            |
| `TASK_NOT_FOUND` y `NOT_FOUND`            | 404  | Tarea inexistente o ajena y ruta desconocida         |
| `EMAIL_TAKEN`                             | 409  | Correo ya registrado                                 |
| `INTERNAL_ERROR`                          | 500  | Fallo inesperado, con el detalle solo en el registro |
| `REPORT_UNAVAILABLE`                      | 503  | Worker sin respuesta en dos segundos                 |

La entrada se valida en tres niveles

- El DTO rechaza campos desconocidos, tipos incorrectos y fechas sin zona horaria
- El dominio aplica las reglas exactas, como la longitud contada en caracteres
- PostgreSQL mantiene restricciones `CHECK` como última barrera

## <img src="../../docs/images/icons/security.png" width="28" alt=""> Seguridad

| Medida                                                        | Motivo                                                                  |
| ------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Contraseñas con Argon2id                                      | Resistir ataques por fuerza bruta si se filtra la base                  |
| JWT HS256 de una hora con emisor y audiencia fijos            | Impedir tokens firmados con otro algoritmo o emitidos para otro sistema |
| Verificación de contraseña también cuando el correo no existe | No revelar por tiempo de respuesta qué correos están registrados        |
| Una tarea ajena responde 404 igual que una inexistente        | No confirmar la existencia de datos de otra persona                     |
| Autorización por propietario en cada consulta                 | No depender de que cada llamada recuerde filtrar                        |
| Cuerpo limitado a 16 KB                                       | Rechazar peticiones desproporcionadas                                   |
| Configuración validada al arrancar sin mostrar valores        | Fallar pronto y no filtrar secretos en los registros                    |

## <img src="../../docs/images/icons/data.png" width="28" alt=""> Datos y concurrencia

- Identificadores UUID v7 generados por PostgreSQL
- Bloqueo de fila y número de versión para que dos cambios simultáneos no se pisen
- Borrado lógico con `deleted_at`, que para la API equivale a no existir
- Filtros, búsqueda, orden y paginación resueltos en PostgreSQL
- Migraciones aplicadas por un paso previo al arranque con la misma imagen

## <img src="../../docs/images/icons/cicd.png" width="28" alt=""> Pruebas

| Archivo                                                                            | Qué demuestra                                                        |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| [`task.spec.ts`](src/tasks/domain/task.spec.ts)                                    | Reglas y transiciones de la tarea                                    |
| [`auth.service.spec.ts`](src/auth/application/auth.service.spec.ts)                | Registro, acceso y verificación sin revelar correos                  |
| [`outbox-relay.spec.ts`](src/outbox/application/outbox-relay.spec.ts)              | Publicación en orden y eventos fallidos que siguen pendientes        |
| [`confirmed-channel.spec.ts`](src/outbox/infrastructure/confirmed-channel.spec.ts) | Un mensaje sin cola de destino cuenta como fallo                     |
| [`http.spec.ts`](test/http.spec.ts)                                                | Contrato HTTP completo con dobles en memoria                         |
| [`task-repository.integration-spec.ts`](test/task-repository.integration-spec.ts)  | Atomicidad, propiedad y veinte cambios simultáneos contra PostgreSQL |

```bash
pnpm test:api           # 82 pruebas unitarias
pnpm test:integration   # 7 pruebas contra un PostgreSQL desechable
pnpm coverage:api       # 82 % de líneas
```
