# Workspaces Lite Fast (Firefox)

Workspaces de pestañas para Firefox. Solo eso: cambiar entre sets de pestañas al instante.

Las pestañas de los otros workspaces se **ocultan, nunca se cierran**, así que cambiar es instantáneo y no recarga nada.

## Uso

| | |
|---|---|
| **Alt+W** | Abre la lista de workspaces |
| **1–9** / **↑↓ + Enter** | Cambiar de workspace |
| Escribir + **Enter** | Crear un workspace nuevo |
| **F2** o doble clic | Renombrar |
| **Supr** | Borrar (pide confirmación: cierra sus pestañas) |
| **Alt+↑↓** | Reordenar |
| Clic en el punto | Cambiar color |
| **Alt+PageDown / Alt+PageUp** | Siguiente / anterior sin abrir la lista |

- Clic derecho en una pestaña → **Mover a workspace**.
- Las pestañas fijadas se ven en todos los workspaces.
- Cada ventana puede estar en un workspace distinto.
- Sobrevive a reinicios de Firefox (usa la sesión de Firefox, no hay servidores ni datos afuera).
- Los atajos se cambian en `about:addons` → ⚙ → Administrar atajos de extensiones.

La primera vez que oculta pestañas, Firefox pregunta qué hacer: elegí **Mantener pestañas ocultas**.

## Instalar

Bajá el `.xpi` de [Releases](../../releases) y arrastralo a Firefox (requiere Firefox 142+).

Para probar una versión sin firmar: `about:debugging` → Este Firefox → Cargar complemento temporal… (se borra al cerrar Firefox).

## Desarrollo

```
extension/   código de la extensión (Manifest V3)
test/        prueba de la lógica con la API de Firefox simulada
```

```
node test/sim.test.js
npx web-ext lint -s extension
npx web-ext run -s extension      # abre Firefox con la extensión cargada
```

Cada push a `main` corre tests + lint y arma el `.xpi`. Si la versión de `extension/manifest.json` no tiene release todavía y el repo tiene los secrets `AMO_JWT_ISSUER` y `AMO_JWT_SECRET` (API keys de addons.mozilla.org), GitHub Actions lo firma con Mozilla (canal unlisted, no aparece en la tienda) y publica la release.
