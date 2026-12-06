# Rendimiento S-21 V2.1

Referencia: V2.0 (`e46bffd`). Chromium 158, PostgreSQL PGlite, 133 publicadores ficticios, autenticación simulada, red local. Cuatro repeticiones medidas por variante y dispositivo, tras una de calentamiento. Móvil: 390 × 844 y CPU reducida cuatro veces.

| Mediana | V2.0 escritorio | V2.1 escritorio | V2.0 móvil | V2.1 móvil |
|---|---:|---:|---:|---:|
| Dashboard tras el acceso (ms) | 412.6 | 422.3 | 565.5 | 561.6 |
| Entrada a Publicadores (ms) | 11.5 | 11.1 | 47.8 | 63.9 |
| Retorno al dashboard (ms) | 18.3 | 18.9 | 117.5 | 96.5 |
| Solicitudes iniciales | 2.0 | 2.0 | 2.0 | 2.0 |
| Memoria de referencia (bytes) | 12,700,000.0 | 12,700,000.0 | 12,700,000.0 | 12,700,000.0 |

| API state | V2.0 | V2.1 |
|---|---:|---:|
| Mediana local (ms) | 50.0 | 46.8 |
| Percentil 95 local (ms) | 93.9 | 100.3 |
| Bytes de respuesta | 369,097.0 | 369,097.0 |
| Consultas, incluido el actor | 14.0 | 14.0 |

La carga inicial conserva 2 solicitudes, 14 consultas y el tamaño de respuesta. El tiempo de apertura del dashboard es similar. La entrada móvil a Publicadores aumenta aproximadamente 16 ms en la mediana de esta muestra; no se interpreta una muestra pequeña como una garantía de rendimiento.

El historial completo de predicación se consulta al abrir exportaciones o seguimiento. El motor procesa al publicador afectado; la importación difiere la evaluación hasta finalizar y la tarea diaria utiliza la cola de publicadores registrados por la nueva versión. No se añadieron índices sin evidencia de necesidad.

Los resultados son locales. La red, Auth y los arranques en frío de Edge Functions requieren una medición equivalente de producción. Los datos individuales y el método están en [v21-performance.json](evidence/v21-performance.json).
