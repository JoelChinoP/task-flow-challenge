# Infraestructura

Entorno local con Docker Compose, Nginx como proxy inverso y scripts de Bash

[Volver al inicio](../README.md)

## <img src="../docs/images/icons/containers.png" width="28" alt=""> Servicios de Compose

| Servicio | Imagen | Función | Redes |
|---|---|---|---|
| `setup` | RabbitMQ Alpine | Generar las credenciales locales y terminar | Ninguna |
| `tasks-db` | PostgreSQL 19 | Base de la API | `tasks` |
| `analytics-db` | PostgreSQL 19 | Base del worker | `analytics` |
| `rabbitmq` | RabbitMQ 4.4 | Broker con la topología ya definida | `backend` |
| `api-migrate` | Imagen de la API | Aplicar las migraciones de Prisma y terminar | `tasks` |
| `worker-migrate` | Imagen del worker | Aplicar las migraciones de Alembic y terminar | `analytics` |
| `api` | Distroless Node.js | API REST | `edge`, `backend`, `tasks` |
| `worker` | Distroless | Consumidor y servidor gRPC | `backend`, `analytics` |
| `web` | Nginx Alpine | Archivos estáticos y proxy inverso | `edge` |

```mermaid
flowchart LR
    setup --> tasks-db --> api-migrate --> api --> web
    setup --> analytics-db --> worker-migrate --> worker
    setup --> rabbitmq
```

Cada flecha es una dependencia con condición de salud o de finalización correcta

La API no espera a RabbitMQ ni al worker, porque las tareas deben funcionar sin ellos

## <img src="../docs/images/icons/architecture.png" width="28" alt=""> Redes

| Red | Quién está | Qué impide |
|---|---|---|
| `edge` | `web` y `api` | Que el navegador llegue a algo distinto de la API |
| `backend` | `api`, `worker` y `rabbitmq` | Salida a Internet, por ser interna |
| `tasks` | `api` y `tasks-db` | Que el worker alcance la base de tareas |
| `analytics` | `worker` y `analytics-db` | Que la API alcance la base de analítica |

Solo `web` publica un puerto y lo hace en `127.0.0.1`, porque en local no hay TLS

## <img src="../docs/images/icons/security.png" width="28" alt=""> Secretos

| Problema | Decisión | Alternativa descartada |
|---|---|---|
| El reto prohíbe credenciales en el código y pide un único comando | [`init-secrets.sh`](setup/init-secrets.sh) genera valores aleatorios en el primer arranque | Un archivo `.env` de ejemplo, que exige un paso previo o acaba con contraseñas conocidas |
| Un servicio comprometido no debe leer secretos ajenos | Un volumen por servicio con permisos `0400` y el usuario de ese contenedor | Un volumen común de secretos |
| Reiniciar no debe dejar a un servicio sin acceso a sus datos | Los valores existentes se conservan | Regenerar en cada arranque |

Los servicios reciben la ruta del archivo en variables `*_FILE` y también aceptan el valor directo, que es la forma que usa AWS Secrets Manager

## <img src="../docs/images/icons/data.png" width="28" alt=""> Datos locales

| Volumen | Contenido |
|---|---|
| `tasks-db-data` | Base de la API |
| `analytics-db-data` | Base del worker |
| `rabbitmq-data` | Mensajes en cola |
| `*-secrets` | Credenciales, un volumen por servicio |

| Problema | Decisión | Alternativa descartada |
|---|---|---|
| Los datos deben pertenecer al usuario de cada contenedor en cualquier sistema | Volúmenes gestionados por Docker | Carpetas del proyecto montadas, que dependen de los permisos del sistema anfitrión y fallan en Windows |

- Los volúmenes quedan fuera del repositorio y de las imágenes
- `docker compose down` los conserva y `docker compose down -v` los borra
- Datos y secretos se borran juntos, porque una base conserva la contraseña con la que se creó

## <img src="../docs/images/icons/patterns.png" width="28" alt=""> Imágenes y contenedores

| Medida | Dónde | Motivo |
|---|---|---|
| Compilación en varias etapas | Los tres Dockerfile | La imagen final no lleva compiladores ni dependencias de desarrollo |
| Base distroless con digest fijado | API y worker | Sin shell ni gestor de paquetes que un atacante pueda usar |
| Usuario sin privilegios | API 1000, worker 10001 y web 101 | Limitar el daño de una vulnerabilidad |
| Sistema de archivos de solo lectura | API, worker y web | Impedir que el proceso modifique su propia imagen |
| Sin capabilities y con `no-new-privileges` | API, worker y web | Impedir la escalada de privilegios |
| Migraciones como paso previo | `api-migrate` y `worker-migrate` | Un único ejecutor aunque haya varias réplicas |

## <img src="../docs/images/icons/flow.png" width="28" alt=""> Nginx

Configuración en [`nginx.conf`](nginx/nginx.conf)

| Función | Detalle |
|---|---|
| Proxy inverso | Reenvía `/api/` a la API y sirve la web en el mismo origen, por eso no hace falta CORS |
| Límite de frecuencia | Una petición por segundo con ráfaga de 20 en `/api/v1/auth/` y respuesta 429 con el formato de la API |
| Política de contenido | Solo recursos propios, sin marcos ajenos ni estilos en línea |
| Cabeceras | `X-Content-Type-Options` y `Referrer-Policy` |
| Tamaño del cuerpo | Máximo de 64 KB |
| Caché | Archivos con hash durante un año e `index.html` sin caché |
| Proceso | Usuario `nginx`, puerto superior a 1024 y estado en `/tmp` |

## <img src="../docs/images/icons/start.png" width="28" alt=""> Comprobar desde Linux

```bash
docker compose exec api sh                      # falla: la imagen no tiene shell
docker compose run --rm --entrypoint ls setup -ln /secrets/api   # -r-------- 1000
docker compose exec web wget -T2 tasks-db:5432  # bad address
docker compose exec web id                      # uid=101(nginx)
docker compose ps                               # solo web publica un puerto
```

| Script | Función |
|---|---|
| [`scripts/smoke.sh`](../scripts/smoke.sh) | Comprobar tareas, reporte, traza y aislamiento con Bash y curl |
| `scripts/smoke.sh --recovery` | Detener el worker y RabbitMQ y verificar que las métricas se recuperan |
| [`scripts/metrics.sh`](../scripts/metrics.sh) | Mostrar los eventos pendientes en la outbox y en cada cola |
| [`scripts/e2e.sh`](../scripts/e2e.sh) | Recorrer la web en un navegador |
| [`scripts/with-postgres.sh`](../scripts/with-postgres.sh) | Ejecutar un comando contra un PostgreSQL desechable |

## <img src="../docs/images/icons/observability.png" width="28" alt=""> Observabilidad

| Elemento | Detalle |
|---|---|
| Registros | JSON en los tres servicios |
| Identificador de traza | Asignado por Nginx y propagado por HTTP, gRPC y RabbitMQ |
| Privacidad | Nginx registra ruta, estado y duración, nunca los parámetros |
| Eventos acumulados | `scripts/metrics.sh` muestra la outbox y las colas, incluida la de fallidos |

Seguir una petición por los tres servicios

```bash
curl -si http://localhost:8080/api/v1/health | grep -i x-request-id
docker compose logs | grep <identificador>
```

## <img src="../docs/images/icons/cicd.png" width="28" alt=""> Integración continua

Flujo en [`ci.yml`](../.github/workflows/ci.yml) con permiso de solo lectura, sin secretos y con las acciones fijadas por SHA

| Trabajo | Qué ejecuta |
|---|---|
| `api` | Formato, lint, tipos, pruebas unitarias, migraciones, integración y compilación |
| `web` | Formato, lint, tipos, pruebas y compilación |
| `worker` | Formato, lint, generación de Protobuf y pruebas con PostgreSQL |
| `terraform` | Formato, validación y pruebas con un proveedor simulado |
| `stack` | Construir las imágenes, levantar Compose, `smoke.sh --recovery` y recorrido en navegador |

## <img src="../docs/images/icons/cloud.png" width="28" alt=""> Producción en AWS

| Local | AWS |
|---|---|
| Nginx con archivos estáticos | S3 privado y CloudFront |
| Nginx como proxy y límite de frecuencia | CloudFront, balanceador y WAF |
| Contenedores `api` y `worker` | ECS Fargate con imágenes en ECR |
| `tasks-db` y `analytics-db` | Dos instancias de RDS |
| RabbitMQ | Amazon MQ |
| Volúmenes de secretos | Secrets Manager |

Detalle en [Despliegue en AWS](../docs/despliegue-aws.md) y red descrita en [Terraform](terraform/README.md)
