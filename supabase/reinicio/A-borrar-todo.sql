-- Hey Cotillón! · Reinicio TOTAL (no se puede deshacer)
-- Borra: pedidos, historial de stock, precios y costos, registro "sin stock" (estadísticas en 0),
--        productos y categorías. Los números de pedido vuelven a empezar en 1.
-- Conserva: usuarios, permisos y Configuración (nombre de la tienda, WhatsApp).
-- Las fotos se borran aparte, desde Storage (ver instrucciones).
begin;
truncate table
  public.orders,
  public.stock_movements,
  public.price_history,
  public.cost_history,
  public.stock_demand,
  public.product_presentations,
  public.products,
  public.categories
restart identity cascade;
commit;

select
  (select count(*) from public.products)   as productos,
  (select count(*) from public.categories) as categorias,
  (select count(*) from public.orders)     as pedidos;
