# Preguntas abiertas y riesgos detectados

Etiquetas: [Seguro] [Probable] [Suposición] = confianza de quien lo detectó (Claude).

## A verificar en la fase 0
- **Q-001** Kind y etiquetas reales de los eventos de canales por ubicación. [Suposición] kind 20000 + etiqueta `g`.
- **Q-002** Relays por defecto del cliente oficial y cómo se eligen (por geohash, lista fija, etc.).
- **Q-003** Precisión de geohash usada por los canales.
- **Q-004** Cobertura real de NIP-66 y de monitores existentes (p. ej. nostr.watch). [Suposición] útil para contrastar.
- **Q-005** Cómo obtiene los datos bitmap.lat y con qué cobertura. Solo se leyó su meta-descripción.
- **Q-011** Qué significa INCOMPATIBLE según versión y cliente (auth, pago, PoW, kinds rechazados).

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
- **Q-012** Proveedor de tiles del mapa, política de uso y costes.
- **Q-013** [Suposición] Coste del VPS/Fly.io (orden de 4-6 €/mes). Verificar precios actuales.

## Decisiones del supervisor pendientes
- **Q-015** Cuenta/organización de GitHub, nombre definitivo del repo, dominio, gestión de secretos.
- **Q-016** Qué agente de código se usará (afecta a cómo pasar contexto entre fases).
- **Q-018** ¿Se confirma el quinto estado SILENCIOSO (P-001)?
- **Q-019** ¿Se confirma el stack propuesto (P-002) y el monorepo (P-011)?
