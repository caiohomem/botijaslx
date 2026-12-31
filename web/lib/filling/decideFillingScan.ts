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

export type FillingScanQueue =
  | 'filling'
  | 'pickup'
  | 'shipping'
  | 'problem'
  | 'delivered'
  | 'cancelled'
  | 'none';

export type FillingScanLocationInput = {
  state: string;
  currentOrderStatus: string | null;
  fulfillmentMethod?: string | null;
  shippedAt?: string | null;
};

/** Where the cylinder sits after it is no longer waiting to be filled. */
export function fillingScanQueue(data: FillingScanLocationInput): FillingScanQueue {
  if (data.currentOrderStatus === 'Cancelled') return 'cancelled';
  if (data.state === 'Problem') return 'problem';
  if (data.state === 'Delivered' || data.currentOrderStatus === 'Completed' || data.shippedAt) {
    return 'delivered';
  }
  if (data.state === 'Ready' && data.currentOrderStatus === 'ReadyForPickup') {
    return data.fulfillmentMethod === 'Shipping' ? 'shipping' : 'pickup';
  }
  if (data.state === 'Received' && data.currentOrderStatus === 'Open') return 'filling';
  return 'none';
}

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