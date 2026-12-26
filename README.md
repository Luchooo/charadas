# 🎭 Charadas

Juego de charadas para jugar en familia desde el navegador del celular. Te pones el celular en la frente, los demás te dan pistas y tú adivinas: **bajas** el celular si acertaste, lo **subes** para pasar.

Sin instalar nada, sin cuentas y sin servidor. Funciona en Safari (iPhone) y Chrome (Android).

## Qué tiene

- **Se juega inclinando el celular**, con los sensores de movimiento. También hay modo con botones.
- **13 categorías** con más de 100 palabras cada una: animales, profesiones, palabras colombianas, instrumentos, cantantes, Navidad, deportes, comida, películas y más.
- **Mezcla de categorías**: elige una o varias para toda la partida, o «Sorpresa».
- **Categorías propias**: con ícono, título y palabras, una por una o en lista separada por comas. Las originales también se pueden editar.
- **Palabras que no se repiten**: cada una descansa varios turnos antes de volver a salir, aunque cambien de partida.
- **Video del turno** con la cámara frontal, para ver las caras de quienes dan las pistas. Se guarda solo si quieres.
- **Corrección al final del turno**, por si alguien movió el celular al revés.
- **Podio e historial** con ganadores, categorías y palabras adivinadas.
- **Pausa automática** si el celular queda vertical, y la partida continúa donde iba si se cierra la página.
- **Ajustes**: tiempo por turno, cuenta regresiva, rondas, sensibilidad, sonido y video.
- **Funciona sin internet** después de la primera visita.

## Cómo se juega

1. Agrega a los jugadores y elige las categorías.
2. Toca **Comenzar** y pon el celular horizontal en la frente, con la pantalla hacia los demás.
3. Baja el celular si adivinaste o súbelo para pasar. Vuelve al centro para ver la siguiente palabra.
4. Al terminar el tiempo, revisa las palabras y pásale el celular a la siguiente persona.

## Probarlo en el computador

Es un sitio estático, así que basta con cualquier servidor local:

```bash
python -m http.server 8770
```

Abre `http://localhost:8770`. Durante el turno, la flecha abajo marca correcta, la flecha arriba pasa y `Esc` pausa.

Para cambiar estilos o generar la versión para publicar necesitas Node.js:

```bash
npm install
npm run css:watch   # recompila los estilos mientras editas
npm run build       # deja en publicar/ solo lo necesario para el hosting
```

## Publicarlo

Los celulares solo entregan los datos de movimiento y la cámara en páginas con **https**.

- **GitHub Pages**: en *Settings → Pages*, elige *Deploy from a branch*, la rama `main` y la carpeta `/ (root)`. No hace falta compilar nada.
- **Otro hosting estático**: ejecuta `npm run build` y sube la carpeta `publicar/`.

## Compatibilidad

| | iPhone (iOS 16.4 o superior) | Android (Chrome actualizado) |
|---|---|---|
| Inclinación | Sí, pide permiso | Sí |
| Pantalla completa | Agregando el juego a la pantalla de inicio | Automática al ponerlo horizontal |
| Vibración | No, Safari no la permite | Sí |
| Video del turno | Sí, pide permiso | Sí, pide permiso |

## Privacidad

Los nombres, puntajes y categorías se guardan solo en el navegador de cada celular (`localStorage`). El video queda en memoria y se borra al pasar de turno si no lo guardas. Nada se envía a ningún servidor.

Safari puede borrar los datos de una página que no se visita en 7 días; agregar el juego a la pantalla de inicio lo evita.

## Estructura

| Archivo | Qué hace |
|---|---|
| `js/app.js` | Menús, turnos, resultados e historial |
| `js/stage.js` | Pantalla de juego: orientación, cuenta regresiva, palabras y tiempo |
| `js/motion.js` | Lectura de la inclinación y grados necesarios |
| `js/device.js` | Pantalla completa, sonido y vibración |
| `js/store.js` | Datos guardados y sorteo de palabras |
| `js/words.js` | Categorías y palabras originales |
| `js/categories.js` | Categorías propias y cambios de palabras |
| `js/video.js`, `js/mp4.js` | Grabar, enderezar y guardar el video |
| `js/viewer.js` | Pantalla para ver el video |
| `src/input.css` | Estilos con Tailwind; se compilan a `css/styles.css` |
| `sw.js` | Copia para jugar sin internet |

Hecho con HTML, JavaScript sin frameworks y [Tailwind CSS](https://tailwindcss.com). Tipografía [Bricolage Grotesque](https://github.com/ateliertriay/bricolage), con licencia SIL Open Font License.

## Ideas para después

- [ ] Jugar por equipos
- [ ] Compartir el podio como imagen
