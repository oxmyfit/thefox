-- Run this read-only query in the OLD project's SQL Editor.
-- Run the SQL returned in restore_sql in the NEW project after supabase-schema.sql.
-- The output includes customer records. Keep it outside Git and share it only with authorized staff.
with table_data(table_name, rows) as (
  select 'menu_items', coalesce(jsonb_agg(to_jsonb(item) order by item.position, item.id), '[]'::jsonb)
    from public.menu_items as item
  union all
  select 'orders', coalesce(jsonb_agg(to_jsonb(item) order by item.id), '[]'::jsonb)
    from public.orders as item
  union all
  select 'reservations', coalesce(jsonb_agg(to_jsonb(item) order by item.id), '[]'::jsonb)
    from public.reservations as item
  union all
  select 'event_inquiries', coalesce(jsonb_agg(to_jsonb(item) order by item.id), '[]'::jsonb)
    from public.event_inquiries as item
)
select E'begin;\n\n' || string_agg(
  format(
    'insert into public.%1$I select * from jsonb_populate_recordset(null::public.%1$I, %2$L::jsonb) on conflict (id) do nothing;',
    table_name, rows::text
  ),
  E'\n\n' order by table_name
) || E'\n\ncommit;\n' as restore_sql
from table_data;
