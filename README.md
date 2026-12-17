# Tienda del cotillón

Catálogo web con carrito que envía el pedido por WhatsApp, más un panel para el dueño
(productos, imágenes, precios, stock con historial, pedidos y estadísticas de ventas).

Para **Hey Cotillón!** Hecho con **React (Vite)** + **Supabase** (base de datos, login e imágenes). Hosting gratis en Netlify o Vercel.

📋 Requerimientos funcionales y no funcionales: [docs/REQUERIMIENTOS.md](docs/REQUERIMIENTOS.md)

📐 Modelado UML (casos de uso, clases, estados, secuencia, actividad y despliegue): [docs/UML.md](docs/UML.md)

## Qué hace

**Clientes (sin cuenta)**
- Ven el catálogo con fotos y precios, filtran por categoría y buscan.
- Arman el carrito y tocan **Enviar pedido por WhatsApp**: se abre WhatsApp (app en el celular, WhatsApp Web en la compu) con el detalle (productos, cantidades, precios, total, nombre y comentario) listo para mandar al dueño. No se paga en la web.
- Botón flotante de WhatsApp en el catálogo para consultar sin armar un pedido.
- No ven el stock.

**Dueño y usuarios con permiso (con login, en `/login` → `/admin`)**
- **Productos**: alta, edición, imagen (subir/cambiar/quitar), categoría, visible u oculto.
  - **Costo**: cómo se compra (ej. "Caja x1.000" a $15.000) y el costo por unidad que sale de ahí ($15).
  - **Presentaciones de venta**: una o varias por producto (ej. "Unidad" $25 y "Pack x20" $400), todas con el mismo stock (un pack descuenta 20). Para cada una se ve y se edita el **recargo** (% sobre el costo), el **precio** y la **ganancia** ($ y % de margen sobre la venta).
- **Stock**: ver el stock de cada producto (en unidades) y registrar ventas por presentación, ingresos de mercadería (en cajas y/o sueltas, con el costo nuevo y la opción de mantener el recargo actualizando los precios), devoluciones o ajustes.
- **Pedidos**: cada envío por WhatsApp queda como pedido pendiente; al confirmarlo se descuenta el stock y cuenta como venta.
- **Estadísticas**: ventas por día (por hora), mes (por día) o año (por mes), con facturación, costo de lo vendido, **ganancia** y **margen**, gráficos de facturación/ganancia/unidades y los más y menos vendidos.
- **Sin stock**: registro de cada vez que un cliente quiso más unidades de las que había o consultó por un producto agotado (sin datos personales), con ranking y gráfico de lo que más faltó. También aparece en Estadísticas como "ventas perdidas".
- **Historial**: trazabilidad de cada cambio de stock, de precio (por presentación) y de costo, con fecha y usuario.
- **Categorías**: crear, renombrar, ordenar, ocultar.
- **Configuración** (solo el dueño): nombre de la tienda, número de WhatsApp, permisos de usuarios y **copias de seguridad**.

## Probarlo ya (modo demo)

Sin configurar nada, la web funciona en **modo demo** con productos y ventas de ejemplo guardados en el navegador.
Para entrar al panel: cualquier email y contraseña `demo`.

```bash
npm install
npm run dev
```

Abrir http://localhost:5173

## Puesta en marcha real (unos 15 minutos)

1. **Crear el proyecto en Supabase**: entrar a https://supabase.com, crear cuenta y un proyecto nuevo (plan gratis, región São Paulo).
2. **Crear las tablas**: en el proyecto, ir a *SQL Editor* → *New query*, pegar todo el contenido de `supabase/schema.sql` y tocar *Run*.
3. **Crear el usuario del dueño**: *Authentication* → *Users* → *Add user* → *Create new user* (email y contraseña, marcar "Auto confirm").
4. **Darle permiso de dueño**: en *SQL Editor* ejecutar (cambiando el email):
   ```sql
   update public.profiles set role = 'admin' where email = 'dueno@ejemplo.com';
   ```
5. **Registro de cuentas**: dejá activado "Allow new users to sign up" (Authentication → Sign In / Providers). Es seguro: quien crea una cuenta por su cuenta queda **sin permiso** y no puede tocar nada; solo reciben permiso los emails que el dueño autoriza desde el panel.
6. **Conectar la web**: copiar `.env.example` como `.env` y completar con *Project Settings* → *API* (Project URL y la clave `anon` / publishable).
7. **Publicar**: subir el código a GitHub y crear el sitio en Netlify o Vercel apuntando al repo.
   - Comando de build: `npm run build` · Carpeta: `dist`
   - Variables de entorno: `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`
8. Entrar a `/login` (se escribe a mano al final del link: la tienda no muestra ningún acceso al panel a los clientes) con el usuario del dueño → **Configuración** → cargar el número de WhatsApp (ej. `5491112345678`) y el nombre de la tienda. Después crear categorías y productos.

### Sumar a alguien con permiso
En el panel → **Configuración** → *Usuarios y permisos*: escribir su email, elegir el permiso y tocar **Dar permiso**.
- Si esa persona ya tiene cuenta, el permiso se aplica al instante.
- Si no, queda autorizada: entra a `/login` → "Crear cuenta" con ese mismo email y recibe el permiso sola.
- Para sacarle el permiso, elegir "Sin permiso" en la lista. Nadie puede cambiar su propio permiso (así el dueño no se queda afuera por error).

### Cambiar el email o la contraseña
En **Configuración** → *Mi cuenta*. Para el email, Supabase manda un correo de confirmación y el cambio se aplica al confirmarlo.

## Actualizar una base que ya está andando

Cuando se agregan funciones nuevas, la base se actualiza volviendo a correr **todo** `supabase/schema.sql` en *SQL Editor* → *New query* → *Run*. Es seguro: no borra datos (se puede correr las veces que haga falta).
**Primero el SQL y después la web nueva**: la web nueva necesita las tablas nuevas.

Con la actualización de presentaciones y costos, cada producto existente queda con una presentación "Unidad" a su precio actual y sin costo cargado. Las ventas anteriores no tienen costo, así que no entran en la ganancia (Estadísticas lo avisa).

## Copias de seguridad

En **Configuración** → *Copias de seguridad* (solo el dueño):

- **Descargar backup**: baja un archivo `.json` con todos los datos del negocio (productos con presentaciones, costos, precios, márgenes y recargos, categorías, stock y movimientos, historial de precios y costos, pedidos, faltantes, usuarios y configuración). No incluye las imágenes, pero sí el link de cada una.
- **Copia automática a Google Drive**: todos los lunes a las 3 AM guarda en la carpeta *Backups Hey Cotillón* una subcarpeta con la fecha (ej. `2026-12-21`) con el archivo de datos y las imágenes de los productos. Se guardan las últimas 8 semanas; las más viejas van a la papelera de Drive.
  - Para activarla: *Activar en Google Drive* → el panel muestra un código → se pega en [script.google.com/create](https://script.google.com/create) con la cuenta de Google donde se quieren las copias → se ejecuta `instalar` y se da permiso una vez.
  - **Las copias van al Drive de la cuenta que la activa.** Para pasarlas a otra cuenta (por ejemplo, al ceder la tienda): *Conectar otra cuenta de Drive* y repetir los pasos con la cuenta nueva. La anterior deja de recibir copias al instante (conviene borrar su script en script.google.com para que no mande avisos de error).
  - El panel muestra en qué cuenta está activa y cuándo fue la última copia. Si un lunes falla, Google le manda un email al dueño de esa cuenta.

## Cómo se registran las ventas

- **Venta por WhatsApp**: el pedido queda pendiente en **Pedidos**. Si el cliente termina llevando menos, más u otra cosa, se toca *Modificar* (cambiar cantidades, quitar o agregar productos; queda guardado lo que pidió originalmente). Cuando se concreta, se toca *Confirmar venta* y se descuenta exactamente lo que quedó en el pedido.
- **Corrección manual**: el stock siempre se puede ajustar a mano en **Stock** (venta, ingreso, devolución o ajuste), y cada cambio queda en el historial.
- **Venta en el local**: en **Stock** → *− Venta* sobre el producto.
- Las dos cuentan en las estadísticas con el precio y el costo de ese momento: si después sube el costo, la ganancia de las ventas pasadas no cambia.
- *Ingreso*, *Devolución* y *Ajuste* cambian el stock pero no cuentan como venta.

## Estructura

```
supabase/schema.sql   tablas, seguridad (RLS), triggers de historial y funciones de estadísticas
src/lib/api.js        acceso a Supabase (o al modo demo si no hay .env)
src/lib/demo.js       modo demo en el navegador
src/pages/            catálogo, carrito, login
src/admin/            panel del dueño
```

## Seguridad
- Las reglas de la base (RLS) hacen que solo usuarios con permiso puedan modificar datos o ver stock, ventas e historial, aunque alguien manipule la web.
- Los precios de los pedidos se toman de la base, no del navegador.
- La clave `anon` de Supabase es pública por diseño; nunca pongas la clave `service_role` en la web.
