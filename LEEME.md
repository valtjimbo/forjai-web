# ForjAI Web (iPhone + Android)

Versión web instalable (PWA) de ForjAI. Funciona en iPhone y Android, sin App Store y gratis, alojada en GitHub Pages.
Los datos se guardan **solo en el móvil** (IndexedDB). La IA usa tu propia API Key de Google Gemini.

## Publicarla (una sola vez)
1. En GitHub: **New repository** → nombre `forjai-web` → **Public** → Create.
2. **Add file → Upload files** → arrastra **todo el contenido** de esta carpeta (index.html, styles.css, sw.js, manifest.webmanifest, .nojekyll, y las carpetas `js` e `icons`) → Commit.
3. **Settings → Pages** → Source: *Deploy from a branch* → Branch: `main` / `(root)` → Save.
4. En 1-2 minutos estará en `https://TU-USUARIO.github.io/forjai-web/`

## Instalar en iPhone
Safari → abre la dirección → botón **Compartir** → **Añadir a pantalla de inicio**. Ábrela siempre desde ese icono.

## Actualizar
Sube los archivos cambiados al repositorio (sustituyendo). La app se actualiza sola al abrirla con conexión.

## Pasar datos desde Android
App Android → Ajustes → Exportar Todo (JSON) → en ForjAI Web: Ajustes → Importar Todo.
