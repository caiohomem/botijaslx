import type { Cylinder, CylinderState } from './cylinder';
import { ArgumentError, InvalidOperationError, isNullOrWhiteSpace } from './errors';
import type { DomainEvent } from './events';
import { newGuid, sameGuid, type Guid } from './ids';
import { now, type Instant } from './instant';

export const REFILL_ORDER_STATUSES = ['Open', 'ReadyForPickup', 'Completed', 'Cancelled'] as const;
export type RefillOrderStatus = (typeof REFILL_ORDER_STATUSES)[number];

export const FULFILLMENT_METHODS = ['Pickup', 'Shipping'] as const;
export type FulfillmentMethod = (typeof FULFILLMENT_METHODS)[number];

/**
 * `Enum.TryParse<FulfillmentMethod>(value, ignoreCase: true)`: names in any case, or the
 * numeric value. Undefined numbers, which .NET would accept, are rejected.
 */
export function parseFulfillmentMethod(value: string | null | undefined): FulfillmentMethod | null {
  const trimmed = (value ?? '').trim();
  const byName = FULFILLMENT_METHODS.find((method) => method.toLowerCase() === trimmed.toLowerCase());
  if (byName) {
    return byName;
  }
  if (/^[+]?0*\d+$/.test(trimmed)) {
    return FULFILLMENT_METHODS[Number(trimmed)] ?? null;
  }
  return null;
}

/** Order membership only: a cylinder's state lives on the cylinder itself. */
export type CylinderRef = { orderId: Guid; cylinderId: Guid };

export type RefillOrderProps = {
  orderId: Guid;
  customerId: Guid;
  status: RefillOrderStatus;
  fulfillmentMethod: FulfillmentMethod;
  refillPaid: boolean;
  shippingPaid: boolean;
  createdAt: Instant;
  completedAt: Instant | null;
  notifiedAt: Instant | null;
  shippedAt: Instant | null;
  cancelledAt: Instant | null;
  cancellationNotes: string | null;
  cylinders: CylinderRef[];
};

export class RefillOrder {
  private _domainEvents: DomainEvent[] = [];

  private constructor(private props: RefillOrderProps) {}

  static create(
    customerId: Guid,
    fulfillmentMethod: FulfillmentMethod = 'Pickup',
    refillPaid = false,
    shippingPaid = false,
  ): RefillOrder {
    const order = new RefillOrder({
      orderId: newGuid(),
      customerId,
      status: 'Open',
      fulfillmentMethod,
      refillPaid,
      shippingPaid,
      createdAt: now(),
      completedAt: null,
      notifiedAt: null,
      shippedAt: null,
      cancelledAt: null,
      cancellationNotes: null,
      cylinders: [],
    });
    order._domainEvents.push({ type: 'OrderCreated', orderId: order.orderId, customerId });
    return order;
  }

  static restore(props: RefillOrderProps): RefillOrder {
    return new RefillOrder({ ...props, cylinders: props.cylinders.map((ref) => ({ ...ref })) });
  }

  get orderId(): Guid {
    return this.props.orderId;
  }
  get customerId(): Guid {
    return this.props.customerId;
  }
  get status(): RefillOrderStatus {
    return this.props.status;
  }
  get fulfillmentMethod(): FulfillmentMethod {
    return this.props.fulfillmentMethod;
  }
  get refillPaid(): boolean {
    return this.props.refillPaid;
  }
  get shippingPaid(): boolean {
    return this.props.shippingPaid;
  }
  get createdAt(): Instant {
    return this.props.createdAt;
  }
  get completedAt(): Instant | null {
    return this.props.completedAt;
  }
  get notifiedAt(): Instant | null {
    return this.props.notifiedAt;
  }
  get shippedAt(): Instant | null {
    return this.props.shippedAt;
  }
  get cancelledAt(): Instant | null {
    return this.props.cancelledAt;
  }
  get cancellationNotes(): string | null {
    return this.props.cancellationNotes;
  }
  get cylinders(): readonly CylinderRef[] {
    return this.props.cylinders;
  }
  get domainEvents(): readonly DomainEvent[] {
    return this._domainEvents;
  }

  get needsNotification(): boolean {
    return this.props.status === 'ReadyForPickup' && this.props.notifiedAt == null;
  }

  hasCylinder(cylinderId: Guid): boolean {
    return this.props.cylinders.some((ref) => sameGuid(ref.cylinderId, cylinderId));
  }

  updateFulfillmentDetails(fulfillmentMethod: FulfillmentMethod, refillPaid: boolean, shippingPaid: boolean): void {
    if (this.props.status !== 'Open') {
      throw new InvalidOperationError(`Cannot update fulfillment details. Current status: ${this.props.status}`);
    }

    this.props.fulfillmentMethod = fulfillmentMethod;
    this.props.refillPaid = refillPaid;
    this.props.shippingPaid = shippingPaid;
  }

  addCylinder(cylinder: Cylinder): void {
    if (this.props.status !== 'Open') {
      throw new InvalidOperationError(`Cannot add cylinder to order. Current status: ${this.props.status}`);
    }

    if (this.hasCylinder(cylinder.cylinderId)) {
      throw new InvalidOperationError('Cylinder already added to this order');
    }

    this.props.cylinders.push({ orderId: this.orderId, cylinderId: cylinder.cylinderId });
  }

  /**
   * Takes the cylinder off this order. The exit stays in history: its new cycle must not
   * remain attached here while the order still has other cylinders.
   */
  releaseCylinder(cylinderId: Guid): boolean {
    const index = this.props.cylinders.findIndex((ref) => sameGuid(ref.cylinderId, cylinderId));
    if (index < 0) {
      return false;
    }

    this.props.cylinders.splice(index, 1);
    return true;
  }

  cancel(notes: string): void {
    if (this.props.status === 'Completed') {
      throw new InvalidOperationError('Cannot cancel a completed order');
    }

    if (this.props.status === 'Cancelled') {
      throw new InvalidOperationError('Order is already cancelled');
    }

    if (isNullOrWhiteSpace(notes)) {
      throw new ArgumentError('Cancellation notes cannot be empty', 'notes');
    }

    this.props.status = 'Cancelled';
    this.props.cancelledAt = now();
    this.props.cancellationNotes = notes.trim();
    this.props.completedAt = null;
    this.props.notifiedAt = null;
    this.props.shippedAt = null;
  }

  /**
   * Recomputes status from the cylinders' current state. Terminal orders (Completed or
   * Cancelled) are left alone: their cylinders may already be in another cycle.
   */
  recalculateStatus(cylinders: Iterable<Cylinder>): void {
    if (this.props.status === 'Cancelled' || this.props.status === 'Completed') {
      return;
    }

    const byId = new Map<string, Cylinder>();
    for (const cylinder of cylinders) {
      byId.set(cylinder.cylinderId.toLowerCase(), cylinder);
    }

    const orderCylinders = this.props.cylinders
      .map((ref) => byId.get(ref.cylinderId.toLowerCase()))
      .filter((cylinder): cylinder is Cylinder => cylinder != null);

    if (orderCylinders.length === 0 || orderCylinders.length !== this.props.cylinders.length) {
      return;
    }

    if (orderCylinders.every((cylinder) => cylinder.state === 'Delivered')) {
      this.props.status = 'Completed';
      this.props.completedAt ??= now();
      return;
    }

    if (orderCylinders.every((cylinder) => RefillOrder.isCylinderReadyForPickup(cylinder.state))) {
      if (this.props.status !== 'ReadyForPickup') {
        this.props.status = 'ReadyForPickup';
        this._domainEvents.push({
          type: 'OrderBecameReadyForPickup',
          orderId: this.orderId,
          customerId: this.customerId,
          cylinderCount: this.props.cylinders.length,
        });
      }

      this.props.completedAt = null;
      return;
    }

    this.props.status = 'Open';
    this.props.completedAt = null;
    this.props.notifiedAt = null;
    this.props.shippedAt = null;
    this.props.cancelledAt = null;
    this.props.cancellationNotes = null;
  }

  complete(cylinders: Iterable<Cylinder>): void {
    if (this.props.status !== 'ReadyForPickup') {
      throw new InvalidOperationError(`Cannot complete order. Current status: ${this.props.status}`);
    }

    const byId = new Map<string, Cylinder>();
    for (const cylinder of cylinders) {
      byId.set(cylinder.cylinderId.toLowerCase(), cylinder);
    }

    const allDelivered =
      this.props.cylinders.length > 0 &&
      this.props.cylinders.every((ref) => byId.get(ref.cylinderId.toLowerCase())?.state === 'Delivered');

    if (!allDelivered) {
      throw new InvalidOperationError('Cannot complete order. Not all cylinders are delivered');
    }

    this.props.status = 'Completed';
    this.props.completedAt = now();
    this._domainEvents.push({ type: 'OrderCompleted', orderId: this.orderId, customerId: this.customerId });
  }

  markAsNotified(): void {
    if (this.props.status !== 'ReadyForPickup') {
      throw new InvalidOperationError(`Cannot mark order as notified. Current status: ${this.props.status}`);
    }

    this.props.notifiedAt = now();
  }

  markAsShipped(): void {
    if (this.props.fulfillmentMethod !== 'Shipping') {
      throw new InvalidOperationError('Cannot mark order as shipped when fulfillment method is pickup');
    }

    if (this.props.status !== 'Completed') {
      throw new InvalidOperationError(`Cannot mark order as shipped. Current status: ${this.props.status}`);
    }

    this.props.shippedAt ??= now();
  }

  static isCylinderReadyForPickup(state: CylinderState): boolean {
    return state === 'Ready' || state === 'Problem' || state === 'Delivered';
  }

  clearDomainEvents(): void {
    this._domainEvents = [];
  }
}
