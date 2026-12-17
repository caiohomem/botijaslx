import type { Customer, CustomerPhoneType } from './customer';
import type { Cylinder, CylinderState } from './cylinder';
import type { CylinderHistoryEntry } from './cylinderHistoryEntry';
import type { Guid } from './ids';
import type { Instant } from './instant';
import type { FulfillmentMethod, RefillOrder, RefillOrderStatus } from './refillOrder';
import type { LabelToken, PhoneNumber } from './valueObjects';

/*
 * Same contracts as the .NET repositories, which share one DbContext per request.
 * Implementations must keep that behaviour: an entity returned by a find method is the
 * same instance on every later find in the request, its changes are tracked, and
 * `saveChanges` on any repository persists everything pending in one go.
 */

export type FillingQueueItem = {
  cylinderId: Guid;
  sequentialNumber: number;
  labelToken: string | null;
  state: CylinderState;
  receivedAt: Instant;
  orderId: Guid;
  customerName: string;
  customerPhone: string;
  customerPhoneType: CustomerPhoneType;
  fulfillmentMethod: FulfillmentMethod;
  totalCylindersInOrder: number;
  readyCylindersInOrder: number;
};

export type ProblemCylinderItem = {
  cylinderId: Guid;
  sequentialNumber: number;
  labelToken: string | null;
  state: CylinderState;
  occurrenceNotes: string | null;
  createdAt: Instant;
  orderId: Guid | null;
  orderStatus: RefillOrderStatus | null;
  customerId: Guid | null;
  customerName: string | null;
  customerPhone: string | null;
  customerPhoneType: CustomerPhoneType | null;
};

export type CurrentCylinderOrderInfo = {
  cylinderId: Guid;
  orderId: Guid;
  orderStatus: RefillOrderStatus;
  orderCreatedAt: Instant;
  fulfillmentMethod: FulfillmentMethod;
  refillPaid: boolean;
  shippingPaid: boolean;
  completedAt: Instant | null;
  cancelledAt: Instant | null;
  cancellationNotes: string | null;
};

export interface CustomerRepository {
  findById(customerId: Guid): Promise<Customer | null>;
  findByPhone(phone: PhoneNumber): Promise<Customer | null>;
  search(query: string | null): Promise<Customer[]>;
  add(customer: Customer): Promise<void>;
  update(customer: Customer): Promise<void>;
  delete(customer: Customer): Promise<void>;
  saveChanges(): Promise<void>;
}

export interface CylinderRepository {
  findById(cylinderId: Guid): Promise<Cylinder | null>;
  findByLabelToken(labelToken: LabelToken): Promise<Cylinder | null>;
  findBySequentialNumber(sequentialNumber: number): Promise<Cylinder | null>;
  findInOpenOrder(cylinderId: Guid): Promise<Cylinder | null>;
  /** Id of the open order holding the cylinder, if any. */
  findOpenOrderId(cylinderId: Guid): Promise<Guid | null>;
  /** The customer's cylinders still to fill (Received, in open orders). */
  countPendingByCustomer(customerId: Guid): Promise<number>;
  /** The customer's ready cylinders in ReadyForPickup orders (WhatsApp count). */
  countReadyForPickupByCustomer(customerId: Guid): Promise<number>;
  findByOrderId(orderId: Guid): Promise<Cylinder[]>;
  findByCustomerId(customerId: Guid): Promise<Cylinder[]>;
  getProblemCylinders(): Promise<ProblemCylinderItem[]>;
  getFillingQueue(): Promise<FillingQueueItem[]>;
  /** A cylinder with sequential number 0 gets `MAX + 1`, counting unsaved ones too. */
  add(cylinder: Cylinder): Promise<void>;
  delete(cylinder: Cylinder): Promise<void>;
  saveChanges(): Promise<void>;
}

export interface CylinderHistoryRepository {
  getByCylinderId(cylinderId: Guid): Promise<CylinderHistoryEntry[]>;
  findById(historyEntryId: Guid): Promise<CylinderHistoryEntry | null>;
  getLatestByCylinderId(cylinderId: Guid): Promise<CylinderHistoryEntry | null>;
  add(entry: CylinderHistoryEntry): Promise<void>;
  saveChanges(): Promise<void>;
}

export interface RefillOrderRepository {
  findById(orderId: Guid): Promise<RefillOrder | null>;
  findByCylinderId(cylinderId: Guid): Promise<RefillOrder | null>;
  findCurrentCylinderOrdersByCustomer(customerId: Guid): Promise<CurrentCylinderOrderInfo[]>;
  findOpenOrdersByCustomer(customerId: Guid): Promise<RefillOrder[]>;
  findAllByCustomer(customerId: Guid): Promise<RefillOrder[]>;
  findReadyForPickup(customerId?: Guid | null): Promise<RefillOrder[]>;
  getReadyAtByOrder(): Promise<Map<Guid, Instant>>;
  add(order: RefillOrder): Promise<void>;
  delete(order: RefillOrder): Promise<void>;
  saveChanges(): Promise<void>;
  /**
   * Serialises changes to one order. Without this lock, parallel "full" marks save every
   * cylinder as Ready while the last write leaves the order Open, so the cylinders drop
   * out of the filling queue and never reach Out.
   */
  executeLocked(orderId: Guid, action: () => Promise<void>): Promise<void>;
}
