-- Hey Cotillón! · Reinicio conservando productos y categorías (no se puede deshacer)
-- Pone el stock de todos los productos en 0 y borra: pedidos, historial de stock, precios y costos
-- y registro "sin stock" (estadísticas en 0). Los números de pedido vuelven a empezar en 1.
-- Conserva: productos (con foto, presentaciones, precios y costo), categorías, usuarios, permisos y Configuración.
begin;
update public.products set stock = 0 where stock <> 0;
truncate table
  public.orders,
  public.stock_movements,
  public.price_history,
  public.cost_history,
  public.stock_demand
restart identity;
commit;

select
  (select count(*) from public.products)           as productos,
  (select coalesce(sum(stock), 0) from public.products) as stock_total,
  (select count(*) from public.orders)             as pedidos;
