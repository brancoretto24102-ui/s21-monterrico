# Seguimiento histórico de inactividad

La secuencia confirmada de NO se consulta en todos los informes autorizados hasta el corte, aunque sean anteriores a `historical_since`. Esa contradicción se señala para revisión; la consulta no cambia el límite, las vigencias ni los checkpoints.

## Fechas y certeza

- La última participación es el último SI confirmado al corte. Un borrador, participación vacía o conflicto no aporta confirmación.
- La secuencia cuenta meses calendario NO contiguos, sin reinicios por enero, septiembre o fecha de importación.
- El inicio efectivo corresponde al episodio registrado al corte. Un antecedente manual validado puede acreditar su fecha sin informes mensuales completos.
- Una línea base Excel o no verificada acredita una observación. `unverified=0` heredado del importador antiguo no convierte su fecha en un comienzo exacto. Las notas originales identifican también las líneas base transformadas por una revisión de estado.
- Una transición automática conserva el sexto mes original y debe mantener seis NO confirmados que respalden ese comienzo. Evidencia retirada o SI en un episodio inactivo produce advertencia.
- La antigüedad inclusiva usa aritmética de año y mes. Un inicio desconocido mantiene la antigüedad exacta vacía; la duración mínima observada se etiqueta expresamente.
- Las propuestas de inicio derivadas de informes permanecen separadas de las vigencias aplicadas. Si falta un SI inmediatamente anterior a la secuencia, el umbral no prueba que el episodio no empezara antes.
- Las decisiones manuales o revisadas dentro de una secuencia se conservan y exigen revisión. Los estados protegidos quedan fuera de las propuestas operativas.

Ejemplo sintético: SI en marzo de 2026 y ocho NO de abril a noviembre: secuencia 8, sexto mes septiembre, antigüedad como inactivo 3. Un antecedente validado desde mayo de 2025 da 19 meses al corte de noviembre de 2026. Una observación de noviembre sin inicio acreditado no demuestra una antigüedad exacta de un mes.

## Interfaz y propuesta privada

El seguimiento separa estado, última participación, secuencia, inicio y antigüedad, fuente/certeza, pendientes y reactivación. En móvil, cada fila pasa a tarjeta con etiquetas de columna. Cuando no hay informe confirmado al corte se muestra «Sin información», diferenciándolo de cero.

`state?view=status-reconciliation&month=YYYY-MM` agrega `historical_proposals` y el corte consultado al resultado existente. Requiere permisos de reconciliación, todos los grupos y seguimiento. `proposals` conserva la evaluación SQL de mantenimiento al corte operativo actual; `historical_proposals` compara evidencia al mes solicitado. Son consultas de solo lectura. El seguimiento histórico solicita de nuevo el ámbito autorizado al mes seleccionado y descarta respuestas antiguas al cambiar el filtro.

Las importaciones rechazan el mes actual desde la previsualización y la API. Las nuevas observaciones de estado Excel quedan no verificadas. Reimportar conserva estado, límite histórico y vigencias de estado existentes; una carga directa que intente reemplazar estas vigencias se rechaza.

## Cambio técnico del motor

`20261212055129_s21_protect_reviewed_inactivity.sql` cambia solo `s21.status_plan`. Un SI coincidente con una decisión manual o revisada ya no elimina el anclaje: mantiene el estado y genera una advertencia, que el reconciliador registra para revisión. Un SI posterior sí reactiva desde su mes. Las observaciones Excel no revisadas mantienen la reversibilidad existente.

La instalación compara huellas de publicadores, informes, vigencias, checkpoints e incidencias antes y después. No ejecuta reconciliación ni retrocede fechas. Mantiene `SECURITY INVOKER`, el esquema privado y la revocación de ejecución pública. No modifica S-13 ni agrega tareas programadas.

Reversión técnica: `supabase/rollback/s21_v24_rollback.sql` restaura únicamente la definición anterior de la función; luego restaurar la API y frontend de la versión anterior por el flujo habitual. Las propuestas y cualquier lote histórico requieren una decisión separada. No se incluyen datos reales ni respaldos privados en el repositorio.

## Validación

Las suites anteriores cubren dashboard abierto/provisional, mes anterior, permisos, ciclos y correcciones históricas, concurrencia, Familias y PDF independientes por año. Se agregan:

- `historical-inactivity.test.ts`: evidencia anterior al límite, duraciones 19/8/3, observaciones y mínimos, secuencias de 27 meses sin SI previo, interrupciones, episodios al corte, contradicciones, estados protegidos, ámbito y propuestas inmutables.
- `reviewed-inactivity.test.ts`: conservación de decisiones manuales/revisadas, incidencia única, reactivación posterior, observación reversible, protección de reimportación y reversión técnica sin pérdida de historial.
- `inactivity-view.test.mjs`: texto de certeza y mínimo observado, etiquetas de tarjetas móviles y filtros.

Las pruebas DOM no sustituyen la comprobación visual del diseño móvil. La descarga con sesión real y la aceptación de Familias en producción se verifican separadamente cuando haya una sesión autorizada disponible. La rama y la PR no equivalen a un despliegue.
