-- Create staff@thefox.al in Authentication > Users with your chosen password
-- and auto-confirm the account. Then run this SQL to enable both admin pages.
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"thefox_staff": true}'::jsonb
where lower(email) = 'staff@thefox.al'
returning id, email;
