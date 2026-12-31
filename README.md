# 🐧 Pingu-Gambler — Iceberg Lounge 3D Casino & Poker

**Pingu-Gambler** es un casino web **3D navegable** desarrollado con **Three.js**, **TypeScript** y **Vite**, ambientado en el **Iceberg Lounge**: un exclusivo club polar donde encarnas a un pingüino VIP, paseas libremente por el salón glacial y te sientas en la mesa central para jugar **Texas Hold'em Poker** contra 4 pingüinos con IA.

🔗 **Jugar ahora (GitHub Pages):** [https://vvillalbamartinez1501-glitch.github.io/pingu-gambler/](https://vvillalbamartinez1501-glitch.github.io/pingu-gambler/)

---

## 🧊 Experiencia 3D Navegable (Fase 2)

- **Salón octogonal en Three.js:** Suelos de mármol/hielo reflectante, columnas talladas en escarcha, niebla atmosférica (`FogExp2`), sombras suaves (`PCFSoftShadowMap`), lámpara de araña cálida sobre la mesa VIP y ventanales panorámicos con **auroras boreales y partículas de nieve** en la noche polar.
- **Zonas del club:**
  - **Mesa VIP de Texas Hold'em** en el centro con tapete verde glacial, pilas de fichas y 4 pingüinos rivales sentados.
  - **Barra de bar ártica** con un pingüino bartender agitando cócteles y botellas iluminadas.
  - **Máquinas tragaperras decorativas** en modo de espera, sofás *lounge* y huéspedes pingüino paseando por el club.
- **Movimiento y colisiones:** Avatar de pingüino con animación procedural de caminar (*waddle*), cámara en tercera persona con seguimiento suave y colisiones contra paredes, columnas, barra, sofás y mesas.
- **Transición fluida al Póker:** Al acercarte a la mesa central aparece el aviso diegético `[E] Sentarse a jugar al Póker`. Al interactuar, la cámara realiza un *lerp* suave hasta la silla VIP y superpone la interfaz de póker sobre la escena 3D viva. En cualquier momento puedes pulsar **Levantarse (`Esc`)** para volver a explorar el casino.
- **Audio procedural (Web Audio API):** Música *lounge jazz* ártica sutil, brisa polar, pasos suaves sobre el suelo de hielo y efectos completos de cartas, fichas, *check*, *fold* y victoria (sin archivos externos).

---

## 🎮 Controles

### Exploración 3D
- `W` `A` `S` `D` o `Flechas` — Caminar por el casino (con *waddle* de pingüino)
- `Arrastrar ratón` o `Q` / `E` — Rotar la cámara alrededor del pingüino
- `E` (o clic en el aviso flotante) — Sentarse en la mesa de Póker al acercarse
- **Móvil / Táctil:** Joystick virtual minimalista automático en pantallas táctiles

### En la Mesa de Póker
- `F` — Retirarse (*Fold*)
- `C` — Pasar (*Check*) o Igualar (*Call*)
- `R` — Subir (*Raise*)
- `Enter` o `Espacio` — Siguiente mano en el *Showdown*
- `Esc` (o botón `← Levantarse`) — Levantarse de la mesa y volver a caminar por el casino

---

## 🃏 Reglas de Texas Hold'em Implementadas

- **Mesa de 5 jugadores:** Tú frente a 4 bots con personalidad propia (**Sir Reginald**, **Lady Frost**, **Chill Bill** y **Capitán Krill**).
- **Mecánica oficial:** Ciegas rotativas (`10/20`) con regla *heads-up*, reparto de 2 cartas privadas y 5 comunitarias (*Flop*, *Turn*, *River*).
- **Motor sólido y testeado:** Evaluador exacto de 7 cartas (Carta Alta hasta Escalera Real), cálculo de **botes principales y secundarios (side pots)**, **empates (split pot)**, recarga temática de **Peces Dorados (+1.000 fichas)** y persistencia en `localStorage`.

---

## 📁 Arquitectura Modular

```text
src/
├── world3d/           # Escena Three.js, entorno Iceberg Lounge, pingüinos 3D, colisiones y cámara
├── poker/             # Motor de Texas Hold'em, evaluador de manos, side pots, IA de bots y tests
├── audio/             # Sintetizador Web Audio API (lounge jazz, brisa polar, pasos y SFX de póker)
└── ui/                # Cartas, avatares y HUD transparente sobre la mesa 3D
```

---

## 🛠️ Desarrollo Local

```bash
# Clonar el repositorio
git clone https://github.com/vvillalbamartinez1501-glitch/pingu-gambler.git
cd pingu-gambler

# Instalar dependencias
npm install

# Servidor de desarrollo
npm run dev

# Ejecutar tests unitarios del motor de póker
npm test

# Compilar para producción
npm run build
```

---

## 🚀 Despliegue Automático

Cada push a `main` dispara el flujo [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), que ejecuta los tests, compila con Vite (`base: '/pingu-gambler/'`) y despliega automáticamente en **GitHub Pages**.
