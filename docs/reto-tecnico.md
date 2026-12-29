Hola Joel:

# Reto Técnico: "TaskFlow Architect" — Sistema de Gestión de Tareas Distribuido

¡Bienvenido/aa la fase técnica! Este no es solo un ejercicio para ver si tu código "funciona". Estamos evaluando tu criterio de ingeniería, tu dominio de arquitectura limpia y cómo comunicas tus decisiones.

**Importante:** Este reto es competitivo. Habrá otros postulantes resolviendo exactamente el mismo problema. No hay un límite de tiempo estricto (tiempo libre), pero ten en cuenta que la calidad de tu presentación, la limpieza de tu código y tu capacidad para defender tu arquitectura serán los factores decisivos para avanzar. Una vez que entregues tu solución, agendaremos una breve sesión donde te haremos preguntas sobre tu código y tus decisiones técnicas.

## El Desafío

Debes diseñar y construir un sistema backend minimalista para la gestión de tareas y notificaciones, contenedorizado y listo para desplegarse en la nube, utilizando múltiples lenguajes según la responsabilidad de cada servicio.

## 1. Arquitectura Requerida

El sistema debe estar compuesto por 3 servicios que se comuniquen entre sí (puedes usar HTTP/REST o una cola de mensajes como RabbitMQ/Redis si quieres destacar):

### Servicio A — API Principal (TypeScript / Node.js o PHP):

Gestiona el CRUD de tareas (crear, listar, actualizar estado, eliminar).

Debe implementar autenticación básica (JWT).

**Requisito clave:** Aquí evaluaremos rigurosamente el uso de principios SOLID y al menos dos patrones de diseño (ej. Repository, Factory, Strategy, Dependency Injection).

### Servicio B — Procesador / Worker de Analítica o Notificaciones (Python):

Recibe o consulta eventos cuando se crea o completa una tarea.

Genera un reporte simple (ej. un JSON o CSV con métricas: tareas pendientes vs. completadas, tiempo promedio de resolución) o simula el envío de una notificación.

### Servicio C — Frontend / Cliente Minimalista (JavaScript o TypeScript):

Una interfaz sencilla (puede ser vanilla JS, React, Vue o lo que prefieras) para consumir la API principal, ver las tareas y disparar el reporte. No evaluaremos diseño gráfico, sino consumo limpio de APIs y manejo de estados/errores.

## 2. Infraestructura y DevOps (Docker, Linux y AWS)

**Docker:** Todo el proyecto debe levantarse con un único comando ( `docker compose up --build` ) sin que tengamos que instalar dependencias locales.

**Linux:** Incluye un archivo README.md o un script en bash ( setup.sh o deploy.sh ) que demuestre tu manejo de Linux (ej. creación de usuarios/permisos, configuración de un proxy inverso como Nginx, o automatización de tareas).

**AWS (Teórico / Infraestructura como Código):** No te pedimos que gastes dinero en tu cuenta de AWS. En su lugar, incluye un diagrama de arquitectura y un archivo de Infraestructura como Código (Terraform, CloudFormation o un documento técnico detallado) explicando cómo desplegarías esto en producción usando servicios de AWS (ej. ECS/EC2, RDS, S3, CloudWatch, IAM con principio de mínimo privilegio).

## ¿Qué vamos a evaluar? (Criterios de la Competencia)

**Patrones de Diseño y SOLID:** ¿El código es desacoplado, extensible y fácil de leer? ¿Se nota que aplicaste patrones con un propósito real y no por obligación?

**Buenas Prácticas:** Manejo de errores, validación de datos, variables de entorno (cero credenciales hardcodeadas), commits ordenados en Git y al menos algunos tests unitarios en el servicio principal.

**Presentación y Documentación:** Tu README.md es tu carta de presentación. Debe explicar claramente:

- Cómo levantar el proyecto.
- Por qué elegiste los patrones de diseño y la arquitectura que usaste.
- Diagrama de arquitectura (puedes usar Mermaid, Excalidraw, Lucidchart, etc.).
- Qué mejorarías si tuvieras una semana más.

Saludos
