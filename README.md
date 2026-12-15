# SECTOR CERO

Videojuego 3D desarrollado con React, TypeScript, Vite y Three.js.

**Desarrollador:** Eacy-A  
**Estudio / marca:** CodeMaster  
**Paquete Android:** `com.codemaster.sectorcero`

## Generar el APK desde GitHub

1. Crea un repositorio nuevo en GitHub.
2. Sube el contenido de esta carpeta a la rama `main` (no subas `node_modules` ni archivos `.env`).
3. Abre la pestaña **Actions** del repositorio.
4. Selecciona **Compilar APK Android - Sector Cero**.
5. Pulsa **Run workflow**. También se ejecuta al hacer push a `main` o `master`.
6. Cuando termine correctamente, abre la ejecución y descarga el artefacto **Sector-Cero-APK**.
7. Descomprime el artefacto y encontrarás `app-debug.apk`.

El APK de depuración queda firmado con la clave de depuración que genera Android Gradle. Es apto para pruebas e instalación directa, pero no es una firma privada de publicación. Para distribuir una versión estable o publicar en Google Play, crea y protege tu propia clave de firma de lanzamiento; nunca la subas al repositorio.

## Compilación local

Requiere Node.js 22, Java 21 y Android SDK:

```bash
npm install
npm run build
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
```

## Recursos gráficos

- `public/icon.png` y `assets/icon.png`: icono de aplicación.
- `assets/splash.png`: pantalla de inicio Android.
- `assets/sector-cero-banner.png`: banner promocional.
- `assets/sector-cero-cover.png`: arte de portada.
- `assets/sector-cero-banner-eacy-a.png`: banner con marca del creador.
- `assets/sector-cero-brand-board.png`: tablero de identidad visual.
- `assets/eacy-a-signature.svg`: firma gráfica del creador.

## Firma gráfica

La firma Eacy-A es un recurso visual de identidad. No sustituye la firma criptográfica que Android utiliza para verificar los APK.
