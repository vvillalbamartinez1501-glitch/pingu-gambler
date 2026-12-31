# 🐧 Pingu-Gambler — Iceberg Lounge 3D Casino

**Pingu-Gambler** es un casino web **3D navegable** desarrollado con **Three.js**, **TypeScript** y **Vite**, ambientado en el **Iceberg Lounge**: un exclusivo club polar donde encarnas a un pingüino VIP, paseas libremente por el salón glacial y juegas a **4 juegos 3D completos** con saldo compartido (`localStorage`): **Texas Hold'em Poker**, **Glacial Slots**, **Blackjack 3D** y **Glacial Roulette**.

🔗 **Jugar ahora (GitHub Pages):** [https://vvillalbamartinez1501-glitch.github.io/pingu-gambler/](https://vvillalbamartinez1501-glitch.github.io/pingu-gambler/)

---

## 🧊 Juegos y Zonas del Club 3D

### 1. Salón Navegable ("Iceberg Lounge")
- Salón octogonal en **Three.js** con suelos de mármol/hielo reflectante, columnas talladas en escarcha, niebla atmosférica (`FogExp2`), sombras suaves (`PCFSoftShadowMap`), barra de bar ártica con pingüino bartender animado y ventanales panorámicos con **auroras boreales y nieve**.
- Avatar de pingüino en tercera persona con animación procedural (*waddle*), cámara orbital suave y colisiones.

### 2. Mesa VIP de Póker 3D — Centro (Primera Persona)
- Vista en primera persona con **parallax de ratón**, **4 pingüinos rivales 3D únicos** con gestos en tiempo real, cartas 3D animadas en arco, pilas de fichas físicas y motor completo de **Texas Hold'em** (ciegas rotativas, *side pots*, *split pots*, evaluador exacto de 7 cartas).

### 3. Máquinas Tragaperras 3D ("Glacial Slots") — Zona Este
- Enfoque de cámara a pantalla completa con **3 rodillos 3D físicos** (frenado escalonado), **palanca lateral 3D interactiva** (*raycasting*), monedas 3D rebotando en la bandeja y Jackpot `×50` (**Pingüino Rey**).

### 4. Mesa VIP de Blackjack 3D — Zona Suroeste (Primera Persona)
- Zapato de **6 barajas**, tapete ártico marcado (*Blackjack Pays 3 to 2*, *Dealer Stands on All 17*), **crupier pingüino animado** + 2 pingüinos acompañantes, acciones **Pedir**, **Plantarse** y **Doblar**, y pago físico de fichas 3D.

### 5. Ruleta Europea 3D ("Glacial Roulette") — Zona Sureste
- **Rueda europea de un solo cero (`0–36`)** en 3D con bola física que gira en sentido opuesto, rebota sobre los separadores metálicos y se asienta en la casilla ganadora, acompañada de marcador dorado (*dolly*) en el tapete, crupier pingüino y observadores animados.
- **Tapete 3D interactivo (*raycasting*):** apuestas internas (**Pleno 35:1**, **Caballo 17:1**, **Cuadro 8:1**) y externas (**Docenas y Columnas 2:1**, **Rojo/Negro, Par/Impar, 1-18/19-36 1:1**), con *hover* resaltado, apilado físico de fichas 3D y selector de denominación (`1`, `5`, `25`, `100`).

---

## 🎮 Controles

### Exploración 3D
- `W` `A` `S` `D` o `Flechas` — Caminar · `Ratón` o `Q` / `E` — Rotar cámara
- `E` (o clic en el aviso flotante) — Entrar en **Póker** (Centro), **Slots** (Este), **Blackjack** (Suroeste) o **Ruleta** (Sureste)
- **Móvil / Táctil:** Joystick virtual minimalista automático

### Mesa de Póker 3D
- `F` Retirarse · `C` Pasar/Igualar · `R` Subir · `Enter` Siguiente mano · `Esc` Levantarse

### Glacial Slots 3D
- `Espacio` o **clic / arrastre en la palanca 3D** — Tirar · `+` / `-` Apuesta · `Esc` Salir

### Blackjack 3D
- `Espacio` / `Enter` Repartir · `+` / `-` Apuesta · `H` Pedir · `S` Plantarse · `D` Doblar · `Esc` Levantarse

### Glacial Roulette 3D
- **Clic izquierdo** en casillas, bordes o esquinas del tapete 3D — Poner ficha
- **Clic derecho** sobre una casilla o botón **`Deshacer` (`Z`)** — Quitar ficha
- **`Limpiar`** — Retirar todas las fichas y devolverlas al saldo · **`Repetir`** / **`×2`**
- `V` — Alternar vista entre Tapete y Rueda · `Espacio` — Girar · `Esc` — Levantarse

---

## 📁 Arquitectura Modular

```text
src/
├── world3d/           # Three.js: Iceberg Lounge, PokerTable3D, SlotMachine3D, BlackjackTable3D, RouletteTable3D, PenguinModel, CardMesh, ChipStack3D
├── poker/             # Motor Texas Hold'em + tests
├── slots/             # Motor Glacial Slots + tests
├── blackjack/         # Motor Blackjack (6 barajas) + tests
├── roulette/          # Motor Ruleta Europea (0-36) + tests
├── audio/             # Sintetizador Web Audio API (lounge jazz, brisa polar, pasos y SFX de los 4 juegos)
└── ui/                # HUDs minimalistas flotantes (PokerHud, SlotsHud, BlackjackHud, RouletteHud)
```

---

## 🛠️ Desarrollo Local

```bash
npm install
npm run dev      # Servidor de desarrollo
npm test         # Tests unitarios (Póker + Slots + Blackjack + Ruleta)
npm run build    # Compilación para producción (base: '/pingu-gambler/')
```
