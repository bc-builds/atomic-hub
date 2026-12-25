<img src="ui/logo.svg" width="120" alt="Logo de Atomic Hub">

# Atomic Hub

Todas las apps Atomic en un solo sitio: instalas las que quieras, cada una por separado, y las tienes al día. Para Windows y Android, con la misma interfaz.

- **La lista se hace sola.** Mira en GitHub al abrirse, cada media hora y al volver a la ventana. Si sale una versión o una app nueva, aparece y te avisa.
- **Buscar actualización** mira en ese momento.
- **Instalar, Actualizar y Abrir** en cada app. Varias a la vez van en cola.
- **Comprueba lo que baja:** si no es byte a byte lo publicado (SHA-256), no lo instala.
- **El propio Hub también se actualiza:** en Windows, al cerrarlo; en Android te avisa y tocas el botón.

## Usarlo

**Windows:** baja `Atomic-Hub-Instalador-….exe` de [Releases](https://github.com/bc-builds/atomic-hub/releases/latest) y ábrelo. **Android** (10 o más nuevo): el `.apk` de la misma página.

## Para que una app salga en el Hub

No hay que tocar nada aquí. Basta con que su repositorio:

1. sea de `bc-builds`, **público**, y su nombre empiece por `atomic-`;
2. publique en Releases archivos llamados `Atomic-Nombre-Instalador-1.2.3.exe` (o `Atomic-Nombre-1.2.3.exe` si no se instala) y `Atomic-Nombre-1.2.3.apk` (con `-arm64-v8a` y demás al final si va uno por procesador).

El texto y el logo salen de su README. Para escribirlos a mano: `logica/conocidas.ts` y `ui/logos/`. En Android el paquete debería ser `app.atomic` + nombre; si no, el Hub lo apunta al instalarla.

## Límites

- Los repositorios privados no se ven: GitHub no lo deja sin contraseña.
- Si la app está abierta no se actualiza desde el Hub: el instalador la cerraría a medias. Hay que cerrarla antes.
- GitHub deja 60 preguntas por hora. Si nada ha cambiado, mirar gasta una.
- Android pregunta antes de instalar cada app; eso no se puede quitar.

## Desde el código

    npm install
    npm start        la app de escritorio
    npm run demo     con apps inventadas, sin instalar nada
    npm test         pruebas
    npm run build && cd android && ./gradlew assembleRelease

Con cada cambio en `main`, GitHub lo compila, lo prueba en un Windows de verdad (`windows/probar.ps1`: instala apps reales, las actualiza y se actualiza a sí mismo) y publica la versión.
Para publicar el APK hace falta el secreto `FIRMA`: el zip con `firma.properties` y el `.jks`, en base64, igual que en las demás.

Qué hay y qué versión toca se decide en `logica/`; la pantalla está en `ui/`, lo de Windows en `src/` y lo de Android en `android/`.

Fuente JetBrains Mono (OFL).
