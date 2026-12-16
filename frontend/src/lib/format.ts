import type { MovementReason, OrderStatus, PaymentStatus, Role } from "./types";

/** Kenya shillings: whole numbers stay whole, cents show only when present. */
export function kes(value: string | number | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : value;
  if (n === null || n === undefined || !Number.isFinite(n)) return "KSh –";
  const whole = Number.isInteger(n);
  return `KSh ${n.toLocaleString("en-KE", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

const dateTimeFormat = new Intl.DateTimeFormat("en-KE", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Africa/Nairobi",
});
const dateFormat = new Intl.DateTimeFormat("en-KE", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Africa/Nairobi",
});

export const dateTime = (iso: string) => dateTimeFormat.format(new Date(iso));
export const dateOnly = (iso: string) => dateFormat.format(new Date(iso));

export const number = (n: number) => n.toLocaleString("en-KE");

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Waiting for payment",
  paid: "Paid",
  fulfilled: "Fulfilled",
  cancelled: "Cancelled",
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  initiated: "Starting",
  pending: "Waiting for PIN",
  success: "Paid",
  failed: "Failed",
  cancelled: "Cancelled on phone",
  timeout: "Timed out",
};

export const MOVEMENT_REASON_LABEL: Record<MovementReason, string> = {
  purchase: "Stock received",
  sale: "Sale",
  return: "Return",
  adjustment: "Correction",
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  manager: "Manager",
  staff: "Cashier",
  customer: "Customer",
};

export function fullName(user: { first_name: string; last_name: string; username: string }): string {
  const name = `${user.first_name} ${user.last_name}`.trim();
  return name || user.username;
}
