# S-21: PDF independiente por publicador y año

## Resultado y estado

Implementación preparada desde `ade820000f070d4b0ca230a196274a0be2aa58b1` (V2.2.1), en la rama `codex/s21-independent-service-year-pdfs`, PR #20. API y web pendientes de publicación. No se requiere migración ni modificación de los datos históricos.

La regla de generación es **un publicador + un año de servicio = un PDF con una tarjeta S-21**. Un publicador con dos años produce dos PDF dentro de un ZIP; cada PDF también se puede descargar por separado desde su vista previa. Se mantienen las nueve carpetas, el orden familiar y la numeración opcional.

## Diagnóstico

La interfaz anterior mostraba dos selectores obligatorios. Frontend y API rechazaban cualquier lista distinta de dos años y exigían orden cronológico. `generateS21` rellenaba ambas mitades de una plantilla A4, mientras el plan creaba un solo nombre por publicador. Los inactivos y expulsados podían recibir periodos distintos de la selección manual.

## Cambios

| Archivo | Responsabilidad |
|---|---|
| `supabase/functions/s21-api/export-selection.ts` | Validación compartida: uno o dos enteros válidos, sin duplicados; segundo vacío omitido. |
| `supabase/functions/s21-api/service.ts` | Validación de contexto y exportación; entrega informes exclusivamente de los periodos solicitados; conserva permisos y ámbito. |
| `supabase/functions/s21-api/export-years.ts` | Años solicitados como fuente de verdad; última participación y años sugeridos conservados como información. |
| `lib/export-plan.ts` | Entrada por combinación publicador/año; periodo en el archivo; conservación de carpetas, familias y colisiones. |
| `lib/s21-document.ts` | Motor de una tarjeta; inserta la mitad superior de la plantilla a su tamaño físico original en una página de media altura. |
| `lib/s21-export.ts` | PDF individual o ZIP; progreso por documento, cancelación de selecciones obsoletas y `FALLIDOS.txt` ante errores parciales. |
| `lib/pdf.ts` | Carga privada de recursos y adaptación del motor a la descarga del navegador. |
| `src/app.tsx`, `src/style.css` | Segundo selector agregable y eliminable; contador, resumen de confirmación y vistas previas separadas. |
| `tests/independent-pdfs.test.ts` | Validación del contenido real de los PDF, ZIP, cancelación y errores parciales con insumos sintéticos. |
| `tests/independent-export-api.test.ts` | Validación de solicitudes, estados, permisos, aislamiento de periodos e integridad en PostgreSQL de prueba. |
| Pruebas anteriores de exportación, familias, apodos y estados | Actualización de los resultados esperados al nuevo contrato de un archivo por periodo. |
| `scripts/qa/server.ts` | Servidor sintético, recursos locales y configuración de puerto/cantidad de personas para pruebas visuales. |
| `scripts/qa/independent-pdf-samples.ts` | Ejemplos reproducibles sin plantilla privada ni personas reales. |

## Selección y cancelación

El primer selector empieza sin elegir. El segundo solo aparece al pulsar Agregar año de servicio, siempre vacío. Eliminar lo retira y limpia su valor; volver a agregarlo no restaura el anterior. No se admite un tercero. Ambos años pueden elegirse en cualquier orden, pero deben ser diferentes.

Eliminar el segundo no altera datos almacenados. Las consultas omiten su parámetro. Cada operación guarda la selección que la originó; si cambia durante la preparación, no se entrega una descarga obsoleta. Las respuestas tardías de contexto y vista previa se descartan y las URL temporales se liberan al cambiar de documento o cerrar la vista.

Se retiraron los dos controles antiguos de elección automática y excepción manual, ya que los selectores explícitos gobiernan ahora todos los periodos. La API conserva las opciones anteriores por compatibilidad. Los años elegidos se aplican también a inactivos y expulsados autorizados. Los años históricos sugeridos ya no añaden documentos automáticamente. La última participación confirmada se sigue calculando en el backend antes de filtrar los informes devueltos.

## PDF, nombres y ZIP

La tarjeta conserva las coordenadas previas y la escala 1:1: se incrusta únicamente la mitad superior de la plantilla y se crea una página con la mitad de su altura. La plantilla privada almacenada no se sustituye ni se modifica. Los meses sin informe o posteriores al último mes cerrado permanecen vacíos. Se respetan informes confirmados, horas, cursos, totales y observaciones. Las notas extensas conservan los anexos necesarios; esos anexos pertenecen al mismo publicador y periodo y no incluyen otra tarjeta.

Ejemplos: `Prueba Alfa (Sordo) 2025-2026.pdf` y `Prueba Alfa (Sordo) 2026-2027.pdf`. El nombre impreso conserva el apodo y su sufijo, sin añadirle el periodo al nombre de la persona. Se mantiene la exigencia vigente de completar el apodo manual antes de exportar. Las colisiones se resuelven con el código y, si hace falta, un contador. El periodo siempre forma parte del archivo.

Un ZIP se entrega cuando hay más de un documento, incluso para una sola persona. No se fusionan PDF. El progreso cuenta documentos y el resumen distingue personas y archivos. Ante errores parciales, conserva los documentos correctos e incluye los archivos fallidos en `FALLIDOS.txt`; si todos fallan, no entrega un ZIP vacío. Cambiar la selección cancela toda entrega obsoleta.

## Envíos y límites

La versión de partida ofrece preparación de archivos y un ZIP para el superintendente; no dispone de un canal de mensajería a cada destinatario. Esta actualización modifica esos archivos y sus vistas previas. No implementa ni afirma envíos por WhatsApp o correo y no ha enviado mensajes. No hay reenvíos automáticos.

La revisión automática rechazó copiar la plantilla privada de Supabase al entorno de pruebas porque no había autorización explícita para esa transferencia. Se utilizaron plantillas sintéticas. La comprobación visual de la plantilla privada queda pendiente de autorización; no se presenta la plantilla de ejemplo como el formulario oficial.

La prueba visual utiliza una API y autenticación sintéticas. Se comprobaron los controles en escritorio y en un iframe con viewport de 390 px; esto valida las reglas responsive, no equivale a una prueba en un teléfono físico. La anchura del documento fue 375 px en un viewport de 390 px, sin desbordamiento global.

El navegador mostró el resumen correcto de una descarga individual. La espera del evento nativo de descarga bloqueó la herramienta y no pudo confirmarse ese último evento. La generación de los bytes del PDF y de los ZIP y su contenido sí se verificaron de forma automatizada.

## Evidencias y pruebas

Las 20 suites locales, TypeScript, compilación Vite y `check:public` finalizaron correctamente. La primera ejecución de CI detectó que el runner no incluía `pdftotext`; ambos flujos de GitHub ahora instalan explícitamente Poppler y DejaVu antes de probar. Los casos funcionales se detallan en `s21-independent-pdfs-tests.md`. Los ejemplos se generan mediante:

```sh
node --experimental-strip-types scripts/qa/independent-pdf-samples.ts
```

Sus dos páginas se renderizaron con Poppler y se revisaron visualmente. Contienen datos ficticios, periodos exclusivos y totales 95 y 149 respectivamente. El ZIP usa los nombres establecidos e incluye dos documentos independientes.

En el navegador se verificaron: un selector inicial, segundo vacío, selección de dos años, eliminación con valor, reincorporación vacía, contador 1→2→1, pestañas independientes, nombres de ambos archivos y eliminación desde la vista previa sincronizada con el formulario. En móvil se verificaron selección, contador, adición y eliminación.

## Publicación y reversión

La publicación debe realizarse tras la aprobación del resultado y de sus límites. Desplegar primero `s21-api`, conservando todos sus archivos relativos y `verify_jwt=true`, y después integrar el commit revisado de PR #20 en `main` para publicar GitHub Pages. No cambiar base de datos, usuarios, permisos, recursos privados ni tareas programadas. Verificar el resultado de ambos despliegues y probar una sesión autorizada.

Para revertir: restaurar la API desde los archivos de `ade820000f070d4b0ca230a196274a0be2aa58b1`, y revertir el merge de PR #20 en la web. Si ya se integró más trabajo, revertir únicamente ese merge. No restaurar una base de datos antigua. Los informes y sus historiales no requieren reversión.
