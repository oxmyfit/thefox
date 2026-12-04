if (window.supabase) {
  // Use the project URL and the browser publishable key from the same Supabase project.
  window.thefoxSupabase = window.supabase.createClient(
    "https://zwigpzfwxvigdkezmsyw.supabase.co",
    "sb_publishable_j1X917O66C5ldpX1w6sRYQ_qJDZlnH7"
  );

  const menuRow = (item, position) => ({
    id: item.id,
    category: item.category,
    name: item.name,
    description: item.description || "",
    price: Number(item.price),
    price_label: item.priceLabel || "",
    featured: item.featured,
    position,
  });

  const menuPhotos = () => window.thefoxSupabase.storage.from("menu-photos");

  async function removeUnusedMenuPhotos(paths) {
    const files = [...new Set(paths.filter(Boolean))];
    if (!files.length) return;
    try {
      const { error } = await menuPhotos().remove(files);
      if (error) throw error;
    } catch (error) {
      // The saved product is already correct. Cleanup can be retried from Storage.
      console.warn("Could not clean up unused menu photos.", error);
    }
  }

  window.thefoxCloud = {
    async getMenu() {
      const { data, error, status } = await window.thefoxSupabase
        .from("menu_items")
        .select("id, category, name, description, price, price_label, featured, position, image_path")
        .order("position", { ascending: true })
        .order("id", { ascending: true });

      if (error) throw Object.assign(new Error(error.message), { status });
      return (data || []).map((item) => ({
        id: item.id,
        category: item.category,
        name: item.name,
        description: item.description || "",
        price: Number(item.price),
        priceLabel: item.price_label || "",
        featured: Boolean(item.featured),
        position: item.position,
        imagePath: item.image_path ?? null,
        imageUrl: item.image_path ? menuPhotos().getPublicUrl(item.image_path).data.publicUrl : "",
      }));
    },

    async saveMenu(menu, previousMenu) {
      const { error } = await window.thefoxSupabase.rpc("replace_delivery_menu", { menu: menu.map(menuRow) });
      if (error) throw error;
      const retained = new Set(menu.map((item) => item.id));
      await removeUnusedMenuPhotos(previousMenu.filter((item) => !retained.has(item.id)).map((item) => item.imagePath));
    },

    async saveMenuItem(item, position, editing, photo) {
      const table = window.thefoxSupabase.from("menu_items");
      const row = menuRow(item, position);
      if (photo) {
        row.image_path = null;
        if (photo.blob) {
          const path = `${crypto.randomUUID()}.jpg`;
          const { error } = await menuPhotos().upload(path, photo.blob, {
            contentType: "image/jpeg",
            cacheControl: "31536000",
          });
          if (error) throw new Error("Could not upload the photo. Please try again.");
          row.image_path = path;
        }
      }

      let result;
      if (editing) {
        let update = table.update(row).eq("id", item.id);
        if (photo) {
          update = photo.previousPath
            ? update.eq("image_path", photo.previousPath)
            : update.is("image_path", null);
        }
        result = await update.select("id").maybeSingle();
      } else {
        result = await table.insert(row);
      }

      if (result.error) {
        // After a network failure the database may still commit the new path.
        if (result.status >= 400 && result.status < 500) await removeUnusedMenuPhotos([row.image_path]);
        throw result.error;
      }
      if (editing && !result.data) {
        await removeUnusedMenuPhotos([row.image_path]);
        throw new Error("This item or its photo changed. Open it again before saving.");
      }
      if (photo) await removeUnusedMenuPhotos([photo.previousPath]);
    },

    async deleteMenuItem(id) {
      const { data, error } = await window.thefoxSupabase.from("menu_items")
        .delete().eq("id", id).select("image_path").maybeSingle();
      if (error) throw error;
      await removeUnusedMenuPhotos([data?.image_path]);
    },

    async getOrders(date) {
      const records = [];
      const pageSize = 100;
      for (let start = 0; ; start += pageSize) {
        const { data, error } = await window.thefoxSupabase.rpc("delivery_orders_for_day", { order_day: date })
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(start, start + pageSize - 1);
        if (error) throw error;
        records.push(...data);
        if (data.length < pageSize) break;
      }
      return [...new Map(records.map((order) => [order.id, order])).values()].map((order) => ({
        id: order.id,
        createdAt: order.created_at,
        status: order.status,
        items: Array.isArray(order.items) ? order.items : [],
        total: Number(order.total),
        paymentMethod: order.payment_method === "card" ? "card" : "cash",
        customer: {
          name: order.customer_name,
          phone: order.customer_phone,
          address: order.customer_address,
          notes: order.customer_notes,
        },
      }));
    },

    async createOrder(order) {
      const { data, error } = await window.thefoxSupabase.rpc("place_delivery_order", {
        order_id: order.id,
        requested_items: order.items,
        expected_total: order.total,
        full_name: order.customer.name,
        phone: order.customer.phone,
        delivery_address: order.customer.address,
        notes: order.customer.notes,
        p_payment_method: order.paymentMethod,
      });

      if (error) throw error;
      return data;
    },

    async updateOrderStatus(orderId, status) {
      const { data, error } = await window.thefoxSupabase.from("orders")
        .update({ status })
        .eq("id", orderId)
        .eq("status", "new")
        .select("id")
        .maybeSingle();

      if (error) throw error;
      return Boolean(data);
    },

    async getReservations() {
      const { data, error } = await window.thefoxSupabase
        .from("reservations")
        .select("*")
        .order("reservation_date", { ascending: true })
        .order("reservation_time", { ascending: true });

      if (error) throw error;
      return data || [];
    },

    async createReservation(reservation) {
      const { error } = await window.thefoxSupabase
        .from("reservations")
        .insert(reservation);

      if (error) throw error;
    },

    async updateReservationStatus(id, status) {
      const { error } = await window.thefoxSupabase
        .from("reservations")
        .update({ status })
        .eq("id", id);

      if (error) throw error;
    },

    async getEventInquiries() {
      const { data, error } = await window.thefoxSupabase
        .from("event_inquiries")
        .select("*")
        .order("event_date", { ascending: true });

      if (error) throw error;
      return data || [];
    },

    async createEventInquiry(inquiry) {
      const { error } = await window.thefoxSupabase
        .from("event_inquiries")
        .insert(inquiry);

      if (error) throw error;
    },

    subscribe(table, callback, onStatus) {
      return window.thefoxSupabase
        .channel(`thefox-${table}`)
        .on("postgres_changes", { event: "*", schema: "public", table }, callback)
        .subscribe(onStatus);
    },
  };
} else {
  console.warn("Supabase browser client could not load.");
}
