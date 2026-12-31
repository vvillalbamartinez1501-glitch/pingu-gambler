# 🐧 Pingu-Gambler — Iceberg Lounge Poker

**Pingu-Gambler** es una aplicación web de póker **Texas Hold'em** ambientada en el **Iceberg Lounge**, un exclusivo club glacial donde todos los jugadores son pingüinos con personalidad propia, accesorios distintivos y expresiones animadas.

🔗 **Jugar ahora (GitHub Pages):** [https://vvillalbamartinez1501-glitch.github.io/pingu-gambler/](https://vvillalbamartinez1501-glitch.github.io/pingu-gambler/)

---

## ✨ Características del MVP

- **Entorno inmersivo y diegético:** Mesa ovalada de tapete verde glacial con iluminación cálida de lámparas árticas, paleta azul medianoche, detalles en dorado/ámbar y cero distracciones (sin scroll vertical durante la partida).
- **Personajes pingüino con IA y micro-animaciones:**
  - **Sir Reginald** *(Sombrero de copa — Estilo conservador/tight)*
  - **Lady Frost** *(Monóculo — Estilo estratégico/tricky)*
  - **Chill Bill** *(Gafas de sol — Estilo agresivo)*
  - **Capitán Krill** *(Pajarita — Estilo equilibrado)*
  - **Tú** *(Bufanda dorada VIP del Iceberg)*
- **Audio procedural (Web Audio API):** Efectos sintetizados en tiempo real sin dependencias de archivos externos (reparto de cartas, fichas de hielo/peces dorados, golpe de *check*, *fold*, acorde de victoria y sutil brisa polar ambiental con botón de silencio).
- **Persistencia local:** Tu banca de peces dorados y contador de manos ganadas se guardan automáticamente en `localStorage`.

---

## 🃏 Reglas de Texas Hold'em Implementadas

- **Mesa de 5 jugadores:** 1 jugador humano frente a 4 bots pingüinos.
- **Ciegas rotativas:** Botón de repartidor (`D`), Ciega Pequeña (`10`) y Ciega Grande (`20`) con regla oficial *heads-up* cuando quedan 2 jugadores.
- **Rondas completas:** Reparto de 2 cartas privadas (*Pre-Flop*) y 5 cartas comunitarias (*Flop*, *Turn* y *River*) con quemado de cartas.
- **Acciones:** `Retirarse` (Fold), `Pasar` (Check), `Igualar` (Call) y `Subir / Apostar / All-In` con slider ágil y accesos rápidos (`Mín`, `½ Bote`, `Bote`, `All-In`).
- **Motor preciso:**
  - Evaluador exacto de 7 cartas desde **Carta Alta** hasta **Escalera Real** (incluyendo escalera baja `A-2-3-4-5`).
  - Cálculo y reparto de **botes principales y secundarios (side pots)** en situaciones de *All-In* múltiples.
  - Resolución de **empates (split pot)** con asignación de ficha impar en sentido horario desde la izquierda del *dealer*.
  - Recarga temática de **Peces Dorados (+1.000 fichas)** al quedarse sin banca y reinicio de mesa al eliminar a todos los rivales.

### ⌨️ Atajos de teclado
- `F` — Retirarse (*Fold*)
- `C` — Pasar (*Check*) o Igualar (*Call*)
- `R` — Subir (*Raise*)
- `Enter` o `Espacio` — Siguiente mano en el *Showdown*

---

## 🛠️ Desarrollo Local

### Requisitos
- Node.js 20 o superior
- npm

### Instalación y ejecución
```bash
# Clonar el repositorio
git clone https://github.com/vvillalbamartinez1501-glitch/pingu-gambler.git
cd pingu-gambler

# Instalar dependencias
npm install

# Ejecutar servidor de desarrollo
npm run dev

# Ejecutar tests unitarios del motor de póker
npm test

# Compilar para producción
npm run build
```

---

## 🚀 Despliegue Automático

El proyecto incluye un flujo de **GitHub Actions** en `.github/workflows/deploy.yml` que ejecuta los tests, compila con Vite (`base: '/pingu-gambler/'`) y despliega automáticamente en **GitHub Pages** en cada push a la rama `main`.
