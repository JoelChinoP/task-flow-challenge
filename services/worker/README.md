# Worker

Servicio de analítica en Python con asyncio

- Consumir los eventos de tareas desde RabbitMQ
- Mantener una proyección propia en PostgreSQL
- Servir el reporte de cada usuario por gRPC

[Volver al inicio](../../README.md)

## <img src="../../docs/images/icons/architecture.png" width="28" alt=""> Estructura

```text
taskflow_worker/
├── domain.py             evento, reporte y validación de identificadores
├── application.py        aplicar un evento con reintentos acotados
├── adapters/
│   ├── amqp.py           consumidor de RabbitMQ y decodificación Protobuf
│   ├── postgres.py       proyección, deduplicación y consulta del reporte
│   └── grpc_server.py    servicio GetReport y salud
├── config.py             configuración validada y registros JSON
├── healthcheck.py        comprobación de salud sin shell
└── __main__.py           composición y ciclo de vida del proceso
migrations/               esquema con Alembic
```

El consumidor y el servidor gRPC comparten proceso y bucle de eventos

## <img src="../../docs/images/icons/flow.png" width="28" alt=""> Recorrido de un evento

1. RabbitMQ entrega el mensaje con su identificador de traza
2. El adaptador decodifica el Protobuf y valida tipo, estado, fechas e identificadores
3. Una transacción registra el identificador del evento en `processed_events`
4. La misma transacción actualiza `task_projection` solo si la versión es mayor
5. Tras el commit se confirma el mensaje a RabbitMQ

## <img src="../../docs/images/icons/security.png" width="28" alt=""> Garantías

| Situación | Qué ocurre | Motivo |
|---|---|---|
| El mismo evento llega dos veces | Se confirma sin aplicar | El identificador ya está en `processed_events` |
| Un evento antiguo llega después de uno nuevo | Se ignora | Su versión no supera la guardada |
| Llega un evento de una tarea eliminada | No la restaura | La fila se conserva con `deleted_at` |
| El mensaje no es un evento válido | Va a la cola de fallidos sin reintento | Reintentar no lo arreglaría |
| PostgreSQL no responde | Cinco reintentos con esperas de 1, 2, 4, 8 y 10 segundos | Sobrevivir a caídas breves |
| Los reintentos se agotan | El mensaje va a la cola de fallidos | No bloquear el resto de eventos |
| El proceso recibe SIGTERM | Termina los mensajes en curso y devuelve el resto a la cola | No perder ni duplicar trabajo |
| RabbitMQ desaparece | Reconexión con espera creciente de 1 a 15 segundos | Recuperarse sin reiniciar el contenedor |

La confirmación manual después del commit convierte la entrega en al menos una vez, y la deduplicación la hace segura

## <img src="../../docs/images/icons/data.png" width="28" alt=""> Reporte

| Métrica | Cálculo |
|---|---|
| Tareas pendientes | Filas con estado `PENDING` y sin `deleted_at` |
| Tareas completadas | Filas con estado `COMPLETED` y sin `deleted_at` |
| Tiempo medio de resolución | Media de `completed_at - created_at` de las completadas |

- Una tarea reabierta deja de contar como completada
- Sin tareas completadas el promedio queda sin valor en lugar de cero
- La consulta tiene un plazo de 1,5 segundos, inferior al de 2 segundos de la API
- Un fallo responde `UNAVAILABLE` sin enviar el texto de la excepción

## <img src="../../docs/images/icons/observability.png" width="28" alt=""> Registros

- Formato JSON con el campo `traceId` de la petición que originó el evento o la llamada
- Un identificador mal formado se descarta antes de escribirlo
- Los errores de conexión registran solo el tipo, porque el mensaje puede incluir credenciales

## <img src="../../docs/images/icons/cicd.png" width="28" alt=""> Pruebas

| Archivo | Qué demuestra |
|---|---|
| [`test_decode_event.py`](tests/test_decode_event.py) | Eventos inválidos rechazados uno por uno |
| [`test_consumer.py`](tests/test_consumer.py) | Reintentos, cola de fallidos y traza por mensaje con entregas simultáneas |
| [`test_postgres.py`](tests/test_postgres.py) | Deduplicación, versiones, lápidas y reporte contra PostgreSQL |
| [`test_grpc_server.py`](tests/test_grpc_server.py) | Servidor y cliente reales sobre la interfaz local |
| [`test_lifecycle.py`](tests/test_lifecycle.py) | Señales y salida con error cuando una tarea interna muere |

```bash
pnpm test:worker        # 53 pruebas sin base de datos
pnpm test:integration   # 62 pruebas con un PostgreSQL desechable
pnpm coverage:worker    # 84 % con ramas
```
