# 🐧 Pingu-Gambler — Iceberg Lounge 3D Casino

**Pingu-Gambler** es un casino web **3D navegable** desarrollado con **Three.js**, **TypeScript** y **Vite**, ambientado en el **Iceberg Lounge**: un exclusivo club polar donde encarnas a un pingüino VIP, paseas libremente por el salón glacial y disfrutas de **7 juegos 3D completos** con saldo compartido (`localStorage`): **Texas Hold'em Poker**, **Glacial Slots**, **Blackjack 3D**, **Glacial Roulette**, **Glacial Plinko**, **Glacial Scratch (Rasca y Gana)** y **Glacial Fish Run**.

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
- **Rueda europea (`0–36`)** en 3D con bola física, deflectores, marcador ganador (*dolly*) y **tapete 3D interactivo (*raycasting*)** con apuestas internas (Pleno `35:1`, Caballo `17:1`, Cuadro `8:1`) y externas (`2:1` / `1:1`), selector de fichas (`1`, `5`, `25`, `50`, `100`), apilado físico compacto de fichas 3D, `Deshacer`, `Limpiar`, `Repetir` y `×2`.

### 6. Pared VIP de Plinko 3D ("Glacial Plinko") — Zona Norte
- Tablero piramidal inclinado de cristal esmerilado con marquesina luminosa, **clavijas 3D que destellan al impacto**, **ranuras multiplicadoras 3D con rebote** y pingüinos anfitriones con reacciones.
- Física paso a paso desacoplada sin túneles con soporte para **múltiples bolas simultáneas**, selector de **Riesgo** (`Bajo`, `Medio`, `Alto` con bordes hasta `×60`) y **Filas** (`8`, `12`, `16`), además de clic en la zona superior para elegir el carril de caída.

### 7. Kiosko de Rasca y Gana 3D ("Glacial Scratch") — Zona Oeste
- Mostrador 3D tallado en hielo y latón con marquesina luminosa, expositor de boletos y **pingüino vendedor Chibi Vinyl** con visera que celebra los premios con destello dorado o reacciona simpáticamente en boletos sin premio.
- **3 tipos de boletos** comprables al instante con el saldo compartido:
  - **Boleto Copo (`10` fichas):** Premios frecuentes pequeños y premio mayor de `400` fichas.
  - **Boleto Iceberg (`50` fichas):** Equilibrado, con premios jugosos hasta `2.500` fichas.
  - **Boleto Pingüino Rey (`200` fichas):** Nivel VIP con **Jackpot** de hasta `20.000` fichas.
- Tarjeta 3D inclinada con textura `<canvas>` de alta nitidez y **capa metálica rascable (`destination-out`)**, **moneda dorada 3D** siguiendo el cursor, partículas 3D de virutas de escarcha/plata, cuadrícula **3×3** (gana con **3 símbolos iguales**: Copo, Campana, Pez Dorado, Diamante de Hielo, Corona o Pingüino Rey), auto-revelado al superar el 65% y botón **`Rascar todo`**.

### 8. Canal Interactivo 3D ("Glacial Fish Run") — Zona Noreste
- Juego de tensión progresiva tipo *step-multiplier / Cash-Out* en un **canal helado 3D** con agua translúcida, burbujas ascendentes, boyas luminosas de multiplicador, marquesina dinámica y pingüinos **Chibi Vinyl** (anfitrión + espectadores con reacciones).
- **Mecánica "Retirar Cuando Quieras":** Suelta tu pez dorado en el carril 0 y avanza paso a paso; cada tramo seguro multiplica tu apuesta. En cualquier momento tras al menos un paso seguro puedes pulsar **`Retirarse` (`Cash Out`)** para cobrar `Apuesta × Multiplicador`.
- **Depredador gigante:** Si un carril resulta trampa, emerge desde el fondo un depredador 3D mucho más grande (**Pez Globo Gigante**, **Tiburón Glacial** u **Orca Ártica**) con mandíbula articulada y estela de burbujas que devora tu pez y reinicia el bote de la ronda a `0`.
- **Niveles de riesgo:**
  - **Tranquilo:** 14% de riesgo por tramo · multiplicadores hasta `×4.75`.
  - **Normal:** 22% de riesgo por tramo · multiplicadores hasta `×12.00`.
  - **Voraz:** 34% de riesgo por tramo · multiplicadores explosivos hasta `×75.00`.

### 9. Buscaminas 3D ("Glacial Mines") — Zona Sur-Sureste
- Consola 3D de hielo y latón con cuadrícula inclinada **5×5** de bloques de hielo biselados interactivos (*raycasting* con *hover* luminoso), pingüino anfitrión **Chibi Vinyl** y dos espectadores con reacciones animadas.
- **Configuración previa a la ronda:** Selector de apuesta conectado al saldo global (`Min`, `1/2`, `2×`, `Max`) y selector de **minas ocultas (`1` a `24`)** con tablero generado de forma justa al iniciar cada ronda (`minesEngine.ts`, fórmula combinatoria con `houseEdge` configurable).
- **Mecánica de juego:**
  - **Casilla segura:** El bloque se hunde y emerge una **gema dorada 3D** con destello y *ding* ascendente, subiendo el multiplicador acumulado.
  - **`Cash Out`:** Disponible tras descubrir al menos 1 casilla segura; cobra `Math.floor(apuesta × multiplicadorActual)`, suma al saldo global y revela el resto del tablero.
  - **`Pick Random` (`R`):** Abre una casilla restante al azar.
  - **Mina oculta:** Detona en 3D con partículas de hielo/chispa y sacudida leve de cámara, pierde la apuesta de la ronda y revela el tablero completo.

### 10. Pista y Diana 3D ("Glacial Golf & Darts") — Zona Sur-Suroeste
- Zona interactiva dual de precisión ártica con **pingüino anfitrión Chibi Vinyl** y dos espectadores con animaciones *idle* y reacciones (euforia en *Bull's-eye* / hoyo, encogimiento en tiros fallidos).
- **Dos modos intercambiables al instante:**
  - **Golf (Putting):** Bola sobre tapete helado con bordes dorados/escarchados, anillos luminosos concéntricos alrededor del hoyo con bandera ondeante y estela corta al rodar.
  - **Darts (Diana 3D):** Diana circular sobre caballete polar con anillos de puntuación y dardos 3D con aletas de color que vuelan en arco y se clavan limpiamente en el impacto.
- **Lanzamiento rápido (1 o 3 tiros por ronda):** Selector de apuesta conectado al saldo global (`Min`, `1/2`, `2×`, `Max`), barra oscilante de **dirección + potencia/timing** y brisa ártica opcional (`precisionTargetEngine.ts`).
- **Tabla de multiplicadores por cercanía al centro/hoyo:**
  - **Centro Exacto (*Hoyo en Uno* / *Bull's-eye*):** `×15`
  - **Anillo Oro:** `×5`
  - **Anillo Diamante:** `×2.5`
  - **Anillo Escarcha:** `×1.2`
  - **Anillo Exterior:** `×0.5`
  - **Fuera de rango:** `×0`
- Pago automático `Math.floor(apuesta × multiplicador)` al saldo global mostrando la distancia exacta en centímetros (ej. `2.4 cm del centro`).

### 11. Bahía Panorámica 3D ("Dolphin Crash / Glacial Dive") — Zona Este-Sureste
- **Juego tipo Crash en tiempo real 3D** protagonizado por un **delfín 3D estilizado** (cuerpo hidrodinámico, hocico, aleta dorsal, aletas pectorales y cola articulada) nadando en una bahía panorámica ártica con agua translúcida, rayos de luz (*caustics*), témpanos de hielo desplazándose para transmitir velocidad, burbujas dinámicas y un rastro luminoso que cambia de color conforme crece el multiplicador (cyan → dorado → magenta).
- **Motor desacoplado (`dolphinCrashEngine.ts`):** Crecimiento exponencial continuo con `deltaTime` acotado, generación justa del punto de *crash* al inicio de la ronda, ventana de apuestas con cuenta atrás e inicio inmediato.
- **Mecánica en tiempo real:**
  - **Subida continua:** El multiplicador crece sin pausas (`1.00x → 1.15x → 1.48x → 2.30x...`) mientras el delfín acelera y los pingüinos **Chibi Vinyl** (anfitrión + espectadores) se emocionan progresivamente.
  - **`Cash Out` instantáneo y `Auto Cash-Out`:** Pulsa `Espacio` o `Retirar` en cualquier momento (o configura un objetivo automático como `2.00x`) para cobrar `Math.floor(apuesta × multiplicadorActual)` al saldo global; el delfín sigue nadando hasta su *crash* real para que veas hasta dónde habría llegado.
  - **Momento Crash:** Al alcanzarse el punto de *crash*, el delfín realiza una inmersión brusca con *splash* 3D, el multiplicador se congela en rojo (`CRASHED @ X.XXx`) y se registra en la tira minimalista de **historial reciente** coloreada por rango.

### 12. La Torre del Oso Polar 3D ("Polar Bear Tower") — Zona Norte-Noreste
- **Torre monumental de hielo 3D** de **9 pisos** con **4 casillas biseladas por piso**, insignias flotantes de nivel/multiplicador, pingüino escalador **Chibi Vinyl**, pingüino anfitrión + 2 espectadores con reacciones y un **oso polar 3D estilizado** vigilando desde la cima.
- **Niveles de dificultad (siempre 4 casillas por piso):**
  - **❄ Tranquilo:** 3 casillas seguras / 1 trampa por piso (multiplicadores suaves).
  - **⚖ Normal:** 2 casillas seguras / 2 trampas por piso (riesgo y beneficio equilibrados).
  - **🔥 Extremo:** 1 casilla segura / 3 trampas por piso (multiplicadores muy altos).
- **Mecánica de ascenso (`polarTowerEngine.ts`):**
  - Al pulsar `Iniciar ascenso`, se descuenta la apuesta (compatible con **Competición** y **Bote Común**) y se genera de forma imparcial el mapa de trampas de los 9 pisos.
  - **Casilla segura:** La losa se ilumina en verde/dorado, el pingüino escalador salta al piso, la cámara asciende suavemente siguiendo el nivel y el multiplicador crece progresivamente (con *house edge* del 1.5%).
  - **Casilla trampa:** La losa se agrieta/cede en 3D, el **oso polar** ruge y lanza un zarpazo con sacudida de cámara, se pierde la apuesta y lo acumulado, y se revelan en semitransparencia el resto de trampas y casillas seguras de toda la torre.
  - **`Cash Out` y Cima:** Disponible tras superar al menos el Piso 1 (`Math.floor(apuesta × multiplicadorActual)`). Si conquistas el último piso, cobras automáticamente el premio máximo con celebración especial.

---

## 🎮 Controles

### Exploración 3D
- `W` `A` `S` `D` o `Flechas` — Caminar · `Ratón` o `Q` / `E` — Rotar cámara
- `E` (o clic en el aviso flotante) — Entrar en **Póker** (Centro), **Slots** (Este), **Blackjack** (Suroeste), **Ruleta** (Sureste), **Plinko** (Norte), **Rasca y Gana** (Oeste) o **Glacial Fish Run** (Noreste)
- **Móvil / Táctil (Vertical y Horizontal):**
  - **Joystick virtual** automático en la esquina inferior izquierda para caminar mientras arrastras la pantalla para girar la cámara.
  - **Menú compacto (`☰`)** en la esquina superior derecha (`< 640px`) que agrupa utilidades secundarias (`Sala Multijugador`, `Calidad`, `NPCs`, `Reglas`, `Sonido`) manteniendo siempre visibles tu **saldo (`🐟`)** y el botón rápido **`←` Salir**.
  - **Barras táctiles ergonómicas:** Botones físicos de mínimo `44×44px` (`48px` en acciones principales como *Apostar*, *Girar*, *Cash Out* y *Lanzar*), tiras horizontales deslizables (*scroll-snap*) para fichas (`1, 5, 25, 50, 100`) y atajos (`Min`, `1/2`, `2×`, `Max`), y soporte completo de `100dvh` y *safe areas* (`env(safe-area-inset-*)`) sin tapar las zonas 3D de juego.

### Mesa de Póker 3D
- `F` Retirarse · `C` Pasar/Igualar · `R` Subir · `Enter` Siguiente mano · `Esc` Levantarse

### Glacial Slots 3D
- `Espacio` o **clic / arrastre en la palanca 3D** — Tirar · `+` / `-` Apuesta · `Esc` Salir

### Blackjack 3D
- `Espacio` / `Enter` Repartir · `+` / `-` Apuesta · `H` Pedir · `S` Plantarse · `D` Doblar · `Esc` Levantarse

### Glacial Roulette 3D
- **Clic izquierdo** en el tapete 3D poner ficha · **Clic derecho** o `Z` quitar/deshacer · `1`–`5` elegir denominación (`1`, `5`, `25`, `50`, `100`) · `Limpiar` / `Repetir` / `×2`
- `V` Alternar vista Tapete/Rueda · `Espacio` Girar · `Esc` Levantarse

### Glacial Plinko 3D
- `Espacio` o **clic en la zona superior del tablero 3D** — Soltar bola (admite ráfagas de varias bolas)
- `+` / `-` — Ajustar apuesta · Botones `Bajo`/`Medio`/`Alto` y `8F`/`12F`/`16F` — Configurar riesgo y filas · `Esc` — Levantarse

### Glacial Scratch 3D (Rasca y Gana)
- `E` frente al kiosko Oeste — Enfoque al mostrador y expositor de boletos
- **Arrastrar ratón o dedo** sobre el boleto 3D — Rascar la escarcha metálica con la moneda 3D
- `Rascar todo` o `Espacio` — Revelar suavemente el resto del boleto (o comprar otro boleto si ya terminó) · `Esc` — Levantarse

### Glacial Fish Run 3D
- `E` frente al canal Noreste — Enfoque lateral/elevado sobre el canal de peces
- `Espacio` o botón `Iniciar` / `Avanzar` — Soltar pez en carril 0 y avanzar paso a paso
- `C`, `Enter` o botón `Retirarse` — Cobrar `Apuesta × Multiplicador` tras al menos un paso seguro
- `+` / `-` — Ajustar apuesta · Selector `Tranquilo`/`Normal`/`Voraz` — Cambiar riesgo · `Esc` — Levantarse (requiere resolver o retirarse si hay ronda activa)

### Glacial Mines 3D (Buscaminas)
- `E` frente a la consola Sur-Sureste (`[E] Jugar a Mines`) — Transición suave a la vista elevada/inclinada con *parallax* sutil
- **Clic en casillas 3D** — Descubrir bloque de hielo (gema segura o mina)
- `R` o botón `Pick Random` — Abrir una casilla restante al azar
- `Espacio` / `Enter` — Iniciar ronda o hacer `Cash Out` tras abrir al menos 1 gema
- `Esc` o botón `Levantarse` — Volver al salón (avisa y exige resolver o retirarse si hay ronda activa)

### Glacial Golf & Darts 3D
- `E` frente a la zona Sur-Suroeste (`[E] Jugar a Golf / Darts`) — Transición suave hacia el tapete de golf o la diana de dardos con *parallax* sutil de ratón
- **Selector de modo (`⛳ Golf` / `🎯 Darts`)** y **tiros por ronda (`1 tiro` / `3 tiros`)** — Cambia el encuadre 3D suavemente entre modos
- **Mantener y soltar `Espacio` (o clic/doble toque en `Lanzar`)** — Fija la dirección y suelta en la zona dorada de potencia para disparar
- `+` / `-` o botones `Min`, `1/2`, `2×`, `Max` — Ajustar apuesta · Botón `❄️ Viento` — Activar/desactivar brisa ártica
- `Esc` o botón `Levantarse` — Volver al salón (respeta proyectiles en vuelo y rondas de 3 tiros en curso)

### Glacial Boxes 3D (Cajas Sorpresa)
- `E` frente al escaparate Sur (`[E] Jugar a Cajas Sorpresa`) — Transición suave hacia una vista frontal/elevada sobre las cajas 3D con *parallax* sutil de ratón
- **Configuración previa:** Ajusta tu apuesta (`Min`, `1/2`, `2x`, `Max`), elige el tamaño del lote (`6`, `9` o `12` cajas) y el número de cajas trampa, y pulsa `Abrir ronda` (las cajas se sellan al azar al iniciar sin cambios reactivos)
- **Clic en cajas 3D** (o `R` / botón `Abrir al azar`) — La caja levita, tiembla y abre su tapa articulada:
  - **Premio** (Pez Dorado, Gema Glacial o Estrella Multiplicadora): suma al multiplicador y bote acumulado con confeti y *ding* ascendente
  - **Trampa** (Bota Congelada, Erizo de Mar o Bomba de Escarcha): termina la ronda al instante, se pierde el bote y se revelan en semitransparencia el resto de cajas
- `C` o botón `Cobrar` (`Cash Out`) — Disponible tras abrir al menos 1 caja premiada para sumar el bote actual al saldo global
- `Esc` o botón `Levantarse` — Volver al salón (avisa y exige cobrar o resolver si hay una ronda activa)

### Dolphin Crash 3D (Glacial Dive)
- `E` frente a la bahía panorámica Este-Sureste (`[E] Jugar a Dolphin Crash`) — Transición suave (*lerp*) a la vista panorámica del túnel acuático
- **Cuenta atrás / Apuestas:** Fija la apuesta (`-`/`+`, botones rápidos o input numérico conectado al saldo global) y activa opcionalmente **`Auto Cash-Out`** (ej. `2.00x`)
- `Espacio` / `Enter` — **Apostar y Nadar** al instante en ventana de apuestas, o **Retirar (`Cash Out`)** en cualquier segundo mientras el delfín sigue nadando
- `Esc` o botón `Levantarse` — Volver al salón (avisa si tienes una apuesta activa sin retirar)

### La Torre del Oso Polar 3D ("Polar Bear Tower")
- `E` frente a la torre monumental Norte-Noreste (`[E] Jugar a La Torre del Oso Polar`) — Transición suave (*lerp*) con seguimiento vertical de cámara a medida que asciendes
- **Configuración previa:** Ajusta la apuesta (`Min`, `1/2`, `2×`, `Max`), elige dificultad (`Tranquilo` 3/4, `Normal` 2/4 o `Extremo` 1/4) y pulsa `Iniciar ascenso`
- **Clic en las 4 losas iluminadas del piso activo** (o teclas `1`–`4`) — Elegir casilla para subir de piso
- `Espacio` / `Enter` o botón `Cash Out` — Iniciar ascenso o cobrar `Math.floor(apuesta × multiplicadorActual)` tras superar al menos el Piso 1
- `Esc` o botón `Levantarse` — Volver al salón (avisa y exige cobrar o resolver si hay una ronda activa)

### Multijugador Online P2P (WebRTC · Zero Backend)
- Pulsa **🏆 Sala · Competición** arriba a la derecha para abrir el panel de sala multijugador (100% compatible con GitHub Pages, sin servidor propio).
- **Personalización de Perfil y Skins 3D (`playerProfile.ts`):** Nombre ártico aleatorio por defecto (`generateArcticCasinoName()`, con botón de dado `🎲` para rerollear al instante) y selección de aspecto **Chibi Vinyl** persistida en `localStorage`, aplicada en vivo al pingüino 3D del jugador, su etiqueta flotante, el HUD, el ranking/historial y la presencia WebRTC/mesas compartidas.
- **Conexión rápida por código o enlace:**
  1. El **Host** elige su nombre/preset Chibi Vinyl, el modo de economía (**Competición** o **Bote Común**) y pulsa **Crear Sala Online**.
  2. Comparte el código (`ICE-XXXX`) o pulsa **Copiar enlace** (`?room=ICE-XXXX`).
  3. Tus amigos abren el enlace o introducen el código y pulsan **Unirse**.
- **Modos de economía:**
  - **🏆 Competición (`competitive`):** cada jugador gestiona su propio saldo independiente mientras juega libremente en cualquier máquina o mesa, con **ranking en tiempo real**.
  - **🤝 Bote Común (`shared_pot`):** todos los jugadores comparten un único saldo de sala validado de forma atómica por el **Host** (evitando dobles gastos o saldos negativos simultáneos), con lista de miembros e historial reciente de movimientos (`Luis -50 (Ruleta)`, `Sofía +120 (Slots)`).
- **Administración de sala (Solo Host — Expulsar jugadores):**
  - El **Host** dispone de un botón discreto **`✕ Echar`** junto al nombre de cada jugador invitado en el ranking de **Competición**, en el mini-HUD y en la lista de miembros de **Bote Común** (nunca visible para clientes, en modo solo ni junto al propio Host).
  - Al pulsarlo se abre un **modal de confirmación** (cierre con `Cancelar`, `Esc` o clic fuera). Al confirmar, el Host envía un aviso fiable `player_kicked`, cierra la conexión P2P, elimina su avatar 3D y limpia su asiento/apuesta en mesas compartidas (*fold* automático en Póker o liberación/reembolso limpio en Blackjack en **Bote Común**), bloqueando su reentrada en la sesión activa. El jugador expulsado recibe un aviso claro y vuelve intacto a su sesión local.
- **Mesas Multijugador Compartidas en Tiempo Real (Póker y Blackjack):**
  - **Modo solo vs sala activa:** Sin peers conectados, Póker y Blackjack mantienen su comportamiento clásico con bots/NPCs. En cuanto hay **2 o más humanos** en la misma sala WebRTC y se sientan en Póker o Blackjack, comparten la misma mesa, el mismo mazo/zapato, el mismo bote y turnos reales.
  - **Prioridad de asientos (Humanos vs Bots):** Los jugadores humanos ocupan los asientos reales con su `playerId`, nombre y modelo **Chibi Vinyl** (sin duplicar avatares ni NPCs encima). Desde la propia mesa puedes alternar **`🤖 Bots: ON`** (rellenar huecos libres con bots) o **`👥 Solo Humanos`**.
  - **Arquitectura Host-Autoritativo (`SharedTableSession`):** El **Host** baraja el mazo, reparte cartas, controla botón de *dealer* y ciegas, valida todas las apuestas (`fold`, `check`, `call`, `raise`, `hit`, `stand`, `double`) y resuelve pagos sincronizados con la economía (**Competición** o **Bote Común**) evitando dobles descuentos. En Póker, cada peer recibe solo el snapshot público y **únicamente sus propias cartas privadas** hasta el *showdown*.
  - **Turnos, temporizador y desconexiones limpias:** La mesa 3D muestra el indicador de turno, cuenta atrás discreta y gestos sincronizados. Si un jugador se levanta (`Esc`) o se desconecta a mitad de mano, el Host gestiona su salida automáticamente (*fold* automático en Póker o *stand* automático en Blackjack) sin colgar la partida, y reenvía el último snapshot al reconectar.
  - Los demás juegos (Tragaperras, Ruleta, Plinko, Rasca y Gana, Glacial Fish Run, Dolphin Crash, Dice, Mines, Cajas y Golf/Darts) permanecen en modo independiente con presencia visible en el salón.
- **Fallback manual sin servidor (Offer / Answer SDP):** Si el broker público de PeerJS no estuviera disponible, despliega **Fallback manual sin servidor**: el Host genera una oferta (`PG1:...`), el invitado la pega para generar su respuesta y el Host la aplica para abrir el túnel WebRTC directo.
- **Limitaciones conocidas (NAT / TURN):** Al ser P2P gratuito usando únicamente servidores **STUN** públicos (sin relay TURN de pago), redes corporativas muy restrictivas o ciertos NAT simétricos estrictos (ej. algunas redes 4G/5G con CGNAT) pueden impedir el handshake directo; en la mayoría de redes domésticas/Wi-Fi funciona de forma directa.

---

## 📁 Arquitectura Modular

```text
src/
├── world3d/           # Three.js: Iceberg Lounge, estaciones 3D, PenguinChibiBuilder, RemotePlayersManager
├── net/               # Transporte WebRTC P2P (PeerJS + Fallback SDP manual, canales rápido/fiable, RTT)
├── economy/           # Gestor de economía dual (Competición + Bote Común autoritativo) + tests
├── profile/           # Generador de nombres árticos, catálogo de skins y persistencia en localStorage + tests
├── multiplayer/       # PlayerPresence, OnlineMultiplayerController (Host/Cliente) y LocalMultiplayerSimulator
├── poker/             # Motor Texas Hold'em + tests
├── slots/             # Motor Glacial Slots + tests
├── blackjack/         # Motor Blackjack (6 barajas) + tests
├── roulette/          # Motor Ruleta Europea (0-36) + tests
├── plinko/            # Motor físico Plinko + tests
├── scratch/           # Motor Glacial Scratch (3 niveles, 3x3) + tests
├── fishrun/           # Motor Glacial Fish Run (step-multiplier / Cash-Out) + tests
├── mines/             # Motor Glacial Mines (5x5 combinatorio, 1-24 minas, Cash-Out) + tests
├── precision/         # Motor Glacial Golf & Darts (distancia normalizada, anillos 0x-15x, viento ártico) + tests
├── boxes/             # Motor Glacial Boxes (6/9/12 cajas selladas, trampas, multiplicador progresivo, Cash-Out) + tests
├── dolphin/           # Motor Dolphin Crash (curva exponencial en tiempo real, Auto Cash-Out, historial) + tests
├── polartower/        # Motor La Torre del Oso Polar (9 pisos × 4 casillas, 3 dificultades, Cash-Out) + tests
├── audio/             # Sintetizador Web Audio API (lounge jazz, brisa polar, pasos y SFX de los juegos)
├── styles/            # Sistema visual "Club Token & Brass" (club-tokens.css, club-ui.css) y ergonomía móvil
└── ui/                # HUDs minimalistas flotantes (juegos, menú móvil compacto clubMenu y MultiplayerHud)
```

---

## 🛠️ Desarrollo Local

```bash
npm install
npm run dev      # Servidor de desarrollo
npm test         # Tests unitarios (Póker + Slots + Blackjack + Ruleta + Plinko + Scratch + Fish Run)
npm run build    # Compilación para producción (base: '/pingu-gambler/')
```
