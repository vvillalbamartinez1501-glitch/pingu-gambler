# 🐧 Pingu-Gambler — Iceberg Lounge 3D Casino

**Pingu-Gambler** es un casino web **3D navegable** desarrollado con **Three.js**, **TypeScript** y **Vite**, ambientado en el **Iceberg Lounge**: un exclusivo club polar donde encarnas a un pingüino VIP, paseas libremente por el salón glacial y juegas a **3 juegos 3D completos** con saldo compartido: **Texas Hold'em Poker**, **Glacial Slots** y **Blackjack 3D**.

🔗 **Jugar ahora (GitHub Pages):** [https://vvillalbamartinez1501-glitch.github.io/pingu-gambler/](https://vvillalbamartinez1501-glitch.github.io/pingu-gambler/)

---

## 🧊 Juegos y Zonas del Club 3D

### 1. Salón Navegable ("Iceberg Lounge")
- Salón octogonal en **Three.js** con suelos de mármol/hielo reflectante, columnas talladas en escarcha, niebla atmosférica (`FogExp2`), sombras suaves (`PCFSoftShadowMap`), barra de bar ártica con pingüino bartender animado, sofás *lounge* y ventanales panorámicos con **auroras boreales y nieve**.
- Avatar de pingüino en tercera persona con animación procedural (*waddle*), cámara orbital suave y colisiones.

### 2. Mesa VIP de Póker 3D — Centro (Primera Persona)
- Transición suave hasta los ojos de tu pingüino sentado con **parallax de ratón**.
- **4 pingüinos rivales 3D únicos** (**Sir Reginald**, **Lady Frost**, **Chill Bill** y **Capitán Krill**) con gestos en tiempo real (*thinking*, *check*, *bet*, *fold*, celebración y derrota).
- Cartas 3D con texturas `<canvas>` animadas en arco, pilas de fichas 3D físicas, botón `D` deslizante y motor completo de **Texas Hold'em** (ciegas rotativas, *side pots*, *split pots*, evaluador exacto de 7 cartas).

### 3. Máquinas Tragaperras 3D ("Glacial Slots") — Zona Este
- Enfoque de cámara a pantalla completa al pulsar `E`.
- Chasis retro-ártico con marquesina iluminada, luces LED reactivas, **3 rodillos 3D físicos** con frenado escalonado, **palanca física 3D interactiva** (clic o arrastre mediante *raycasting*) y bandeja metálica con **monedas 3D rebotando** al ganar.

| Símbolo | Nombre | 3 Iguales | 2 Iguales |
| :--- | :--- | :---: | :---: |
| 🐧👑 | **Pingüino Rey (JACKPOT)** | **×50** | ×4 |
| 💎 | **Diamante de Hielo (JACKPOT)** | **×25** | ×3 |
| 7️⃣ | **7 Glacial** | **×15** | ×2 |
| 👑 | **Corona Polar** | **×10** | ×2 |
| 🔔 | **Campana Ártica** | **×8** | ×1.5 |
| 🐟 | **Pez Dorado** | **×5** | ×1 |
| ❄ | **Copo de Nieve** | **×3** | ×1 |

### 4. Mesa VIP de Blackjack 3D — Zona Suroeste (Primera Persona)
- Mesa semicircular con tapete ártico marcado (*Blackjack Pays 3 to 2*, *Dealer Stands on All 17*), **crupier pingüino animado** y 2 pingüinos acompañantes reutilizando la infraestructura 3D del póker (`CardMesh`, `ChipStack3D`, `PenguinModel`).
- **Zapato de 6 barajas** con barajado automático, **Blackjack natural 3:2**, acciones **Pedir (Hit)**, **Plantarse (Stand)** y **Doblar (Double Down)**, volteo animado de la carta oculta del crupier y pago físico de fichas 3D hacia tu pila.

---

## 🎮 Controles

### Exploración 3D
- `W` `A` `S` `D` o `Flechas` — Caminar por el casino
- `Arrastrar ratón` o `Q` / `E` — Rotar cámara
- `E` (o clic en el aviso flotante) — Interactuar con **Póker** (Centro), **Glacial Slots** (Este) o **Blackjack** (Suroeste)
- **Móvil / Táctil:** Joystick virtual minimalista automático

### Mesa de Póker 3D
- `F` Retirarse · `C` Pasar/Igualar · `R` Subir · `Enter` Siguiente mano · `Esc` Levantarse

### Glacial Slots 3D
- `Espacio` o **clic / arrastre en la palanca 3D** — Tirar de los rodillos
- `+` / `-` — Ajustar apuesta (`10` – `250`) · `Esc` Salir

### Blackjack 3D
- `Espacio` / `Enter` — Repartir / Nueva mano · `+` / `-` — Ajustar apuesta (`10` – `250`)
- `H` Pedir (*Hit*) · `S` Plantarse (*Stand*) · `D` Doblar (*Double Down*) · `Esc` Levantarse

---

## 📁 Arquitectura Modular

```text
src/
├── world3d/           # Escena Three.js, Iceberg Lounge, PokerTable3D, SlotMachine3D, BlackjackTable3D, PenguinModel, CardMesh, ChipStack3D
├── poker/             # Motor de Texas Hold'em, evaluador de manos, side pots, IA de bots y tests
├── slots/             # Motor desacoplado de Glacial Slots y tests unitarios
├── blackjack/         # Motor desacoplado de Blackjack (zapato de 6 barajas) y tests unitarios
├── audio/             # Sintetizador Web Audio API (lounge jazz, brisa polar, pasos, póker, slots y blackjack)
└── ui/                # HUDs minimalistas flotantes (PokerHud, SlotsHud y BlackjackHud)
```

---

## 🛠️ Desarrollo Local

```bash
npm install
npm run dev      # Servidor de desarrollo
npm test         # Tests unitarios (Texas Hold'em + Glacial Slots + Blackjack)
npm run build    # Compilación para producción (base: '/pingu-gambler/')
```
