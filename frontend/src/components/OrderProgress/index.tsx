import {
  IconCreditCard,
  IconHomeCheck,
  IconPackage,
  IconTruckDelivery,
} from "@tabler/icons-react";

import {
  FULFILLMENT_STEPS,
  formatOrderDate,
  fulfillmentStepIndex,
  type OrderEvent,
  type OrderStatus,
} from "../../lib/orders";

const STEP_ICONS: Partial<Record<OrderStatus, typeof IconCreditCard>> = {
  paid: IconCreditCard,
  processing: IconPackage,
  shipped: IconTruckDelivery,
  delivered: IconHomeCheck,
};

const MOBILE_STEP_LABELS: Partial<Record<OrderStatus, string>> = {
  paid: "Pago",
  processing: "Em preparo",
};

function compactOrderDate(value: string | null): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  const parts = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";

  return `${part("day")}/${part("month")}/${part("year")}\n${part("hour")}:${part("minute")}`;
}

type OrderProgressProps = {
  status: OrderStatus;
  events?: OrderEvent[];
  compact?: boolean;
};

/** Order tracking steps drawn as circles connected by lines. */
export default function OrderProgress({
  status,
  events = [],
  compact = false,
}: OrderProgressProps) {
  const activeIndex = fulfillmentStepIndex(status);

  if (activeIndex < 0) return null;

  return (
    <ol
      className="flex w-full items-start"
      aria-label={`Etapas do pedido: ${FULFILLMENT_STEPS[activeIndex]?.label ?? ""}`}
    >
      {FULFILLMENT_STEPS.map((step, index) => {
        const Icon = STEP_ICONS[step.status] ?? IconPackage;
        const done = index <= activeIndex;
        const current = index === activeIndex;
        const inProgressConnector = index === activeIndex + 1;
        const event = events.find((item) => item.status === step.status);

        return (
          <li
            key={step.status}
            className="relative flex min-w-0 flex-1 flex-col items-center px-0.5 text-center sm:px-1"
            aria-current={current ? "step" : undefined}
            title={step.label}
          >
            {index > 0 ? (
              <span
                aria-hidden="true"
                className={`absolute right-1/2 w-full -translate-y-1/2 rounded-full ${
                  compact ? "top-3 h-0.5" : "top-5 h-0.5"
                } ${
                  inProgressConnector
                    ? "order-progress-connector--active"
                    : done
                      ? "bg-foreground"
                      : "bg-border"
                }`}
              />
            ) : null}

            <span
              className={`relative z-10 grid place-items-center rounded-full border transition-colors ${
                compact ? "size-6" : "size-10"
              } ${
                current
                  ? "border-foreground bg-foreground text-background ring-4 ring-foreground/15"
                  : done
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-background text-foreground-muted"
              }`}
            >
              <Icon
                className={compact ? "size-3" : "size-4.5"}
                stroke={1.75}
                aria-hidden="true"
              />
            </span>

            {compact ? (
              <span className="sr-only">{step.label}</span>
            ) : (
              <>
                <span
                  className={`mt-2.5 max-w-full text-[0.4rem] leading-[1.35] uppercase tracking-normal break-words text-balance sm:text-[0.56rem] sm:tracking-[0.12em] ${
                    done ? "text-foreground" : "text-foreground-muted"
                  }`}
                >
                  <span className="sm:hidden">{MOBILE_STEP_LABELS[step.status] ?? step.label}</span>
                  <span className="hidden sm:inline">{step.label}</span>
                </span>

                <span className="mt-1 max-w-full text-[0.4rem] leading-tight break-words whitespace-pre-line text-foreground-muted sm:hidden">
                  {done ? compactOrderDate(event?.createdAt ?? null) : "—"}
                </span>
                <span className="mt-1 hidden max-w-full text-[0.54rem] text-foreground-muted sm:block">
                  {done ? formatOrderDate(event?.createdAt ?? null) : "—"}
                </span>
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}
