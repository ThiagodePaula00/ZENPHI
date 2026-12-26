import type {
  OrderMessageSender,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../database/enums.js';
import type { ReturnView } from '../returns/returns.types.js';

export type OrderItemView = {
  reviewed?: boolean;
  id: string;
  productSlug: string;
  productName: string;
  size: string;
  colorName: string;
  imageUrl: string | null;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
};

export type PaymentView = {
  id: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amountCents: number;
  provider: string;
  actionType: string | null;
  actionCode: string | null;
  cardLast4: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  createdAt: Date | string;
};

export type OrderEventView = {
  status: OrderStatus;
  createdAt: Date | string;
};

export type OrderMessageView = {
  id: string;
  sender: OrderMessageSender;
  body: string;
  attachments: string[];
  whatsappUrl: string | null;
  createdAt: Date | string;
  readAt: Date | string | null;
};

export type CustomerView = {
  id: string;
  name: string;
  email: string;
};

export type OrderView = {
  id: string;
  code: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentProvider: string;
  subtotalCents: number;
  totalCents: number;
  couponCode: string | null;
  discountCents: number;
  currency: string;
  paidAt: Date | string | null;
  canceledAt: Date | string | null;
  deliveredAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  items: OrderItemView[];
  events: OrderEventView[];
  payments: PaymentView[];
  messages: OrderMessageView[];
  returns: ReturnView[];
  canCancel: boolean;
  canRetryPayment: boolean;
  canRequestReturn: boolean;
  returnDeadlineAt: string | null;
  returnCompleted: boolean;
  customer?: CustomerView | null;
};

export type OrderSummary = {
  reviewTarget?: { id: string; productSlug: string } | null;
  id: string;
  code: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  totalCents: number;
  createdAt: Date | string;
  itemCount: number;
  imageUrl: string | null;
  canCancel: boolean;
  canRetryPayment: boolean;
};

export type AdminOrderSummary = OrderSummary & {
  customerId: string | null;
  customerName: string | null;
  customerEmail: string | null;
  unreadMessages: number;
};

export type CheckoutResult = {
  order: OrderView;
  checkoutUrl: string | null;
};

export type AdminNotificationItem = {
  id: string;
  type: 'message' | 'order';
  orderId: string;
  code: string;
  customerName: string | null;
  preview: string | null;
  count: number;
  totalCents: number | null;
  createdAt: Date | string;
};

export type AdminNotifications = {
  total: number;
  items: AdminNotificationItem[];
};
