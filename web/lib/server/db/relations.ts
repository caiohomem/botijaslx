import { relations } from "drizzle-orm/relations";
import { orders, cylinderRefs } from "./schema";

export const cylinderRefsRelations = relations(cylinderRefs, ({one}) => ({
	order: one(orders, {
		fields: [cylinderRefs.orderId],
		references: [orders.orderId]
	}),
}));

export const ordersRelations = relations(orders, ({many}) => ({
	cylinderRefs: many(cylinderRefs),
}));