# SECTOR CERO

Videojuego 3D desarrollado con React, TypeScript, Vite y Three.js.

**Desarrollador:** Eacy-A  
**Estudio / marca:** CodeMaster  
**Paquete Android:** `com.codemaster.sectorcero`

## Jugar en Local por Hotspot / Red Privada (Sin Internet)

El repositorio incluye **`hotspot-server.mjs`**, un servidor HTTP + WebSocket completo con **0 dependencias** (`node_modules` no es necesario) para jugar con amigos conectados a tu **Zona Wi-Fi / Hotspot** sin gastar datos ni tener internet:

1. Enciende el **Hotspot (Zona Wi-Fi)** en tu teléfono y conecta a tus amigos a esa red privada.
2. En el teléfono anfitrión (usando **Termux**: `pkg install nodejs`) o en una PC conectada al mismo Hotspot, descarga el repo y ejecuta:
   ```bash
   node hotspot-server.mjs
   ```
   *(Opcional: `npm run lan`)*
3. Al iniciar, imprimirá en pantalla las direcciones IP locales listas para usar (por ejemplo `http://192.168.43.1:3000`).
4. Abre **Sector Cero** en los teléfonos:
   - En el teléfono anfitrión toca **Multijugador → Configurar IP / Red → Este Teléfono (Termux)**.
   - En los teléfonos de tus amigos toca **Multijugador → Buscar en Hotspot (Sin Red)** (o selecciona `Hotspot Android` / `192.168.43.1:3000`).

## Servidor Multijugador Online desde GitHub

GitHub aloja el código y genera el APK mediante Actions, pero no ejecuta servidores WebSocket 24/7 directamente. Para tener tu servidor multijugador (`server.ts`, HTTP + WebSocket `/ws`) encendido en línea desde tu repositorio de GitHub:

### Opción A: Render (desde GitHub con `render.yaml`)
1. Sube este proyecto a tu repositorio en GitHub.
2. En [Render](https://render.com) elige **New → Blueprint** (o **Web Service**) y conecta tu repo de GitHub.
3. Render detectará `render.yaml` automáticamente (compila con `npm run build` e inicia `server.ts` en producción con `/api/health`).
4. Copia la URL pública que te dé Render (ejemplo: `https://tu-servidor.onrender.com`) y pégala en el juego dentro de **Multijugador / Sala Online → Configurar IP / Red** si quieres usar tu servidor propio.

### Opción B: Railway / Fly.io / Cloud Run (con `Dockerfile`)
- Conecta tu repositorio de GitHub en Railway, Koyeb o Fly.io; el archivo `Dockerfile` (Node 22) compila el cliente y levanta Express + WebSockets en el puerto `3000` (`PORT`).

## Generar el APK desde GitHub

1. Crea un repositorio nuevo en GitHub.
2. Sube el contenido de esta carpeta a la rama `main` (no subas `node_modules` ni archivos `.env`).
3. Abre la pestaña **Actions** del repositorio.
4. Selecciona **Compilar APK Android - Sector Cero**.
5. Pulsa **Run workflow**. También se ejecuta al hacer push a `main` o `master`.
6. Cuando termine correctamente, abre la ejecución y descarga el artefacto **Sector-Cero-APK**.
7. Descomprime el artefacto y encontrarás `app-release.apk`.

El APK queda firmado automáticamente con una clave de lanzamiento generada en el flujo de trabajo para instalación directa. Para publicar en Google Play, protege tu propia clave privada y nunca la subas al repositorio.

## Compilación local

Requiere Node.js 22, Java 21 y Android SDK:

```bash
npm install --legacy-peer-deps
npm run build
npx cap sync android
cd android
./gradlew assembleRelease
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
