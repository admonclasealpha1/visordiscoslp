# DiscoLP · Estantería 3D y gestión

Una aplicación Vue con un solo inicio de sesión, un catálogo y dos formas de navegarlo.

- En `/` se abre la estantería. **Gestionar** abre el panel y **Editar** abre la ficha del disco seleccionado.
- En `/gestion` están el resumen y las invitaciones. **Estantería 3D** permite volver al visor.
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

El destino es https://visordiscoslp.web.app. El sitio anterior permanece independiente como respaldo.
Para revertir la web, restaurar la versión anterior en el historial de Firebase Hosting.

Las funciones de Node 24 en `functions/` y las reglas de Firestore se mantienen por separado del despliegue web.
Revisar sus cambios antes de publicarlos. Las reglas actuales permiten lectura pública del historial
de reproducciones. La aplicación comparte los permisos de la cuenta en ambas vistas.

## Verificación

Comprobar la redirección a inicio de sesión desde una ruta privada, abrir un disco propio y otro compartido,
editar un registro de prueba, volver al visor y verificar el mismo ID, sus fotografías y el contador.
Cerrar sesión y confirmar que el catálogo anterior deja de estar visible.
