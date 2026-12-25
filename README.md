# DiscoLP · Estantería 3D y gestión

Una aplicación Vue con un solo inicio de sesión, un catálogo y dos formas de navegarlo.

- En `/` se abre el acceso a DiscoLP (`/login`) o la Estantería 3D (`/estanteria`) si ya hay sesión. Al iniciar sesión también se abre la estantería.
- En `/gestion` están el resumen y las invitaciones.
- En `/estanteria` se explora la colección en 3D. **Editar** abre la ficha del disco seleccionado.
- En `/lps`, `/lp/nuevo` y `/lp/:id` se consulta, crea y edita el catálogo.
- En `/buscar` y `/reconocer` se usan los servicios de búsqueda y reconocimiento.

## Datos

Las dos interfaces consultan `fetchAccessibleLps` en `src/stores/lp.js`. La ficha original permanece en
`users/{uid}/lps/{lpId}`. Los accesos compartidos usan `shared_library` y conservan los identificadores
`shared__{ownerUid}__{lpId}`. Se mantiene el historial del visor en `lp_plays` por identificador.
El servicio de la estantería adapta cada registro para la galería. Al volver a la estantería se consulta el catálogo actualizado.

## Desarrollo y publicación

Con Node 22 y npm, ejecutar `npm ci` y `npm run dev`. El cliente se conecta al proyecto Firebase configurado en
`src/services/firebase.js`. Usar una cuenta de prueba para ensayar escrituras.
La clave de OpenAI corresponde exclusivamente al servidor.

Para actualizar la web, desde la raíz del repositorio:

```sh
npm run build
firebase deploy --only hosting --project studio-6110930222-10c6c
```

El destino es https://discolp.web.app. El sitio https://visordiscoslp.web.app permanece independiente como respaldo.
Para revertir la web, restaurar la versión anterior en el historial de Firebase Hosting.

Las funciones de Node 24 en `functions/` y las reglas de Firestore se mantienen por separado del despliegue web.
Revisar sus cambios antes de publicarlos. La consulta de reproducciones debe filtrar por playedByUid con el UID de la sesión.
Los eventos nuevos guardan solo lpId, playedByUid y playedAt. La aplicación comparte los permisos de la cuenta en ambas vistas.

## Verificación

Comprobar la redirección a inicio de sesión desde una ruta privada, abrir un disco propio y otro compartido,
editar un registro de prueba, volver al visor y verificar el mismo ID, sus fotografías y el contador.
Cerrar sesión y confirmar que el catálogo anterior deja de estar visible.

## Escuchar y grabar

Desde la ficha 3D o el listado, abrir **Escuchar y grabar** en HTTPS o localhost. Mantener la página abierta y el equipo desbloqueado. El tocadiscos sigue emparejado al parlante. El navegador graba la entrada de audio predeterminada, habitualmente el micrófono, con ruido ambiental. No recibe directamente la señal Bluetooth ni controla el parlante.

La grabación permanece en memoria hasta descargarla. Detener antes de navegar y descargar audio y ficha JSON por separado. El formato depende del navegador. Para una prueba larga, comprobar primero que el dispositivo conserva la captura con la pantalla activa.

El reconocimiento opcional envía a [AudD](https://docs.audd.io/) muestras de diez segundos una vez por minuto. El token de prueba tiene cuota limitada. La clave personal opcional solo se usa en la página y se envía al proveedor. No incluir claves en Git. La ficha local conserva las detecciones y el ID de DiscoLP. No modifica los títulos guardados ni separa archivos automáticamente. Los tiempos corresponden a la toma de muestras.

Si se autoriza el contador, la primera coincidencia única de título y artista con una pista del LP seleccionado registra una reproducción en lp_plays. El contador es personal, también en discos compartidos. El botón manual sigue siendo independiente.

Pruebas locales con `node --test tests/listening.test.js` y `npm run build`.
