import { notificationTarget } from "@/src/components/notifications/notificationText";

test("a sale opens the seller's sales, and a purchase opens the buyer's purchases", () => {
  const order = { targetType: "order", targetId: "order-1" };
  expect(notificationTarget({ ...order, kind: "sale" })).toBe("/payouts");
  expect(notificationTarget({ ...order, kind: "order_paid" })).toBe("/artist/shop/purchases");
  expect(notificationTarget({ ...order, kind: "sale", targetId: null })).toBeNull();
});
