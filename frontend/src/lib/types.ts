export type Role = "admin" | "manager" | "staff" | "customer";

export interface Page<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface User {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
  role: Role;
  date_joined: string;
  has_password: boolean;
  google_linked: boolean;
}

export interface ManagedUser extends User {
  is_active: boolean;
}

export interface Category {
  id: number;
  name: string;
  description: string;
  product_count: number;
}

export type Availability = "in_stock" | "low" | "out";

export interface ShopProduct {
  id: number;
  sku: string;
  name: string;
  description: string;
  category: number;
  category_name: string;
  price: string;
  image_url: string;
  availability: Availability;
  max_quantity: number;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  description: string;
  category: number;
  category_name: string;
  price: string;
  cost_price?: string;
  stock_on_hand: number;
  reorder_level: number;
  lead_time_days: number;
  image_url: string;
  is_active: boolean;
  is_low_stock: boolean;
  created_at: string;
  updated_at: string;
}

export type MovementReason = "purchase" | "sale" | "return" | "adjustment";

export interface StockMovement {
  id: number;
  product: number;
  product_sku: string;
  quantity: number;
  balance_after: number;
  reason: MovementReason;
  reference: string;
  note: string;
  created_by_username: string | null;
  created_at: string;
}

export type OrderStatus = "pending" | "paid" | "fulfilled" | "cancelled";

export interface OrderItem {
  product: number;
  sku: string;
  product_name: string;
  quantity: number;
  unit_price: string;
  line_total: string;
}

export interface Order {
  id: number;
  reference: string;
  customer: number;
  customer_username: string;
  status: OrderStatus;
  total: string;
  phone: string;
  note: string;
  items: OrderItem[];
  created_at: string;
  updated_at: string;
}

export type PaymentStatus = "initiated" | "pending" | "success" | "failed" | "cancelled" | "timeout";

export interface Payment {
  id: number;
  order: number;
  order_reference: string;
  phone: string;
  amount: number;
  status: PaymentStatus;
  mpesa_receipt: string;
  result_desc: string;
  needs_review: boolean;
  created_at: string;
  updated_at: string;
}

export interface Dashboard {
  generated_at: string;
  products_active: number;
  products_low_stock: number;
  products_out_of_stock: number;
  stock_value_at_cost: string;
  orders_today: number;
  orders_pending: number;
  payments_needing_review: number;
  revenue_last_30_days: string;
  previous_revenue_30_days: string;
  orders_last_30_days: number;
  orders_previous_30_days: number;
  customers_total: number;
  customers_new_30_days: number;
  monthly: { month: string; label: string; revenue: string; orders: number }[];
  stock_health: { healthy: number; low: number; out: number };
  sales_by_category: { name: string; revenue: string; share_pct: number }[];
  top_products_last_30_days: { sku: string; name: string; units: number }[];
}

export interface AuditEntry {
  id: number;
  actor: number | null;
  actor_username: string | null;
  action: string;
  entity: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface Kpi {
  value: number;
  previous: number;
  change_pct: number | null;
}

export interface AnalyticsOverview {
  days: number;
  start: string;
  end: string;
  kpis: Record<"revenue" | "orders" | "units" | "average_order_value" | "estimated_margin_pct", Kpi>;
  daily: { date: string; revenue: string; orders: number; units: number; revenue_avg7: string }[];
  forecast: { date: string; revenue: string }[];
  weekday: { weekday: number; label: string; average_revenue: string }[];
  categories: { name: string; revenue: string; units: number; share_pct: number }[];
  top_products: { product_id: number; sku: string; name: string; category: string; revenue: string; units: number; estimated_margin: string }[];
  abc: { class: "A" | "B" | "C"; products: number; revenue: string; share_pct: number }[];
  inventory: {
    counts: Record<"stockout_risk" | "healthy" | "overstock" | "no_recent_sales", number>;
    at_risk: StockCover[];
    tied_up_cash: StockCover[];
  };
}

export interface StockCover {
  product_id: number;
  sku: string;
  name: string;
  stock_on_hand: number;
  lead_time_days: number;
  units_per_day: number;
  days_of_cover: number | null;
  stock_value_at_cost: string;
  status: string;
}

export interface MyAnalytics {
  days: number;
  start: string;
  end: string;
  kpis: {
    spent: string;
    previous_spent: string;
    change_pct: number | null;
    orders: number;
    units: number;
    average_order: string;
    open_orders: number;
    open_total: string;
    cancelled_orders: number;
  };
  monthly: { month: string; label: string; spent: string; orders: number }[];
  status: { status: OrderStatus; label: string; count: number }[];
  top_products: { product_id: number; name: string; units: number; spent: string }[];
  categories: { name: string; spent: string; units: number; share_pct: number }[];
  activity: { kind: string; at: string; order_id: number; reference: string; amount: string }[];
}
