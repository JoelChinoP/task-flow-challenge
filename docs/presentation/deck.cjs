// Builds the presentation. From this folder: slides-node deck.cjs ../taskflow-architect.pptx
const { existsSync } = require("node:fs");
const { join } = require("node:path");
const pptxgen = require("pptxgenjs");

const C = {
  pine: "12372F", action: "0B6452", amber: "F0BD4A", amberSoft: "FBEDC9",
  canvas: "EFF4F2", ink: "16302A", muted: "4B5F58", line: "C6D3CE", white: "FFFFFF",
};
const FONT = "Noto Sans";
const image = (name) => join(__dirname, "..", "images", name);
const icon = (name) => image(join("icons", `${name}.png`));

async function main() {
  const output = process.argv[2];
  if (!output || !output.endsWith(".pptx") || existsSync(output)) {
    throw new Error("Provide a new output.pptx path; existing files are preserved.");
  }
  const deck = new pptxgen();
  deck.layout = "LAYOUT_WIDE";
  deck.lang = "es-ES";
  deck.author = "Joel Antonio Chino Pari";
  deck.title = "TaskFlow Architect";
  deck.subject = "Reto técnico: sistema distribuido de gestión de tareas";
  deck.theme = { headFontFace: FONT, bodyFontFace: FONT, lang: "es-ES" };
  const S = deck.ShapeType;

  const text = (slide, value, options) =>
    slide.addText(value, { fontFace: FONT, color: C.ink, margin: 0, ...options });

  /** Title with the accent bar, and the sentence that states the point of the slide. */
  function page(title, subtitle, notes) {
    const slide = deck.addSlide();
    slide.background = { color: C.white };
    slide.addShape(S.rect, { x: 0.7, y: 0.55, w: 0.09, h: 0.62, fill: { color: C.amber }, line: { color: C.amber } });
    text(slide, title, { x: 0.98, y: 0.55, w: 11.6, h: 0.62, fontSize: 30, bold: true, valign: "middle" });
    text(slide, subtitle, { x: 0.7, y: 1.36, w: 11.9, h: 0.4, fontSize: 16, color: C.muted, valign: "middle" });
    slide.addNotes(notes);
    return slide;
  }

  const label = (slide, value, x, y, w = 5) =>
    text(slide, value, { x, y, w, h: 0.3, fontSize: 11, bold: true, color: C.action, charSpacing: 1.5 });

  /** kind: dark (a service of this project), light (storage or external), dashed (asynchronous). */
  function node(slide, value, x, y, w = 2.3, h = 0.56, kind = "light") {
    const dark = kind === "dark";
    slide.addText(value, {
      shape: S.roundRect, rectRadius: 0.06, x, y, w, h, fontFace: FONT, fontSize: 13, bold: true,
      align: "center", valign: "middle", margin: 0.04,
      color: dark ? C.white : C.ink,
      fill: { color: dark ? C.pine : C.canvas },
      line: { color: C.pine, width: 1, dashType: kind === "dashed" ? "dash" : "solid" },
    });
  }

  /** Straight arrow from (x1, y1) to (x2, y2). */
  function arrow(slide, x1, y1, x2, y2, dashed = false) {
    slide.addShape(S.line, {
      x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
      flipH: x2 < x1, flipV: y2 < y1,
      line: { color: dashed ? C.action : C.pine, width: 1.5, endArrowType: "triangle", dashType: dashed ? "dash" : "solid" },
    });
  }

  const note = (slide, value, x, y, w = 1.4) =>
    text(slide, value, { x, y, w, h: 0.26, fontSize: 10.5, color: C.muted, italic: true });

  function table(slide, head, rows, { x, y, w, colW, fontSize = 13, rowH = 0.5 }) {
    const border = { type: "solid", color: C.line, pt: 0.75 };
    const cell = (value, options) => ({
      text: value,
      options: { fontFace: FONT, fontSize, valign: "middle", margin: [0.04, 0.1, 0.04, 0.1], border, ...options },
    });
    slide.addTable(
      [
        head.map((value) => cell(value, { bold: true, color: C.white, fill: { color: C.pine } })),
        ...rows.map((row) => row.map((value, index) => cell(value, { color: C.ink, bold: index === 0 }))),
      ],
      { x, y, w, colW, rowH },
    );
  }

  // 1. Cover
  let slide = deck.addSlide();
  slide.background = { color: C.canvas };
  slide.addShape(S.rect, { x: 0, y: 0, w: 0.38, h: 7.5, fill: { color: C.pine }, line: { color: C.pine } });
  label(slide, "RETO TÉCNICO", 1.1, 1.75);
  text(slide, "TaskFlow Architect", { x: 1.1, y: 2.15, w: 5.6, h: 0.9, fontSize: 40, bold: true });
  text(slide, "Sistema distribuido de gestión de tareas con tres servicios en tres lenguajes", {
    x: 1.1, y: 3.15, w: 5.2, h: 1.0, fontSize: 18, color: C.muted, valign: "top",
  });
  slide.addShape(S.line, { x: 1.1, y: 4.75, w: 2.6, h: 0, line: { color: C.line, width: 1 } });
  text(slide, "Autor: Joel Antonio Chino Pari", { x: 1.1, y: 4.95, w: 5.2, h: 0.4, fontSize: 15 });
  slide.addImage({ path: image("workspace.png"), x: 6.85, y: 1.95, w: 5.85, h: 3.29 });
  slide.addShape(S.rect, { x: 6.85, y: 1.95, w: 5.85, h: 3.29, fill: { type: "none" }, line: { color: C.line, width: 1 } });
  slide.addNotes("Presentación del reto. La captura es la aplicación real en marcha.");

  // 2. What it does
  slide = page(
    "Descripción de la solución",
    "Gestor de tareas con reportes por usuario, construido para seguir funcionando cuando una parte falla",
    "Seis capacidades. Las tres de la izquierda son las que pide el enunciado; las de la derecha son las que diferencian la entrega.",
  );
  label(slide, "FUNCIONALIDADES PRINCIPALES", 0.7, 2.05);
  [
    ["tests", "Tareas con filtros, búsqueda y vencimientos"],
    ["flow", "Eventos asíncronos que se recuperan solos"],
    ["security", "Cuentas con JWT y datos por propietario"],
    ["observability", "Trazabilidad de cada petición entre servicios"],
    ["data", "Reporte con pendientes, completadas y tiempo medio"],
    ["start", "Arranque con un único comando de Docker"],
  ].forEach(([name, value], index) => {
    const x = 0.7 + (index % 2) * 6.1;
    const y = 2.55 + Math.floor(index / 2) * 1.32;
    slide.addShape(S.rect, { x, y, w: 5.85, h: 1.08, fill: { color: C.canvas }, line: { color: C.canvas } });
    slide.addShape(S.rect, { x, y, w: 0.07, h: 1.08, fill: { color: C.amber }, line: { color: C.amber } });
    slide.addImage({ path: icon(name), x: x + 0.28, y: y + 0.2, w: 0.68, h: 0.68 });
    text(slide, value, { x: x + 1.15, y, w: 4.55, h: 1.08, fontSize: 18, valign: "middle" });
  });

  // 3. Architecture
  slide = page(
    "Arquitectura",
    "Tres servicios con una base de datos cada uno, unidos por REST, eventos y gRPC",
    "Línea continua: petición con respuesta. Línea discontinua: evento asíncrono. La API no espera al worker ni a RabbitMQ para atender tareas.",
  );
  const A = 0.7, B = 3.85, W = 2.45;
  node(slide, "Navegador · Svelte", A, 2.05, W);
  node(slide, "Nginx", A, 3.0, W, 0.56, "dark");
  node(slide, "API · NestJS", A, 3.95, W, 0.56, "dark");
  node(slide, "PostgreSQL\ntareas y outbox", A, 5.05, W, 0.7);
  node(slide, "RabbitMQ", B, 3.95, W, 0.56, "dashed");
  node(slide, "Worker · Python", B, 5.05, W, 0.7, "dark");
  node(slide, "PostgreSQL\nanalítica", B, 6.15, W, 0.7);
  arrow(slide, A + W / 2, 2.61, A + W / 2, 3.0);
  arrow(slide, A + W / 2, 3.56, A + W / 2, 3.95);
  arrow(slide, A + W / 2, 4.51, A + W / 2, 5.05);
  arrow(slide, A + W, 4.23, B, 4.23, true);
  arrow(slide, B + W / 2, 4.51, B + W / 2, 5.05, true);
  arrow(slide, B + W / 2, 5.75, B + W / 2, 6.15);
  arrow(slide, A + W, 4.45, B, 5.3);
  note(slide, "eventos", A + W + 0.08, 3.93, 0.7);
  note(slide, "gRPC", A + W + 0.1, 4.95, 0.6);
  note(slide, "REST", A + W / 2 + 0.1, 3.63, 0.6);
  table(
    slide,
    ["Componente", "Responsabilidad"],
    [
      ["Nginx", "Web estática, proxy inverso y límite de frecuencia"],
      ["API", "Cuentas, tareas y publicación de eventos"],
      ["RabbitMQ", "Entrega de eventos y cola de fallidos"],
      ["Worker", "Proyección de métricas y reporte"],
      ["PostgreSQL", "Una base por servicio, sin acceso cruzado"],
    ],
    { x: 6.95, y: 2.05, w: 5.7, colW: [1.6, 4.1], rowH: 0.62 },
  );

  // 4. Technologies
  slide = page(
    "Tecnologías utilizadas",
    "Cada lenguaje se eligió por la responsabilidad del servicio",
    "TypeScript para la API por su ecosistema de validación y contratos; Python para el worker por asyncio y el tratamiento de datos; Svelte para una interfaz reactiva con poco código.",
  );
  const tech = { fontSize: 13, rowH: 0.62 };
  table(slide, ["Categoría", "Tecnología"], [
    ["API", "TypeScript, NestJS y Fastify"],
    ["Worker", "Python, asyncio y grpc.aio"],
    ["Web", "Svelte 5 y Tailwind"],
    ["Persistencia", "PostgreSQL con Prisma y SQLAlchemy"],
    ["Mensajería", "RabbitMQ con colas quorum"],
    ["Contratos", "OpenAPI y Protobuf"],
  ], { x: 0.7, y: 2.05, w: 5.85, colW: [1.75, 4.1], ...tech });
  table(slide, ["Categoría", "Tecnología"], [
    ["Seguridad", "JWT y Argon2id"],
    ["Migraciones", "Prisma Migrate y Alembic"],
    ["Pruebas", "Jest, Vitest, pytest y Playwright"],
    ["Contenedores", "Docker Compose e imágenes distroless"],
    ["Proxy inverso", "Nginx"],
    ["Nube", "AWS descrita con Terraform"],
  ], { x: 6.8, y: 2.05, w: 5.85, colW: [1.75, 4.1], ...tech });

  // 5. Flow of an event
  slide = page(
    "Flujo de una tarea completada",
    "La tarea y su evento se guardan juntos, así ninguna métrica se pierde aunque caiga un servicio",
    "Patrón Transactional Outbox. Demostrable con scripts/smoke.sh --recovery, que detiene el worker y RabbitMQ y comprueba que las cifras convergen.",
  );
  [
    "La API guarda la tarea y el evento en una transacción",
    "El relay publica el evento y espera la confirmación",
    "RabbitMQ entrega el evento al worker",
    "El worker descarta repetidos y actualiza su proyección",
    "La web pide el reporte y la API lo consulta por gRPC",
  ].forEach((value, index) => {
    const x = 0.7 + index * 2.43;
    slide.addShape(S.roundRect, { x, y: 2.1, w: 2.2, h: 1.75, rectRadius: 0.06, fill: { color: C.canvas }, line: { color: C.line, width: 1 } });
    slide.addText(String(index + 1), {
      shape: S.ellipse, x: x + 0.18, y: 2.26, w: 0.42, h: 0.42, fontFace: FONT, fontSize: 14, bold: true,
      align: "center", valign: "middle", margin: 0, color: C.ink, fill: { color: C.amber }, line: { color: C.amber },
    });
    text(slide, value, { x: x + 0.18, y: 2.8, w: 1.86, h: 0.95, fontSize: 13.5, valign: "top" });
    if (index < 4) arrow(slide, x + 2.2, 2.97, x + 2.43, 2.97);
  });
  label(slide, "QUÉ OCURRE SI ALGO FALLA", 0.7, 4.3);
  table(slide, ["Situación", "Resultado"], [
    ["Worker detenido", "Los eventos esperan en la cola y se procesan al volver"],
    ["RabbitMQ detenido", "Los eventos quedan en la outbox y se publican al volver"],
    ["Evento repetido o atrasado", "Se descarta por su identificador o por la versión de la tarea"],
    ["Evento inválido", "Pasa a la cola de fallidos sin bloquear al resto"],
  ], { x: 0.7, y: 4.7, w: 11.95, colW: [3.2, 8.75], rowH: 0.44 });

  // 6. Patterns
  slide = page(
    "Patrones de diseño",
    "Cada patrón responde a un problema concreto del sistema",
    "El README de la API recoge, para cada patrón, la alternativa descartada y el archivo que lo demuestra.",
  );
  table(slide, ["Patrón", "Problema que resuelve", "Dónde"], [
    ["Repository", "Tarea y evento deben guardarse juntos y toda consulta debe filtrar por propietario", "TaskRepository"],
    ["Inyección de dependencias", "Los casos de uso deben probarse sin base de datos ni broker", "Módulos de NestJS"],
    ["Adapter", "RabbitMQ y gRPC traen reconexiones y plazos ajenos al negocio", "AmqpEventPublisher\nGrpcReportGateway"],
    ["Transactional Outbox", "Un cambio y su evento deben ocurrir los dos o ninguno", "OutboxRelay"],
    ["Eventos de dominio", "Cada transición debe dejar constancia de lo ocurrido", "Task"],
  ], { x: 0.7, y: 2.05, w: 11.95, colW: [2.9, 6.1, 2.95], rowH: 0.76 });

  // 7. SOLID
  slide = page(
    "Principios SOLID",
    "El dominio no conoce NestJS, Prisma, RabbitMQ ni gRPC",
    "Evidencia: services/api/src/tasks/domain no importa ningún framework; los dobles de test/fakes.ts sustituyen a los adaptadores reales.",
  );
  table(slide, ["Principio", "Cómo se cumple"], [
    ["Responsabilidad única", "Task decide transiciones, TasksService coordina, el repositorio persiste y el controlador traduce HTTP"],
    ["Abierto y cerrado", "Un consumidor nuevo se añade con otra cola, sin modificar la API"],
    ["Sustitución de Liskov", "Los dobles de prueba cumplen el mismo contrato que los adaptadores reales"],
    ["Segregación de interfaces", "Puertos de uno a tres métodos, separados por consumidor"],
    ["Inversión de dependencias", "Los casos de uso dependen de contratos abstractos y la infraestructura los implementa"],
  ], { x: 0.7, y: 2.05, w: 11.95, colW: [3.2, 8.75], rowH: 0.76 });

  // 8. Data model
  slide = page(
    "Modelo de datos",
    "Cinco tablas en dos bases independientes, relacionadas solo por eventos",
    "No hay claves foráneas entre bases. La outbox no referencia a tasks porque el evento lleva una copia de la tarea.",
  );
  slide.addImage({ path: join(__dirname, "modelo-de-datos.png"), x: 0.7, y: 1.98, w: 8.03, h: 4.9 });
  [
    ["Identificadores", "UUID v7 generados por PostgreSQL"],
    ["Auditoría", "created_at y updated_at"],
    ["Borrado lógico", "deleted_at en las tareas"],
    ["Concurrencia", "Bloqueo de fila y columna version"],
    ["Idempotencia", "processed_events en el worker"],
  ].forEach(([name, value], index) => {
    const y = 2.05 + index * 0.95;
    slide.addShape(S.rect, { x: 9.75, y, w: 0.07, h: 0.72, fill: { color: C.amber }, line: { color: C.amber } });
    text(slide, name, { x: 9.97, y, w: 2.7, h: 0.34, fontSize: 14, bold: true, valign: "middle" });
    text(slide, value, { x: 9.97, y: y + 0.34, w: 2.7, h: 0.38, fontSize: 11.5, color: C.muted, valign: "middle" });
  });

  // 9. Security and traceability
  slide = page(
    "Seguridad y trazabilidad",
    "Autorización por propietario en cada consulta y un identificador que sigue cada petición",
    "No hay roles porque todos los usuarios pueden hacer lo mismo sobre sus propias tareas. El identificador de traza lo asigna Nginx y sustituye cualquier valor enviado por el cliente.",
  );
  label(slide, "MEDIDAS", 0.7, 2.05);
  table(slide, ["Medida", "Motivo"], [
    ["JWT de una hora con emisor y audiencia fijos", "Rechazar tokens de otro origen"],
    ["Contraseñas con Argon2id", "Resistir la fuerza bruta"],
    ["Una tarea ajena responde 404", "No confirmar datos de otra persona"],
    ["Límite de frecuencia en el acceso", "Frenar el adivinado de contraseñas"],
    ["Secretos generados al arrancar", "Ninguna credencial en el repositorio"],
  ], { x: 0.7, y: 2.45, w: 7.0, colW: [3.9, 3.1], fontSize: 12.5, rowH: 0.62 });
  label(slide, "TRAZABILIDAD", 8.1, 2.05);
  text(slide, [
    { text: "X-Request-Id", options: { bold: true } },
    { text: " viaja por HTTP, gRPC y RabbitMQ y aparece en los registros de los tres servicios" },
  ], { x: 8.1, y: 2.45, w: 4.55, h: 1.0, fontSize: 14, valign: "top" });
  ["Nginx", "API", "Worker"].forEach((value, index) => {
    node(slide, value, 8.1 + index * 1.6, 3.75, 1.25, 0.5);
    if (index < 2) arrow(slide, 9.35 + index * 1.6, 4.0, 9.7 + index * 1.6, 4.0);
  });
  text(slide, [
    { text: "traceId", options: { bold: true } },
    { text: " en cada error permite encontrar la petición con una sola búsqueda" },
  ], { x: 8.1, y: 4.6, w: 4.55, h: 0.8, fontSize: 14, valign: "top" });
  text(slide, "Nginx no registra los parámetros de búsqueda, que pueden contener datos privados", {
    x: 8.1, y: 5.5, w: 4.55, h: 0.8, fontSize: 14, valign: "top",
  });

  // 10. Local infrastructure
  slide = page(
    "Infraestructura local",
    "Un comando levanta nueve contenedores en orden, sin credenciales en el repositorio",
    "docker compose up --build. Tres contenedores terminan tras su tarea: credenciales y migraciones de cada base.",
  );
  label(slide, "ORDEN DE ARRANQUE", 0.7, 2.05);
  const lane = (y, names) => names.forEach(([value, kind], index) => {
    const x = 2.85 + index * 2.05;
    node(slide, value, x, y, 1.75, 0.5, kind);
    arrow(slide, x - 0.3, y + 0.25, x, y + 0.25);
  });
  node(slide, "setup", 0.7, 2.5, 1.85, 2.3, "light");
  text(slide, "genera las\ncredenciales", { x: 0.7, y: 3.85, w: 1.85, h: 0.5, fontSize: 10.5, color: C.muted, italic: true, align: "center" });
  lane(2.5, [["tasks-db", "light"], ["api-migrate", "light"], ["api", "dark"], ["web", "dark"]]);
  lane(3.4, [["analytics-db", "light"], ["worker-migrate", "light"], ["worker", "dark"]]);
  lane(4.3, [["rabbitmq", "dashed"]]);
  label(slide, "ENDURECIMIENTO", 0.7, 5.2);
  [
    ["Imágenes distroless", "API y worker sin shell ni gestor de paquetes"],
    ["Sin privilegios", "Usuario propio, solo lectura y sin capabilities"],
    ["Redes separadas", "El worker no alcanza la base de tareas"],
    ["Secretos por servicio", "Archivos 0400 del usuario de cada contenedor"],
  ].forEach(([name, value], index) => {
    const x = 0.7 + index * 3.02;
    slide.addShape(S.rect, { x, y: 5.6, w: 2.85, h: 1.2, fill: { color: C.canvas }, line: { color: C.canvas } });
    slide.addShape(S.rect, { x, y: 5.6, w: 0.07, h: 1.2, fill: { color: C.amber }, line: { color: C.amber } });
    text(slide, name, { x: x + 0.22, y: 5.68, w: 2.5, h: 0.36, fontSize: 14, bold: true, valign: "middle" });
    text(slide, value, { x: x + 0.22, y: 6.04, w: 2.5, h: 0.68, fontSize: 12, color: C.muted, valign: "top" });
  });

  // 11. AWS
  slide = page(
    "Producción en AWS",
    "Las mismas imágenes en servicios gestionados, con roles de mínimo privilegio",
    "Nada está desplegado. El documento técnico describe red, IAM, secretos y secuencia de despliegue; Terraform cubre la red y se valida sin cuenta de AWS.",
  );
  const H = 0.5;
  node(slide, "Navegador", A, 2.05, W, H);
  node(slide, "CloudFront", A, 2.87, W, H, "dark");
  node(slide, "S3 privado · web", B, 2.87, W, H);
  node(slide, "Balanceador", A, 3.69, W, H, "dark");
  node(slide, "ECS Fargate · API", A, 4.51, W, H, "dark");
  node(slide, "Amazon MQ", B, 4.51, W, H, "dashed");
  node(slide, "RDS · tareas", A, 5.43, W, H);
  node(slide, "ECS Fargate · worker", B, 5.43, W, H, "dark");
  node(slide, "RDS · analítica", B, 6.35, W, H);
  arrow(slide, A + W / 2, 2.55, A + W / 2, 2.87);
  arrow(slide, A + W, 3.12, B, 3.12);
  arrow(slide, A + W / 2, 3.37, A + W / 2, 3.69);
  arrow(slide, A + W / 2, 4.19, A + W / 2, 4.51);
  arrow(slide, A + W / 2, 5.01, A + W / 2, 5.43);
  arrow(slide, A + W, 4.76, B, 4.76, true);
  arrow(slide, B + W / 2, 5.01, B + W / 2, 5.43, true);
  arrow(slide, B + W / 2, 5.93, B + W / 2, 6.35);
  arrow(slide, A + W, 4.93, B, 5.6);
  note(slide, "gRPC", A + W + 0.1, 5.33, 0.6);
  table(slide, ["Local", "AWS"], [
    ["Nginx con archivos estáticos", "S3 privado y CloudFront"],
    ["Proxy y límite de frecuencia", "Balanceador y WAF"],
    ["Contenedores api y worker", "ECS Fargate con imágenes en ECR"],
    ["Dos PostgreSQL", "Dos instancias de RDS"],
    ["RabbitMQ", "Amazon MQ"],
    ["Secretos en archivos", "Secrets Manager"],
    ["Registros en la salida estándar", "CloudWatch"],
  ], { x: 6.95, y: 2.05, w: 5.7, colW: [2.85, 2.85], fontSize: 12.5, rowH: 0.5 });
  text(slide, "Red y reglas de acceso en Terraform, validadas sin cuenta de AWS", {
    x: 6.95, y: 6.25, w: 5.7, h: 0.5, fontSize: 13, color: C.muted, valign: "middle",
  });

  // 12. Quality
  slide = page(
    "Pruebas y calidad",
    "Cada comprobación tiene su comando y la integración continua las ejecuta todas",
    "Cifras de la última ejecución. smoke.sh --recovery detiene el worker y RabbitMQ; el recorrido de navegador usa la aplicación real.",
  );
  [
    ["82", "pruebas unitarias\nde la API"],
    ["53", "pruebas\nde la web"],
    ["62", "pruebas del worker\ncon PostgreSQL"],
    ["37", "comprobaciones de\nextremo a extremo"],
    ["12", "pasos en un\nnavegador real"],
  ].forEach(([figure, value], index) => {
    const x = 0.7 + index * 2.43;
    slide.addShape(S.rect, { x, y: 2.05, w: 2.2, h: 1.75, fill: { color: C.canvas }, line: { color: C.canvas } });
    text(slide, figure, { x, y: 2.15, w: 2.2, h: 0.85, fontSize: 40, bold: true, color: C.action, align: "center", valign: "middle" });
    text(slide, value, { x: x + 0.1, y: 3.0, w: 2.0, h: 0.7, fontSize: 12.5, color: C.muted, align: "center", valign: "top" });
  });
  label(slide, "INTEGRACIÓN CONTINUA EN GITHUB ACTIONS", 0.7, 4.2);
  table(slide, ["Trabajo", "Qué ejecuta"], [
    ["api · web · worker", "Formato, lint, tipos, pruebas unitarias y de integración, compilación"],
    ["terraform", "Formato, validación y pruebas con un proveedor simulado"],
    ["stack", "Imágenes reales, Compose, recuperación ante fallos y recorrido en navegador"],
  ], { x: 0.7, y: 4.6, w: 11.95, colW: [3.0, 8.95], rowH: 0.52 });
  text(slide, "Cobertura de líneas: API 82 %, web 96 %, worker 84 %", {
    x: 0.7, y: 6.78, w: 11.95, h: 0.35, fontSize: 13, color: C.muted, valign: "middle",
  });

  // 13. Limits and next steps
  slide = page(
    "Límites y siguientes pasos",
    "Lo que la entrega no hace hoy y lo que se haría con una semana más",
    "Los límites están documentados en el README. Ninguno afecta a los requisitos del enunciado.",
  );
  const column = (title, items, x) => {
    label(slide, title, x, 2.05);
    text(slide, items.map((value) => ({ text: value, options: { bullet: { indent: 16 }, breakLine: true, paraSpaceAfter: 9 } })), {
      x, y: 2.45, w: 5.75, h: 2.6, fontSize: 15, valign: "top",
    });
  };
  column("LÍMITES CONOCIDOS", [
    "Una caída larga de PostgreSQL exige reenviar a mano la cola de fallidos",
    "La búsqueda distingue acentos",
    "El JWT no se puede revocar antes de caducar",
    "Terraform cubre la red, no el resto de AWS",
  ], 0.7);
  column("CON UNA SEMANA MÁS", [
    "Reenvío automático de la cola de fallidos",
    "Terraform de cómputo, datos, CDN e IAM",
    "OpenTelemetry sobre el identificador de traza actual",
    "Refresco y revocación de sesiones",
    "Pruebas de carga",
  ], 6.9);

  label(slide, "PARA COMPROBARLO", 0.7, 5.25);
  [
    ["docker compose up --build", "Levantar todo el sistema"],
    ["scripts/smoke.sh --recovery", "Detener servicios y ver que se recupera"],
    ["docker compose logs | grep <traceId>", "Seguir una petición por los tres servicios"],
  ].forEach(([command, value], index) => {
    const x = 0.7 + index * 4.05;
    slide.addText(command, {
      shape: S.roundRect, rectRadius: 0.05, x, y: 5.65, w: 3.85, h: 0.56, fontFace: "Noto Sans Mono", fontSize: 12,
      align: "center", valign: "middle", margin: 0.05, color: C.white, fill: { color: C.pine }, line: { color: C.pine },
    });
    text(slide, value, { x, y: 6.27, w: 3.85, h: 0.4, fontSize: 12.5, color: C.muted, align: "center", valign: "middle" });
  });

  await deck.writeFile({ fileName: output });
  console.log(output);
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
