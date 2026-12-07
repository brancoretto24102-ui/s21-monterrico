# Matriz de verificación de PDF independientes

Entorno: datos sintéticos, PostgreSQL PGlite y motor PDF real con pdf-lib. La plantilla privada y los canales de envío real no se utilizan. «Aprobado» describe el alcance de la evidencia indicada, no una aceptación en producción.

| ID | Escenario | Resultado | Evidencia |
|---|---|---|---|
| CP-01 | Un selector al ingresar | Aprobado | Navegador escritorio |
| CP-02 | Un año permite generar | Aprobado en API y motor | Suites nuevas; evento final del navegador sin confirmar |
| CP-03 | Agregar segundo vacío | Aprobado | Navegador escritorio |
| CP-04 | Dos años, dos PDF | Aprobado | ZIP abierto y PDF analizados |
| CP-05 | Eliminar segundo vacío | Aprobado | Eliminación de selector y fuente única de años |
| CP-06 | Eliminar segundo con valor | Aprobado | Navegador y lista efectiva de un año |
| CP-07 | Reincorporar vacío | Aprobado | Navegador: valor 0 |
| CP-08 | Agregar/eliminar sin residuo | Aprobado | Ciclo observado y cancelación de operaciones obsoletas |
| CP-09 | Segundo vacío procesa primero | Aprobado | Contador 1 y botón Descargar PDF habilitado |
| CP-10 | Años idénticos | Aprobado | Opciones deshabilitadas; API rechaza duplicados |
| CP-11 | Primer selector no eliminable | Aprobado | Interfaz sin botón de eliminación del primero |
| CP-12 | No permitir tercer año | Aprobado | Sin control de tercero; API rechaza lista de tres |
| CP-13 | 1 persona, 1 año | Aprobado | Motor: application/pdf y una tarjeta |
| CP-14 | 1 persona, 2 años | Aprobado | ZIP con dos archivos, una tarjeta en cada uno |
| CP-15 | 10 personas, 1 año | Aprobado | Plan: 10 documentos |
| CP-16 | 10 personas, 2 años | Aprobado | Plan: 20 documentos |
| CP-17 | 10 personas, retirar segundo | Aprobado | Plan vuelve a 10 documentos |
| CP-18 | Apodo manual | Aprobado | Regresión de apodos y texto extraído |
| CP-19 | Sin apodo | Conserva regla vigente | Exportación bloqueada hasta completar apodo; sin sustitución automática |
| CP-20 | Sordo masculino | Aprobado | PDF y archivo con (Sordo) |
| CP-21 | Sorda femenina | Aprobado | Suite de apodos y nombres |
| CP-22 | Sin marca de sordera | Aprobado | Suite de apodos y nombres |
| CP-23 | Una tarjeta por PDF | Aprobado con plantilla sintética | Una página de media altura; segunda tarjeta fuera del texto visible |
| CP-24 | Periodo exclusivo | Aprobado | Textos del otro periodo, borradores y futuro excluidos |
| CP-25 | Vistas previas separadas | Aprobado | Pestañas y archivos de ambos años |
| CP-26 | Retirar vista del año eliminado | Aprobado | Eliminación desde el modal, contador y formulario sincronizados |
| CP-27 | Descarga individual de dos años | Aprobado en motor y enlaces | Dos enlaces con nombres correctos; evento nativo final pendiente por herramienta |
| CP-28 | ZIP masivo independiente | Aprobado | Generador reutilizable y ZIP inspeccionado; carpetas y orden familiar en regresión |
| CP-29 | Envío individual con dos adjuntos | No aplicable a canal real | La versión de partida solo prepara archivos; no tiene mensajería individual |
| CP-30 | Retirar año antes del envío | Aprobado en preparación | Selección única y cancelación; envío real no disponible |
| CP-31 | Envío masivo a cada destinatario | No aplicable a canal real | No existe integración de correo/WhatsApp en la versión de partida |
| CP-32 | No borrar historial | Aprobado | Igualdad de filas de personas, informes e historiales en pruebas PostgreSQL |
| CP-33 | Contador dinámico | Aprobado | Navegador escritorio y viewport móvil 1→2→1 |
| CP-34 | Apodos idénticos | Aprobado | Rutas únicas y códigos de desambiguación |
| CP-35 | Año actual sin inventar futuros | Aprobado | Texto futuro y borrador ausentes; regresión de meses cerrados |
| CP-36 | Fallo parcial masivo | Aprobado | PDF correcto conservado, FALLIDOS.txt y lista de fallos |
| CP-37 | Móvil | Aprobado en viewport de prueba | Iframe 390 px; documento 375 px; controles funcionan |
| CP-38 | Computadora | Aprobado | Navegador de pruebas |
| CP-39 | Permisos | Aprobado | Rechazos de ámbito, exportación masiva y expulsados no autorizados |
| CP-40 | Regresión | Aprobado local | 18 suites existentes + 2 nuevas, compilación y revisión pública |

Además se validaron planes para 5 y 100 personas con uno y dos años, años en orden inverso, contextos antiguos que intentan reintroducir periodos y conservación de datos durante generación. Las pruebas de planes de 100 personas verifican cardinalidad y rutas; no se presentan como medición de rendimiento de 200 PDF.
