# Mi colección · validación local de la fase 6

**Resultado** · Pruebas locales satisfactorias. La activación en producción requiere
preparar los datos antiguos y verificar la configuración del proyecto real.

## Alcance y evidencia

Se usó el proyecto ficticio `demo-discolp` con Auth, Firestore y Storage en
loopback. Las pruebas de navegador bloquean los destinos externos y crean usuarios
temporales. Las dos compilaciones locales finalizaron correctamente. Vite advierte
que el paquete inicial de la aplicación supera 500 kB minificado. En la compilación
habitual el paquete inicial pesa unos 291 kB con gzip. El conversor WebP alternativo
se carga bajo demanda.

- 32 pruebas de lógica y reglas aprobadas, sin omisiones. Incluyen permisos de
  propietario, colaborador, tercero y visitante, revocación, aislamiento de cuentas,
  metadatos de fotos, límites, respaldos, caché, estadísticas y preferencias.
- Chrome 159, Firefox 162 y WebKit 27.2 de Playwright completaron el recorrido de
  dos sesiones en la compilación de prueba. Se comprobó la ausencia de desbordamiento
  horizontal de la página a 320, 390, 768 y 1280 px, el cambio a modo oscuro,
  la redirección de gestión, el traslado de equipos y el bloqueo del borrado de un
  espacio ocupado. No se probaron dispositivos físicos ni Safari instalado.
- En los tres motores se probó la lectura de la copia local tras un fallo temporal
  de Firestore, la ocultación de la ficha física al denegarse el acceso, la
  recuperación de la vista y la salida. El modo de lectura requiere una sesión
  vigente y una copia previa. Esto no implica que el inicio de sesión funcione sin red.
- En Chrome también se simularon una carga interrumpida, una eliminación parcial,
  conflictos entre sesiones y la recuperación de un equipo borrado con su fotografía.
  Importar dos veces el mismo archivo no duplicó sus elementos. Se rechazaron
  una contraseña incorrecta y un archivo alterado.
- WebKit devolvía PNG en la conversión nativa y rechazaba Blob en IndexedDB
  privado. Se incorporó un codificador WebP local bajo demanda y almacenamiento
  alternativo de bytes. Se comprobó la recarga de fotos en el modo local previo.

## Consumo observado

Datos sintéticos con dos espacios, un equipo, una portada, una foto de espacio y una
foto de equipo. Las tres imágenes generaron seis objetos, contando miniaturas.

| Acción | Documentos solicitados a Firestore para la colección física | Descargas de imágenes |
|---|---:|---:|
| Primer acceso desde el segundo navegador | 4 | 3 |
| Ampliación de la foto del espacio | 0 | 1 |
| Volver a la vista con caché vigente | 1 | 0 |
| Actualizar después de mover un equipo | 2 | 0 |

Se contaron los documentos solicitados por batchGet y las peticiones GET a Storage.
No representan una factura. Se excluyen los LP, las invitaciones y las preferencias.
El catálogo puede volver a consultarse al caducar su caché de cinco minutos. La
limpieza pendiente y la verificación posterior a la migración requieren consultas
adicionales. Los costes, las cuotas y la latencia reales dependen de producción.

## Repetir las pruebas

Con Node 24, Java 25 y Firebase CLI 16 en PATH, instalar dependencias del proyecto
y disponer de Chrome, Firefox y WebKit de Playwright. Iniciar los emuladores y el
servidor de pruebas en terminales distintas.

```sh
npm run emulators:collection
npm run dev:collection
```

En otra terminal, con los emuladores en ejecución, usar los comandos siguientes.

```sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 node --test tests/*.test.js
npm run test:collection
```

Para validar la compilación aislada, ejecutar el primer comando, mantener el servidor
del segundo activo y ejecutar el tercero en otra terminal.

```sh
npm run build -- --mode collection-emulator --outDir .tools/qa-dist
npm run preview -- --outDir .tools/qa-dist --host 127.0.0.1 --port 5175 --strictPort
COLLECTION_PREVIEW=1 npm run test:collection
```

El script de navegador comprueba el flujo común. Los ensayos adicionales de fallos
de Storage, restauración y modo anterior se ejecutaron por separado.

## Condiciones pendientes antes de publicar

1. Respaldar e inventariar las rutas antiguas. Crear y comprobar el índice privado
   de propietarios. Probar los discos compartidos históricos y coordinar la
   transición de las versiones del cliente que aún escriben en la ruta antigua.
2. Verificar permisos de servicio entre Storage y Firestore, reglas, CORS desde
   el dominio final, permisos del depósito y enlaces con token anteriores. Las
   reglas probadas en los emuladores no cambian por sí mismas las de producción.
3. Comprobar el envío, aceptación y rechazo en las funciones reales de invitación
   en un entorno controlado. Aquí se simularon sus documentos y permisos.
4. Conservar un respaldo del navegador original por usuario y origen antes de
   activar la sincronización. El modo habitual conserva el almacenamiento local.
   La cola de limpieza de imágenes depende del navegador donde se originó.
5. Publicar únicamente la compilación habitual con configuración de sincronización
   validada. La compilación de emuladores se reserva para pruebas.

Más detalles en [privacidad y migración](./privacidad-mi-coleccion.md).
