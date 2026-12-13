/**
 * Regras puras de estoque (38.2/38.3/38.4), espelhando o núcleo SQL
 * `apply_stock_movement_tx`. A validação definitiva é sempre a do banco
 * (lock + rejeição); aqui ela serve para a UI falhar cedo, com a mesma
 * semântica, e para os testes unitários.
 *
 * Semântica oficial das quantidades:
 * - físico (`stock`): mercadoria existente, incluindo avariada;
 * - reservado (`reserved_stock`): comprometido temporariamente;
 * - avariado (`damaged_stock`): subconjunto do físico sem condição de venda;
 * - disponível = físico - reservado - avariado (sem truncar em zero:
 *   divergência aparece);
 * - em trânsito: compra aprovada ainda não recebida (view do banco).
 */

export interface StockQuantities {
  /** Estoque físico. */
  physical: number;
  /** Comprometido temporariamente (ex.: reserva online). */
  reserved?: number;
  /** Sem condição normal de venda (subconjunto do físico). */
  damaged?: number;
}

export interface StockMovementInput {
  /** Delta do físico (negativo = saída). */
  physicalDelta: number;
  /** Delta do reservado (reserva/liberação não tocam o físico). */
  reservedDelta?: number;
  /** Delta do avariado. */
  damagedDelta?: number;
  /**
   * Exceção da sincronização offline: a venda já aconteceu fisicamente,
   * então não rejeita — registra a divergência quantificada.
   */
  allowNegative?: boolean;
}

export interface StockMovementEvaluation {
  /** true quando a operação pode ser aplicada. */
  allowed: boolean;
  /** Motivo da rejeição (mesma política do núcleo), quando houver. */
  reason?: string;
  physicalAfter: number;
  reservedAfter: number;
  damagedAfter: number;
  availableBefore: number;
  availableAfter: number;
  /** Quantidade acima do disponível aceita na exceção offline. */
  divergenceQuantity: number;
}

function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

/** Disponível oficial: físico - reservado - avariado, sem truncar. */
export function availableStock(quantities: StockQuantities): number {
  return round4(
    Number(quantities.physical || 0) -
      Number(quantities.reserved || 0) -
      Number(quantities.damaged || 0),
  );
}

/** A venda presencial enxerga o disponível: reserva online bloqueia o PDV. */
export function canSellQuantity(quantities: StockQuantities, quantity: number): boolean {
  return quantity > 0 && quantity <= availableStock(quantities);
}

/**
 * Avalia uma movimentação com a política 38.4: rejeita o que piora o
 * disponível abaixo de zero; entradas que só reduzem uma divergência
 * antiga continuam aceitas; na exceção offline, quantifica a divergência
 * em vez de rejeitar ou truncar.
 */
export function evaluateStockMovement(
  current: StockQuantities,
  movement: StockMovementInput,
): StockMovementEvaluation {
  const physical = Number(current.physical || 0);
  const reserved = Number(current.reserved || 0);
  const damaged = Number(current.damaged || 0);
  const physicalAfter = round4(physical + Number(movement.physicalDelta || 0));
  const reservedAfter = round4(reserved + Number(movement.reservedDelta || 0));
  const damagedAfter = round4(damaged + Number(movement.damagedDelta || 0));
  const availableBefore = availableStock(current);
  const availableAfter = round4(physicalAfter - reservedAfter - damagedAfter);

  const base = {
    physicalAfter,
    reservedAfter,
    damagedAfter,
    availableBefore,
    availableAfter,
    divergenceQuantity: 0,
  };

  if (reservedAfter < 0) {
    return { ...base, allowed: false, reason: "Reserva ficaria negativa." };
  }
  if (damagedAfter < 0) {
    return { ...base, allowed: false, reason: "Avariado ficaria negativo." };
  }
  if (physicalAfter >= 0 && damagedAfter > physicalAfter && !movement.allowNegative) {
    return { ...base, allowed: false, reason: "Avariado não pode superar o físico." };
  }

  if (availableAfter < 0 && availableAfter < availableBefore) {
    if (!movement.allowNegative) {
      return {
        ...base,
        allowed: false,
        reason: `Estoque insuficiente: disponível ${availableBefore} (físico ${physical}, reservado ${reserved}, avariado ${damaged}).`,
      };
    }
    return {
      ...base,
      allowed: true,
      divergenceQuantity: round4(Math.max(-availableAfter, 0) - Math.max(-availableBefore, 0)),
    };
  }

  return { ...base, allowed: true };
}
