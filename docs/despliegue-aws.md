# Despliegue en AWS

Documento técnico de infraestructura. Describe cómo llevar TaskFlow a producción; **no se ha desplegado nada**. El enunciado admite este formato como alternativa a Terraform o CloudFormation. La red y los grupos de seguridad están además en [Terraform](../infrastructure/terraform/README.md).

[Arquitectura v1](arquitectura-v1.md) · [README](../README.md)

## Vista general

```mermaid
flowchart TB
    Browser["Navegador"] -->|HTTPS| CDN["CloudFront + WAF"]
    CDN -->|Archivos| S3["S3 privado"]
    CDN -->|"/api/*"| ALB

    subgraph VPC["VPC · 2 zonas de disponibilidad"]
        subgraph Public["Subredes públicas"]
            ALB["Application Load Balancer"]
        end
        subgraph App["Subredes privadas · aplicación"]
            API["ECS Fargate · API"]
            Worker["ECS Fargate · worker"]
        end
        subgraph Data["Subredes privadas · datos"]
            MQ["Amazon MQ · RabbitMQ"]
            Tasks[("RDS · tareas")]
            Metrics[("RDS · analítica")]
        end
    end

    ALB --> API
    API -->|gRPC| Worker
    API -.->|Eventos| MQ
    MQ -.-> Worker
    API --> Tasks
    Worker --> Metrics
```

## De Compose a AWS

| Local | Producción | Cambio |
|---|---|---|
| Nginx, archivos estáticos | S3 privado + CloudFront con Origin Access Control | Las cabeceras de seguridad pasan a una *response headers policy*. |
| Nginx, proxy y límite de `/auth` | CloudFront + ALB; regla de tasa en WAF | `/api/*` sin caché, reenviando `Authorization`. |
| Contenedores `api` y `worker` | Servicios ECS Fargate, imágenes en ECR | Mismas imágenes; cambian los secretos y direcciones. |
| Dos PostgreSQL, `tasks-db` y `analytics-db` | Dos instancias RDS | Mismo aislamiento por red. El servicio pasa a usar un rol sin privilegios de administrador. |
| RabbitMQ con definiciones | Amazon MQ, clúster en varias zonas | La topología se carga como paso de despliegue. |
| Secretos en volúmenes de Docker | Secrets Manager | Credenciales con rotación y auditoría. |

ECS en vez de EKS: son dos servicios y no justifican operar Kubernetes. Amazon MQ en vez de SQS/SNS: conserva el protocolo y el código probados en local, a cambio de un coste fijo de broker.

## Red

- VPC con tres niveles de subred en dos zonas: pública (ALB), aplicación (ECS) y datos (RDS, Amazon MQ). El nivel de datos no tiene ruta a Internet.
- Las tareas de ECS salen por *VPC endpoints* a ECR, S3, Secrets Manager y CloudWatch Logs, sin necesidad de NAT Gateway.
- El ALB solo acepta tráfico desde CloudFront: lista de prefijos gestionada más una cabecera secreta comprobada en el listener.
- La API localiza al worker por DNS privado con AWS Cloud Map (`worker.taskflow.internal:50051`).

| Grupo de seguridad | Entrada permitida |
|---|---|
| `alb` | 443 desde la lista de prefijos de CloudFront |
| `api` | 3000 desde `alb` |
| `worker` | 50051 desde `api` |
| `mq` | 5671 (AMQPS) desde `api` y `worker` |
| `rds-tasks` | 5432 desde `api` |
| `rds-analytics` | 5432 desde `worker` |

HTTPS termina en CloudFront con certificado de ACM y se repite hasta el ALB. RDS y Amazon MQ exigen TLS. El tráfico gRPC interno va sin TLS en la v1, protegido por grupo de seguridad; ECS Service Connect con TLS es la mejora prevista.

## IAM de mínimo privilegio

Cada servicio tiene dos roles: el de **ejecución**, que usa ECS para arrancar la tarea, y el de **tarea**, que usa el código.

| Rol | Permisos |
|---|---|
| `api-execution` | Descargar su repositorio de ECR, escribir en su grupo de logs, leer solo los secretos `taskflow/api/*` |
| `worker-execution` | Lo mismo, limitado a su repositorio, sus logs y `taskflow/worker/*` |
| `api-task`, `worker-task` | Ninguno: el código no llama a servicios de AWS |
| `deploy` (GitHub Actions por OIDC) | Publicar en los dos repositorios de ECR, registrar definiciones de tarea, ejecutar y consultar las tareas de migración, actualizar los dos servicios, `iam:PassRole` restringido a los cuatro roles anteriores, escribir en el bucket web e invalidar su distribución |

Ejemplo de la política de secretos de la API:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "secretsmanager:GetSecretValue",
      "Resource": "arn:aws:secretsmanager:REGION:ACCOUNT_ID:secret:taskflow/api/*"
    }
  ]
}
```

No hay claves de acceso de larga duración: el pipeline asume `deploy` mediante OIDC, limitado al repositorio y a la rama principal.

## Secretos y configuración

ECS inyecta `DATABASE_URL`, `AMQP_URL` y `JWT_SECRET` desde Secrets Manager como variables de entorno. Los servicios ya las aceptan así, además de la variante `_FILE` de Compose; no hay que cambiar código. Los usuarios del broker son los mismos que en local. Los de base de datos deben ser roles sin privilegios de administrador, dueños solo de su base. Tras rotar un secreto se fuerza un nuevo despliegue del servicio. Rotar `JWT_SECRET` cierra las sesiones abiertas.

## Secuencia de despliegue

1. **Base:** red, grupos de seguridad, ECR, secretos, RDS, Amazon MQ, ALB, S3 y CloudFront.
2. **Bases y topología:** crear en cada RDS el rol del servicio y cargar `infrastructure/rabbitmq/definitions.template.json` en el broker. Los servicios no tienen permiso para crear colas. La API de administración del broker necesita un grupo de seguridad temporal, porque los permanentes solo abren 5671.
3. **Imágenes:** el pipeline prueba, construye, analiza y publica con la etiqueta del commit. Las etiquetas de ECR son inmutables.
4. **Migraciones:** tarea ECS puntual por servicio, antes de actualizarlo. Es el mismo paso que `api-migrate` y `worker-migrate` en Compose, con la misma imagen y otro comando.
5. **Worker y después API:** el consumidor se actualiza primero para que entienda cualquier evento nuevo. Despliegue gradual con *circuit breaker* y vuelta atrás automática.
6. **Web:** subir los archivos con hash, después `index.html`, e invalidar solo `index.html`.
7. **Comprobación:** salud del ALB y recorrido real de alta, tarea y reporte.

Las migraciones siguen el patrón expandir y contraer: la versión anterior del código debe funcionar con el esquema nuevo, de modo que volver atrás no exija deshacer la base de datos.

## Escalado y disponibilidad

- **API:** mínimo dos tareas en zonas distintas, escalado por CPU y por solicitudes del ALB. Varias réplicas pueden publicar el mismo evento de la outbox; el worker lo descarta por su identificador.
- **Worker:** mínimo dos tareas. La proyección aplica versiones de forma atómica, por lo que admite consumidores en paralelo. Con más de una réplica, gRPC necesita reparto en el cliente o Service Connect.
- **RDS:** Multi-AZ. **Amazon MQ:** clúster de tres nodos, requerido para que las colas *quorum* toleren la pérdida de uno.

## Observabilidad

Los contenedores escriben en la salida estándar y CloudWatch Logs los recoge con retención definida (30 días).

| Alarma | Señal de |
|---|---|
| Mensajes en `analytics.tasks.dlq` > 0 | Evento inválido o reintentos agotados |
| Profundidad de `analytics.tasks` creciente durante 10 min | Worker detenido o insuficiente |
| Antigüedad del evento pendiente más viejo en la outbox > 5 min (métrica derivada de logs, **por implementar**) | Publicador o broker con problemas |
| Tasa de 5xx del ALB y latencia p95 | Degradación de la API |
| CPU, conexiones y espacio libre de RDS | Capacidad de base de datos |

Las alarmas notifican por SNS.

## Recuperación

| Fallo | Comportamiento | Acción |
|---|---|---|
| Worker caído | El CRUD sigue; los reportes responden `503` | ECS lo repone y la cola se consume |
| Broker caído | Los eventos esperan en la outbox | Se publican al volver |
| Mensajes en la DLQ | Las métricas de esas tareas quedan atrasadas | Corregir la causa y reenviar con *shovel*; la deduplicación lo hace seguro |
| Pérdida de la base de analítica | Reportes no disponibles o incompletos | Restaurar a un punto en el tiempo |
| Pérdida de la base de tareas | Servicio no disponible | Restaurar a un punto en el tiempo |

RDS conserva copias automáticas durante 7 días. Objetivos iniciales, pendientes de ensayo: pérdida máxima de datos de 5 minutos y recuperación en menos de 1 hora. Restaurar solo una de las bases deja diferencias entre tareas y métricas; reconstruir la proyección desde las tareas requiere una herramienta que hoy no existe.

## Antes de un despliegue real

- Confirmar en la región elegida qué versiones de PostgreSQL y RabbitMQ ofrecen RDS y Amazon MQ. Las de Compose no están garantizadas. PostgreSQL debe ser 18 o posterior, porque la API usa `uuidv7()`.
- Estimar el coste con AWS Pricing Calculator. Lo fijo es Amazon MQ, RDS Multi-AZ y los *endpoints* de VPC; para un entorno de pruebas bastan un broker de un nodo y RDS en una zona.
- Completar en Terraform lo descrito aquí (hoy solo está la red), con estado remoto en S3 cifrado y con bloqueo.
