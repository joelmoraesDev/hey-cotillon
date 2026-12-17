-- =====================================================================
-- Tienda del cotillón: esquema completo para Supabase (Postgres)
-- Pegar entero en Supabase > SQL Editor > New query > Run.
-- Se puede volver a ejecutar sin romper nada (idempotente).
-- =====================================================================

-- ---------- Perfiles y permisos ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text not null default 'cliente' check (role in ('cliente', 'staff', 'admin')),
  created_at timestamptz not null default now()
);

-- Personas autorizadas por el dueño: cuando crean su cuenta con ese email, reciben el permiso
create table if not exists public.staff_invites (
  email text primary key,
  role text not null default 'staff' check (role in ('staff', 'admin')),
  created_at timestamptz not null default now()
);

-- Crea un perfil automáticamente cuando se registra un usuario (con permiso si estaba autorizado)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_role text;
begin
  select role into v_role from staff_invites where email = lower(new.email);
  insert into public.profiles (id, email, role) values (new.id, new.email, coalesce(v_role, 'cliente'))
  on conflict (id) do nothing;
  delete from staff_invites where email = lower(new.email);
  return new;
end $$;

-- Si alguien cambia su email, se actualiza en su perfil
create or replace function public.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end $$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email) execute function public.handle_user_email_change();

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ¿El usuario actual es el dueño o tiene permiso?
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('staff', 'admin'));
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- ---------- Configuración de la tienda (una sola fila) ----------
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  store_name text not null default 'Hey Cotillón!',
  whatsapp_number text not null default '5493411234567', -- número de ejemplo: cambiarlo desde el panel
  welcome_message text not null default 'Globos, velas, decoración y todo para tu fiesta',
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- ---------- Categorías ----------
create table if not exists public.categories (
  id bigint generated always as identity primary key,
  name text not null unique,
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Productos ----------
create table if not exists public.products (
  id bigint generated always as identity primary key,
  category_id bigint references public.categories(id) on delete set null,
  name text not null,
  description text not null default '',
  price numeric(12,2) not null default 0 check (price >= 0),
  stock int not null default 0,
  image_url text,
  image_path text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists products_category_idx on public.products(category_id);

-- ---------- Historial de precios ----------
create table if not exists public.price_history (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products(id) on delete cascade,
  old_price numeric(12,2),
  new_price numeric(12,2) not null,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);
create index if not exists price_history_product_idx on public.price_history(product_id, changed_at desc);

-- ---------- Movimientos de stock (trazabilidad + ventas) ----------
-- quantity es con signo: negativo = sale stock, positivo = entra stock.
create table if not exists public.stock_movements (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products(id) on delete cascade,
  type text not null check (type in ('alta', 'venta', 'ingreso', 'ajuste', 'devolucion')),
  quantity int not null,
  stock_before int not null,
  stock_after int not null,
  unit_price numeric(12,2),
  note text not null default '',
  order_id bigint,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists stock_movements_product_idx on public.stock_movements(product_id, created_at desc);
create index if not exists stock_movements_sales_idx on public.stock_movements(type, created_at);

-- ---------- Pedidos que llegan por WhatsApp ----------
create table if not exists public.orders (
  id bigint generated always as identity primary key,
  customer_name text not null default '',
  customer_note text not null default '',
  items jsonb not null,           -- [{product_id, name, price, quantity, subtotal}]
  total numeric(12,2) not null,
  status text not null default 'pendiente' check (status in ('pendiente', 'confirmado', 'cancelado')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null
);
create index if not exists orders_status_idx on public.orders(status, created_at desc);
-- Edición de pedidos pendientes (el cliente termina llevando otra cosa)
alter table public.orders add column if not exists original_items jsonb;
alter table public.orders add column if not exists original_total numeric(12,2);
alter table public.orders add column if not exists edited_at timestamptz;
alter table public.orders add column if not exists edited_by uuid references auth.users(id) on delete set null;
alter table public.orders add column if not exists edit_note text not null default '';

-- ---------- Demanda sin stock (ventas perdidas) ----------
-- Cada vez que un cliente llega al máximo disponible o consulta por un producto sin stock.
-- No guarda datos personales del cliente.
create table if not exists public.stock_demand (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products(id) on delete cascade,
  kind text not null check (kind in ('limite', 'sin_stock', 'consulta')),
  wanted int not null default 1,
  available int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists stock_demand_idx on public.stock_demand(created_at, product_id);

-- Quién hizo cada cambio (email), para leerlo fácil en el historial
alter table public.price_history add column if not exists actor text;
alter table public.stock_movements add column if not exists actor text;

-- ---------- Costos y presentaciones de venta ----------
-- El stock se lleva en la unidad más chica (1 vaso, 1 globo).
-- Unidad de compra: cómo lo compra el negocio (ej. "Caja x1.000" a $15.000 → costo por unidad $15).
alter table public.products add column if not exists purchase_name text not null default '';
alter table public.products add column if not exists purchase_qty int not null default 1 check (purchase_qty >= 1);
alter table public.products add column if not exists purchase_cost numeric(12,2) check (purchase_cost >= 0);
alter table public.products add column if not exists cost numeric(14,4)
  generated always as (round(purchase_cost / purchase_qty, 4)) stored;

-- Presentaciones de venta: comparten el stock del producto (un "Pack x20" descuenta 20 unidades)
create table if not exists public.product_presentations (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  quantity int not null default 1 check (quantity >= 1),
  price numeric(12,2) not null default 0 check (price >= 0),
  active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists product_presentations_product_idx on public.product_presentations(product_id);

-- Los productos que ya existían quedan con una sola presentación "Unidad" a su precio actual
insert into public.product_presentations (product_id, name, quantity, price)
  select p.id, 'Unidad', 1, p.price from public.products p
  where not exists (select 1 from public.product_presentations x where x.product_id = p.id);

-- Historial de precios por presentación
alter table public.price_history add column if not exists presentation_id bigint
  references public.product_presentations(id) on delete set null;
alter table public.price_history add column if not exists presentation_name text;

-- Historial de costos
create table if not exists public.cost_history (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products(id) on delete cascade,
  old_cost numeric(14,4),          -- costo por unidad
  new_cost numeric(14,4),
  purchase_name text not null default '',
  purchase_qty int not null default 1,
  old_purchase_cost numeric(12,2), -- costo de la unidad de compra
  new_purchase_cost numeric(12,2),
  note text not null default '',
  changed_by uuid references auth.users(id) on delete set null,
  actor text,
  changed_at timestamptz not null default now()
);
create index if not exists cost_history_product_idx on public.cost_history(product_id, changed_at desc);

-- Cada movimiento guarda el precio y el costo por unidad del momento (para calcular la ganancia)
do $$ begin
  if (select numeric_scale from information_schema.columns
      where table_schema = 'public' and table_name = 'stock_movements' and column_name = 'unit_price') <> 4 then
    alter table public.stock_movements alter column unit_price type numeric(14,4);
  end if;
end $$;
alter table public.stock_movements add column if not exists unit_cost numeric(14,4);
alter table public.stock_movements add column if not exists presentation_name text;

-- El stock nunca puede quedar negativo
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'products_stock_no_negativo') then
    alter table public.products add constraint products_stock_no_negativo check (stock >= 0) not valid;
  end if;
end $$;

create or replace function public.current_actor()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select email from profiles where id = auth.uid()), 'Sistema');
$$;

-- ---------- Triggers de trazabilidad ----------
-- Cada cambio de precio queda registrado; cada cambio de stock genera un movimiento.
-- El tipo de movimiento llega por la variable de sesión app.movement_type (si no, "ajuste").
create or replace function public.track_product_changes()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_type text := coalesce(nullif(current_setting('app.movement_type', true), ''), 'ajuste');
  v_note text := coalesce(current_setting('app.movement_note', true), '');
  v_order bigint := nullif(current_setting('app.movement_order', true), '')::bigint;
  v_pres text := nullif(current_setting('app.movement_presentation', true), '');
  v_price numeric := nullif(current_setting('app.movement_price', true), '')::numeric;
  -- en un trigger BEFORE la columna generada "cost" todavía no está calculada
  v_cost numeric(14,4) := round(new.purchase_cost / new.purchase_qty, 4);
  v_old_cost numeric(14,4);
begin
  -- Precio por unidad de referencia: el de la presentación más chica
  if v_price is null then
    select round(x.price / x.quantity, 4) into v_price from product_presentations x
      where x.product_id = new.id and x.active order by x.quantity, x.sort_order, x.id limit 1;
    v_price := coalesce(v_price, new.price);
  end if;

  if tg_op = 'INSERT' then
    if v_cost is not null then
      insert into cost_history (product_id, old_cost, new_cost, purchase_name, purchase_qty, old_purchase_cost, new_purchase_cost, note, changed_by, actor)
        values (new.id, null, v_cost, new.purchase_name, new.purchase_qty, null, new.purchase_cost, 'Alta del producto', auth.uid(), current_actor());
    end if;
    if new.stock <> 0 then
      insert into stock_movements (product_id, type, quantity, stock_before, stock_after, unit_price, unit_cost, note, created_by, actor)
        values (new.id, 'alta', new.stock, 0, new.stock, v_price, v_cost, 'Stock inicial', auth.uid(), current_actor());
    end if;
    return new;
  end if;

  if new.stock < 0 then
    raise exception 'No hay stock suficiente de "%": hay %, no puede quedar en %.', new.name, old.stock, new.stock;
  end if;
  new.updated_at := now();
  -- Los cambios de precio se registran por presentación (ver track_presentation_changes)
  if new.purchase_cost is distinct from old.purchase_cost or new.purchase_qty is distinct from old.purchase_qty then
    v_old_cost := round(old.purchase_cost / old.purchase_qty, 4);
    insert into cost_history (product_id, old_cost, new_cost, purchase_name, purchase_qty, old_purchase_cost, new_purchase_cost, note, changed_by, actor)
      values (new.id, v_old_cost, v_cost, new.purchase_name, new.purchase_qty, old.purchase_cost, new.purchase_cost,
        coalesce(nullif(current_setting('app.cost_note', true), ''), 'Edición del producto'), auth.uid(), current_actor());
  end if;
  if new.stock is distinct from old.stock then
    insert into stock_movements (product_id, type, quantity, stock_before, stock_after, unit_price, unit_cost, presentation_name, note, order_id, created_by, actor)
      values (new.id, v_type, new.stock - old.stock, old.stock, new.stock, v_price, v_cost, v_pres, v_note, v_order, auth.uid(), current_actor());
  end if;
  return new;
end $$;

-- Presentaciones: cada cambio de precio queda registrado y el precio "desde" del producto se mantiene al día
create or replace function public.track_presentation_changes()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_pid bigint := coalesce(new.product_id, old.product_id);
begin
  if tg_op = 'INSERT' then
    insert into price_history (product_id, presentation_id, presentation_name, old_price, new_price, changed_by, actor)
      values (new.product_id, new.id, new.name, null, new.price, auth.uid(), current_actor());
  elsif tg_op = 'UPDATE' and new.price is distinct from old.price then
    insert into price_history (product_id, presentation_id, presentation_name, old_price, new_price, changed_by, actor)
      values (new.product_id, new.id, new.name, old.price, new.price, auth.uid(), current_actor());
  end if;
  update products p set price = x.price
    from (select price from product_presentations where product_id = v_pid and active
          order by quantity, sort_order, id limit 1) x
    where p.id = v_pid and p.price is distinct from x.price;
  return null;
end $$;

-- Una presentación que ya se pidió o vendió no se borra: se oculta
create or replace function public.protect_presentation_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from orders o, jsonb_array_elements(o.items) i where (i->>'presentation_id')::bigint = old.id) then
    raise exception 'La presentación "%" ya tiene pedidos: ocultala en lugar de borrarla.', old.name;
  end if;
  return old;
end $$;

-- No se puede borrar un producto con historial (ventas, ingresos, ajustes, cambios de precio): se oculta
create or replace function public.protect_product_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from stock_movements where product_id = old.id and type <> 'alta')
     or exists (select 1 from price_history where product_id = old.id and old_price is not null)
     or exists (select 1 from cost_history where product_id = old.id and old_cost is not null)
     or exists (select 1 from orders o, jsonb_array_elements(o.items) i where (i->>'product_id')::bigint = old.id) then
    raise exception '"%" tiene historial (ventas, pedidos o cambios). Para que no se vea en el catálogo, desmarcá "Visible en el catálogo".', old.name;
  end if;
  return old;
end $$;
drop trigger if exists products_protect_history on public.products;
create trigger products_protect_history before delete on public.products
  for each row execute function public.protect_product_history();

drop trigger if exists products_track_insert on public.products;
create trigger products_track_insert after insert on public.products
  for each row execute function public.track_product_changes();
drop trigger if exists products_track_update on public.products;
create trigger products_track_update before update on public.products
  for each row execute function public.track_product_changes();
drop trigger if exists presentations_track on public.product_presentations;
create trigger presentations_track after insert or update or delete on public.product_presentations
  for each row execute function public.track_presentation_changes();
drop trigger if exists presentations_protect on public.product_presentations;
create trigger presentations_protect before delete on public.product_presentations
  for each row execute function public.protect_presentation_history();

-- ---------- Funciones (RPC) ----------

-- Registrar un movimiento de stock manual (venta en el local, ingreso de mercadería, ajuste, devolución).
-- Venta y devolución pueden indicar la presentación: p_quantity es la cantidad de esa presentación.
drop function if exists public.register_movement(bigint, text, int, text, bigint);
create or replace function public.register_movement(
  p_product_id bigint, p_type text, p_quantity int, p_note text default '', p_presentation_id bigint default null
) returns public.products language plpgsql security definer set search_path = public as $$
declare
  v_delta int;
  v_product public.products;
  v_pres public.product_presentations;
begin
  if not public.is_staff() then raise exception 'Sin permiso'; end if;
  if p_quantity is null or p_quantity = 0 then raise exception 'La cantidad no puede ser 0'; end if;
  v_delta := case p_type
    when 'venta' then -abs(p_quantity)
    when 'ingreso' then abs(p_quantity)
    when 'devolucion' then abs(p_quantity)
    when 'ajuste' then p_quantity
    else null end;
  if v_delta is null then raise exception 'Tipo de movimiento inválido: %', p_type; end if;

  perform set_config('app.movement_presentation', '', true);
  perform set_config('app.movement_price', '', true);
  if p_presentation_id is not null and p_type in ('venta', 'devolucion') then
    select * into v_pres from product_presentations where id = p_presentation_id and product_id = p_product_id;
    if not found then raise exception 'Presentación inexistente'; end if;
    v_delta := v_delta * v_pres.quantity;
    perform set_config('app.movement_presentation', abs(p_quantity) || ' x ' || v_pres.name, true);
    perform set_config('app.movement_price', round(v_pres.price / v_pres.quantity, 4)::text, true);
  end if;

  perform set_config('app.movement_type', p_type, true);
  perform set_config('app.movement_note', coalesce(p_note, ''), true);
  perform set_config('app.movement_order', '', true);
  update products set stock = stock + v_delta where id = p_product_id returning * into v_product;
  if not found then raise exception 'Producto inexistente'; end if;
  perform set_config('app.movement_type', '', true);
  perform set_config('app.movement_note', '', true);
  perform set_config('app.movement_presentation', '', true);
  perform set_config('app.movement_price', '', true);
  return v_product;
end $$;

-- Ingreso de mercadería en unidades de compra (cajas, bolsas) y/o unidades sueltas, con costo opcional.
-- p_reprice = true mantiene el recargo: los precios de todas las presentaciones cambian en la misma proporción que el costo.
create or replace function public.register_purchase(
  p_product_id bigint, p_packs int, p_units int, p_purchase_cost numeric default null,
  p_reprice boolean default false, p_note text default ''
) returns public.products language plpgsql security definer set search_path = public as $$
declare
  v_product public.products;
  v_units int;
  v_ratio numeric;
begin
  if not public.is_staff() then raise exception 'Sin permiso'; end if;
  select * into v_product from products where id = p_product_id for update;
  if not found then raise exception 'Producto inexistente'; end if;
  if coalesce(p_packs, 0) < 0 or coalesce(p_units, 0) < 0 then raise exception 'Las cantidades no pueden ser negativas'; end if;
  v_units := coalesce(p_packs, 0) * v_product.purchase_qty + coalesce(p_units, 0);
  if v_units = 0 and (p_purchase_cost is null or p_purchase_cost = v_product.purchase_cost) then
    raise exception 'Cargá cuánta mercadería entró';
  end if;
  if p_purchase_cost is not null and p_purchase_cost < 0 then raise exception 'El costo no puede ser negativo'; end if;

  if p_purchase_cost is not null and p_purchase_cost is distinct from v_product.purchase_cost then
    perform set_config('app.cost_note', 'Ingreso de mercadería' || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end, true);
    update products set purchase_cost = p_purchase_cost where id = p_product_id;
    perform set_config('app.cost_note', '', true);
    if p_reprice and coalesce(v_product.purchase_cost, 0) > 0 then
      v_ratio := p_purchase_cost / v_product.purchase_cost;
      update product_presentations set price = case when price * v_ratio >= 100 then round(price * v_ratio, 0) else round(price * v_ratio, 2) end
        where product_id = p_product_id and active;
    end if;
  end if;

  if v_units > 0 then
    perform set_config('app.movement_type', 'ingreso', true);
    perform set_config('app.movement_note', coalesce(p_note, ''), true);
    perform set_config('app.movement_order', '', true);
    perform set_config('app.movement_presentation',
      case when coalesce(p_packs, 0) > 0 then p_packs || ' x ' || coalesce(nullif(v_product.purchase_name, ''), 'unidad de compra')
        || case when coalesce(p_units, 0) > 0 then ' + ' || p_units || ' sueltas' else '' end else '' end, true);
    perform set_config('app.movement_price', '', true);
    update products set stock = stock + v_units where id = p_product_id;
    perform set_config('app.movement_type', '', true);
    perform set_config('app.movement_note', '', true);
    perform set_config('app.movement_presentation', '', true);
  end if;
  select * into v_product from products where id = p_product_id;
  return v_product;
end $$;

-- Crear un pedido desde la web pública (cualquiera puede). Los precios se toman de la base, no del navegador.
-- Cada ítem: { product_id, presentation_id, quantity }. Sin presentation_id se usa la presentación más chica.
create or replace function public.create_order(p_items jsonb, p_customer_name text default '', p_note text default '')
returns public.orders language plpgsql security definer set search_path = public as $$
declare
  v_items jsonb := '[]'::jsonb;
  v_used jsonb := '{}'::jsonb;  -- unidades pedidas por producto (todas las presentaciones suman)
  v_total numeric(12,2) := 0;
  v_item jsonb;
  v_p public.products;
  v_x public.product_presentations;
  v_qty int;
  v_need int;
  v_order public.orders;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El carrito está vacío';
  end if;
  if jsonb_array_length(p_items) > 200 then raise exception 'Demasiados productos'; end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := greatest(1, least(9999, coalesce((v_item->>'quantity')::int, 1)));
    select * into v_p from products where id = (v_item->>'product_id')::bigint and active;
    continue when not found;
    if nullif(v_item->>'presentation_id', '') is not null then
      select * into v_x from product_presentations
        where id = (v_item->>'presentation_id')::bigint and product_id = v_p.id and active;
      if not found then
        raise exception 'Una presentación de "%" ya no está disponible. Actualizá el carrito.', v_p.name;
      end if;
    else
      select * into v_x from product_presentations where product_id = v_p.id and active
        order by quantity, sort_order, id limit 1;
      continue when not found;
    end if;
    v_need := coalesce((v_used->>v_p.id::text)::int, 0) + v_qty * v_x.quantity;
    if v_need > greatest(v_p.stock, 0) then
      raise exception 'Sin stock suficiente de "%": ya no quedan tantas unidades. Actualizá el carrito.', v_p.name;
    end if;
    v_used := v_used || jsonb_build_object(v_p.id::text, v_need);
    v_items := v_items || jsonb_build_object(
      'product_id', v_p.id, 'name', v_p.name, 'presentation_id', v_x.id, 'presentation', v_x.name,
      'units', v_x.quantity, 'price', v_x.price, 'quantity', v_qty, 'subtotal', v_x.price * v_qty);
    v_total := v_total + v_x.price * v_qty;
  end loop;
  if jsonb_array_length(v_items) = 0 then raise exception 'Ningún producto disponible'; end if;
  insert into orders (customer_name, customer_note, items, total)
    values (left(coalesce(p_customer_name, ''), 120), left(coalesce(p_note, ''), 1000), v_items, v_total)
    returning * into v_order;
  return v_order;
end $$;

-- Disponibilidad para el catálogo público: cuánto se puede agregar al carrito.
-- La web no muestra el número; solo lo usa para frenar el carrito y mostrar "sin stock".
create or replace function public.product_availability()
returns table (product_id bigint, available int) language sql stable security definer set search_path = public as $$
  select id, greatest(stock, 0) from products where active;
$$;

-- Registrar demanda sin stock (lo llama la web pública)
create or replace function public.log_stock_demand(p_product_id bigint, p_kind text, p_wanted int default 1)
returns void language plpgsql security definer set search_path = public as $$
declare v_stock int;
begin
  if p_kind not in ('limite', 'sin_stock', 'consulta') then return; end if;
  select stock into v_stock from products where id = p_product_id and active;
  if not found then return; end if;
  -- Freno simple contra abusos: como mucho 300 registros por minuto en total
  if (select count(*) from stock_demand where created_at > now() - interval '1 minute') >= 300 then return; end if;
  insert into stock_demand (product_id, kind, wanted, available)
    values (p_product_id, p_kind, greatest(1, least(coalesce(p_wanted, 1), 9999)), greatest(v_stock, 0));
end $$;

-- Resumen de demanda sin stock por producto (para el panel)
create or replace function public.stock_demand_summary(p_from timestamptz, p_to timestamptz)
returns table (product_id bigint, name text, category text, events bigint, queries bigint,
               max_wanted int, missing_units bigint, last_at timestamptz, stock int)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, c.name,
    count(*), count(*) filter (where d.kind = 'consulta'),
    max(d.wanted), sum(greatest(d.wanted - d.available, 1))::bigint, max(d.created_at), p.stock
  from stock_demand d
  join products p on p.id = d.product_id
  left join categories c on c.id = p.category_id
  where public.is_staff() and d.created_at >= p_from and d.created_at < p_to
  group by p.id, p.name, c.name, p.stock
  order by 4 desc, 8 desc;
$$;

-- Confirmar un pedido: descuenta stock de cada producto y lo cuenta como venta
-- (un "Pack x20" descuenta 20 unidades). La venta queda al precio del pedido y al costo del momento.
create or replace function public.confirm_order(p_order_id bigint)
returns public.orders language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders;
  v_item jsonb;
  v_need record;
  v_stock int;
  v_units int;
begin
  if not public.is_staff() then raise exception 'Sin permiso'; end if;
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v_order.status <> 'pendiente' then raise exception 'El pedido ya fue %', v_order.status; end if;

  -- Antes de descontar, se revisa que alcance el stock de todo el pedido (sumando todas las presentaciones)
  for v_need in
    select (i->>'product_id')::bigint as product_id, min(i->>'name') as name,
      sum((i->>'quantity')::int * coalesce((i->>'units')::int, 1)) as units
    from jsonb_array_elements(v_order.items) i group by 1
  loop
    select stock into v_stock from products where id = v_need.product_id for update;
    if v_stock < v_need.units then
      raise exception 'No alcanza el stock de "%" (hay %, el pedido pide %). Modificá el pedido o cargá stock antes de confirmar.',
        v_need.name, v_stock, v_need.units;
    end if;
  end loop;

  perform set_config('app.movement_type', 'venta', true);
  perform set_config('app.movement_note', 'Pedido #' || v_order.id, true);
  perform set_config('app.movement_order', v_order.id::text, true);
  for v_item in select * from jsonb_array_elements(v_order.items) loop
    v_units := coalesce((v_item->>'units')::int, 1);
    perform set_config('app.movement_price', round((v_item->>'price')::numeric / v_units, 4)::text, true);
    perform set_config('app.movement_presentation',
      case when v_item->>'presentation' is not null then (v_item->>'quantity') || ' x ' || (v_item->>'presentation') else '' end, true);
    update products set stock = stock - (v_item->>'quantity')::int * v_units
      where id = (v_item->>'product_id')::bigint;
  end loop;
  perform set_config('app.movement_type', '', true);
  perform set_config('app.movement_note', '', true);
  perform set_config('app.movement_order', '', true);
  perform set_config('app.movement_price', '', true);
  perform set_config('app.movement_presentation', '', true);

  update orders set status = 'confirmado', resolved_at = now(), resolved_by = auth.uid()
    where id = p_order_id returning * into v_order;
  return v_order;
end $$;

-- Modificar un pedido pendiente antes de confirmarlo: cambiar cantidades, quitar o agregar productos.
-- Se guarda lo que pidió el cliente originalmente para poder comparar.
-- Cada ítem: { product_id, presentation_id, quantity }.
create or replace function public.update_order_items(p_order_id bigint, p_items jsonb, p_note text default '')
returns public.orders language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders;
  v_items jsonb := '[]'::jsonb;
  v_total numeric(12,2) := 0;
  v_item jsonb;
  v_old jsonb;
  v_qty int;
  v_x public.product_presentations;
  v_name text;
  v_pres_id bigint;
begin
  if not public.is_staff() then raise exception 'Sin permiso'; end if;
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v_order.status <> 'pendiente' then raise exception 'Solo se pueden modificar pedidos pendientes'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El pedido tiene que tener al menos un producto (si no compró nada, cancelalo)';
  end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item->>'quantity')::int, 0);
    continue when v_qty <= 0;
    v_pres_id := nullif(v_item->>'presentation_id', '')::bigint;
    -- Si el producto (en esa presentación) ya estaba en el pedido se respeta el precio pactado; si es nuevo, el precio actual
    v_old := null;
    select e into v_old from jsonb_array_elements(v_order.items) e
      where (e->>'product_id')::bigint = (v_item->>'product_id')::bigint
        and nullif(e->>'presentation_id', '')::bigint is not distinct from v_pres_id
      limit 1;
    if v_old is not null then
      v_items := v_items || (v_old || jsonb_build_object('quantity', v_qty, 'subtotal', (v_old->>'price')::numeric * v_qty));
      v_total := v_total + (v_old->>'price')::numeric * v_qty;
    else
      select name into v_name from products where id = (v_item->>'product_id')::bigint;
      if not found then raise exception 'Producto inexistente'; end if;
      select * into v_x from product_presentations
        where product_id = (v_item->>'product_id')::bigint and (v_pres_id is null or id = v_pres_id)
        order by quantity, sort_order, id limit 1;
      if not found then raise exception 'Presentación inexistente'; end if;
      v_items := v_items || jsonb_build_object('product_id', (v_item->>'product_id')::bigint, 'name', v_name,
        'presentation_id', v_x.id, 'presentation', v_x.name, 'units', v_x.quantity,
        'price', v_x.price, 'quantity', v_qty, 'subtotal', v_x.price * v_qty);
      v_total := v_total + v_x.price * v_qty;
    end if;
  end loop;
  if jsonb_array_length(v_items) = 0 then
    raise exception 'El pedido tiene que tener al menos un producto (si no compró nada, cancelalo)';
  end if;
  update orders set
    original_items = coalesce(original_items, items),
    original_total = coalesce(original_total, total),
    items = v_items, total = v_total,
    edited_at = now(), edited_by = auth.uid(), edit_note = left(coalesce(p_note, ''), 500)
  where id = p_order_id returning * into v_order;
  return v_order;
end $$;

create or replace function public.cancel_order(p_order_id bigint)
returns public.orders language plpgsql security definer set search_path = public as $$
declare v_order public.orders;
begin
  if not public.is_staff() then raise exception 'Sin permiso'; end if;
  update orders set status = 'cancelado', resolved_at = now(), resolved_by = auth.uid()
    where id = p_order_id and status = 'pendiente' returning * into v_order;
  if not found then raise exception 'El pedido no está pendiente'; end if;
  return v_order;
end $$;

-- Ventas agrupadas por día, mes o año (hora de Argentina). Las devoluciones de clientes restan.
-- cost y revenue_costed solo cuentan las ventas que tienen costo cargado (para calcular la ganancia).
drop function if exists public.sales_by_period(timestamptz, timestamptz, text);
create or replace function public.sales_by_period(p_from timestamptz, p_to timestamptz, p_bucket text default 'day')
returns table (period text, units bigint, revenue numeric, cost numeric, revenue_costed numeric)
language sql stable security definer set search_path = public as $$
  select
    to_char(date_trunc(p_bucket, m.created_at at time zone 'America/Argentina/Buenos_Aires'),
      case p_bucket when 'hour' then 'YYYY-MM-DD HH24:00' when 'day' then 'YYYY-MM-DD' when 'month' then 'YYYY-MM' else 'YYYY' end) as period,
    sum(-m.quantity)::bigint as units,
    round(sum(-m.quantity * coalesce(m.unit_price, 0)), 2) as revenue,
    round(coalesce(sum(-m.quantity * m.unit_cost) filter (where m.unit_cost is not null), 0), 2) as cost,
    round(coalesce(sum(-m.quantity * coalesce(m.unit_price, 0)) filter (where m.unit_cost is not null), 0), 2) as revenue_costed
  from stock_movements m
  where public.is_staff() and m.type in ('venta', 'devolucion') and m.created_at >= p_from and m.created_at < p_to
  group by 1 order by 1;
$$;

-- Ranking de productos (incluye los que no vendieron nada, para ver los menos vendidos). Unidades en la unidad más chica.
drop function if exists public.product_ranking(timestamptz, timestamptz);
create or replace function public.product_ranking(p_from timestamptz, p_to timestamptz)
returns table (product_id bigint, name text, category text, units bigint, revenue numeric, stock int, cost numeric, revenue_costed numeric)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, c.name,
    coalesce(sum(-m.quantity), 0)::bigint,
    round(coalesce(sum(-m.quantity * coalesce(m.unit_price, 0)), 0), 2),
    p.stock,
    round(coalesce(sum(-m.quantity * m.unit_cost) filter (where m.unit_cost is not null), 0), 2),
    round(coalesce(sum(-m.quantity * coalesce(m.unit_price, 0)) filter (where m.unit_cost is not null), 0), 2)
  from products p
  left join categories c on c.id = p.category_id
  left join stock_movements m on m.product_id = p.id and m.type in ('venta', 'devolucion')
    and m.created_at >= p_from and m.created_at < p_to
  where public.is_staff() and p.active
  group by p.id, p.name, c.name, p.stock
  order by 4 desc, p.name;
$$;

-- ---------- Seguridad (Row Level Security) ----------
alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.price_history enable row level security;
alter table public.stock_movements enable row level security;
alter table public.orders enable row level security;
alter table public.stock_demand enable row level security;
alter table public.staff_invites enable row level security;
alter table public.product_presentations enable row level security;
alter table public.cost_history enable row level security;

drop policy if exists "perfil propio o admin" on public.profiles;
create policy "perfil propio o admin" on public.profiles for select using (id = auth.uid() or public.is_admin());
drop policy if exists "admin cambia roles" on public.profiles;
create policy "admin cambia roles" on public.profiles for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "invitaciones admin" on public.staff_invites;
create policy "invitaciones admin" on public.staff_invites for all using (public.is_admin()) with check (public.is_admin());
-- Nadie puede quitarse a sí mismo el permiso de dueño (para no quedar sin acceso)
create or replace function public.protect_own_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.id = auth.uid() and new.role is distinct from old.role then
    raise exception 'No podés cambiar tu propio permiso';
  end if;
  return new;
end $$;
drop trigger if exists profiles_protect_own_role on public.profiles;
create trigger profiles_protect_own_role before update on public.profiles
  for each row execute function public.protect_own_role();

drop policy if exists "settings publico" on public.settings;
create policy "settings publico" on public.settings for select using (true);
drop policy if exists "settings admin" on public.settings;
create policy "settings admin" on public.settings for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "categorias publicas" on public.categories;
create policy "categorias publicas" on public.categories for select using (active or public.is_staff());
drop policy if exists "categorias staff" on public.categories;
create policy "categorias staff" on public.categories for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists "productos publicos" on public.products;
create policy "productos publicos" on public.products for select using (active or public.is_staff());
drop policy if exists "productos staff" on public.products;
create policy "productos staff" on public.products for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists "presentaciones publicas" on public.product_presentations;
create policy "presentaciones publicas" on public.product_presentations for select
  using ((active and exists (select 1 from public.products p where p.id = product_id and p.active)) or public.is_staff());
drop policy if exists "presentaciones staff" on public.product_presentations;
create policy "presentaciones staff" on public.product_presentations for all using (public.is_staff()) with check (public.is_staff());
drop policy if exists "costos staff" on public.cost_history;
create policy "costos staff" on public.cost_history for select using (public.is_staff());

drop policy if exists "precios staff" on public.price_history;
create policy "precios staff" on public.price_history for select using (public.is_staff());
drop policy if exists "movimientos staff" on public.stock_movements;
create policy "movimientos staff" on public.stock_movements for select using (public.is_staff());
drop policy if exists "demanda staff" on public.stock_demand;
create policy "demanda staff" on public.stock_demand for select using (public.is_staff());
drop policy if exists "pedidos staff" on public.orders;
create policy "pedidos staff" on public.orders for select using (public.is_staff());

-- Permisos base explícitos (los proyectos nuevos de Supabase pueden no darlos solos).
-- La seguridad real la ponen las políticas RLS de arriba.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

-- Los clientes no ven el stock ni los costos: esas columnas se ocultan para usuarios anónimos.
revoke select on public.products from anon;
grant select (id, category_id, name, description, price, image_url, active, created_at, updated_at) on public.products to anon;

-- Funciones: solo create_order queda abierta al público
revoke execute on function public.register_movement(bigint, text, int, text, bigint) from public, anon;
revoke execute on function public.confirm_order(bigint) from public, anon;
revoke execute on function public.cancel_order(bigint) from public, anon;
revoke execute on function public.update_order_items(bigint, jsonb, text) from public, anon;
grant execute on function public.update_order_items(bigint, jsonb, text) to authenticated;
revoke execute on function public.sales_by_period(timestamptz, timestamptz, text) from public, anon;
revoke execute on function public.product_ranking(timestamptz, timestamptz) from public, anon;
grant execute on function public.register_movement(bigint, text, int, text, bigint) to authenticated;
revoke execute on function public.register_purchase(bigint, int, int, numeric, boolean, text) from public, anon;
grant execute on function public.register_purchase(bigint, int, int, numeric, boolean, text) to authenticated;
grant execute on function public.confirm_order(bigint) to authenticated;
grant execute on function public.cancel_order(bigint) to authenticated;
grant execute on function public.sales_by_period(timestamptz, timestamptz, text) to authenticated;
grant execute on function public.product_ranking(timestamptz, timestamptz) to authenticated;
grant execute on function public.create_order(jsonb, text, text) to anon, authenticated;
grant execute on function public.product_availability() to anon, authenticated;
grant execute on function public.log_stock_demand(bigint, text, int) to anon, authenticated;
revoke execute on function public.stock_demand_summary(timestamptz, timestamptz) from public, anon;
grant execute on function public.stock_demand_summary(timestamptz, timestamptz) to authenticated;

-- ---------- Imágenes (Supabase Storage) ----------
insert into storage.buckets (id, name, public) values ('productos', 'productos', true)
  on conflict (id) do nothing;

drop policy if exists "imagenes publicas" on storage.objects;
create policy "imagenes publicas" on storage.objects for select using (bucket_id = 'productos');
drop policy if exists "imagenes staff insert" on storage.objects;
create policy "imagenes staff insert" on storage.objects for insert with check (bucket_id = 'productos' and public.is_staff());
drop policy if exists "imagenes staff update" on storage.objects;
create policy "imagenes staff update" on storage.objects for update using (bucket_id = 'productos' and public.is_staff());
drop policy if exists "imagenes staff delete" on storage.objects;
create policy "imagenes staff delete" on storage.objects for delete using (bucket_id = 'productos' and public.is_staff());

-- ---------- Backup ----------
-- 1) Botón "Descargar backup" en Configuración (solo el dueño): export_backup()
-- 2) Copia semanal a Google Drive: un script de Google (Apps Script) en la cuenta de quien la activa
--    llama a export_backup_auto(clave). La clave se genera desde el panel; generar una nueva anula la anterior,
--    así se puede pasar la copia a otra cuenta de Drive (por ejemplo, al ceder la tienda).
create table if not exists public.backup_config (
  id int primary key default 1 check (id = 1),
  key_hash text,                 -- sha256 de la clave (la clave en sí no se guarda)
  key_created_at timestamptz,
  key_created_by text,
  drive_account text,            -- cuenta de Google que hizo la última copia automática
  last_auto_backup_at timestamptz
);
insert into public.backup_config (id) values (1) on conflict (id) do nothing;
alter table public.backup_config enable row level security;
-- Sin políticas y sin permisos: solo se lee desde las funciones de abajo
revoke all on public.backup_config from anon, authenticated;

-- Foto completa de los datos del negocio (sin imágenes; incluye el link de cada imagen)
create or replace function public.backup_snapshot()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'formato', 'hey-cotillon-backup',
    'version', 1,
    'generado', now(),
    'configuracion', (select to_jsonb(s) from settings s where s.id = 1),
    'categorias', coalesce((select jsonb_agg(to_jsonb(c) order by c.sort_order, c.name) from categories c), '[]'::jsonb),
    'productos', coalesce((
      select jsonb_agg(
        to_jsonb(p) || jsonb_build_object(
          'categoria', (select c.name from categories c where c.id = p.category_id),
          'presentaciones', coalesce((
            select jsonb_agg(
              to_jsonb(x) || jsonb_build_object(
                'costo', round(p.cost * x.quantity, 2),
                'ganancia', round(x.price - p.cost * x.quantity, 2),
                'margen_pct', case when x.price > 0 then round((x.price - p.cost * x.quantity) / x.price * 100, 2) end,
                'recargo_pct', case when p.cost > 0 then round((x.price / (p.cost * x.quantity) - 1) * 100, 2) end
              ) order by x.quantity, x.sort_order, x.id)
            from product_presentations x where x.product_id = p.id), '[]'::jsonb)
        ) order by p.id)
      from products p), '[]'::jsonb),
    'movimientos_stock', coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from stock_movements m), '[]'::jsonb),
    'historial_precios', coalesce((select jsonb_agg(to_jsonb(h) order by h.id) from price_history h), '[]'::jsonb),
    'historial_costos', coalesce((select jsonb_agg(to_jsonb(h) order by h.id) from cost_history h), '[]'::jsonb),
    'pedidos', coalesce((select jsonb_agg(to_jsonb(o) order by o.id) from orders o), '[]'::jsonb),
    'demanda_sin_stock', coalesce((select jsonb_agg(to_jsonb(d) order by d.id) from stock_demand d), '[]'::jsonb),
    'usuarios', coalesce((select jsonb_agg(jsonb_build_object('email', u.email, 'permiso', u.role, 'creado', u.created_at) order by u.created_at) from profiles u), '[]'::jsonb),
    'autorizados_sin_cuenta', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at) from staff_invites i), '[]'::jsonb)
  );
$$;

create or replace function public.export_backup()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Solo el dueño puede descargar el backup'; end if;
  return public.backup_snapshot();
end $$;

create or replace function public.export_backup_auto(p_key text, p_account text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_hash text;
begin
  select key_hash into v_hash from backup_config where id = 1;
  if v_hash is null or p_key is null or encode(sha256(convert_to(p_key, 'UTF8')), 'hex') <> v_hash then
    raise exception 'Clave de backup inválida: generá el código de nuevo desde Configuración';
  end if;
  update backup_config set last_auto_backup_at = now(), drive_account = nullif(left(coalesce(p_account, ''), 200), '') where id = 1;
  return public.backup_snapshot();
end $$;

-- Genera una clave nueva (y anula la anterior). Se muestra una sola vez, dentro del código para Google Drive.
create or replace function public.new_backup_key()
returns text language plpgsql security definer set search_path = public as $$
declare v_key text;
begin
  if not public.is_admin() then raise exception 'Solo el dueño puede configurar el backup'; end if;
  v_key := 'hcb_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  update backup_config set key_hash = encode(sha256(convert_to(v_key, 'UTF8')), 'hex'),
    key_created_at = now(), key_created_by = public.current_actor(), drive_account = null, last_auto_backup_at = null
  where id = 1;
  return v_key;
end $$;

-- Desactiva la copia automática (el script deja de poder leer los datos)
create or replace function public.disable_backup_key()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Solo el dueño puede configurar el backup'; end if;
  update backup_config set key_hash = null, key_created_at = null, key_created_by = null, drive_account = null, last_auto_backup_at = null where id = 1;
end $$;

create or replace function public.backup_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Solo el dueño puede ver el backup'; end if;
  return (select jsonb_build_object('active', key_hash is not null, 'key_created_at', key_created_at, 'key_created_by', key_created_by,
    'drive_account', drive_account, 'last_auto_backup_at', last_auto_backup_at) from backup_config where id = 1);
end $$;

revoke execute on function public.backup_snapshot() from public, anon, authenticated;
revoke execute on function public.export_backup() from public, anon;
grant execute on function public.export_backup() to authenticated;
revoke execute on function public.export_backup_auto(text, text) from public;
grant execute on function public.export_backup_auto(text, text) to anon, authenticated;
revoke execute on function public.new_backup_key() from public, anon;
grant execute on function public.new_backup_key() to authenticated;
revoke execute on function public.disable_backup_key() from public, anon;
grant execute on function public.disable_backup_key() to authenticated;
revoke execute on function public.backup_status() from public, anon;
grant execute on function public.backup_status() to authenticated;
