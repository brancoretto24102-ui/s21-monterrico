# Campañas y vigencias por concepto

La ficha del publicador permite asignar Auxiliar por campaña. Primero se elige el mes del cambio; el selector de campaña solo ofrece campañas habilitadas cuyo rango incluye ese mes. El último mes es obligatorio y no puede exceder el final de la campaña. Para una asignación retrospectiva se elige el mes histórico correspondiente, aunque hoy la campaña ya haya finalizado.

Cada campaña es una asignación temporal. La vigencia anterior termina el mes previo y, al finalizar, se registra el retorno a Normal desde el mes siguiente. Un nombramiento posterior explícito conserva su fecha y valor. Una edición no puede extenderse sobre ese nombramiento. El retorno automático se identifica por su origen y puede sustituirse por un cambio explícito. Deshabilitar una campaña evita nuevas asignaciones; no elimina el historial. No se puede reducir su rango o cambiar su tipo dejando asignaciones existentes fuera de ella.

Vigencias tiene apartados independientes para Grupo, Predicación, Estado, Clasificación congregacional y Condición. Cada apartado permite buscar, filtrar vigentes/programadas/finalizadas, revisar el motivo y registrar, editar o finalizar un tramo. Inicio y fin son inclusivos. Al finalizar Grupo, Estado, Clasificación o Condición se indica qué valor continúa desde el siguiente mes; Predicación vuelve a Normal. Un cambio futuro no sustituye inmediatamente el valor actual.

Los valores actuales se resuelven al consultar y guardar, y una rutina privada sincroniza el maestro diariamente a las 00:05 de Lima. La regla de inactividad conserva su evaluación separada. Las fechas históricas importadas sin evidencia no se inventan ni se vinculan automáticamente a una campaña. Los informes ya registrados mantienen grupo, tipo y cómputo de horas hasta una corrección autorizada. Los PDF resuelven también la condición por su vigencia.

# Corrección de datos vacíos

El permiso `reports.clear` se concede por defecto a Administrador y Gestor de informes. Encargado y Auxiliar de grupo no lo reciben. La API requiere además permiso de corrección, ámbito del grupo, período abierto, versión actual y motivo. El perfil se puede administrar desde los permisos existentes.

La corrección permite vaciar participación, horas, cursos y comentarios, o vaciar todos los datos de actividad de un informe. El tipo de predicación sigue siendo necesario para interpretar las horas y puede restablecerse al de su vigencia. Vaciar participación deja también horas y cursos sin dato y devuelve el informe a pendiente/borrador: queda fuera de totales, PDF e inactividad por respuestas NO confirmadas. Vacío, cero y NO son valores distintos. Un borrador incompleto puede conservar datos aún sin participación.

No se elimina el registro ni su auditoría. Se conservan sus valores anteriores y el motivo. Los encargados pueden solicitar la corrección y siguen sin modificar informes enviados.

# Mes habilitado e histórico de publicadores

La recepción solo admite meses anteriores al mes actual en Lima. Por ejemplo, durante diciembre se puede completar hasta noviembre; diciembre se habilita al empezar enero. La misma regla se valida en el servidor para borradores, envíos, correcciones, períodos e importación. Al entrar en Recepción se seleccionan el último mes habilitado y su año de servicio. Una selección obsoleta del mes actual se ajusta al último mes permitido; un año sin meses habilitados no permite registrar datos.

Publicadores abre el histórico del último mes habilitado y permite filtrar por año calendario y mes. El grupo, la clasificación, la predicación, el estado y la condición se obtienen de sus vigencias de ese mes, tanto en la lista como en la ficha. Los filtros de grupo, tipo y estado usan esa misma fecha. Los datos personales se mantienen actuales y la evidencia histórica no confirmada se identifica para revisión. La opción Situación actual permite consultar el maestro vigente. Al editar desde una ficha histórica, el formulario conserva el mes consultado como vigencia del cambio.

# Verificación

Las pruebas usan datos sintéticos y cubren asignaciones desde la ficha, campañas fuera de rango, retorno mensual, cambio de año, nombramientos posteriores, historial por concepto, cierres con continuidad, sincronización e idempotencia, datos actuales e históricos, autorización de vacíos, versiones, períodos cerrados, auditoría y exclusión de actividad vacía de los resúmenes. La suite existente verifica también PDF/ZIP, importaciones, inactividad, invitados y conservación del acceso compartido.
