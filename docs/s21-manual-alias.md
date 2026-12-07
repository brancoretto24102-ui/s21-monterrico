# Apodo manual para registros S-21 — V2.2.1

El campo **Apodo** se escribe manualmente en Nuevo publicador o Editar publicador. El nombre completo oficial y sus componentes se conservan por separado. Si no hay apodo, las listas siguen mostrando el nombre oficial para identificar a la persona, pero el registro no se puede exportar hasta completar su apodo.

La migración deja vacíos todos los apodos actuales para que el responsable los complete. Guarda los valores anteriores en la auditoría privada y conserva las referencias antiguas de búsqueda. Solo modifica el apodo y la versión del publicador; verifica que nombres, códigos, estados, informes e historiales no cambien.

## Nombre impreso y archivo

| Apodo manual | Sordo(a) | Sexo | Nombre en el registro | Archivo |
|---|---|---|---|---|
| Prueba Alfa | Sí | Masculino | Prueba Alfa (Sordo) | Prueba Alfa (Sordo).pdf |
| Prueba Alfa | Sí | Femenino | Prueba Alfa (Sorda) | Prueba Alfa (Sorda).pdf |
| Prueba Alfa | No | Cualquiera | Prueba Alfa | Prueba Alfa.pdf |

El sufijo se administra con la casilla y el sexo, sin duplicar anotaciones introducidas al final del apodo. La vista previa, el PDF individual, los PDF del ZIP y sus anexos usan la misma composición. La numeración empieza desmarcada; se puede elegir expresamente para un envío. Las colisiones entre nombres de archivo se resuelven añadiendo el código. Se conserva el sufijo incluso si hay que acortar un nombre de archivo muy largo.

## Conservación de información

- Cambiar nombres o apellidos oficiales no sustituye el apodo manual.
- Editar datos personales no rellena un apodo vacío con el nombre visible en las listas.
- El Excel antiguo conserva los apodos ya registrados manualmente y deja vacíos los de personas nuevas. No incorpora automáticamente su columna antigua APODO.
- Los respaldos actuales conservan el valor manual explícito, incluido el vacío.
- No se altera la lógica de actividad, predicación, permisos de acceso o claves temporales.

En la API, `record_alias` expone el valor manual de la columna privada `publishers.alias`. El campo de presentación `alias` puede utilizar el nombre oficial como referencia visual cuando falta un apodo; ese valor de presentación nunca se utiliza como sustituto en la exportación.

## Verificación

Las 18 suites incluyen migración con conservación de información y auditoría, edición manual, independencia del nombre oficial, sufijos por sexo, omisión al desmarcar, nombres duplicados, guardas de exportación e importación/restauración.

Chromium comprueba el apodo vacío, la edición en móvil, los tres casos de la tabla, la igualdad del nombre del archivo y el texto extraído del PDF, la vista previa y la numeración opcional. Se utilizan exclusivamente datos sintéticos.

- [Resultados de navegador](evidence/manual-alias-browser-results.json)
- [Campo manual en móvil](evidence/manual-alias-mobile.png)
