export type ReturnTrack = "WITHDRAWAL" | "DEFECT";

export type ReturnStatus =
  | "pending_receipt"
  | "refund_processing"
  | "refunded"
  | "refund_failed"
  | "rejected"
  | "expired";

export type ReturnRejectionCode =
  | "DEFECT_NOT_PROVEN"
  | "INSPECTION_FAILED"
  | "DEADLINE_EXPIRED"
  | "OTHER";

export type AdminRejectionCode = Exclude<
  ReturnRejectionCode,
  "DEADLINE_EXPIRED"
>;

export type ReturnItem = {
  orderItemId: string;
  productName: string;
  size: string;
  colorName: string;
  quantity: number;
  unitRefundCents: number;
  lineRefundCents: number;
};

export type OrderReturn = {
  id: string;
  orderId: string;
  track: ReturnTrack;
  reasonCode: string;
  description: string | null;
  photos: string[];
  status: ReturnStatus;
  refundAmountCents: number;
  postageDeadlineAt: string | null;
  rejectionCode: ReturnRejectionCode | null;
  rejectionReason: string | null;
  expiredAt: string | null;
  refundedAt: string | null;
  createdAt: string;
  items: ReturnItem[];
};

export type AdminReturn = OrderReturn & {
  orderCode: string;
  customerName: string | null;
  customerEmail: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  refundError: string | null;
};

export type AdminReturnList = {
  items: AdminReturn[];
  total: number;
  page: number;
  limit: number;
};

export type AdminSettings = {
  whatsappPhone: string | null;
  whatsappUrl: string | null;
};

export const TEST_RETURN_ADDRESS =
  "Rua Zenphi, número 1618 (endereço de teste — loja ainda não existente)";

export const RETURN_TRACK_LABELS: Record<ReturnTrack, string> = {
  WITHDRAWAL: "Desistência ou ajuste",
  DEFECT: "Defeito ou problema",
};

export const WITHDRAWAL_REASONS: { value: string; label: string }[] = [
  { value: "SIZE_TOO_SMALL_OR_LARGE", label: "O tamanho não serviu" },
  {
    value: "WRONG_VARIANT_PICKED",
    label: "Comprei o tamanho ou cor errada",
  },
  { value: "CHANGED_MIND", label: "Mudei de ideia" },
  {
    value: "NOT_AS_EXPECTED_STYLE",
    label: "Não gostei do caimento ou estilo",
  },
  { value: "OTHER_WITHDRAWAL", label: "Outro motivo de desistência" },
];

export const DEFECT_REASONS: { value: string; label: string }[] = [
  {
    value: "DAMAGED_ITEM",
    label: "Produto chegou danificado ou com defeito",
  },
  {
    value: "WRONG_ITEM_SENT",
    label: "Recebi uma peça diferente da que pedi",
  },
  {
    value: "MISSING_PARTS",
    label: "Pedido incompleto ou sem acessório/etiqueta",
  },
  { value: "OTHER_DEFECT", label: "Outro problema no produto" },
];

export const RETURN_STATUS_LABELS: Record<ReturnStatus, string> = {
  pending_receipt: "Aguardando postagem e conferência",
  refund_processing: "Reembolso em processamento",
  refunded: "Reembolso concluído",
  refund_failed: "Falha no reembolso — nova tentativa automática",
  rejected: "Recusado",
  expired: "Prazo de postagem expirado",
};

export const RETURN_REJECTION_LABELS: Record<string, string> = {
  DEFECT_NOT_PROVEN: "Defeito não comprovado",
  INSPECTION_FAILED: "Falha na inspeção",
  DEADLINE_EXPIRED: "Prazo de postagem expirado",
  OTHER: "Outro motivo",
};

export const ADMIN_REJECTION_OPTIONS: {
  value: AdminRejectionCode;
  label: string;
  tracks: ReturnTrack[];
}[] = [
  {
    value: "DEFECT_NOT_PROVEN",
    label: "Defeito não comprovado",
    tracks: ["DEFECT"],
  },
  {
    value: "INSPECTION_FAILED",
    label: "Falha na inspeção do item",
    tracks: ["WITHDRAWAL", "DEFECT"],
  },
  {
    value: "OTHER",
    label: "Outro motivo",
    tracks: ["WITHDRAWAL", "DEFECT"],
  },
];

export function reasonLabel(code: string): string {
  const all = [...WITHDRAWAL_REASONS, ...DEFECT_REASONS];
  return all.find((item) => item.value === code)?.label ?? code;
}

export function isActiveReturnStatus(status: ReturnStatus): boolean {
  return (
    status === "pending_receipt" ||
    status === "refund_processing" ||
    status === "refund_failed"
  );
}

export function returnedQuantity(
  returns: OrderReturn[],
  orderItemId: string,
): number {
  return returns
    .filter((item) => isActiveReturnStatus(item.status) || item.status === "refunded")
    .flatMap((item) => item.items)
    .filter((item) => item.orderItemId === orderItemId)
    .reduce((sum, item) => sum + item.quantity, 0);
}

export function refundedReturnedQuantity(
  returns: OrderReturn[],
  orderItemId: string,
): number {
  return returns
    .filter((item) => item.status === "refunded")
    .flatMap((item) => item.items)
    .filter((item) => item.orderItemId === orderItemId)
    .reduce((sum, item) => sum + item.quantity, 0);
}

export function estimateItemRefund(input: {
  lineTotalCents: number;
  quantity: number;
  selectedQuantity: number;
  subtotalCents: number;
  discountCents: number;
}): number {
  const {
    lineTotalCents,
    quantity,
    selectedQuantity,
    subtotalCents,
    discountCents,
  } = input;

  if (
    lineTotalCents < 0 ||
    quantity < 1 ||
    selectedQuantity < 1 ||
    selectedQuantity > quantity ||
    subtotalCents <= 0 ||
    discountCents < 0 ||
    discountCents > subtotalCents
  ) {
    return 0;
  }

  const discountShare = Math.round(
    (discountCents * lineTotalCents) / subtotalCents,
  );
  const netLine = Math.max(0, lineTotalCents - discountShare);

  return Math.min(
    netLine,
    Math.max(0, Math.round((netLine * selectedQuantity) / quantity)),
  );
}

export function formatReturnDate(value: string | null): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export type ReturnFormValues = {
  track: ReturnTrack;
  reasonCode: string;
  description: string;
  items: { orderItemId: string; quantity: number }[];
  photos: File[];
};

export function validateReturnForm(
  values: ReturnFormValues,
): string | null {
  if (values.track === "WITHDRAWAL") {
    if (!WITHDRAWAL_REASONS.some((item) => item.value === values.reasonCode)) {
      return "Escolha um motivo.";
    }
  } else {
    if (!DEFECT_REASONS.some((item) => item.value === values.reasonCode)) {
      return "Escolha um motivo.";
    }
    if (values.description.trim().length < 10) {
      return "Descreva o defeito com pelo menos 10 caracteres.";
    }
    if (values.photos.length === 0) {
      return "Envie ao menos uma foto do defeito.";
    }
  }

  if (values.photos.length > 4) {
    return "Envie no máximo 4 fotos.";
  }

  if (values.items.length === 0) {
    return "Selecione ao menos um item para devolver.";
  }

  if (values.items.some((item) => item.quantity < 1)) {
    return "Informe a quantidade de cada item selecionado.";
  }

  return null;
}

export function validReturnPhoto(file: File): string | null {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    return "Envie fotos JPEG, PNG ou WebP.";
  }

  if (file.size <= 0) return "O arquivo está vazio.";
  if (file.size > 5 * 1024 * 1024) return "Cada foto pode ter até 5 MB.";

  return null;
}
