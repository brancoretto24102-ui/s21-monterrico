# Rendimiento de S-21 V2

Se compararon el commit previo y V2 con los mismos datos ficticios, Chromium 158 y PostgreSQL PGlite. Cada variante tuvo una repetición de calentamiento y siete repeticiones medidas. El escritorio usó 1440 × 1000. La prueba móvil usó 390 × 844 y CPU reducida cuatro veces.

La autenticación se simuló y la conexión fue local. La disponibilidad se registró mediante un observador del DOM. La navegación se midió después de cargar los tres gráficos en ambas variantes. Estos tiempos corresponden al entorno de pruebas. Auth, Edge Functions y red de producción requieren una medición con sesión real equivalente.

## Interfaz

Los tiempos son milisegundos como mediana / percentil 95. La reducción compara medianas.

| Indicador | Antes | V2 | Reducción |
|---|---:|---:|---:|
| Primera pantalla útil desde el envío del acceso, escritorio | 501.8 / 551.4 | 413.2 / 461.5 | 17.7% |
| Primera pantalla útil desde la navegación inicial, escritorio | 624.9 / 685.7 | 525.8 / 571.4 | 15.9% |
| Entrada a Publicadores, escritorio | 17.4 / 19.0 | 12.2 / 14.1 | 29.9% |
| Retorno al dashboard, escritorio | 227.7 / 266.8 | 18.7 / 20.6 | 91.8% |
| Primera pantalla útil desde el envío del acceso, móvil | 1381.9 / 1695.8 | 562.1 / 660.5 | 59.3% |
| Primera pantalla útil desde la navegación inicial, móvil | 1805.6 / 2123.4 | 900.4 / 1004.4 | 50.1% |
| Entrada a Publicadores, móvil | 88.5 / 141.8 | 57.1 / 70.4 | 35.5% |
| Retorno al dashboard, móvil | 986.6 / 1794.4 | 102.0 / 129.6 | 89.7% |

## Datos y recursos

| Indicador | Antes | V2 | Reducción |
|---|---:|---:|---:|
| Respuesta inicial de prueba | 1,904,592 bytes | 369,044 bytes | 80.6% |
| Ejecución local de state, mediana | 118.9 ms | 50.5 ms | 57.5% |
| Ejecución local de state, percentil 95 | 170.5 ms | 96.7 ms | 43.3% |
| Consultas, incluido el actor | 17 | 14 | 17.6% |
| JavaScript del punto de entrada | 955,85 KB | 432,42 KB | 54,8% |
| JavaScript del punto de entrada, gzip | 272,80 KB | 124,37 KB | 54,4% |
| Memoria de referencia de Chromium | 16,1 MB | 12,7 MB | 21,1% |
| Solicitudes state del escenario | 2 | 2 | 0% |

Los gráficos ocupan 385,87 KB y se cargan al entrar al dashboard. La aplicación ocupa aproximadamente 127 KB y se prepara durante la verificación de acceso. Fuentes, PDF, ZIP y Excel siguen disponibles bajo demanda. La cifra del punto de entrada corresponde a ese archivo compilado.

## Objetivos y límites

La prueba móvil supera el objetivo inicial del 40% para la primera pantalla útil. La respuesta inicial supera ese objetivo y el retorno al dashboard supera el objetivo del 50%. El inicio de escritorio y la entrada a Publicadores mejoran en porcentajes menores a los objetivos iniciales. La cantidad de solicitudes del escenario permanece en dos.

La captura de memoria es una referencia agregada de Chromium. Se utilizaron 133 publicadores ficticios y 3591 informes. La base real contenía 3317 informes en el respaldo. Los resultados locales permiten comparar código y carga. La infraestructura real puede añadir latencia y arranques en frío.

S-13 se examinó como referencia de componentes y cargas dinámicas. La comparación autenticada entre ambos aplicativos quedó pendiente de una sesión equivalente.

Los resultados individuales están en [performance.json](evidence/performance.json).

## Reproducción

Desde la raíz del repositorio, prepara la referencia en un directorio hermano y ejecuta las herramientas con Node 24.

```bash
git worktree add --detach ../s21-baseline efe66598e8b5fdb2f89b83b0fcf05d23337a4b7d
npm ci
npm --prefix ../s21-baseline ci
npm --prefix ../s21-baseline run build
npm run build
npm ci --prefix scripts/qa
npm --prefix scripts/qa run perf
npm --prefix scripts/qa test
```

La herramienta inicia su propia base y los servidores locales dentro del mismo proceso. S21_BASELINE_DIR permite indicar una ruta absoluta diferente para la referencia. Los resultados se guardan en docs/evidence.
