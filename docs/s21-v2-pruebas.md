# Matriz de pruebas de S-21 V2

La comprobación combina las 14 suites automatizadas, compilación TypeScript, revisión de publicación, Deno, Chromium con datos ficticios y verificaciones de integridad en producción. La autenticación del entorno de navegador se simuló.

| ID | Caso | Resultado | Evidencia |
|---|---|---|---|
| CP-01 | Crear familia completa | Aprobado | Suite familias y navegador, alta con roles explícitos |
| CP-02 | Familia en el mismo grupo | Aprobado | Plan y ZIP con padre, madre e hijos consecutivos |
| CP-03 | Hijo en otro grupo | Aprobado | Plan con familiar en Grupo 3 |
| CP-04 | Madre precursora regular | Aprobado | Plan con la madre en categoría especial |
| CP-05 | Padre inactivo | Aprobado | Plan con el padre en Inactivos |
| CP-06 | Familia sin padre | Aprobado | Selección de madre e hijos |
| CP-07 | Matrimonio sin hijos | Aprobado | Selección de padre y madre |
| CP-08 | Varios hijos | Aprobado | Orden entre Ana y José en la suite |
| CP-09 | Publicador sin familia | Aprobado | Bloque individual junto a familia |
| CP-10 | Apellidos diferentes | Aprobado | Padre y madre con claves alfabéticas distintas |
| CP-11 | Integrante duplicado | Aprobado | Operación rechazada y validación de roles únicos |
| CP-12 | Traslado entre familias | Aprobado | Solicitud de confirmación, traslado e historial |
| CP-13 | Desvincular integrante | Aprobado | Identificadores, informes y vigencias conservados |
| CP-14 | Migración de apodos | Aprobado | 87 cambios verificados y auditados, 46 en revisión |
| CP-15 | Nuevo publicador | Aprobado | Propuesta de apodo por la entrada normal del servicio |
| CP-16 | Envío organizado | Aprobado | Plan y navegador con familias |
| CP-17 | Numeración de PDF | Aprobado | Vista previa e índice coinciden con entradas ZIP |
| CP-18 | Consulta móvil | Aprobado en emulación | 390 × 844, ancho del documento comprobado |
| CP-19 | Usuario sin permiso | Aprobado | Consulta y gestión rechazadas |
| CP-20 | Dashboard con informe guardado | Aprobado | Suite dashboard-live, borrador y período abierto |
| CP-21 | Mes actual | Aprobado | Suite closed-months, todas las entradas de escritura |
| CP-22 | Exportación histórica | Aprobado | Fotografía familiar y clasificación al corte |
| CP-23 | Usuario por grupo | Aprobado | Familia cruzada protegida y metadatos autorizados |
| CP-24 | Edición simultánea | Aprobado | Dos operaciones concurrentes, una versión aceptada |
| CP-25 | Integridad de datos | Aprobado | Cero identificadores perdidos frente al respaldo |
| CP-26 | Actualización durante edición | Aprobado | Suite refresh y confirmación de salida del navegador |
| CP-27 | Familiar único en categoría | Aprobado | Orden individual |
| CP-28 | Importación posterior | Aprobado | Apodo migrado y vínculos preservados |
| CP-29 | Campañas auxiliares | Aprobado | Suite campaign-timelines y retorno automático |
| CP-30 | Rendimiento | Medido con objetivos parciales | Comparación reproducible y límites documentados |
| CP-31 | PDF individual | Aprobado en entorno de pruebas | A4 y nombre oficial conservados por el generador |
| CP-32 | Familia distribuida | Aprobado | Categorías independientes y selección sin duplicados |
| CP-33 | Desactivar numeración | Aprobado | Segundo ZIP con nombres tradicionales |

## Evidencias funcionales

![Gestión familiar en escritorio](evidence/families-desktop.png)

![Orden de la exportación](evidence/export-family-order.png)

![Gestión familiar en móvil](evidence/families-mobile.png)

El resultado del navegador está en [browser-results.json](evidence/browser-results.json). Las pruebas usan personas ficticias. La base real se verificó por conteos, identificadores y comparación de campos.

La reversión de producción y la medición autenticada completa requieren una validación específica cuando se ejecuten. El procedimiento y los límites están en [Documentación de V2](s21-v2.md).
