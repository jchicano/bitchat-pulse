# Preguntas abiertas y riesgos detectados

Etiquetas: [Seguro] [Probable] [Suposición] = confianza de quien lo detectó (Claude).

## A verificar en la fase 0
- **Q-001** Kind y etiquetas reales de los eventos de canales por ubicación. → RESUELTO 2026-10-31: kinds 20000 (chat) y 20001 (presencia), etiqueta `g` (más `n`, `nonce`, `r`, `t`…). Ver FACTS.md H-1/H-2.
- **Q-002** Relays por defecto del cliente oficial y cómo se eligen. → RESUELTO 2026-10-31: 4 built-in para privados + directorio geo (441 relays) con los 5 más cercanos por geohash. Ver FACTS.md H-4. Ver P-014 para decidir qué sondea este proyecto.
- **Q-003** Precisión de geohash usada por los canales. → RESUELTO 2026-10-31: niveles 2/4/5/6/7/8 según nivel de canal; presencia solo en baja precisión. Ver FACTS.md H-3. Ver P-015 sobre el cap de precisión 5.
- **Q-004** Cobertura real de NIP-66 y de monitores existentes (p. ej. nostr.watch). [Parcial] 2026-10-31: NIP-66 es draft; se observaron 504 eventos 30166 y 2 anuncios 10166 en nos.lol en 60 s. Cobertura total SIN VERIFICAR (ver FACTS.md).
- **Q-005** Cómo obtiene los datos bitmap.lat y con qué cobertura. Solo se leyó su meta-descripción. [SIN VERIFICAR]
- **Q-011** Qué significa INCOMPATIBLE según versión y cliente (auth, pago, PoW, kinds rechazados). [Parcial] 2026-10-31: ver P-016; campos verificados en NIP-11 `limitation` y NIP-66 tag `R`. El comportamiento real de rechazo de cada relay frente a kind 20000 requiere sondeo activo en fase 1.

## Nuevas tras la fase 0 (2026-10-31)
- **Q-020** [Seguro] El puente malla→Nostr (etiqueta `r`, kinds 20000/20001) hace observable parte del tráfico de malla por internet. Afecta a la narrativa de privacidad (matiza Q-006): no toda la malla es local.
- **Q-021** [Seguro] Etiquetas observadas sin origen identificado en kind 20000 (`glub`, `you`, `nymattest`, `ms`, `d`, `h`) y eventos 20001 con `g` de longitud 13. ¿Cliente Android? Requiere revisar `permissionlesstech/bitchat-android` (SIN VERIFICAR).
- **Q-022** [Probable] `relay.damus.io` no respondió NIP-11 desde la red del agente (2 intentos). Puede ser bloqueo local, no necesariamente un relay caído. El colector debe distinguir "no responde desde MI red" de "down global" (contrastando con NIP-66/nostr.watch).

## Nuevas tras la fase 1 (2026-10-31)
- **Q-023** [Seguro] D-008 cita el tag `R` de NIP-66 como criterio de INCOMPATIBLE, pero fase 1 solo implementa NIP-11 + `CLOSED`/`NOTICE` (P-018). Falta decidir si fase 2 añade la suscripción a kind 30166 y a qué monitores.
- **Q-024** [Seguro] En 90 s de escucha real, 514 eventos 20000/20001 llegaron **sin tag `g`** (frente a 341 con `g`). ¿Otros clientes, otros usos de esos kinds, o canales no geográficos? Afecta a cuánto tráfico útil hay. Descartados, no almacenados.
- **Q-025** [Seguro] 87 de 327 relays figuran DOWN desde la red del agente en un único sondeo. Sin segundo punto de observación no se puede distinguir "relay caído" de "mi red no llega". ¿Se acepta ese sesgo en la narrativa o se añade contraste (NIP-66, otro VPS)?
- **Q-026** [Probable] Se almacenaron geohashes de longitud 1 en kind 20001, nivel inexistente en el cliente iOS (H-3). ¿Cliente Android, otro software, o datos mal formados? Relacionado con Q-021.

## Riesgos de datos y producto
- **Q-006** [Probable] Sesgo: solo se observa a quien usa internet y relays; la malla Bluetooth no es observable. La narrativa debe decirlo.
- **Q-007** [Seguro] Sin histórico no hay demo. Decidir cuándo desplegar el colector (propuesta: tras la fase 1).
- **Q-014** [Seguro] Umbrales (sondeo 3 min, K=5, precisión 5, EWMA, latencias) no están medidos.

## Privacidad y ética
- **Q-009** [Probable] Incluso con K=5, en zonas con pocos usuarios puede haber reidentificación. Evaluar con datos sintéticos o de dispositivos propios. Nunca con intención de identificar usuarios reales.
- **Q-017** [Seguro] Alcance de la parte de "seguridad": solo metodología sobre datos sintéticos o propios.

## Operación y legal
- **Q-008** [Probable] Posible bloqueo de IP por sondeo; política: frecuencia moderada, User-Agent identificable, solo pasivo.
- **Q-010** [Suposición] Uso del nombre "Bitchat" en el repo. Mantener aviso de proyecto no oficial; revisar licencia y marca del proyecto original.
- **Q-012** Tiles OpenFreeMap dark (`tiles.openfreemap.org/styles/dark`): verificado 2026-11-09 (HTTP 200, sin API key ni cuotas). Atribución OSM + OpenMapTiles visible en el mapa. CSP actualizada en `web/public/_headers`. Cierra Q-012 salvo cambio de proveedor.
- **Q-013** [Suposición] Coste del VPS/Fly.io (orden de 4-6 €/mes). Verificar precios actuales.

## Decisiones del supervisor pendientes
- **Q-015** Cuenta/organización de GitHub, nombre definitivo del repo, dominio, gestión de secretos.
- **Q-016** Qué agente de código se usará (afecta a cómo pasar contexto entre fases).
- **Q-018** ¿Se confirma el quinto estado SILENCIOSO (P-001)? → RESUELTO 2026-10-31: confirmado tras explicar los casos de uso → D-011.
- **Q-019** ¿Se confirma el stack propuesto (P-002) y el monorepo (P-011)? → RESUELTO 2026-10-31: confirmado por el supervisor → D-010.

## Nuevas tras la fase 2 (2026-11-01)
- **Q-027** [Probable] El gating solo ve relays que **aportaron** eventos. Un relay que estaba DOWN durante el pico no aparece como contribuyente, así que la celda se ve más silenciosa (no más activa) y no se puede culpar al relay. ¿Se usa NIP-66 (kind 30166, P-018) para conocer qué relays deberían cubrir cada geohash y gatear también por ausencia?
- **Q-028** [Seguro] Con franjas `(día_semana, hora)` y buckets de 5 min, cada franja recibe 12 observaciones por semana, pero la EWMA con α=0,3 solo recuerda ~6 (media hora). ¿Se baja α a 0,1 (memoria ~19 observaciones, cruza semanas) o se mantiene 0,3? Afecta a sensibilidad y a falsos positivos; no está medido con tráfico real.
- **Q-029** [Seguro] Un pico que dura toda la hora se absorbe en su propia franja: la línea base sube con él y no se detecta. ¿Se añade una segunda línea base de referencia (p. ej. media del mismo día en semanas anteriores) o se documenta como límite del modelo?
- **Q-030** [Seguro] El dedupe de eventos es solo en memoria y por relay: un relay que reconecta y reenvía, o el mismo evento visto por N relays, cuenta N veces. ¿Se añade dedupe persistente por hash con sal (sin guardar ids en claro) o se cuenta "eventos por relay" como definición explícita?
- **Q-031** [Suposición] Las franjas usan UTC porque el geohash no indica zona horaria. Para celdas con ritmo local fuerte (p. ej. una ciudad concreta), la franja UTC no coincide con su día. ¿Se acepta el sesgo o se estima la zona horaria a partir de la propia serie (requiere muchos datos)?

## Nuevas tras la fase 3 (2026-11-01)
- **Q-032** [Seguro] `status.json` publica el historial como segmentos de estado, con un tope de 100 por relay (`export_history_max_segments`). Con la flota actual (un sondeo por relay) ocupa ~200 KB; falta medir cuánto crece con 24 h de sondeos cada 3 min y relays que cambian de estado a menudo. ¿Se mide antes de la fase 4 o se baja el tope?
- **Q-033** [Seguro] K=5 cuenta **eventos agregados por relay**, no usuarios distintos (no se puede saber sin identidades, que están prohibidas). ¿Se documenta como "eventos" y se acepta que un solo usuario muy activo pueda superar K, o se busca otra definición de k-anonimato viable sin guardar pubkeys?
- **Q-034** [Probable] Los cuatro JSON son atómicos **por archivo**, no como conjunto: un lector puede ver `meta.json` de una pasada y `activity.json` de la anterior durante milisegundos. ¿Se añade un `manifest.json` con hashes/versión de la pasada, o se acepta y el frontend tolera `generated_at` distintos?
- **Q-035** [Suposición] La actividad se publica a resolución horaria (24 h) y diaria (7 d) para acotar tamaño. ¿El frontend necesita 5 min para la línea temporal de 24 h? Si sí, habrá que añadir una serie de 288 puntos por celda y revisar K/tamaño.
