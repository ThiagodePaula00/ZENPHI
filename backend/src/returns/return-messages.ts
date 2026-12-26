import type { ReturnTrack } from '../database/enums.js';
import { TEST_RETURN_ADDRESS } from './return-rules.js';

const DATE_TIME_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

const MONEY_FORMAT = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export const RETURN_REASON_LABELS: Record<string, string> = {
  SIZE_TOO_SMALL_OR_LARGE: 'O tamanho não serviu',
  WRONG_VARIANT_PICKED: 'Comprei o tamanho ou cor errada',
  CHANGED_MIND: 'Mudei de ideia',
  NOT_AS_EXPECTED_STYLE: 'Não gostei do caimento ou estilo',
  OTHER_WITHDRAWAL: 'Outro motivo de desistência',
  DAMAGED_ITEM: 'Produto chegou danificado ou com defeito',
  WRONG_ITEM_SENT: 'Recebi uma peça diferente da que pedi',
  MISSING_PARTS: 'Pedido incompleto ou sem acessório/etiqueta',
  OTHER_DEFECT: 'Outro problema no produto',
};

export function formatReturnDate(value: Date | string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return DATE_TIME_FORMAT.format(date);
}

export function formatReturnMoney(cents: number): string {
  return MONEY_FORMAT.format(cents / 100);
}

export function openingWithdrawalMessage(
  deadline: Date | string,
  postageDays: number,
): string {
  return [
    'Solicitação de devolução por desistência aberta.',
    `Prazo de ${postageDays} dias corridos para postagem, até ${formatReturnDate(deadline)}.`,
    `Envie o item para: ${TEST_RETURN_ADDRESS}.`,
    'O reembolso só é processado após a chegada e conferência na loja.',
  ].join(' ');
}

export function openingDefectMessage(input: {
  track: ReturnTrack;
  reasonCode: string;
  description: string;
  photoCount: number;
}): string {
  const label = RETURN_REASON_LABELS[input.reasonCode] ?? input.reasonCode;
  const description = input.description.trim().replace(/[.\s]+$/, '');

  return [
    'Solicitação de devolução por defeito/problema aberta.',
    `Motivo: ${label}.`,
    `Descrição: ${description}.`,
    `Fotos anexadas: ${input.photoCount}.`,
    'O reembolso só é processado após a chegada e conferência na loja.',
  ]
    .join(' ')
    .slice(0, 2000);
}
