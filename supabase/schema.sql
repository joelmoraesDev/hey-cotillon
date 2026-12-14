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
begin
  if tg_op = 'INSERT' then
    insert into price_history (product_id, old_price, new_price, changed_by, actor)
      values (new.id, null, new.price, auth.uid(), current_actor());
    if new.stock <> 0 then
      insert into stock_movements (product_id, type, quantity, stock_before, stock_after, unit_price, note, created_by, actor)
        values (new.id, 'alta', new.stock, 0, new.stock, new.price, 'Stock inicial', auth.uid(), current_actor());
    end if;
    return new;
  end if;

  if new.stock < 0 then
    raise exception 'No hay stock suficiente de "%": hay %, no puede quedar en %.', new.name, old.stock, new.stock;
  end if;
  new.updated_at := now();
  if new.price is distinct from old.price then
    insert into price_history (product_id, old_price, new_price, changed_by, actor)
      values (new.id, old.price, new.price, auth.uid(), current_actor());
  end if;
  if new.stock is distinct from old.stock then
    insert into stock_movements (product_id, type, quantity, stock_before, stock_after, unit_price, note, order_id, created_by, actor)
      values (new.id, v_type, new.stock - old.stock, old.stock, new.stock, new.price, v_note, v_order, auth.uid(), current_actor());
  end if;
  return new;
end $$;

-- No se puede borrar un producto con historial (ventas, ingresos, ajustes, cambios de precio): se oculta
create or replace function public.protect_product_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from stock_movements where product_id = old.id and type <> 'alta')
     or (select count(*) from price_history where product_id = old.id) > 1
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

-- ---------- Funciones (RPC) ----------

-- Registrar un movimiento de stock manual (venta en el local, ingreso de mercadería, ajuste, devolución)
create or replace function public.register_movement(
  p_product_id bigint, p_type text, p_quantity int, p_note text default ''
) returns public.products language plpgsql security definer set search_path = public as $$
declare
  v_delta int;
  v_product public.products;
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

  perform set_config('app.movement_type', p_type, true);
  perform set_config('app.movement_note', coalesce(p_note, ''), true);
  perform set_config('app.movement_order', '', true);
  update products set stock = stock + v_delta where id = p_product_id returning * into v_product;
  if not found then raise exception 'Producto inexistente'; end if;
  perform set_config('app.movement_type', '', true);
  perform set_config('app.movement_note', '', true);
  return v_product;
end $$;

-- Crear un pedido desde la web pública (cualquiera puede). Los precios se toman de la base, no del navegador.
create or replace function public.create_order(p_items jsonb, p_customer_name text default '', p_note text default '')
returns public.orders language plpgsql security definer set search_path = public as $$
declare
  v_items jsonb := '[]'::jsonb;
  v_total numeric(12,2) := 0;
  v_item jsonb;
  v_p public.products;
  v_qty int;
  v_order public.orders;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El carrito está vacío';
  end if;
  if jsonb_array_length(p_items) > 200 then raise exception 'Demasiados productos'; end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := greatest(1, least(9999, coalesce((v_item->>'quantity')::int, 1)));
    select * into v_p from products where id = (v_item->>'product_id')::bigint and active;
    if found and v_qty > greatest(v_p.stock, 0) then
      raise exception 'Sin stock suficiente de "%": ya no quedan tantas unidades. Actualizá el carrito.', v_p.name;
    end if;
    if found then
      v_items := v_items || jsonb_build_object(
        'product_id', v_p.id, 'name', v_p.name, 'price', v_p.price,
        'quantity', v_qty, 'subtotal', v_p.price * v_qty);
      v_total := v_total + v_p.price * v_qty;
    end if;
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
create or replace function public.confirm_order(p_order_id bigint)
returns public.orders language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders;
  v_item jsonb;
begin
  if not public.is_staff() then raise exception 'Sin permiso'; end if;
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v_order.status <> 'pendiente' then raise exception 'El pedido ya fue %', v_order.status; end if;

  -- Antes de descontar, se revisa que alcance el stock de todo el pedido
  for v_item in select * from jsonb_array_elements(v_order.items) loop
    if (select stock from products where id = (v_item->>'product_id')::bigint) < (v_item->>'quantity')::int then
      raise exception 'No alcanza el stock de "%" (hay %, el pedido pide %). Modificá el pedido o cargá stock antes de confirmar.',
        v_item->>'name', (select stock from products where id = (v_item->>'product_id')::bigint), v_item->>'quantity';
    end if;
  end loop;

  perform set_config('app.movement_type', 'venta', true);
  perform set_config('app.movement_note', 'Pedido #' || v_order.id, true);
  perform set_config('app.movement_order', v_order.id::text, true);
  for v_item in select * from jsonb_array_elements(v_order.items) loop
    update products set stock = stock - (v_item->>'quantity')::int
      where id = (v_item->>'product_id')::bigint;
  end loop;
  -- La venta se registra al precio del pedido, no al precio actual
  update stock_movements m set unit_price = (i->>'price')::numeric
    from jsonb_array_elements(v_order.items) i
    where m.order_id = v_order.id and m.product_id = (i->>'product_id')::bigint;
  perform set_config('app.movement_type', '', true);
  perform set_config('app.movement_note', '', true);
  perform set_config('app.movement_order', '', true);

  update orders set status = 'confirmado', resolved_at = now(), resolved_by = auth.uid()
    where id = p_order_id returning * into v_order;
  return v_order;
end $$;

-- Modificar un pedido pendiente antes de confirmarlo: cambiar cantidades, quitar o agregar productos.
-- Se guarda lo que pidió el cliente originalmente para poder comparar.
create or replace function public.update_order_items(p_order_id bigint, p_items jsonb, p_note text default '')
returns public.orders language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders;
  v_items jsonb := '[]'::jsonb;
  v_total numeric(12,2) := 0;
  v_item jsonb;
  v_old jsonb;
  v_qty int;
  v_price numeric(12,2);
  v_name text;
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
    -- Si el producto ya estaba en el pedido se respeta el precio pactado; si es nuevo, el precio actual
    select e into v_old from jsonb_array_elements(v_order.items) e
      where (e->>'product_id')::bigint = (v_item->>'product_id')::bigint limit 1;
    if v_old is not null then
      v_price := (v_old->>'price')::numeric; v_name := v_old->>'name';
    else
      select price, name into v_price, v_name from products where id = (v_item->>'product_id')::bigint;
      if not found then raise exception 'Producto inexistente'; end if;
    end if;
    v_items := v_items || jsonb_build_object('product_id', (v_item->>'product_id')::bigint, 'name', v_name,
      'price', v_price, 'quantity', v_qty, 'subtotal', v_price * v_qty);
    v_total := v_total + v_price * v_qty;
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
create or replace function public.sales_by_period(p_from timestamptz, p_to timestamptz, p_bucket text default 'day')
returns table (period text, units bigint, revenue numeric) language sql stable security definer set search_path = public as $$
  select
    to_char(date_trunc(p_bucket, m.created_at at time zone 'America/Argentina/Buenos_Aires'),
      case p_bucket when 'hour' then 'YYYY-MM-DD HH24:00' when 'day' then 'YYYY-MM-DD' when 'month' then 'YYYY-MM' else 'YYYY' end) as period,
    sum(-m.quantity)::bigint as units,
    sum(-m.quantity * coalesce(m.unit_price, 0)) as revenue
  from stock_movements m
  where public.is_staff() and m.type in ('venta', 'devolucion') and m.created_at >= p_from and m.created_at < p_to
  group by 1 order by 1;
$$;

-- Ranking de productos (incluye los que no vendieron nada, para ver los menos vendidos)
create or replace function public.product_ranking(p_from timestamptz, p_to timestamptz)
returns table (product_id bigint, name text, category text, units bigint, revenue numeric, stock int)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, c.name,
    coalesce(sum(-m.quantity), 0)::bigint,
    coalesce(sum(-m.quantity * coalesce(m.unit_price, 0)), 0),
    p.stock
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

-- Los clientes no ven el stock: la columna se oculta para usuarios anónimos.
revoke select on public.products from anon;
grant select (id, category_id, name, description, price, image_url, active, created_at, updated_at) on public.products to anon;

-- Funciones: solo create_order queda abierta al público
revoke execute on function public.register_movement(bigint, text, int, text) from public, anon;
revoke execute on function public.confirm_order(bigint) from public, anon;
revoke execute on function public.cancel_order(bigint) from public, anon;
revoke execute on function public.update_order_items(bigint, jsonb, text) from public, anon;
grant execute on function public.update_order_items(bigint, jsonb, text) to authenticated;
revoke execute on function public.sales_by_period(timestamptz, timestamptz, text) from public, anon;
revoke execute on function public.product_ranking(timestamptz, timestamptz) from public, anon;
grant execute on function public.register_movement(bigint, text, int, text) to authenticated;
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
