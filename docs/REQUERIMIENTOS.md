# Hey Cotillón! · Requerimientos del proyecto

Tienda web para un negocio de cotillón (artículos de fiesta) de Rosario, Argentina.
Los clientes arman un carrito desde el catálogo y lo envían por WhatsApp al negocio; no hay pago online.
El dueño administra productos, stock, pedidos y estadísticas desde un panel privado.

**Stack:** React 19 + Vite · Supabase (PostgreSQL, Auth, Storage, RLS) · Recharts · Netlify.

---

## 1. Contexto y objetivo

El negocio vendía por WhatsApp y mostraba los productos con fotos sueltas. El objetivo fue:

- Tener un **catálogo online** siempre actualizado, con categorías, precios e imágenes.
- Que el cliente arme su pedido solo y lo mande **por WhatsApp**, sin pagar en la web.
- Darle al dueño **control de stock con trazabilidad** y **estadísticas de ventas**.
- Mantener **costo cero** de infraestructura (planes gratuitos).

### Roles

| Rol | Quién es | Qué puede hacer |
|---|---|---|
| Cliente | Cualquier visitante, sin cuenta | Ver catálogo y categorías, armar el carrito y enviarlo por WhatsApp |
| Personal con permiso | Empleado autorizado por el dueño | Cargar y editar productos, categorías, stock y pedidos |
| Dueño (admin) | El dueño del negocio | Todo lo anterior + configuración, permisos de usuarios y número de WhatsApp |

---

## 2. Requerimientos funcionales

### 2.1 Catálogo (clientes)

- **RF-01** Ver el catálogo de productos con imagen, nombre, descripción y precio.
- **RF-02** Filtrar por categoría y buscar por nombre.
- **RF-03** Los clientes no ven la cantidad de stock. Un producto sin stock se muestra con la etiqueta "Sin stock".
- **RF-04** Los productos ocultos y las categorías inactivas no aparecen en el catálogo.
- **RF-05** La tienda no muestra ningún acceso al panel. El personal entra escribiendo `/login`.

### 2.2 Carrito y envío por WhatsApp

- **RF-06** Agregar productos al carrito, cambiar cantidades y quitarlos. El carrito se guarda en el navegador.
- **RF-07** El carrito no permite superar el stock disponible. Al llegar al máximo se muestra el aviso *"🎈 ¡Ya tenés todas las unidades que nos quedan de este producto!"* con el link *"¿Necesitás más? Consultanos"*.
- **RF-08** Ese link abre WhatsApp en el momento con **todo el carrito** más una sección **"🔍 Consulta de stock"** sobre el producto que llegó al límite.
- **RF-09** Los productos sin stock tienen el botón "🔔 Consultar cuándo hay", que suma la consulta al pedido.
- **RF-10** El botón "Enviar pedido por WhatsApp" arma **un solo mensaje** con:
  - productos, cantidades, subtotales, total y unidades;
  - las consultas de stock;
  - nombre y comentario del cliente.
- **RF-11** El mensaje tiene estilo festivo (emojis 🎉🎈🛍️, negritas, separadores) y se ve bien en el celular y en la compu.
- **RF-12** Antes de enviar se vuelve a verificar el stock. Si bajó, el carrito se ajusta y se avisa al cliente.
- **RF-13** Cada envío queda registrado como **pedido pendiente**, con un número de pedido que aparece en el mensaje.
- **RF-14** Al terminar se muestra una pantalla de éxito con las opciones "Abrir WhatsApp", "Abrir la app" y "Copiar mensaje".
- **RF-51** En el catálogo hay un **botón flotante de WhatsApp** abajo a la derecha, siempre visible aunque se haga scroll, para consultar sin agregar nada al carrito. Abre el chat con el número configurado y el mensaje *"¡Hola …! Quería hacer una consulta 🙋"*. En el celular se muestra solo el ícono y no tapa el carrito ni los botones del final de la página.

### 2.3 Productos y categorías (panel)

- **RF-15** Alta, edición y ocultamiento de productos: nombre, descripción, categoría, imagen, visibilidad, **costo de compra** y **presentaciones de venta** con su precio (ver 2.9).
- **RF-16** Subir, cambiar y quitar la imagen de un producto. Las imágenes se comprimen antes de subirlas.
- **RF-17** Crear, renombrar, ordenar y ocultar categorías.
- **RF-18** Un producto con historial (ventas, movimientos o cambios de precio) no se puede borrar; solo se oculta, para no perder trazabilidad.

### 2.4 Stock y trazabilidad

- **RF-19** Ver el stock de cada producto y registrar movimientos manuales:
  - venta en el local;
  - ingreso de mercadería;
  - devolución de cliente;
  - ajuste.
- **RF-20** Cada cambio de stock queda en un historial con:
  - tipo de movimiento;
  - cantidad;
  - stock antes y después;
  - precio de venta y **costo por unidad** de ese momento;
  - presentación vendida (si corresponde);
  - motivo;
  - pedido asociado;
  - fecha y usuario que lo hizo.
- **RF-21** Cada cambio de precio queda en un historial con presentación, precio anterior, precio nuevo, variación porcentual, fecha y usuario. Cada cambio de costo queda en un historial aparte (ver RF-46).
- **RF-22** El historial no se puede editar ni borrar, ni siquiera el dueño.
- **RF-23** El stock nunca puede quedar negativo.

### 2.5 Pedidos

- **RF-24** Lista de pedidos por estado: pendiente, confirmado o cancelado.
- **RF-25** **Modificar** un pedido pendiente antes de confirmarlo (cuando el cliente termina llevando otra cosa):
  - cambiar cantidades;
  - quitar o agregar productos;
  - dejar un motivo.
  Se respeta el precio pactado y se guarda el pedido original.
- **RF-26** **Confirmar** un pedido descuenta el stock y lo cuenta como venta. Si no alcanza el stock, la confirmación se bloquea con un aviso.
- **RF-27** **Cancelar** un pedido no toca el stock ni las estadísticas. Un pedido cancelado no se puede confirmar, y uno confirmado no se puede modificar.
- **RF-28** Los pedidos se conservan siempre, como historial comercial.

### 2.6 Estadísticas

- **RF-29** Ventas por **día** (por hora), **mes** (por día) o **año** (por mes), con gráficos de facturación, **ganancia** y unidades (ver RF-49).
- **RF-30** Ranking de productos **más vendidos** y **menos vendidos**, incluidos los que no se vendieron nada.
- **RF-31** Cuentan los pedidos confirmados y las ventas en el local. Las devoluciones restan; los pedidos cancelados no cuentan.

### 2.7 Demanda sin stock (ventas perdidas)

- **RF-32** Se registra, sin datos personales, cada vez que un cliente:
  - llega al máximo de un producto;
  - tiene que ajustar el carrito porque bajó el stock;
  - consulta por un producto agotado.
- **RF-33** Sección "Sin stock" en el panel con:
  - contador de los últimos 7 días;
  - filtros por período;
  - ranking y gráfico de lo que más faltó.
- **RF-34** Gráfico de "Ventas perdidas por falta de stock" en Estadísticas.

### 2.8 Usuarios y configuración

- **RF-35** El dueño configura el nombre de la tienda, el mensaje de bienvenida y el número de WhatsApp desde el panel, sin tocar código. El número acepta el formato argentino habitual y se normaliza solo.
- **RF-36** El dueño da permisos por email. Si la persona ya tiene cuenta, el permiso se aplica al instante. Si no, lo recibe al crear su cuenta.
- **RF-37** Nadie puede cambiar su propio permiso, así el dueño no se queda afuera por error.
- **RF-38** Cada usuario puede cambiar su email y su contraseña.

### 2.9 Presentaciones, costos y ganancia

Pedido por el negocio: saber a qué precio entra la mercadería, qué % le suman para vender y qué % de ganancia les queda; y poder fraccionar lo que compran (ej. vasos que vienen x1.000 y se venden sueltos o x20, globos sueltos o en bolsa).

**Unidad de stock y unidad de compra**

- **RF-39** El stock de cada producto se lleva siempre en la **unidad más chica** que se vende (1 vaso, 1 globo).
- **RF-40** Cada producto tiene una **unidad de compra** opcional: nombre (ej. "Caja x1.000"), cuántas unidades trae y cuánto cuesta. El sistema calcula el **costo por unidad** (ej. $15.000 / 1.000 = $15).

**Presentaciones de venta**

- **RF-41** Cada producto tiene **una o más presentaciones**: nombre, cuántas unidades descuenta y precio. Ej.: "Unidad" (1 vaso, $25) y "Pack x20" (20 vasos, $400). Un producto que no se fracciona tiene una sola presentación.
- **RF-42** Todas las presentaciones comparten el mismo stock: vender un "Pack x20" descuenta 20 unidades.
- **RF-43** Para cada presentación se ve y se puede editar:
  - el **recargo** (% sobre el costo): al cargarlo, el precio se calcula solo;
  - el **precio de venta**: al cambiarlo a mano, el recargo se recalcula;
  - la **ganancia** por venta en $ y el **margen** (% de ganancia sobre el precio de venta).
  Ejemplo: costo $15 por vaso, Pack x20 cuesta $300; con 33,3% de recargo se vende a $400; ganancia $100; margen 25%.
- **RF-44** Una presentación que ya se vendió no se borra: se oculta.

**Catálogo, carrito y WhatsApp**

- **RF-45** En el catálogo el cliente elige la presentación y ve su precio (y el precio por unidad en los packs). Solo se ofrecen las presentaciones que alcanzan con el stock disponible. El carrito, el pedido y el mensaje de WhatsApp indican la presentación (ej. "2 x Vasos descartables (Pack x20)"). Los clientes nunca ven costos, recargos ni ganancias.

**Ingreso de mercadería con costo**

- **RF-46** El ingreso de mercadería se carga en la unidad de compra y/o en unidades sueltas (ej. "2 cajas" → +2.000 vasos). Se puede cargar el **costo nuevo** de la unidad de compra y elegir entre:
  - **mantener el recargo**: todos los precios de venta se actualizan en la misma proporción que el costo;
  - **no tocar los precios**: baja el margen.
  Cada cambio de costo queda en un **historial de costos** (costo anterior, costo nuevo, variación, motivo, fecha y usuario) y cada cambio de precio que genere, en el historial de precios.
- **RF-47** La venta manual en el local también se registra por presentación (ej. "1 Pack x20").

**Ganancia en las estadísticas**

- **RF-48** Cada venta guarda el **costo por unidad del momento**, así la ganancia de ventas pasadas no cambia aunque después suba el costo.
- **RF-49** Estadísticas muestra para el período: facturación, **costo de lo vendido**, **ganancia** y **margen %**; gráfico de ganancia por día/mes/año; y en el detalle por producto: unidades, facturación, costo, ganancia y margen.
- **RF-50** Las ventas de productos sin costo cargado (o anteriores a cargar costos) no entran en el cálculo de ganancia, y la pantalla avisa cuánto se facturó sin costo.

---

## 3. Requerimientos no funcionales

### Seguridad

- **RNF-01** Toda la seguridad se aplica en la base de datos con **Row Level Security**, no solo en la interfaz.
  Un visitante anónimo no puede:
  - ver el stock, los pedidos, el historial o las estadísticas;
  - modificar precios, stock o productos;
  - ver costos, recargos, ganancias ni el historial de costos (columnas de costo ocultas por permisos de columna).
- **RNF-02** La columna `stock` está oculta para usuarios anónimos mediante permisos por columna. La disponibilidad se consulta con una función que solo informa cuánto se puede agregar.
- **RNF-03** Las operaciones críticas se hacen con funciones `security definer` que validan permisos y reglas de negocio de forma atómica:
  - crear, modificar, confirmar y cancelar pedidos;
  - registrar movimientos de stock e ingresos de mercadería con costo.
- **RNF-04** El pedido se crea con los precios de cada presentación tomados de la base de datos, no con los que envía el navegador, y se valida que el total de unidades de todas las presentaciones de un producto no supere el stock.
- **RNF-05** Quien crea una cuenta por su cuenta queda sin permisos hasta que el dueño lo autorice.
- **RNF-06** El registro de demanda tiene límite de frecuencia para evitar abuso.
- **RNF-07** En el frontend solo se usa la clave pública (publishable/anon). Las claves secretas nunca van al código.

### Integridad y trazabilidad

- **RNF-08** El historial de stock, de precios y de costos se genera con **triggers** de la base. No depende de que la interfaz lo registre.
- **RNF-09** Restricción `CHECK (stock >= 0)` y validación en triggers y en la interfaz.
- **RNF-10** La suma de los movimientos de un producto coincide siempre con su stock actual.
- **RNF-11** El script `schema.sql` es **idempotente**: se puede volver a correr sin perder datos.

### Usabilidad

- **RNF-12** Diseño **responsive** para celular, tablet y PC, sin scroll horizontal. El panel también funciona cómodo desde el celular.
- **RNF-13** Interfaz en español rioplatense, con mensajes de error claros y orientados a la acción. Por ejemplo: *"No alcanza el stock… Modificá el pedido o cargá stock antes de confirmar"*.
- **RNF-14** Identidad visual tomada del logo del negocio (turquesa, coral, amarillo, rosa, violeta, azul).
- **RNF-15** Los emojis del mensaje de WhatsApp se ven bien en todos los dispositivos. Por eso se usa `api.whatsapp.com` en el celular y WhatsApp Web en la compu, en lugar de `wa.me`, que los rompía en la compu.

### Costo, despliegue y mantenimiento

- **RNF-16** Costo cero: Supabase y Netlify en planes gratuitos.
- **RNF-17** Sitio estático (SPA) desplegable arrastrando una carpeta, sin servidor propio.
- **RNF-18** **Modo demo**: sin variables de entorno, la app funciona con datos de ejemplo guardados en el navegador. Sirve para mostrarla o probarla sin backend.
- **RNF-19** Scripts SQL para reiniciar los datos antes de entregar el sistema al cliente.

### Calidad

- **RNF-20** La lógica de negocio y la seguridad se verificaron con una batería de **71 pruebas** sobre PostgreSQL. Cubren:
  - permisos por rol y accesos anónimos;
  - el ciclo de vida de los pedidos;
  - el stock negativo;
  - la inmutabilidad del historial y las estadísticas.
  
  La actualización de presentaciones y costos sumó **55 pruebas** sobre PostgreSQL 16 (migración de una base con datos, presentaciones, stock compartido, ingresos con costo, recargo, ganancia, permisos e historial).
- **RNF-21** La interfaz se probó end-to-end con Playwright en PC, tablet y celular. La actualización de presentaciones y costos sumó **36 pruebas** end-to-end (catálogo, carrito, mensaje de WhatsApp, productos, ingreso, pedidos, historial, estadísticas y celular).
- **RNF-22** La actualización de la base es compatible hacia atrás: los productos existentes quedan con la presentación "Unidad" y los pedidos pendientes anteriores se pueden confirmar igual.

---

## 4. Evolución de los requerimientos

El proyecto se construyó de forma iterativa con el cliente. Estos fueron los pedidos que surgieron después de la primera versión:

| # | Pedido | Solución |
|---|---|---|
| 1 | Identidad del negocio (nombre y logo) | Paleta y diseño basados en el logo, ícono de la web |
| 2 | Mensaje de WhatsApp con estilo de cotillón | Emojis, negritas y separadores; se cambió `wa.me` porque rompía los emojis |
| 3 | El cliente compra distinto de lo que pidió | Modificar pedidos pendientes guardando el original |
| 4 | El carrito permitía superar el stock | Límite por stock con aviso amable y consulta por WhatsApp |
| 5 | Enterarse de la demanda aunque el cliente no envíe nada | Registro anónimo de demanda sin stock, con panel y gráfico |
| 6 | Un solo mensaje con todo el carrito y la consulta de stock | Formato unificado del mensaje |
| 7 | Cambiar email, contraseña y permisos | Sección Configuración con gestión de usuarios |
| 8 | Testeo final de lógica y trazabilidad | Stock nunca negativo, confirmación bloqueada sin stock, usuario en el historial, productos con historial no se borran, devoluciones restan ventas |
| 9 | Ocultar el acceso del dueño a los clientes | Se quitó el link; se entra por `/login` |
| 10 | Panel cómodo en el celular | Menú compacto en grilla |
| 11 | Saber el costo de la mercadería, el % de recargo y la ganancia | Costo por unidad de compra, recargo y margen por presentación, historial de costos y ganancia en estadísticas |
| 12 | Fraccionar lo que se compra (vasos x1.000, globos sueltos) | Presentaciones de venta con stock compartido en la unidad más chica |
| 13 | Consultar por WhatsApp sin armar un pedido | Botón flotante de WhatsApp en el catálogo |
| 14 | Panel cómodo en el celular con las columnas nuevas | Tablas del panel como tarjetas en pantallas chicas |

---

## 5. Fuera de alcance

- Pago online (la venta se cierra por WhatsApp).
- Envío automático de WhatsApp sin acción del cliente (requiere la API paga de WhatsApp Business).
- Reserva de stock para pedidos pendientes: el stock se descuenta al confirmar.
