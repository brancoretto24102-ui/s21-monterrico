# Matriz de pruebas S-21 V2.1

Datos sintéticos en PostgreSQL PGlite y Chromium 158. Se conserva el alcance de cada evidencia; no se presenta el navegador local como una sesión autenticada de producción.

| ID | Caso | Resultado real | Evidencia |
|---|---|---|---|
| CP-01 | Activo sin informe | Aprobado en entorno local | `reception.ts`, `v21-states.test.ts`, `v21-browser-check.mjs` |
| CP-02 | Activo con borrador | Aprobado en entorno local | `reception.ts`, `v21-states.test.ts`, `v21-browser-check.mjs` |
| CP-03 | Informe confirmado con SI | Aprobado en entorno local | `reception.ts`, `v21-states.test.ts`, `v21-browser-check.mjs` |
| CP-04 | Informe confirmado con NO | Aprobado en entorno local | `reception.ts`, `v21-states.test.ts`, `v21-browser-check.mjs` |
| CP-05 | Publicador inactivo | Aprobado en entorno local | `reception.ts`, `v21-states.test.ts`, `v21-browser-check.mjs` |
| CP-06 | Cambios locales sin guardar | Aprobado en entorno local | `reception.ts`, `v21-states.test.ts`, `v21-browser-check.mjs` |
| CP-07 | Cambio de mes consultado | Aprobado en entorno local | `reception.ts`, `v21-states.test.ts`, `v21-browser-check.mjs` |
| CP-08 | Filtro de semáforo | Aprobado en entorno local | `reception.ts`, `v21-states.test.ts`, `v21-browser-check.mjs` |
| CP-09 | Publicador expulsado | Aprobado en entorno local | `computeDashboard`, `v21-states.test.ts` |
| CP-10 | Informe anterior a expulsión | Aprobado en entorno local | `computeDashboard`, `v21-states.test.ts` |
| CP-11 | Cinco meses consecutivos con NO | Aprobado en entorno local | `inactivity.test.ts`, `v21-states.test.ts` |
| CP-12 | Seis meses consecutivos con NO | Aprobado en entorno local | `inactivity.test.ts`, `v21-states.test.ts` |
| CP-13 | Ocho meses consecutivos con NO | Aprobado en entorno local | `inactivity.test.ts`, `v21-states.test.ts` |
| CP-14 | SI interrumpe una secuencia | Aprobado en entorno local | `inactivity.test.ts`, `v21-states.test.ts` |
| CP-15 | Mes pendiente intermedio | Aprobado en entorno local | `inactivity.test.ts`, `v21-states.test.ts` |
| CP-16 | Borrador intermedio | Aprobado en entorno local | `inactivity.test.ts`, `v21-states.test.ts` |
| CP-17 | Informe conflictivo | Aprobado en entorno local | `inactivity.test.ts`, `v21-states.test.ts` |
| CP-18 | Inactivo confirma informe con SI | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-19 | Inactivo guarda borrador con SI | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-20 | Inactivo confirma informe con NO | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-21 | Reactivación automática | Aprobado en entorno local | `v21-states.test.ts` y comprobación de navegador |
| CP-22 | Corrección del SI de reactivación a NO | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-23 | Corrección de un NO histórico a SI | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-24 | Inactividad automática invalidada | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-25 | Corrección histórica con SI posterior válido | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-26 | Varias reactivaciones e inactivaciones | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-27 | Corrección SI a NO con siete meses consecutivos | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-28 | Eliminación autorizada de SI que originó reactivación | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-29 | Eliminación de NO que originó inactividad | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-30 | Informe histórico ingresado tardíamente | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-31 | Expulsado con informe histórico SI | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-32 | Fallecido con informe corregido | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-33 | Vigencia manual posterior incompatible | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-34 | Ejecución repetida del motor | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-35 | Edición simultánea de informes | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-36 | Error durante reevaluación | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-37 | Reconciliación histórica | Aprobado en entorno local | `v21-states.test.ts`, `inactivity.test.ts` |
| CP-38 | Actualización transversal | Aprobado en entorno local | `v21-states.test.ts` y comprobación de navegador |
| CP-39 | Inactivo con última predicación histórica | Aprobado en entorno local | `export-years.ts`, `v21-states.test.ts` |
| CP-40 | Expulsado con última predicación histórica | Aprobado en entorno local | `export-years.ts`, `v21-states.test.ts` |
| CP-41 | Última predicación en año actual | Aprobado en entorno local | `export-years.ts`, `v21-states.test.ts` |
| CP-42 | Sin última predicación conocida | Aprobado en entorno local | `export-years.ts`, `v21-states.test.ts` |
| CP-43 | Corrección de última participación SI a NO | Aprobado en entorno local | `export-years.ts`, `v21-states.test.ts` |
| CP-44 | Exportación organizada | Aprobado en entorno local | `export.test.ts`, `families-and-aliases.test.ts`, navegador y extracción del texto PDF |
| CP-45 | Reactivación antes de exportar | Aprobado en entorno local | `export.test.ts`, `families-and-aliases.test.ts`, navegador y extracción del texto PDF |
| CP-46 | Reversión de reactivación | Aprobado en entorno local | `export.test.ts`, `families-and-aliases.test.ts`, navegador y extracción del texto PDF |
| CP-47 | Exportación de activos | Aprobado en entorno local | `export.test.ts`, `families-and-aliases.test.ts`, navegador y extracción del texto PDF |
| CP-48 | Familia distribuida en varios grupos | Aprobado en entorno local | `export.test.ts`, `families-and-aliases.test.ts`, navegador y extracción del texto PDF |
| CP-49 | Numeración de archivos | Aprobado en entorno local | `export.test.ts`, `families-and-aliases.test.ts`, navegador y extracción del texto PDF |
| CP-50 | Vista previa y PDF final | Aprobado en entorno local | `export.test.ts`, `families-and-aliases.test.ts`, navegador y extracción del texto PDF |
| CP-51 | Usuario sin permiso de expulsados | Aprobado en entorno local | `v21-states.test.ts`, `guest-and-filters.test.ts` |
| CP-52 | Exportación histórica | Aprobado en entorno local | `v21-states.test.ts`, `guest-and-filters.test.ts` |
| CP-53 | Exportación ordinaria en septiembre | Aprobado en entorno local | `v21-states.test.ts`, `guest-and-filters.test.ts` |
| CP-54 | Consulta desde celular | Aprobado en entorno local | Chromium 158, 390 × 844, capturas de recepción y exportación |
| CP-55 | Importación masiva incompleta | Aprobado en entorno local | `inactivity.test.ts`, `families-and-aliases.test.ts` |
| CP-56 | Finalización de importación | Aprobado en entorno local | `inactivity.test.ts`, `families-and-aliases.test.ts` |
| CP-57 | Dashboard sin cierre mensual | Aprobado en entorno local | `dashboard-live.test.ts` |
| CP-58 | Tarea programada | Configuración verificada; primera ejecución programada nueva pendiente | Una tarea existente; prueba local idempotente. Comprobación posterior al despliegue pendiente. |
| CP-59 | Rendimiento antes y después | Medido en local; 2 solicitudes iniciales y carga equivalente | `docs/evidence/v21-performance.json`; comparación local con V2.0 |
| CP-60 | Comparación de datos | Reversión local sin alterar informes ni vigencias; guardia transaccional aprobada en producción | Guardia de integridad de la migración y prueba del SQL de reversión |

## Evidencia adicional

- La confirmación de un SI reactiva en la misma operación y la corrección posterior a NO restaura el tramo manual original.
- Dos solicitudes con la misma versión producen una confirmación y un conflicto. La prueba usa una conexión local serializada; no constituye una prueba de carga distribuida.
- La eliminación de un SI retira su efecto sin convertirlo en NO. La eliminación de un NO interrumpe la secuencia que sustentaba la inactividad.
- El script de reversión conserva íntegramente informes y vigencias ya registrados.
- El ZIP se abrió y se extrajo el texto de tres PDF: los años coinciden con la vista previa, incluidos 2024 y 2027 en un registro histórico sintético.
- La carpeta Expulsados exige permiso explícito en el backend.
- La conciliación de estados no escribe datos.
- La revisión de publicación y la auditoría de dependencias no encontraron insumos privados, secretos de servidor ni vulnerabilidades de producción.

## Límites de validación

La autenticación de navegador es simulada en QA. Las credenciales y datos personales reales no se usan en capturas públicas. La ejecución programada posterior y el flujo completo con sesión real se documentan por separado de estas pruebas.

## Filtro de tipo de predicación

Se agregaron pruebas de cambios históricos de tipo, clasificación conservada en informes corregidos, meses pendientes, metas, borradores, estados protegidos, resúmenes y combinación de filtros. `dashboard-type-filter.test.ts` verifica estos cálculos y el recorrido de Chromium comprueba la selección y restauración desde la interfaz. La evaluación cronológica real de solo lectura se ejecutó en producción; los casos identificables se conservan en la propuesta privada y no se aplican masivamente.
