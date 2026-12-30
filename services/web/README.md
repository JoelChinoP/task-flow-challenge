# Web

Cliente en TypeScript con Svelte 5 y Tailwind, servido por Nginx

- Registrar una cuenta e iniciar sesión
- Ver, filtrar, buscar, crear, editar, completar y eliminar tareas
- Generar el reporte y mantenerlo al día tras cada cambio

[Volver al inicio](../../README.md)

![Detalle de una tarea](../../docs/images/detail.png)

## <img src="../../docs/images/icons/architecture.png" width="28" alt=""> Estructura

```text
src/
├── api/
│   ├── http.ts        única función que habla con la red
│   ├── client.ts      operaciones del contrato con sus tipos
│   ├── errors.ts      error único con código
│   └── types.ts       tipos de peticiones y respuestas
├── state/
│   ├── session.svelte.ts   sesión, caducidad y cancelación
│   ├── tasks.svelte.ts     página visible y cambios de tareas
│   └── report.svelte.ts    último reporte y su seguimiento
├── components/        vistas sin lógica de red
└── lib/               formato de fechas y mensajes por código
```

Los componentes no llaman a `fetch`, solo leen el estado y piden operaciones

## <img src="../../docs/images/icons/flow.png" width="28" alt=""> Consumo de la API

| Situación                   | Tratamiento                                                       | Motivo                                                |
| --------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------- |
| Cualquier petición          | Pasa por [`http.ts`](src/api/http.ts) con un plazo de 10 segundos | Un solo lugar para cabeceras, plazos y errores        |
| Respuesta con error         | Se convierte en `ApiError` con el código del contrato             | Decidir por código y no por texto                     |
| Respuesta sin JSON de Nginx | El estado HTTP determina el código                                | Un 502 o un 504 no traen el formato de la API         |
| Sin respuesta               | Código `NETWORK` o `TIMEOUT`                                      | Distinguir la falta de red de un servidor lento       |
| Respuesta 401               | Se cierra la sesión y se vuelve al acceso con un aviso            | El token caducó o dejó de ser válido                  |
| Cierre de sesión            | Se cancelan las peticiones en curso                               | Una respuesta tardía no puede escribir en otra sesión |

Cada código tiene su mensaje en español en [`messages.ts`](src/lib/messages.ts)

## <img src="../../docs/images/icons/tests.png" width="28" alt=""> Estados que ve la persona

| Estado                              | Qué se muestra                                            |
| ----------------------------------- | --------------------------------------------------------- |
| Carga inicial                       | Siluetas de las filas y aviso para lectores de pantalla   |
| Lista vacía                         | Mensaje según el filtro activo                            |
| Fallo al cargar                     | Motivo y botón Reintentar                                 |
| Cambio de filtro, búsqueda o página | La página anterior sigue visible hasta que llega la nueva |
| Operación en curso sobre una tarea  | Indicador en esa fila y sus botones inactivos             |
| Operación correcta                  | Confirmación que se cierra sola                           |
| Operación fallida                   | Aviso con el motivo y botón Reintentar                    |
| Tarea que ya no existe              | Se quita de la lista y se avisa                           |
| Fallo al crear                      | El formulario sigue abierto con lo escrito                |
| Resultado desconocido al crear      | Aviso para comprobar la lista antes de repetir            |
| Reporte no disponible               | Se conserva el último recibido junto al error             |
| Sesión caducada                     | Pantalla de acceso con el aviso                           |

## <img src="../../docs/images/icons/patterns.png" width="28" alt=""> Decisiones

| Problema                                                      | Decisión                                                                    | Alternativa descartada                                            |
| ------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Dos respuestas pueden llegar en desorden                      | Solo cuenta la última petición y se descarta la que es anterior a un cambio | Aplicar cada respuesta al llegar, que muestra datos viejos        |
| Recargar toda la lista tras cada cambio resulta brusco        | Refrescar solo la página visible y comparar por identificador               | Recarga completa con indicador de carga                           |
| El reporte depende de eventos y tarda unos segundos           | Consultarlo hasta cuatro veces tras un cambio y parar cuando coincide       | Mostrar cifras atrasadas sin corregirlas                          |
| El vencimiento es un instante y cada persona vive en una zona | Escribir y leer en la zona del dispositivo y enviar en UTC                  | Guardar fecha sin zona, que cambia de significado según el lector |
| El token en `sessionStorage` es legible por un script         | CSP estricta en Nginx y texto siempre escapado por Svelte                   | Cookie HttpOnly, que exige protección CSRF                        |
| El número de filas depende de la pantalla                     | Tamaño de página calculado según el alto disponible en escritorio           | Lista con desplazamiento interno                                  |

## <img src="../../docs/images/icons/security.png" width="28" alt=""> Accesibilidad

- Etiquetas en todos los campos y nombres accesibles en los botones de cada fila
- Diálogos nativos con foco inicial y retorno del foco al cerrar
- Regiones `status` y `alert` para confirmaciones y errores
- Foco recuperado en el título cuando desaparece el control que tenía el foco
- Selector de orden y calendario utilizables con teclado
- Animaciones desactivadas con la preferencia de movimiento reducido

## <img src="../../docs/images/icons/cicd.png" width="28" alt=""> Pruebas

| Archivo                                  | Qué demuestra                                                 |
| ---------------------------------------- | ------------------------------------------------------------- |
| [`app.test.ts`](tests/app.test.ts)       | Flujos completos, respuestas en desorden, errores y foco      |
| [`http.test.ts`](tests/http.test.ts)     | Cabeceras, plazos, respuestas sin JSON y 401                  |
| [`format.test.ts`](tests/format.test.ts) | Duraciones y conversión de fechas en una zona distinta de UTC |

```bash
pnpm test:web       # 53 pruebas
pnpm coverage:web   # 96 % de líneas
pnpm test:e2e       # recorrido en Chromium contra el proyecto en marcha
```
