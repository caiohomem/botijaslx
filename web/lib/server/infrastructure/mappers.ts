import { AppSettings, type AppSettingsProps } from '../domain/appSettings';
import { Customer, type CustomerPhoneType } from '../domain/customer';
import { Cylinder, type CylinderState } from '../domain/cylinder';
import type { CylinderEventType, CylinderHistoryEntry } from '../domain/cylinderHistoryEntry';
import { parseInstant } from '../domain/instant';
import { RefillOrder, type FulfillmentMethod, type RefillOrderStatus } from '../domain/refillOrder';
import { LabelToken, PhoneNumber } from '../domain/valueObjects';
import type { appSettings, customers, cylinderHistory, cylinders, orders } from '../db/schema';

export type CustomerRow = typeof customers.$inferSelect;
export type CylinderRow = typeof cylinders.$inferSelect;
export type OrderRow = typeof orders.$inferSelect;
export type HistoryRow = typeof cylinderHistory.$inferSelect;
export type AppSettingsRow = typeof appSettings.$inferSelect;

const lower = (id: string) => id.toLowerCase();
const instantOrNull = (value: string | null) => (value == null ? null : parseInstant(value));

/*
 * Rows written here are also the change-tracking snapshots, so every field must map to a
 * stable, comparable value: ids lowercase, timestamps as fixed-width Instants.
 */

export function customerFromRow(row: CustomerRow): Customer {
  return Customer.restore({
    customerId: lower(row.customerId),
    name: row.name,
    phone: PhoneNumber.fromStorage(row.phone),
    phoneType: row.phoneType as CustomerPhoneType,
    createdAt: parseInstant(row.createdAt),
  });
}

export function customerToRow(customer: Customer): CustomerRow {
  return {
    customerId: customer.customerId,
    name: customer.name,
    phone: customer.phone.value,
    phoneType: customer.phoneType,
    createdAt: customer.createdAt,
  };
}

export function cylinderFromRow(row: CylinderRow): Cylinder {
  return Cylinder.restore({
    cylinderId: lower(row.cylinderId),
    sequentialNumber: row.sequentialNumber,
    // EF converts on load with LabelToken.Create, which trims and uppercases.
    labelToken: row.labelToken != null && row.labelToken.trim() !== '' ? LabelToken.create(row.labelToken) : null,
    state: row.state as CylinderState,
    occurrenceNotes: row.occurrenceNotes,
    createdAt: parseInstant(row.createdAt),
  });
}

export function cylinderToRow(cylinder: Cylinder): CylinderRow {
  return {
    cylinderId: cylinder.cylinderId,
    sequentialNumber: cylinder.sequentialNumber,
    labelToken: cylinder.labelToken?.value ?? null,
    state: cylinder.state,
    occurrenceNotes: cylinder.occurrenceNotes,
    createdAt: cylinder.createdAt,
  };
}

export function orderFromRow(row: OrderRow, cylinderIds: string[]): RefillOrder {
  const orderId = lower(row.orderId);
  return RefillOrder.restore({
    orderId,
    customerId: lower(row.customerId),
    status: row.status as RefillOrderStatus,
    fulfillmentMethod: row.fulfillmentMethod as FulfillmentMethod,
    refillPaid: row.refillPaid,
    shippingPaid: row.shippingPaid,
    createdAt: parseInstant(row.createdAt),
    completedAt: instantOrNull(row.completedAt),
    notifiedAt: instantOrNull(row.notifiedAt),
    shippedAt: instantOrNull(row.shippedAt),
    cancelledAt: instantOrNull(row.cancelledAt),
    cancellationNotes: row.cancellationNotes,
    cylinders: cylinderIds.map((cylinderId) => ({ orderId, cylinderId: lower(cylinderId) })),
  });
}

export function orderToRow(order: RefillOrder): OrderRow {
  return {
    orderId: order.orderId,
    customerId: order.customerId,
    status: order.status,
    fulfillmentMethod: order.fulfillmentMethod,
    refillPaid: order.refillPaid,
    shippingPaid: order.shippingPaid,
    createdAt: order.createdAt,
    completedAt: order.completedAt,
    notifiedAt: order.notifiedAt,
    shippedAt: order.shippedAt,
    cancelledAt: order.cancelledAt,
    cancellationNotes: order.cancellationNotes,
  };
}

export function historyFromRow(row: HistoryRow): CylinderHistoryEntry {
  return {
    id: lower(row.id),
    cylinderId: lower(row.cylinderId),
    eventType: row.eventType as CylinderEventType,
    details: row.details,
    orderId: row.orderId == null ? null : lower(row.orderId),
    timestamp: parseInstant(row.timestamp),
  };
}

export function historyToRow(entry: CylinderHistoryEntry): HistoryRow {
  return { ...entry };
}

export function appSettingsFromRow(row: AppSettingsRow): AppSettings {
  return AppSettings.restore({
    appSettingsId: lower(row.appSettingsId),
    storeName: row.storeName,
    storePhone: row.storePhone,
    storeLink: row.storeLink,
    appTitle: row.appTitle,
    whatsAppMessageTemplate: row.whatsAppMessageTemplate,
    shippingReadyMessageTemplate: row.shippingReadyMessageTemplate,
    welcomeMessageTemplate: row.welcomeMessageTemplate,
    thankYouMessageTemplate: row.thankYouMessageTemplate,
    deadlineMessageTemplate: row.deadlineMessageTemplate,
    printerType: row.printerType,
    labelWidthMm: row.labelWidthMm,
    labelHeightMm: row.labelHeightMm,
    debugEnabled: row.debugEnabled,
    soundNotificationsDisabled: row.soundNotificationsDisabled,
    refillPriceEur: Number(row.refillPriceEur),
    sourceCylinderCostEur: Number(row.sourceCylinderCostEur),
    sourceCylinderGasKg: Number(row.sourceCylinderGasKg),
    consumerCylinderGasG: Number(row.consumerCylinderGasG),
    updatedAt: parseInstant(row.updatedAt),
  });
}

export function appSettingsToRow(settings: AppSettings): AppSettingsRow {
  const s: Readonly<AppSettingsProps> = settings.snapshot;
  return {
    appSettingsId: s.appSettingsId,
    storeName: s.storeName,
    storePhone: s.storePhone,
    storeLink: s.storeLink,
    appTitle: s.appTitle,
    whatsAppMessageTemplate: s.whatsAppMessageTemplate,
    shippingReadyMessageTemplate: s.shippingReadyMessageTemplate,
    welcomeMessageTemplate: s.welcomeMessageTemplate,
    thankYouMessageTemplate: s.thankYouMessageTemplate,
    deadlineMessageTemplate: s.deadlineMessageTemplate,
    printerType: s.printerType,
    labelWidthMm: s.labelWidthMm,
    labelHeightMm: s.labelHeightMm,
    debugEnabled: s.debugEnabled,
    soundNotificationsDisabled: s.soundNotificationsDisabled,
    refillPriceEur: String(s.refillPriceEur),
    sourceCylinderCostEur: String(s.sourceCylinderCostEur),
    sourceCylinderGasKg: String(s.sourceCylinderGasKg),
    consumerCylinderGasG: String(s.consumerCylinderGasG),
    updatedAt: s.updatedAt,
  };
}
