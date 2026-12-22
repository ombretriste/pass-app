# PassCTRL

Versión 0.5.0 · by OmT Finance

App web (PWA) con las claves de las aplicaciones del trabajo. Lee el mismo Excel cada vez que se vuelve a cargar y actualiza las claves. Mismo estilo que las demás apps de OmT Finance (Apple, claro/oscuro), en gris acero.

## Funciones

- Lista con buscador: copiar usuario, copiar contraseña, abrir enlace; al tocar una aplicación se ve el detalle, con la contraseña a la vista.
- Perfiles (Trabajo, Personal…) con la misma clave maestra: cada uno con sus claves y su archivo.
- Se abre sola con Face ID / Touch ID, y también en cuanto el llavero rellena la clave maestra.
- Al editar, el grupo se elige de los ya creados o se crea uno nuevo.
- Alta, edición y borrado a mano (con confirmación).
- Importar un Excel, un CSV o un texto cuantas veces se quiera, con un resumen previo que nunca enseña contraseñas.
- Cifrado en el dispositivo y sincronización entre dispositivos. Bloqueo a los 5 minutos sin uso y al cerrar.

## Otros archivos

`Importer.fromSheet` y `Importer.fromText` pasan cualquier formato a las columnas del Excel del trabajo (y G = grupo):

- **Con títulos de columna** (Excel, CSV con `,` `;` `|` o tabulador): se reconocen en español e inglés; valen las exportaciones de Contraseñas de Apple, Chrome, Firefox, Bitwarden…
- **Texto con etiquetas**: nombre en una línea y debajo `Usuario: …`, `Contraseña: …`, `Web: …`, `Grupo: …`.
- **Tabla sin títulos**: si no se puede saber si va antes el usuario o la contraseña, la app lo pregunta. Una fila con columnas de más (el separador dentro de una clave) no se importa y se avisa.

## Excel del trabajo

Se lee en el dispositivo (`xlsx.js`), la primera hoja visible, sin cabecera:

| Columna | Contenido |
| --- | --- |
| B | Aplicación |
| C | Contraseña |
| D | `Usuario: xxxx` (se quita la etiqueta) |
| F | Enlace |

- **Grupos**: una fila que solo tiene B y acaba en `:` es un título. Si lo primero que le sigue es un código corto (mayúsculas con alguna cifra, hasta 16 caracteres), el grupo acaba en el primer nombre que no lo sea; si no, llega hasta el siguiente título. Si se corrige el grupo a mano, el Excel ya no lo cambia (`gx`).
- **Emparejado al reimportar**: por nombre (sin mayúsculas ni espacios de más), aunque se haya renombrado en la app. Con nombres repetidos: primero las idénticas, luego por usuario, por contraseña y, si quedan las mismas a cada lado, por orden. Si no cuadran no se adivina: entra como nueva y la otra sale como ausente.
- **Resumen**: nuevas; cambiadas en el Excel (marcadas); cambiadas a mano en la app (sin marcar: se queda lo de la app); y ausentes (se conservan salvo que se marquen para borrar). Una celda vacía nunca borra lo que hay. Las creadas a mano no cuentan como ausentes.

## Perfiles

Son entradas `{ id, pf: 1, n }` dentro del bloque cifrado; cada clave lleva su perfil en `w`. El principal (`main`, «Trabajo» de serie) existe siempre: se renombra pero no se borra, y recoge las claves sin perfil o de uno que ya no existe. La importación solo se compara con el perfil a la vista; una clave importada que se mueve a otro perfil sigue ligada a su Excel (`xw`).

## Seguridad

- Usuario + clave maestra → PBKDF2-SHA-256 (600.000 vueltas, sal = usuario) → HKDF → dos claves independientes: `auth`, para identificarse, y la de AES-GCM, no extraíble, que no sale del dispositivo.
- El servidor guarda el SHA-256 del usuario, el SHA-256 de `auth`, un bloque cifrado y su número de revisión. En `localStorage` hay el mismo bloque cifrado y el nombre de usuario. La clave maestra y las claves derivadas solo están en memoria mientras está desbloqueada.
- Sin la clave maestra no hay recuperación: se crea otra cuenta y se vuelve a importar el Excel.
- **Face ID / Touch ID** (por dispositivo, `passctrl:face`): llave de acceso del sistema con la extensión PRF de WebAuthn. El valor que da, solo tras reconocer al dueño, cifra una copia local del secreto derivado; no es un simple bloqueo de pantalla y no llega nada al servidor. Necesita iOS 18 / macOS 15; si no, se entra con la clave maestra.
- **Cambio de clave maestra**: se vuelve a cifrar todo y se sube en el mismo paso que la nueva identificación (`put` con `newAuth`). Los demás dispositivos dejan de sincronizar hasta que se escribe la nueva, sin perder sus cambios pendientes; Face ID se renueva.
- `api/vault.js`: cada operación exige `auth`; escritura atómica condicionada a la revisión; sin CORS; 20 accesos fallidos por IP cada 15 minutos; 5 cuentas nuevas por IP al día.
- CSP estricta en `vercel.json` (ni código ni estilos en línea, solo se conecta a su servidor). Sin analítica, a diferencia de las demás apps.
- Los enlaces solo se abren si son `http(s)`.

## Sincronización

Cada entrada lleva su hora de cambio; al mezclar dos copias queda la versión más reciente de cada una y los borrados se recuerdan un año. Sin conexión se puede ver y editar: los cambios suben al volver.

## Puesta en marcha

1. Proyecto en Vercel conectado a este repositorio (sin build).
2. Storage → Upstash Redis conectado al proyecto. Claves con el prefijo `pss:`.
3. `/api/vault` responde `configured: true`.

## Pruebas

- `node dev/test.js`: lector, reimportación, cifrado, dos dispositivos, conflictos y accesos de terceros. Solo con datos inventados (`dev/excel.js`).
- `node dev/build-preview.js [carpeta]`: crea `dev-preview.html` (la app con la API simulada; `?d=mac` y `?d=iphone` son dos dispositivos) y, si se indica carpeta, los Excel inventados.
- **Nunca** guardar aquí un Excel real: `.gitignore` excluye `*.xlsx`.

Al cambiar la app: `APP_VERSION` en `app.js`, la versión de arriba y `CACHE` en `sw.js`.
