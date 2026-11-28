-- Optional starter menu from the admin dashboard. Use when starting without an old menu export.
-- Existing products with matching IDs retain their saved names, prices, and featured settings.
insert into public.menu_items (id, category, name, description, price, featured, position)
values
  ('eggs-benedict', 'Brunch Favorites', 'Eggs Benedict', 'Poached eggs, hollandaise, smoked ham.', 490, true, 0),
  ('avocado-toast', 'Brunch Favorites', 'Avocado Toast', 'Avocado, sourdough, herbs, lemon oil.', 450, false, 1),
  ('french-toast', 'Brunch Favorites', 'French Toast', 'Berries, honey, brioche, vanilla cream.', 550, true, 2),
  ('fox-breakfast', 'Brunch Favorites', 'Fox Breakfast Plate', 'Sausages, fried eggs, avocado, feta cheese.', 550, false, 3),
  ('mimosa', 'Cocktails & Spritz', 'Mimosa', 'Prosecco and fresh orange juice.', 390, false, 4),
  ('aperol-spritz', 'Cocktails & Spritz', 'Aperol Spritz', 'Aperol, prosecco, soda, orange.', 490, true, 5),
  ('smoking-fox', 'Cocktails & Spritz', 'Smoking Fox', 'London Dry Gin, Aperol, orange, honey.', 590, true, 6),
  ('espresso-martini', 'Cocktails & Spritz', 'Espresso Martini', 'Vodka, coffee liqueur, espresso.', 690, false, 7),
  ('negroni', 'Cocktails & Spritz', 'Negroni', 'Gin, bitter, vermouth rosso.', 650, false, 8),
  ('hugo-spritz', 'Cocktails & Spritz', 'Hugo Spritz', 'Elderflower, prosecco, mint, soda.', 490, false, 9),
  ('freddo-cappuccino', 'Coffee & Soft Drinks', 'Freddo Cappuccino', 'Chilled espresso, milk foam, cocoa.', 220, false, 10),
  ('fresh-orange', 'Coffee & Soft Drinks', 'Fresh Orange Juice', 'Pressed to order.', 280, false, 11),
  ('house-red', 'Wine & Spirits', 'House Red Wine', 'Smooth glass pour for dinner and lounge nights.', 450, false, 12),
  ('gin-tonic', 'Wine & Spirits', 'Premium Gin Tonic', 'Botanical gin, tonic, citrus peel.', 620, true, 13)
on conflict (id) do nothing;
