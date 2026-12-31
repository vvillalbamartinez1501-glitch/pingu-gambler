# 🐧 Pingu-Gambler — Iceberg Lounge 3D Casino

**Pingu-Gambler** es un casino web **3D navegable** desarrollado con **Three.js**, **TypeScript** y **Vite**, ambientado en el **Iceberg Lounge**: un exclusivo club polar donde encarnas a un pingüino VIP, paseas libremente por el salón glacial y juegas tanto a **Texas Hold'em Poker en primera persona 3D** como a las máquinas tragaperras **Glacial Slots 3D** con saldo compartido.

🔗 **Jugar ahora (GitHub Pages):** [https://vvillalbamartinez1501-glitch.github.io/pingu-gambler/](https://vvillalbamartinez1501-glitch.github.io/pingu-gambler/)

---

## 🧊 Juegos y Zonas del Club 3D

### 1. Salón Navegable ("Iceberg Lounge")
- Salón octogonal en **Three.js** con suelos de mármol/hielo reflectante, columnas talladas en escarcha, niebla atmosférica (`FogExp2`), sombras suaves (`PCFSoftShadowMap`), barra de bar ártica con pingüino bartender animado, sofás *lounge* y ventanales panorámicos con **auroras boreales y nieve**.
- Avatar de pingüino en tercera persona con animación procedural (*waddle*), cámara orbital suave y colisiones.

### 2. Mesa VIP de Póker 3D (Primera Persona)
- Transición suave hasta los ojos de tu pingüino sentado en la mesa con **parallax de ratón**.
- **4 pingüinos rivales 3D únicos** (**Sir Reginald**, **Lady Frost**, **Chill Bill** y **Capitán Krill**) con gestos en tiempo real (*thinking*, *check*, *bet*, *fold*, celebración y derrota).
- Cartas 3D con texturas `<canvas>` animadas en arco, pilas de fichas 3D físicas, botón `D` deslizante y carteles diegéticos flotantes.
- Motor completo de **Texas Hold'em** (ciegas rotativas, *side pots*, *split pots*, evaluador exacto de 7 cartas).

### 3. Máquinas Tragaperras 3D ("Glacial Slots")
- Ubicadas en la **zona Este** del salón con enfoque de cámara a pantalla completa al pulsar `E`.
- **Chasis retro-ártico** con marquesina iluminada, luces LED reactivas, **3 rodillos 3D físicos** con frenado escalonado (y suspense extra cuando los dos primeros coinciden), **palanca física 3D interactiva** (clic o arrastre con ratón mediante *raycasting*) y bandeja metálica con **monedas/fichas 3D rebotando** al ganar.
- **Saldo compartido** de peces dorados con el póker y persistencia automática en `localStorage`.

#### 🎰 Tabla de Premios — Glacial Slots
| Símbolo | Nombre | 3 Iguales | 2 Iguales |
| :--- | :--- | :---: | :---: |
| 🐧👑 | **Pingüino Rey (JACKPOT)** | **×50** | ×4 |
| 💎 | **Diamante de Hielo (JACKPOT)** | **×25** | ×3 |
| 7️⃣ | **7 Glacial** | **×15** | ×2 |
| 👑 | **Corona Polar** | **×10** | ×2 |
| 🔔 | **Campana Ártica** | **×8** | ×1.5 |
| 🐟 | **Pez Dorado** | **×5** | ×1 |
| ❄ | **Copo de Nieve** | **×3** | ×1 |

---

## 🎮 Controles

### Exploración 3D
- `W` `A` `S` `D` o `Flechas` — Caminar por el casino
- `Arrastrar ratón` o `Q` / `E` — Rotar cámara
- `E` (o clic en el aviso flotante) — Sentarse en la **Mesa de Póker** o jugar a **Glacial Slots**
- **Móvil / Táctil:** Joystick virtual minimalista automático

### Mesa de Póker 3D
- `F` — Retirarse (*Fold*) · `C` — Pasar/Igualar · `R` — Subir · `Enter` — Siguiente mano
- `Esc` (o `← Levantarse`) — Volver a caminar por el casino

### Glacial Slots 3D
- `Espacio` o **clic / arrastre en la palanca 3D** — Tirar de los rodillos
- `+` / `-` (o botones `−` / `+`) — Ajustar apuesta (`10`, `20`, `50`, `100`, `250`)
- `Esc` (o `← Salir`) — Volver al salón 3D

---

## 📁 Arquitectura Modular

```text
src/
├── world3d/           # Escena Three.js, Iceberg Lounge, PokerTable3D, SlotMachine3D, PenguinModel, CardMesh, ChipStack3D
├── poker/             # Motor de Texas Hold'em, evaluador de manos, side pots, IA de bots y tests
├── slots/             # Motor desacoplado de Glacial Slots, tabla de premios y tests unitarios
├── audio/             # Sintetizador Web Audio API (lounge jazz, brisa polar, pasos, póker y slots)
└── ui/                # HUDs minimalistas flotantes (PokerHud y SlotsHud)
```

---

## 🛠️ Desarrollo Local

```bash
npm install
npm run dev      # Servidor de desarrollo
npm test         # Tests unitarios (Texas Hold'em + Glacial Slots)
npm run build    # Compilación para producción (base: '/pingu-gambler/')
```
