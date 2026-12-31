# 🐧 Pingu-Gambler — Iceberg Lounge 3D Casino

**Pingu-Gambler** es un casino web **3D navegable** desarrollado con **Three.js**, **TypeScript** y **Vite**, ambientado en el **Iceberg Lounge**: un exclusivo club polar donde encarnas a un pingüino VIP, paseas libremente por el salón glacial y disfrutas de **5 juegos 3D completos** con saldo compartido (`localStorage`): **Texas Hold'em Poker**, **Glacial Slots**, **Blackjack 3D**, **Glacial Roulette** y **Glacial Plinko**.

🔗 **Jugar ahora (GitHub Pages):** [https://vvillalbamartinez1501-glitch.github.io/pingu-gambler/](https://vvillalbamartinez1501-glitch.github.io/pingu-gambler/)

---

## 🧊 Juegos y Zonas del Club 3D

### 1. Salón Navegable ("Iceberg Lounge") & Pingüinos Chibi Vinyl 3D
- Salón octogonal en **Three.js** con suelos de mármol/hielo reflectante, columnas talladas en escarcha, niebla atmosférica (`FogExp2`), sombras suaves (`PCFSoftShadowMap`), barra de bar ártica con pingüino bartender animado y ventanales panorámicos con **auroras boreales y nieve**.
- **Estética Chibi Vinyl / Juguete Ártico (`PenguinChibiBuilder`):** Todos los pingüinos (jugador VIP, rivales, crupieres y NPCs del salón) usan cuerpos redondeados de vinilo mate/satinado (~1,000–1,800 triángulos con geometrías y materiales compartidos), vientre crema, aletas y patitas cortas ámbar, ojos brillantes tipo botón con micro-parpadeo, rubor sutil, pico articulado y accesorios modulares (visera verde translúcida y chaleco de crupier, sombrero de copa con cinta dorada, monóculo, gafas redondas, chalecos de tweed, bufandas y gorros de club).
- Avatar de pingüino VIP en tercera persona con animación procedural (*waddle* y respiración en reposo), cámara orbital suave y colisiones.

### 2. Mesa VIP de Póker 3D — Centro (Primera Persona)
- Vista en primera persona con **parallax de ratón**, **4 pingüinos rivales 3D únicos** con gestos en tiempo real, cartas 3D animadas en arco, pilas de fichas físicas y motor completo de **Texas Hold'em** (ciegas rotativas, *side pots*, *split pots*, evaluador exacto de 7 cartas).

### 3. Máquinas Tragaperras 3D ("Glacial Slots") — Zona Este
- Enfoque de cámara a pantalla completa con **3 rodillos 3D físicos** (frenado escalonado), **palanca lateral 3D interactiva** (*raycasting*), monedas 3D rebotando en la bandeja y Jackpot `×50` (**Pingüino Rey**).

### 4. Mesa VIP de Blackjack 3D — Zona Suroeste (Primera Persona)
- Zapato de **6 barajas**, tapete ártico marcado (*Blackjack Pays 3 to 2*, *Dealer Stands on All 17*), **crupier pingüino animado** + 2 pingüinos acompañantes, acciones **Pedir**, **Plantarse** y **Doblar**, y pago físico de fichas 3D.

### 5. Ruleta Europea 3D ("Glacial Roulette") — Zona Sureste
- **Rueda europea (`0–36`)** en 3D con bola física, deflectores, marcador ganador (*dolly*) y **tapete 3D interactivo (*raycasting*)** con apuestas internas (Pleno `35:1`, Caballo `17:1`, Cuadro `8:1`) y externas (`2:1` / `1:1`), apilado físico de fichas 3D, `Deshacer`, `Limpiar`, `Repetir` y `×2`.

### 6. Pared VIP de Plinko 3D ("Glacial Plinko") — Zona Norte
- Tablero piramidal inclinado de cristal esmerilado con marquesina luminosa, **clavijas 3D que destellan al impacto**, **ranuras multiplicadoras 3D con rebote** y pingüinos anfitriones con reacciones.
- Física paso a paso desacoplada sin túneles con soporte para **múltiples bolas simultáneas**, selector de **Riesgo** (`Bajo`, `Medio`, `Alto` con bordes hasta `×60`) y **Filas** (`8`, `12`, `16`), además de clic en la zona superior para elegir el carril de caída.

---

## 🎮 Controles

### Exploración 3D
- `W` `A` `S` `D` o `Flechas` — Caminar · `Ratón` o `Q` / `E` — Rotar cámara
- `E` (o clic en el aviso flotante) — Entrar en **Póker** (Centro), **Slots** (Este), **Blackjack** (Suroeste), **Ruleta** (Sureste) o **Plinko** (Norte)
- **Móvil / Táctil:** Joystick virtual minimalista automático

### Mesa de Póker 3D
- `F` Retirarse · `C` Pasar/Igualar · `R` Subir · `Enter` Siguiente mano · `Esc` Levantarse

### Glacial Slots 3D
- `Espacio` o **clic / arrastre en la palanca 3D** — Tirar · `+` / `-` Apuesta · `Esc` Salir

### Blackjack 3D
- `Espacio` / `Enter` Repartir · `+` / `-` Apuesta · `H` Pedir · `S` Plantarse · `D` Doblar · `Esc` Levantarse

### Glacial Roulette 3D
- **Clic izquierdo** en el tapete 3D poner ficha · **Clic derecho** o `Z` quitar/deshacer · `Limpiar` / `Repetir` / `×2`
- `V` Alternar vista Tapete/Rueda · `Espacio` Girar · `Esc` Levantarse

### Glacial Plinko 3D
- `Espacio` o **clic en la zona superior del tablero 3D** — Soltar bola (admite ráfagas de varias bolas)
- `+` / `-` — Ajustar apuesta · Botones `Bajo`/`Medio`/`Alto` y `8F`/`12F`/`16F` — Configurar riesgo y filas · `Esc` — Levantarse

---

## 📁 Arquitectura Modular

```text
src/
├── world3d/           # Three.js: Iceberg Lounge, PokerTable3D, SlotMachine3D, BlackjackTable3D, RouletteTable3D, PlinkoBoard3D, PenguinChibiBuilder, PenguinModel, CardMesh, ChipStack3D
├── poker/             # Motor Texas Hold'em + tests
├── slots/             # Motor Glacial Slots + tests
├── blackjack/         # Motor Blackjack (6 barajas) + tests
├── roulette/          # Motor Ruleta Europea (0-36) + tests
├── plinko/            # Motor físico Plinko + tests
├── audio/             # Sintetizador Web Audio API (lounge jazz, brisa polar, pasos y SFX de los 5 juegos)
└── ui/                # HUDs minimalistas flotantes (PokerHud, SlotsHud, BlackjackHud, RouletteHud, PlinkoHud)
```

---

## 🛠️ Desarrollo Local

```bash
npm install
npm run dev      # Servidor de desarrollo
npm test         # Tests unitarios (Póker + Slots + Blackjack + Ruleta + Plinko)
npm run build    # Compilación para producción (base: '/pingu-gambler/')
```
