import { Badge } from "@/components/ui/badge";
import { dateTime, kes, ORDER_STATUS_LABEL } from "@/lib/format";
import type { Order } from "@/lib/types";

/** An order as a till receipt. The PAID stamp thumps down once when a payment lands. */
export function Receipt({ order }: { order: Order }) {
  const paid = order.status === "paid" || order.status === "fulfilled";
  return (
    <article className="receipt relative max-w-xl p-6" aria-label={`Receipt for ${order.reference}`}>
      <header className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-extrabold">{order.reference}</h2>
          <p className="text-sm text-bark">{dateTime(order.created_at)}</p>
        </div>
        {paid ? (
          <span className="stamp" role="img" aria-label="Paid">
            Paid
          </span>
        ) : (
          <Badge tone={order.status === "cancelled" ? "bad" : "warn"}>{ORDER_STATUS_LABEL[order.status]}</Badge>
        )}
      </header>
      <hr className="rule-dotted my-4" />
      <ul className="flex flex-col gap-1.5">
        {order.items.map((i) => (
          <li key={i.product} className="flex justify-between gap-3 tabular-nums">
            <span>
              {i.quantity} × {i.product_name}
            </span>
            <span>{kes(i.line_total)}</span>
          </li>
        ))}
      </ul>
      <hr className="rule-dotted my-4" />
      <p className="flex justify-between text-xl font-bold tabular-nums">
        <span>Total</span>
        <span>{kes(order.total)}</span>
      </p>
    </article>
  );
}
