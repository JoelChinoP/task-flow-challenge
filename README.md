# TaskFlow Architect

Gestor de tareas con autenticación JWT y reportes por usuario. La API registra los cambios y un worker de Python actualiza las métricas en segundo plano.

**Estado:** arquitectura v1 definida. El repositorio contiene la documentación inicial; los servicios y `compose.yaml` están pendientes.

## Arquitectura

- **Web:** Svelte, TypeScript y Tailwind CSS. Nginx sirve el cliente y dirige `/api` a NestJS.
- **API:** NestJS con Fastify, Prisma y PostgreSQL. Gestiona las tareas y publica eventos en RabbitMQ.
- **Analítica:** Python con `asyncio` y `aio-pika`. El worker procesa los eventos y responde por gRPC cuando la API solicita un reporte.

[Arquitectura v1: diagrama, versiones y decisiones](docs/arquitectura-v1.md) · [Enunciado original](docs/reto-tecnico.md)


## Ejecución local prevista

El objetivo es levantar todo con Docker y Docker Compose, sin instalar Node.js ni Python en el equipo. El comando estará disponible cuando se incorpore `compose.yaml`:

```bash
docker compose up --build
```
