# Charts Null

Charts musicales de la banda, editados entre todos desde el celular. Cada canción tiene un chart general estilo Berklee (secciones, compases y acordes) que los integrantes editan en vivo.

**Etapa 1 (esta versión):** login con Google, banda con invitaciones por link, chart general compartido en tiempo real, ayuda de armonía (acordes del tono, grados, progresiones, transponer, vista de números), revisión de tiempos, PDF y copiar como texto, importar charts de Charts de la banda, y funciona sin señal.

**Etapa 2:** partes por instrumento. Cada canción tiene una pestaña por instrumento de la banda (General, Batería, Guitarra, Bajo, Voz, Teclados y los que agreguen). En cada parte se escribe lo de ese instrumento en cada compás (fill, hits, riff, voicing), notas por sección y una tablatura opcional. Las notas van ligadas al compás del General: si se mueve, se mueven con él; si un acorde cambia, el compás se marca para revisar; si se borra, la nota pasa a "Sin compás". El PDF y el texto salen por parte.

**Ayuda visual para componer:** en las partes de guitarra, bajo y teclados aparece un diapasón (con afinaciones como Drop D, medio tono abajo, 7 cuerdas, bajo de 4, 5 y 6 cuerdas) o un teclado de dos octavas. Muestra las notas del acorde del compás activo, con su raíz e intervalos, y la escala del tono. Tocando trastes o teclas armas un acorde y lo anotas en el compás, por ejemplo `Cmaj7 (x32000)`.

**Ayuda auditiva:** con la casilla Sonido activa, cada traste o tecla que tocas suena, al elegir un acorde de la lista se oye (rasgueado en guitarra, arpegiado en bajo, junto en piano) y el botón ▶ Oír repite el acorde o tu selección. El sonido se genera en el navegador, sin archivos de audio.

**Siguientes etapas:** modo escenario y setlists, historial de versiones.

## Cómo se escribe un compás

Cada casilla es un compás. Acordes separados por espacio.

| Escribe | Significa |
| --- | --- |
| `Em` | Un acorde todo el compás |
| `C D` | Dos acordes, mitad y mitad (en 4/4) |
| `C / / G` | Cada `/` es un tiempo |
| `%` | Repite el compás anterior |
| `N.C.` | Sin acorde |
| `D/F#` | Acorde con el bajo en otra nota |
| `^` | Calderón |
| `[1.` `[2.` | Primer y segundo final |
| `(7/8)` | Cambia el compás desde ahí |

## Poner la app en línea

### 1. GitHub Pages

1. En este repositorio: **Settings → General → Danger Zone → Change visibility → Public**.
2. En **Settings > Pages > Build and deployment** elige Source *GitHub Actions*. Con eso, cada cambio en `main` pasa primero por las pruebas (`.github/workflows/pages.yml`) y solo se publica si pasan.
3. En un par de minutos la app queda en `https://albertogonza98.github.io/charts-null/`.

Sin Firebase la app abre en **modo de prueba**: guarda solo en el navegador de quien la usa. Sirve para probarla, no para compartir.

### 2. Firebase (para compartir con la banda)

1. Entra a [console.firebase.google.com](https://console.firebase.google.com) con tu cuenta de Google y crea un proyecto (por ejemplo `charts-null`). Google Analytics no hace falta.
2. **Authentication → Comenzar → Método de acceso → Google → Habilitar** y guarda.
3. **Authentication → Configuración → Dominios autorizados → Agregar dominio**: `albertogonza98.github.io`.
4. **Firestore Database → Crear base de datos**, en modo de producción, con la ubicación que te sugiera.
5. **Firestore Database → Reglas**: borra lo que haya, pega el contenido de [`firestore.rules`](firestore.rules) y **Publicar**.
6. **Configuración del proyecto (engrane) → Tus apps → Web (`</>`)**: registra la app con el nombre `Charts Null` (sin Hosting) y copia el bloque `firebaseConfig`.
7. Pega esos valores en [`js/firebase-config.js`](js/firebase-config.js), en lugar de `PEGA_AQUI`. Esos datos no son secretos: lo que protege las canciones son las reglas del paso 5.

El plan gratis de Firebase (Spark) alcanza de sobra para una banda.

## Invitar a la banda

Entra a la app, ve a **Banda → Invitar → Crear link** y manda el link. Cada quien entra con su cuenta de Google, elige su instrumento y queda dentro.

## Instalar en el celular

- **iPhone:** abre el link en Safari → Compartir → *Agregar a inicio*.
- **Android:** en Chrome, menú ⋮ → *Instalar app*.

## Archivos

- `index.html`, `css/app.css`: la página.
- `js/app.js`: pantallas y edición.
- `js/store.js`: datos (Firebase o modo de prueba).
- `js/theory.js`: armonía y teoría musical.
- `js/export.js`: texto y PDF.
- `sw.js`, `manifest.webmanifest`, `icons/`: instalación y uso sin señal.
- `firestore.rules`: quién puede leer y escribir.
