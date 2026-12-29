create or replace function public.orders_take_stock() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare it jsonb; pr public.products; q int;
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    if old.stock_held and new.stock_held then
      for it in select * from jsonb_array_elements(new.items) loop
        update public.products set inventory = inventory + greatest(1, (it->>'qty')::int), updated_at = now() where id = it->>'productId';
      end loop;
    end if;
    new.stock_held := false;
    return new;
  end if;
  if new.stock_held = false and new.status in ('processing','ready','shipped','completed') then
    for it in select * from jsonb_array_elements(new.items) loop
      q := greatest(1, (it->>'qty')::int);
      select * into pr from public.products where id = it->>'productId' for update;
      if found then
        update public.products set inventory = greatest(inventory - q, 0), updated_at = now() where id = pr.id;
      end if;
    end loop;
    new.stock_held := true;
  end if;
  return new;
end $f$;

create or replace function public.orders_restock_on_delete() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare it jsonb;
begin
  if old.stock_held and old.status <> 'cancelled' then
    for it in select * from jsonb_array_elements(old.items) loop
      update public.products set inventory = inventory + greatest(1, (it->>'qty')::int), updated_at = now() where id = it->>'productId';
    end loop;
  end if;
  return old;
end $f$;
drop trigger if exists orders_restock_on_delete on public.orders;
create trigger orders_restock_on_delete before delete on public.orders for each row execute function public.orders_restock_on_delete();

create or replace function public.admin_cancel_order(p_id uuid, p_restock boolean) returns void language plpgsql security definer set search_path to 'public' as $f$
declare o public.orders;
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  select * into o from public.orders where id = p_id for update;
  if not found or o.status = 'cancelled' then return; end if;
  update public.orders set status = 'cancelled', stock_held = (o.stock_held and p_restock) where id = p_id;
end $f$;

create or replace function public.customer_cancel_guarded(p_id uuid) returns text language plpgsql security definer set search_path to 'public' as $f$
declare o public.orders;
begin
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.status = 'cancelled' then return 'already'; end if;
  if o.status in ('shipped', 'completed') or coalesce(o.tracking->>'number', '') <> '' then return 'shipped'; end if;
  update public.orders set status = 'cancelled', notes = trim(coalesce(notes, '') || E'\nCancelled by customer.') where id = p_id;
  return 'cancelled';
end $f$;
