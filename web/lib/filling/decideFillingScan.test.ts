import { describe, expect, it } from 'vitest';
import { decideFillingScanOffQueue, fillingScanQueue, isProcessedForFilling } from './decideFillingScan';

describe('isProcessedForFilling', () => {
  it('treats Ready, Problem and Delivered as processed', () => {
    expect(isProcessedForFilling('Ready')).toBe(true);
    expect(isProcessedForFilling('Problem')).toBe(true);
    expect(isProcessedForFilling('Delivered')).toBe(true);
    expect(isProcessedForFilling('Received')).toBe(false);
  });
});

describe('decideFillingScanOffQueue', () => {
  const base = {
    cylinderId: 'c1',
    state: 'Ready',
    currentOrderId: 'o1',
    currentOrderStatus: 'Open',
  };

  it('idempotently marks when order is still open', () => {
    expect(decideFillingScanOffQueue(base)).toEqual({
      kind: 'markReadyIdempotent',
      cylinderId: 'c1',
    });
  });

  it('shows already processed when order left filling (ReadyForPickup)', () => {
    expect(
      decideFillingScanOffQueue({ ...base, currentOrderStatus: 'ReadyForPickup' }),
    ).toEqual({ kind: 'alreadyProcessed' });
  });

  it('shows already processed when order is completed', () => {
    expect(decideFillingScanOffQueue({ ...base, currentOrderStatus: 'Completed' })).toEqual({
      kind: 'alreadyProcessed',
    });
  });

  it('reports not in queue when cylinder is still Received', () => {
    expect(
      decideFillingScanOffQueue({ ...base, state: 'Received', currentOrderStatus: 'Open' }),
    ).toEqual({ kind: 'notInQueue' });
  });

  it('reports not in queue when there is no order', () => {
    expect(
      decideFillingScanOffQueue({ ...base, currentOrderId: null, currentOrderStatus: null }),
    ).toEqual({ kind: 'notInQueue' });
  });
});

describe('fillingScanQueue', () => {
  it('maps filling, pickup, shipping, problem and delivered locations', () => {
    expect(fillingScanQueue({ state: 'Received', currentOrderStatus: 'Open' })).toBe('filling');
    expect(
      fillingScanQueue({
        state: 'Ready',
        currentOrderStatus: 'ReadyForPickup',
        fulfillmentMethod: 'Pickup',
      }),
    ).toBe('pickup');
    expect(
      fillingScanQueue({
        state: 'Ready',
        currentOrderStatus: 'ReadyForPickup',
        fulfillmentMethod: 'Shipping',
      }),
    ).toBe('shipping');
    expect(fillingScanQueue({ state: 'Problem', currentOrderStatus: 'ReadyForPickup' })).toBe('problem');
    expect(fillingScanQueue({ state: 'Delivered', currentOrderStatus: 'Completed' })).toBe('delivered');
    expect(fillingScanQueue({ state: 'Ready', currentOrderStatus: 'Cancelled' })).toBe('cancelled');
  });
});