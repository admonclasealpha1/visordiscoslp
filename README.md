# Visor de Discos LP (Fase 1 iniciada)

Aplicación web (Vue 3 + Vite + Bootstrap 5 + Firebase) para visualizar una colección personal de discos (LP/CD/Cassette) en modo **solo lectura**, usando la base de datos Firebase existente.

## Estado actual (Fase 1)

Implementado en este arranque:
- Proyecto base Vue 3 + Vite + Bootstrap 5.
- Configuración Firebase con el proyecto real `studio-6110930222-10c6c`.
- Lectura de catálogo desde la colección existente `lps` (**sin escrituras**).
- Vista principal tipo estante 3D (lomos digitales) con filtros por formato/género/artista y búsqueda.
- Detalle de álbum con portada y campos del catálogo.
- Login admin por correo/contraseña (Firebase Auth).
- **Contador de reproducciones persistente**: única escritura permitida, en colección separada `lp_plays`.

> Importante: esta app no crea/edita/elimina documentos de `lps`. Solo lee `lps` y escribe en `lp_plays`.

## Requisitos

- Node.js 18+ (recomendado 20+)
- npm

## Instalación

```bash
npm install
npm run dev
```

Build de producción:

```bash
npm run build
npm run preview
```

## Estructura

- `src/services/firebase.js` — inicialización Firebase.
- `src/services/lpsService.js` — lectura de `lps` (read-only) y normalización de campos.
- `src/services/playCountService.js` — contador de reproducciones (escribe solo en `lp_plays`).
- `src/composables/` — estado de auth y carga de discos.
- `src/components/AlbumSpine.vue` — lomo digital 3D.
- `src/components/AlbumDetail.vue` — detalle + contador.
- `src/views/ShelfView.vue` — estante, filtros y login admin.

## Modelo de datos usado (lectura desde `lps`)

Campos mapeados (según estructura observada): `album`, `artist`, `genre`, `subgenre`, `format`, `rpm`, `year`, `country`, `label`, `catalogNumber`, `barcode`, `matrixRunout`, `edition`, `vinylColor`, `weight`, `coverState`, `recordState`, `locationCode`, `collectionName`, `notes`, `informationSource`, `coverFrontUrl`, `coverBackUrl`, `sideAUrl`, `sideBUrl`, `innerSleeveUrl`, `extraImages`, `tracks`, etc.

## Contador de reproducciones (`lp_plays`)

Cada reproducción registra un documento en `lp_plays` con:
- `lpId`, `album`, `artist`, `locationCode`
- `playedByUid`, `playedByEmail`
- `playedAt` (serverTimestamp)

Esto permite conteo persistente sin modificar documentos de `lps`.

## Reglas Firestore recomendadas (ajustar en consola Firebase)

> No despliegues reglas sin revisarlas. Ejemplo de intención:

```txt
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Catálogo: solo lectura
    match /lps/{docId} {
      allow read: if true;
      allow write: if false;
    }

    // Reproducciones: lectura pública (conteo) y creación solo admin autenticado
    match /lp_plays/{playId} {
      allow read: if true;
      allow create: if request.auth != null
        && request.auth.token.email == "musicasergio22@gmail.com";
      allow update, delete: if false;
    }
  }
}
```

Ajusta el correo admin si cambia. Si las reglas actuales no permiten estas operaciones, el contador no podrá guardarse.

## Pendientes siguientes (Fase 2+)

- Pulir interacción de **pinch** (lomo -> portada) como transición dedicada.
- Mejorar rendimiento 3D para móvil (virtualización/carga por lotes).
- Mejorar normalización de formatos/géneros inconsistentes.
- Configurar despliegue en Firebase Hosting.
- Confirmar reglas Firestore para `lp_plays` en el proyecto real.
