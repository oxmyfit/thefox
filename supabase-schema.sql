begin;

create table if not exists public.menu_items (
  id text primary key,
  category text not null,
  name text not null,
  description text not null default '',
  price numeric not null default 0,
  price_label text not null default '',
  featured boolean not null default false,
  position integer not null default 0
);

alter table public.menu_items add column if not exists image_path text;
alter table public.menu_items add column if not exists price_label text not null default '';

create table if not exists public.orders (
  id text primary key,
  created_at timestamptz not null default now(),
  status text not null default 'new',
  items jsonb not null default '[]'::jsonb,
  total numeric not null default 0,
  customer_name text not null,
  customer_phone text not null,
  customer_address text not null,
  customer_notes text not null default ''
);

alter table public.orders
  add column if not exists payment_method text not null default 'cash'
    check (payment_method in ('cash', 'card'));

create table if not exists public.reservations (
  id text primary key,
  created_at timestamptz not null default now(),
  customer_name text not null,
  email text,
  phone text,
  reservation_date date not null,
  reservation_time time,
  guests integer not null default 1,
  status text not null default 'new'
);

create table if not exists public.event_inquiries (
  id text primary key,
  created_at timestamptz not null default now(),
  customer_name text not null,
  email text,
  phone text,
  event_date date,
  guests integer,
  status text not null default 'new'
);

alter table public.menu_items enable row level security;
alter table public.orders enable row level security;
alter table public.reservations enable row level security;
alter table public.event_inquiries enable row level security;

drop policy if exists "Public can read menu" on public.menu_items;
drop policy if exists "Public admin menu writes" on public.menu_items;
drop policy if exists "Public can create orders" on public.orders;
drop policy if exists "Public can read orders" on public.orders;
drop policy if exists "Public can update orders" on public.orders;
drop policy if exists "Public can create reservations" on public.reservations;
drop policy if exists "Public can read reservations" on public.reservations;
drop policy if exists "Public can update reservations" on public.reservations;
drop policy if exists "Public can create event inquiries" on public.event_inquiries;
drop policy if exists "Public can read event inquiries" on public.event_inquiries;
drop policy if exists "Public can update event inquiries" on public.event_inquiries;

-- Use supabase-staff.sql to grant staff access to users created in Supabase Auth.
create or replace function public.is_thefox_staff()
returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce((auth.jwt()->'app_metadata'->'thefox_staff') = 'true'::jsonb, false)
$$;

revoke all on function public.is_thefox_staff() from public, anon;
grant execute on function public.is_thefox_staff() to authenticated;

revoke all on public.menu_items from public, anon, authenticated;
grant select on public.menu_items to anon, authenticated;
grant insert, update, delete on public.menu_items to authenticated;

create policy "Public can read menu" on public.menu_items
  for select to anon, authenticated using (true);

drop policy if exists "Staff can manage menu" on public.menu_items;
create policy "Staff can manage menu" on public.menu_items
  for all to authenticated using ((select public.is_thefox_staff())) with check ((select public.is_thefox_staff()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menu-photos', 'menu-photos', true, 1048576, array['image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Staff can upload menu photos" on storage.objects;
create policy "Staff can upload menu photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'menu-photos' and (select public.is_thefox_staff()));

drop policy if exists "Staff can list menu photos" on storage.objects;
create policy "Staff can list menu photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'menu-photos' and (select public.is_thefox_staff()));

drop policy if exists "Staff can remove unused menu photos" on storage.objects;
create policy "Staff can remove unused menu photos" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'menu-photos'
    and (select public.is_thefox_staff())
    and not exists (select 1 from public.menu_items where image_path = storage.objects.name)
  );

revoke all on public.orders from public, anon, authenticated;
grant select, update (status) on public.orders to authenticated;

drop policy if exists "Staff can read orders" on public.orders;
create policy "Staff can read orders" on public.orders
  for select to authenticated using ((select public.is_thefox_staff()));

drop policy if exists "Staff can decide new orders" on public.orders;
create policy "Staff can decide new orders" on public.orders
  for update to authenticated
  using ((select public.is_thefox_staff()) and status = 'new')
  with check ((select public.is_thefox_staff()) and status in ('accepted', 'denied'));

create index if not exists orders_created_at_idx on public.orders (created_at desc);

create or replace function public.delivery_orders_for_day(order_day date)
returns setof public.orders
language sql stable
set search_path = ''
as $$
  select *
  from public.orders
  where created_at >= (order_day::timestamp at time zone 'Europe/Tirane')
    and created_at < ((order_day + 1)::timestamp at time zone 'Europe/Tirane')
$$;

revoke all on function public.delivery_orders_for_day(date) from public, anon;
grant execute on function public.delivery_orders_for_day(date) to authenticated;

-- Replace the previous signature. The default keeps existing checkout clients working.
drop function if exists public.place_delivery_order(uuid, jsonb, numeric, text, text, text, text);

create or replace function public.place_delivery_order(
  order_id uuid, requested_items jsonb, expected_total numeric,
  full_name text, phone text, delivery_address text, notes text,
  p_payment_method text default 'cash'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  priced_items jsonb;
  priced_total numeric;
  saved_total numeric;
  item_count integer;
  valid_items boolean;
begin
  full_name := btrim(full_name);
  phone := btrim(phone);
  delivery_address := btrim(delivery_address);
  notes := btrim(coalesce(notes, ''));
  if p_payment_method is null or p_payment_method not in ('cash', 'card') then
    raise exception 'invalid_payment_method';
  end if;
  if order_id is null or expected_total is null
    or coalesce(char_length(full_name), 0) not between 1 and 100
    or coalesce(char_length(delivery_address), 0) not between 1 and 300
    or coalesce(char_length(phone), 0) > 40
    or coalesce(phone, '') !~ '^[+0-9() .-]+$'
    or char_length(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g')) < 7
    or char_length(notes) > 500 then
    raise exception 'invalid_delivery_details';
  end if;

  -- A retry after an interrupted connection returns the existing order receipt.
  select total into saved_total from public.orders
    where id = order_id::text and customer_phone = phone and payment_method = p_payment_method
      and abs(total - expected_total) <= 0.000001;
  if found then
    return jsonb_build_object('id', order_id, 'total', saved_total);
  end if;

  if jsonb_typeof(requested_items) is distinct from 'array' then
    raise exception 'invalid_delivery_items';
  end if;
  if jsonb_array_length(requested_items) not between 1 and 100 then
    raise exception 'invalid_delivery_items';
  end if;

  with requested as (
    select * from jsonb_to_recordset(requested_items) as item(id text, quantity integer, price numeric)
  )
  select jsonb_agg(jsonb_build_object(
      'id', menu.id, 'name', menu.name, 'price', menu.price, 'quantity', requested.quantity
    ) order by menu.position, menu.id),
    sum(menu.price * requested.quantity) + 50,
    count(distinct requested.id),
    bool_and(coalesce(requested.quantity between 1 and 99 and requested.price = menu.price and menu.price >= 0, false))
  into priced_items, priced_total, item_count, valid_items
  from requested
  left join public.menu_items as menu on menu.id = requested.id;

  if not coalesce(valid_items, false) or item_count <> jsonb_array_length(requested_items)
    or abs(priced_total - expected_total) > 0.000001 then
    raise exception 'menu_changed';
  end if;

  insert into public.orders (id, items, total, customer_name, customer_phone, customer_address, customer_notes, payment_method)
    values (order_id::text, priced_items, priced_total, full_name, phone, delivery_address, notes, p_payment_method)
    on conflict (id) do nothing returning total into saved_total;

  if not found then
    select total into saved_total from public.orders
      where id = order_id::text and customer_phone = phone and total = priced_total and payment_method = p_payment_method;
    if not found then raise exception 'invalid_order_reference'; end if;
  end if;

  return jsonb_build_object('id', order_id, 'total', saved_total);
end
$$;

revoke all on function public.place_delivery_order(uuid, jsonb, numeric, text, text, text, text, text) from public;
grant execute on function public.place_delivery_order(uuid, jsonb, numeric, text, text, text, text, text) to anon, authenticated;

create or replace function public.replace_delivery_menu(menu jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_thefox_staff() then raise exception 'staff_access_required'; end if;
  lock table public.menu_items in share row exclusive mode;
  insert into public.menu_items (id, category, name, description, price, price_label, featured, position)
    select item.id, item.category, item.name, item.description, item.price, coalesce(item.price_label, ''), item.featured, item.position
    from jsonb_to_recordset(menu) as item(id text, category text, name text, description text, price numeric, price_label text, featured boolean, position integer)
    on conflict (id) do update set
      category = excluded.category,
      name = excluded.name,
      description = excluded.description,
      price = excluded.price,
      price_label = excluded.price_label,
      featured = excluded.featured,
      position = excluded.position;
  -- This is an upsert/restore operation. Never delete rows here: a stale
  -- browser payload or a starter-menu reset must not remove custom products.
  -- Individual product deletion is handled by the staff table DELETE action.
end
$$;

revoke all on function public.replace_delivery_menu(jsonb) from public, anon;
grant execute on function public.replace_delivery_menu(jsonb) to authenticated;

-- Public forms can submit new requests. Staff can see the submitted details.
revoke all on public.reservations, public.event_inquiries from public, anon, authenticated;
grant insert on public.reservations, public.event_inquiries to anon, authenticated;
grant select on public.reservations, public.event_inquiries to authenticated;
grant update (status) on public.reservations to authenticated;

create policy "Public can create reservations" on public.reservations
  for insert to anon, authenticated with check (status = 'new');
create policy "Public can create event inquiries" on public.event_inquiries
  for insert to anon, authenticated with check (status = 'new');

drop policy if exists "Staff can create reservations" on public.reservations;
drop policy if exists "Staff can create event inquiries" on public.event_inquiries;
drop policy if exists "Staff can read reservations" on public.reservations;
drop policy if exists "Staff can update reservations" on public.reservations;
drop policy if exists "Staff can read event inquiries" on public.event_inquiries;
create policy "Staff can read reservations" on public.reservations
  for select to authenticated using ((select public.is_thefox_staff()));
create policy "Staff can update reservations" on public.reservations
  for update to authenticated
  using ((select public.is_thefox_staff()))
  with check ((select public.is_thefox_staff()) and status in ('accepted', 'denied'));
create policy "Staff can read event inquiries" on public.event_inquiries
  for select to authenticated using ((select public.is_thefox_staff()));

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'menu_items'
  ) then
    alter publication supabase_realtime add table public.menu_items;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'reservations'
  ) then
    alter publication supabase_realtime add table public.reservations;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'event_inquiries'
  ) then
    alter publication supabase_realtime add table public.event_inquiries;
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
