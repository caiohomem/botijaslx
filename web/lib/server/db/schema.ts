import { pgTable, index, uuid, text, varchar, timestamp, uniqueIndex, bigint, boolean, integer, numeric, foreignKey, primaryKey } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"



export const cylinderHistory = pgTable("CylinderHistory", {
	id: uuid("Id").primaryKey().notNull(),
	cylinderId: uuid("CylinderId").notNull(),
	eventType: text("EventType").notNull(),
	details: varchar("Details", { length: 500 }),
	orderId: uuid("OrderId"),
	timestamp: timestamp("Timestamp", { withTimezone: true, mode: 'string' }).notNull(),
}, (table) => [
	index("IX_CylinderHistory_CylinderId").using("btree", table.cylinderId.asc().nullsLast().op("uuid_ops")),
]);

export const cylinders = pgTable("Cylinders", {
	cylinderId: uuid("CylinderId").primaryKey().notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	sequentialNumber: bigint("SequentialNumber", { mode: "number" }).notNull(),
	labelToken: varchar("LabelToken", { length: 100 }),
	state: text("State").notNull(),
	occurrenceNotes: text("OccurrenceNotes"),
	createdAt: timestamp("CreatedAt", { withTimezone: true, mode: 'string' }).notNull(),
}, (table) => [
	uniqueIndex("IX_Cylinders_LabelToken").using("btree", table.labelToken.asc().nullsLast().op("text_ops")),
]);

export const customers = pgTable("Customers", {
	customerId: uuid("CustomerId").primaryKey().notNull(),
	name: varchar("Name", { length: 200 }).notNull(),
	phone: varchar("Phone", { length: 20 }).notNull(),
	createdAt: timestamp("CreatedAt", { withTimezone: true, mode: 'string' }).notNull(),
	phoneType: varchar("PhoneType", { length: 20 }).default('PT').notNull(),
}, (table) => [
	uniqueIndex("IX_Customers_Phone").using("btree", table.phone.asc().nullsLast().op("text_ops")),
]);

export const orders = pgTable("Orders", {
	orderId: uuid("OrderId").primaryKey().notNull(),
	customerId: uuid("CustomerId").notNull(),
	status: text("Status").notNull(),
	createdAt: timestamp("CreatedAt", { withTimezone: true, mode: 'string' }).notNull(),
	completedAt: timestamp("CompletedAt", { withTimezone: true, mode: 'string' }),
	notifiedAt: timestamp("NotifiedAt", { withTimezone: true, mode: 'string' }),
	fulfillmentMethod: text("FulfillmentMethod").default('Pickup').notNull(),
	refillPaid: boolean("RefillPaid").default(false).notNull(),
	shippedAt: timestamp("ShippedAt", { withTimezone: true, mode: 'string' }),
	shippingPaid: boolean("ShippingPaid").default(false).notNull(),
	cancelledAt: timestamp("CancelledAt", { withTimezone: true, mode: 'string' }),
	cancellationNotes: varchar("CancellationNotes", { length: 500 }),
});

export const appSettings = pgTable("AppSettings", {
	appSettingsId: uuid("AppSettingsId").primaryKey().notNull(),
	storeName: varchar("StoreName", { length: 200 }).notNull(),
	storePhone: varchar("StorePhone", { length: 50 }).notNull(),
	storeLink: varchar("StoreLink", { length: 500 }).notNull(),
	appTitle: varchar("AppTitle", { length: 200 }).notNull(),
	whatsAppMessageTemplate: varchar("WhatsAppMessageTemplate", { length: 1000 }).notNull(),
	welcomeMessageTemplate: varchar("WelcomeMessageTemplate", { length: 1000 }).notNull(),
	thankYouMessageTemplate: varchar("ThankYouMessageTemplate", { length: 1000 }).notNull(),
	printerType: varchar("PrinterType", { length: 50 }).notNull(),
	labelWidthMm: integer("LabelWidthMm").notNull(),
	labelHeightMm: integer("LabelHeightMm").notNull(),
	soundNotificationsDisabled: boolean("SoundNotificationsDisabled").notNull(),
	updatedAt: timestamp("UpdatedAt", { withTimezone: true, mode: 'string' }).notNull(),
	debugEnabled: boolean("DebugEnabled").default(false).notNull(),
	shippingReadyMessageTemplate: varchar("ShippingReadyMessageTemplate", { length: 1000 }).default('Olá {name}! As suas {count} botija(s) de CO₂ estão prontas e vamos enviar para a morada indicada. {link}').notNull(),
	deadlineMessageTemplate: varchar("DeadlineMessageTemplate", { length: 1000 }).default('Olá {name}! As suas {count} botija(s) de CO₂ já estão prontas e à sua espera há {days} dia(s). Venha buscá-las quando puder!').notNull(),
	refillPriceEur: numeric("RefillPriceEur", { precision: 10, scale:  2 }).default('10.0').notNull(),
	sourceCylinderCostEur: numeric("SourceCylinderCostEur", { precision: 10, scale:  2 }).default('90.0').notNull(),
	sourceCylinderGasKg: numeric("SourceCylinderGasKg", { precision: 10, scale:  3 }).default('17.0').notNull(),
	consumerCylinderGasG: numeric("ConsumerCylinderGasG", { precision: 10, scale:  1 }).default('425.0').notNull(),
});

export const cylinderRefs = pgTable("CylinderRefs", {
	orderId: uuid("OrderId").notNull(),
	cylinderId: uuid("CylinderId").notNull(),
}, (table) => [
	foreignKey({
			columns: [table.orderId],
			foreignColumns: [orders.orderId],
			name: "FK_CylinderRefs_Orders_OrderId"
		}).onDelete("cascade"),
	primaryKey({ columns: [table.orderId, table.cylinderId], name: "PK_CylinderRefs"}),
]);
