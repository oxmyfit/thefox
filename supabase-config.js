if (window.supabase) {
  window.thefoxSupabase = window.supabase.createClient(
    "https://wphjuschupdevhaswuzy.supabase.co",
    "sb_publishable_DF8Zfi22tf1vKUFVk9I3tw_atUDcTGp"
  );

  const menuRow = (item, position) => ({
    id: item.id,
    category: item.category,
    name: item.name,
    description: item.description || "",
    price: Number(item.price),
    featured: item.featured,
    position,
  });

  window.thefoxCloud = {
    async getMenu() {
      const { data, error } = await window.thefoxSupabase
        .from("menu_items")
        .select("*")
        .order("position", { ascending: true })
        .order("id", { ascending: true });

      if (error) throw error;
      return (data || []).map((item) => ({
        id: item.id,
        category: item.category,
        name: item.name,
        description: item.description || "",
        price: Number(item.price),
        featured: Boolean(item.featured),
        position: item.position,
      }));
    },

    async saveMenu(menu) {
      const { error } = await window.thefoxSupabase.rpc("replace_delivery_menu", { menu: menu.map(menuRow) });
      if (error) throw error;
    },

    async saveMenuItem(item, position, editing) {
      const table = window.thefoxSupabase.from("menu_items");
      const row = menuRow(item, position);
      if (editing) {
        const { data, error } = await table.update(row).eq("id", item.id).select("id").maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Menu item was removed.");
      } else {
        const { error } = await table.insert(row);
        if (error) throw error;
      }
    },

    async deleteMenuItem(id) {
      const { error } = await window.thefoxSupabase.from("menu_items").delete().eq("id", id);
      if (error) throw error;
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
      const { data, error } = await window.thefoxSupabase
        .from("reservations")
        .insert(reservation)
        .select()
        .single();

      if (error) throw error;
      return data;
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
      const { data, error } = await window.thefoxSupabase
        .from("event_inquiries")
        .insert(inquiry)
        .select()
        .single();

      if (error) throw error;
      return data;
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
