# Mi colección · reglas locales

Ejecutar `npm run test:rules` con Node 24, Firebase CLI 16.0.1 y Java 25 en PATH.
Las pruebas usan el proyecto ficticio `demo-discolp`, Firestore en 127.0.0.1:8080
y Storage en 127.0.0.1:9199. Los documentos de servidor se simulan en esos emuladores.
No se ejecutan las funciones reales de invitación. El servidor Vite conserva su conexión
habitual a Firebase. La colección física sigue en IndexedDB.

## Contrato de datos

- Firestore guarda la ficha en `users/{uid}/physicalCollection/main`. Las subcolecciones
  privadas son `rooms`, `devices` y `photos`. Sólo el titular puede acceder.
- Storage reserva `users/{uid}/physicalCollection/{cover|rooms|devices}/{id}/`
  para `photo.webp` (hasta 5 MiB) y `thumb.webp` (hasta 256 KiB). Las reglas verifican el
  tipo MIME declarado y el tamaño. La aplicación deberá decodificar y convertir cada foto.
  Usar identificadores aleatorios, guardar rutas y descargar con el SDK autenticado.
  Evitar enlaces con token y no usar las URL de descarga de los discos para la galería privada.
- Las imágenes nuevas de LP usan `users/{propietario}/lps/{lpId}/{archivo}`.
  El acceso del colaborador se consulta en el LP original. La lista del depósito
  está cerrada. El acceso privado de Mi colección no requiere lecturas de Firestore desde Storage.

## Antes de publicar

1. Inventariar los prefijos existentes y respaldar las reglas. Para cada carpeta
   `lps/{lpId}/` verificar el propietario contra el disco y las referencias de archivos.
   Crear con permisos de servidor `lp_storage_owners/{lpId}` con los campos `ownerUid` y `files` (lista de nombres exactos de archivos vinculados).
   Resolver duplicados y casos ambiguos antes de activar las reglas. Sin índice, las
   operaciones autenticadas de lectura y borrado de esos objetos quedan bloqueadas.
2. Habilitar la integración de reglas de Storage con Firestore y verificar permisos de
   servicio, IAM, acceso público, CORS y enlaces con token ya emitidos. Retirar un
   permiso de Firestore no invalida un enlace con token ni una copia descargada.
3. Coordinar el cambio de rutas del cliente y las reglas. Los clientes antiguos aún
   intentarán subir a `lps/{lpId}/`, ruta que ya no admite escrituras nuevas.
   Probar invitaciones, edición y borrado con cuentas de ensayo antes del despliegue.
4. Verificar la privacidad con las reglas activas antes de sincronizar fotos de viviendas.
   Los procesos con Admin SDK deben comprobar la autorización por separado.

## Fase 2 · sincronización local de datos

En dos terminales, con los requisitos anteriores, ejecutar `npm run emulators:collection`
y `npm run dev:collection`. La vista de prueba está en http://127.0.0.1:5174/mi-coleccion.
El modo `collection-emulator` usa Auth, Firestore y Storage de `demo-discolp`.
Las llamadas a funciones también apuntan a localhost, pero las funciones no se inician.
Las cuentas y los datos emulados son temporales. No usar credenciales reales.

Con los emuladores activos, ejecutar todas las pruebas con

```sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 node --test tests/*.test.js
```

Al abrir o actualizar, se consulta la versión del documento principal, que contiene
historia, año y listas ordenadas de identificadores y versiones de espacios y equipos.
Sólo se vuelven a leer registros modificados. Cada cambio de datos actualiza la ficha
y los documentos afectados en una transacción. Si la versión remota ha cambiado,
el formulario conserva el borrador para copiarlo antes de cancelar y actualizar.
Sin conexión se intenta mostrar la caché local en modo de lectura.

En la fase 2 las imágenes estaban exclusivamente en IndexedDB.
La fase 3 incorpora las fotos nuevas al flujo de sincronización.
La caché sincronizada se separa por proyecto y usuario de los datos originales.
El modo habitual sigue local. Para generar la versión de Hosting con la sincronización activa, ejecutar
`VITE_PHYSICAL_SYNC=true npm run build` y publicar sólo después de comprobar las reglas e índices.

## Fase 3 · fotos de la colección

El entorno de prueba usa los mismos emuladores. Las fotos nuevas se convierten
a WebP en el navegador. El lado mayor se limita a 2400 px en la portada, 1920 px
en los espacios, 1200 px en los equipos y 400 px en las miniaturas. Se reduce
la calidad por etapas si el archivo supera el peso objetivo.

Se suben dos versiones con una clave aleatoria nueva. Firestore conserva
`coverKey` y `position` en la ficha, `photoKeys` en cada espacio y `photoKey`
en cada equipo. El cliente construye la ruta con el UID autenticado y usa
`getBlob`. No guarda enlaces de descarga. La caché de archivos es temporal y se
vacía al cambiar de sesión. Las fotos previas a la sincronización no se migran
automáticamente.

La sustitución y el borrado eliminan objetos antiguos después de confirmar la
transacción. Si falla la carga o hay conflicto de versión, se intenta retirar
la pareja nueva. Firestore y Storage no comparten transacciones. Un corte de red
con resultado incierto o un fallo de borrado pueden dejar objetos sin referencia.
Revisar esos objetos antes de una limpieza, verificando las referencias vigentes.

## Fase 4 · caché y limpieza automática

Las fotos sincronizadas usan una caché IndexedDB por proyecto y cuenta. Se limita
a 40 MiB y 300 archivos por cuenta. Se descartan los menos usados recientemente
y se considera vencida cada copia a los siete días. La comprobación se hace al
acceder a la caché. Se conservan las versiones recién subidas y se combinan
solicitudes simultáneas del mismo archivo. Al salir o cambiar de cuenta se purga
la caché de fotos de la sesión anterior. Esto no borra las fotos locales previas
a la migración ni los registros pendientes de limpieza.

Antes de una carga o sustitución se registra el trabajo en el navegador. El
borrado inmediato conserva únicamente los archivos fallidos para un reintento.
Una interrupción sin resultado conocido deja un plazo de 24 horas. Al abrir o
actualizar Mi colección, recuperar la conexión o cada 15 minutos con la vista
abierta, se comprueba si hay trabajos vencidos. La comprobación periódica sin
trabajos pendientes no consulta Firebase. Cuando hay tareas, se comprueban las
referencias vigentes en Firestore antes de eliminar archivos de Storage.
La limpieza no lista el depósito ni toca las rutas de los LP.

La cola se procesa en el mismo navegador con la misma cuenta. Si se borran los
datos del sitio, la cola se pierde. Los archivos anteriores a la implantación de
este registro o sin un registro local requieren una revisión independiente.

## Fase 5 · respaldo y migración de la colección física

En Mi colección, abrir **Respaldo y migración**. La descarga incluye el año,
la historia, el encuadre, los espacios, los equipos y las fotos completas sin
recomprimir. No incluye el catálogo de LP, el perfil, las invitaciones ni las
preferencias. Se reutilizan las fotos de la caché cuando están disponibles y se
descargan las que faltan. Si una falla, no se entrega un archivo parcial.

El archivo .discolp contiene un manifiesto y las fotos con identificadores de
contenido SHA-256. El navegador cifra el contenido con AES-GCM y deriva una clave
desde una contraseña independiente mediante PBKDF2-SHA256. Guardar la contraseña
aparte. No se envía a Firebase y no hay recuperación de la contraseña de la copia.
La aplicación comprueba el proyecto y el UID al abrir el archivo. La copia se
procesa en memoria, por lo que una colección muy grande puede superar la memoria
disponible en el dispositivo.

En modo sincronizado, si existe el registro local anterior para la cuenta,
la opción de migración permite descargarlo y revisar las altas antes de confirmar.
Para pasar entre navegadores u orígenes web hay que descargar la copia en el origen
y elegir Importar con la misma cuenta y proyecto en el destino. Un respaldo real
no se puede importar en el emulador. Las fotos de versiones intermedias de la
sincronización todavía locales pueden migrarse exportando y reimportando la ficha
actual. El registro original de IndexedDB no se borra.

Se preservan los datos existentes y se añaden los que faltan. Se comparan
identificadores, nombres de espacios, marca, tipo y modelo por espacio y contenido
binario de las fotos dentro de cada galería. Se señalan los casos ambiguos sin
sobrescribirlos. Para revisar diferencias, conservar el respaldo de origen.
Al confirmar, se usa la transacción y el registro de limpieza de la fase 4.
Si se interrumpe, actualizar y revisar el mismo respaldo de nuevo. El reintento
puede volver a subir fotos cuya transacción no se confirmó. Después de guardar
se releen los registros y se comprueban los metadatos de las dos versiones de
cada foto nueva, sin descargar todo dos veces.
