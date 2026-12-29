/** Cylinder states that count as already processed at filling (aligned with RefillOrder.isCylinderReadyForPickup). */
const PROCESSED_STATES = new Set(['Ready', 'Problem', 'Delivered']);

export type FillingScanFromHistory = {
  cylinderId: string;
  state: string;
  currentOrderId: string | null;
  currentOrderStatus: string | null;
};

export type FillingScanDecision =
  | { kind: 'markReadyIdempotent'; cylinderId: string }
  | { kind: 'alreadyProcessed' }
  | { kind: 'notInQueue' };

export function isProcessedForFilling(state: string): boolean {
  return PROCESSED_STATES.has(state);
}

/**
 * When a scan does not match a row in the filling queue, decide whether to idempotently mark
 * ready, show "already filled", or show not-in-queue — based on cylinder and order state.
 */
export function decideFillingScanOffQueue(data: FillingScanFromHistory): FillingScanDecision {
  if (!data.currentOrderId || !isProcessedForFilling(data.state)) {
    return { kind: 'notInQueue' };
  }

  if (data.currentOrderStatus === 'Open') {
    return { kind: 'markReadyIdempotent', cylinderId: data.cylinderId };
  }

  return { kind: 'alreadyProcessed' };
}