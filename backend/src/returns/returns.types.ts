import type {
  ReturnRejectionCode,
  ReturnStatus,
  ReturnTrack,
} from '../database/enums.js';

export type ReturnItemView = {
  orderItemId: string;
  productName: string;
  size: string;
  colorName: string;
  quantity: number;
  unitRefundCents: number;
  lineRefundCents: number;
};

export type ReturnView = {
  id: string;
  orderId: string;
  track: ReturnTrack;
  reasonCode: string;
  description: string | null;
  photos: string[];
  status: ReturnStatus;
  refundAmountCents: number;
  postageDeadlineAt: Date | string | null;
  rejectionCode: ReturnRejectionCode | null;
  rejectionReason: string | null;
  expiredAt: Date | string | null;
  refundedAt: Date | string | null;
  createdAt: Date | string;
  items: ReturnItemView[];
};

export type AdminReturnView = ReturnView & {
  orderCode: string;
  customerName: string | null;
  customerEmail: string | null;
  approvedAt: Date | string | null;
  rejectedAt: Date | string | null;
  refundError: string | null;
};

export type AdminReturnList = {
  items: AdminReturnView[];
  total: number;
  page: number;
  limit: number;
};

export type AdminSettingsView = {
  whatsappPhone: string | null;
  whatsappUrl: string | null;
};
