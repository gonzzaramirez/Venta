# Auditoría UX/UI — Punto de venta "Venta"

> Revisión hecha sobre la app corriendo (`localhost:3000`) con datos reales: 22 productos, 193 ventas de 21 días, 2 cajeros, caja abierta.
> Foco: rapidez en el mostrador, lectura de datos, personalidad visual y automatización percibida.

---

## 1. Diagnóstico en una línea

La base funcional es sólida (RLS, ventas atómicas, caja, auditoría, atajos). Lo que falta es **jerarquía**: todo pesa lo mismo, todo es una tarjeta redondeada verde, todo dice lo mismo tres veces. La app se ve prolija pero no se siente *un instrumento de trabajo*: no hay un lugar donde el ojo aterrice primero, los gráficos no dicen números y el POS no se puede usar con una sola mano y un dedo sin pensar.

Tres ejes de trabajo:

| Eje | Problema | Decisión |
|---|---|---|
| **Lectura** | Los gráficos son líneas sin ejes ni valores; las tablas repiten datos; el dinero siempre con `,00` | Charts con ejes, valores y comparación; moneda compacta; tablas con jerarquía |
| **Ritmo** | El hero de marketing ocupa el primer scroll de una pantalla operativa; 3 CTAs iguales por pantalla | El POS es el centro; un solo CTA primario; el resto, texto o icono |
| **Peso** | 100% verde: estado, marca, tarjeta y fondo comparten el mismo tono | Verde = marca y acción. Colores semánticos para método de pago, stock y errores |

---

## 2. Hallazgos por pantalla

### Shell (sidebar + topbar)
- **Duplicación de jerarquía**: el topbar dice "Dashboard" y la página dice "Resumen de hoy". Dos títulos, mismo nivel.
- **"Nueva venta" aparece 3 veces** en la misma vista (topbar, header de página, tarjeta de atajos).
- Los "atajos" del dashboard repiten exactamente la navegación del sidebar con otros nombres ("Mercadería" vs "Productos").
- El sidebar blanco compite con el contenido; la caja (lo más importante del día) no se ve desde ningún lado fijo.
- La navegación no muestra estado del local: abierto/cerrado, efectivo esperado, ventas de hoy.

### Dashboard
- 4 KPIs sueltos, sin comparación (¿estoy mejor que ayer?), sin tendencia.
- Gráfico "Últimos 7 días": sin ejes, sin valores, sin fecha; una línea que no se puede leer. El componente es un demo de Vercel (`valueLabel = "clicks"`, leyenda en inglés).
- "Atajos" ocupa 1/3 de la pantalla para algo que ya está en el sidebar.
- Últimas ventas: sin método de pago, sin productos, sin poder abrir la venta; hora en formato 12 h (`05:40 p. m.`).
- No hay una sola sugerencia accionable ("reponé X", "tu mejor hora es Y", "te falta efectivo en caja").

### Ventas / POS
- Un hero de marketing ("Escaneá. Enter. Cobrá.") ocupa el 40% del primer viewport en la pantalla de trabajo.
- El modal promete "las teclas 1–9 cargan productos" pero **no existe** esa implementación.
- Los métodos de pago se eligen antes de saber el total; no hay cálculo de **vuelto**, ni pago dividido, ni cliente.
- Carrito dentro de un bloque gris verdoso: parece otra app.
- Cobrar cierra el modal y redirige; en un mostrador querés **encadenar ventas**.
- No hay productos frecuentes, ni "recientes", ni imágenes; el stock bajo no se avisa al vender.

### Historial
- 100 filas en un scroll infinito de 5.600 px: sin búsqueda, sin filtro de fecha, sin totales, sin paginación.
- Imposible encontrar "la venta de las 14:32 que me pidió el cliente".
- Cajero muestra nombre **y** email en cada fila: ruido.
- No hay detalle de venta (ítems, medio, descuento).

### Reportes
- 6 tarjetas apiladas en 2.374 px, sin pestañas, sin rango de fechas, sin exportar.
- "Ventas por día" está ordenado por total, no por fecha: el gráfico miente.
- "Métodos de pago" deja media tarjeta vacía para igualar la altura de al lado.
- Cero conclusiones: dice "cómo te están pagando" pero no "el 46% es efectivo", ni "tu mejor hora es 8:00", ni "estos 4 productos te frenan la venta".

### Caja
- **Error de concepto**: "Esperado en caja" suma apertura + **todas** las ventas, incluyendo débito, crédito, transferencia y Mercado Pago. El efectivo esperado debe ser apertura + ventas en efectivo (+ retiros/ingresos).
- No hay diferencia en vivo mientras escribís el monto contado: recién la ves después de cerrar.
- No hay historial de cierres (solo el último) ni movimientos de efectivo (retiro/ingreso), que en un kiosco pasan todos los días.
- "Cerrar caja" es un botón primario sin confirmación ni resumen previo.

### Productos
- 22 productos → paginado de 10 en 3 páginas. Para un catálogo chico es fricción.
- Ordenamiento activo en las 8 columnas (flechas en cada header): ruido.
- El badge de stock bajo muestra solo el número (`5`) en rojo: no dice "bajo" ni cuánto falta.
- La "Auditoría de productos" vive acá abajo, aunque ya existe una pantalla Actividad.
- "Rápida" como nombre de columna; debería ser una acción (estrella) no una columna.

### Actividad
- Tres tablas vacías de 300 px cada una: pantalla de esqueletos. Debe ser una línea de tiempo única con filtros.

### Transversal
- Formato de dinero: `$ 29.875,00` en todos lados; en tablas y tickets los centavos son ruido.
- Horas en 12 h con `p. m.`; un comercio argentino trabaja en 24 h.
- Sin modo oscuro real (las variables existen, no hay control).
- Sin estados de carga (skeleton) ni de error visibles; los `empty states` son texto centrado.
- Accesibilidad: badges de solo color, botones icono sin tooltip, foco visible débil sobre fondo verde.

---

## 3. Dirección de diseño: **Mostrador**

Un punto de venta no es un dashboard de SaaS: es una herramienta que se usa de pie, con apuro y con una mano. La referencia no es una landing, es **la caja registradora, el ticket impreso y la etiqueta de góndola**: números grandes, tinta oscura sobre papel, un solo acento que marca "acá se cobra".

**Decisiones**

1. **Shell oscuro, mesa clara.** El sidebar pasa a verde profundo (`#0F2407`) y el área de trabajo a papel (`#F4F6EF`). El contraste separa "dónde estoy" de "qué estoy haciendo"; el sidebar deja de competir con las tablas.
2. **Verde lima = acción y estado vivo, nada más.** Primario (`Cobrar`, `Nueva venta`), ítem activo del nav, punto de "caja abierta", y el número que importa. Todo lo demás es tinta y hairlines.
3. **Colores con significado.** Efectivo (lima), Débito (azul), Crédito (violeta), Transferencia (teal), Mercado Pago (celeste de marca), Anulado/diferencia (rojo), Stock bajo (ámbar). Un mismo código de color en POS, historial, caja y reportes.
4. **Tipografía con voz propia.** *Bricolage Grotesque* para títulos y cifras (ancha, con carácter, no es Inter), *Instrument Sans* para UI y *Geist Mono* solo para códigos de barras. Números siempre tabulares.
5. **Jerarquía de superficies.** Grafo de 3 niveles: panel blanco con hairline (no sombra), bloque de datos sin tarjeta, y **un** panel oscuro por pantalla para el dato que manda. Las sombras quedan solo para overlays.
6. **El dato manda.** Todo gráfico lleva ejes, valores y una frase de lectura. Toda tabla lleva total y filtros. Todo KPI lleva comparación contra el período anterior.
7. **Automatización silenciosa.** Un módulo de *insights* determinístico (SQL, sin costo de IA) que produce: reposición sugerida, mejor hora, mix de cobro, diferencia de caja, productos que se frenaron, y comparación con ayer. Aparece como "Lo que detectamos", en lenguaje de mostrador.

**Tipografía y escala**

| Rol | Fuente | Tamaño | Tracking |
|---|---|---|---|
| Título de página | Bricolage 700 | 30–34 px | −0.02em |
| Cifra héroe | Bricolage 700 | 44–56 px | −0.03em |
| Cifra de tarjeta | Bricolage 700 | 26–30 px | −0.02em |
| Cuerpo | Instrument Sans 400/500 | 14–15 px | 0 |
| Etiqueta | Instrument Sans 500 | 12 px | 0 |
| Código | Geist Mono | 12–13 px | 0 |

**Radios**: paneles 16 px · controles 10 px · pills solo para chips y estados.

---

## 4. Plan de iteraciones

**Iteración 1 — Fundamentos** (esta entrega)
Tokens, tipografía, formato de moneda/hora, shell oscuro con estado de caja, panel de insights, charts con ejes, primitivas de tabla/estado.

**Iteración 2 — Mostrador**
POS v2: favoritos 1–9 visibles, buscador con foco permanente, ticket con steppers, efectivo recibido → vuelto, cobro sin cerrar el modal, aviso de stock.

**Iteración 3 — Lectura**
Dashboard y Reportes con pestañas, rango de fechas, deltas y frases de lectura. Historial con filtros, agrupación por día y detalle de venta. Caja con efectivo real.

**Iteración 4 — Automatización**
Reposición con un clic, cierre de caja asistido, alertas de stock en el POS, exportación CSV/ARCA-ready.

---

## 5. Criterio de aceptación

- La pantalla de venta permite cobrar sin mouse (teclado y lector) y sin cerrar el flujo.
- Cualquier gráfico se entiende sin hover: ejes, unidades y al menos un valor visible.
- El efectivo esperado de caja coincide con apertura + ventas en efectivo.
- Ninguna vista repite el mismo CTA más de una vez.
- Contraste AA en texto sobre papel y sobre verde profundo; foco visible; `prefers-reduced-motion` respetado.
