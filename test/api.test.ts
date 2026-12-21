import { beforeEach, describe, expect, it } from "vitest";
import { app, WEBHOOK_SECRET } from "../src/app";
import { db, resetDb } from "../src/db";

beforeEach(() => resetDb());

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

describe("API", () => {
  it("lists products", async () => {
    const res = await app.request("/products");
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: unknown[] };
    expect(json.data.length).toBe(4);
  });

  it("refuses to place an order without a user", async () => {
    const res = await post("/orders", { lines: [{ productId: 1, quantity: 1 }] });
    expect(res.status).toBe(401);
  });

  it("places an order at the standard price for a first-time customer", async () => {
    const res = await post(
      "/orders",
      { lines: [{ productId: 1, quantity: 1 }] },
      { "x-user-id": "u_alice" },
    );
    expect(res.status).toBe(201);
    const json = (await res.json()) as { data: { total: string; status: string } };
    expect(json.data.status).toBe("pending");
    expect(json.data.total).toBe("153.99");
  });

  it("rejects an unknown product", async () => {
    const res = await post(
      "/orders",
      { lines: [{ productId: 999, quantity: 1 }] },
      { "x-user-id": "u_alice" },
    );
    expect(res.status).toBe(400);
  });
});

// Bug 5: any logged-in customer could read any order by changing the id
describe("order privacy", () => {
  const placeOrder = async (userId: string) => {
    const res = await post("/orders", { lines: [{ productId: 1, quantity: 1 }] }, { "x-user-id": userId });
    return ((await res.json()) as { data: { id: number } }).data;
  };

  it("lets the owner see their own order", async () => {
    const order = await placeOrder("u_alice");
    const res = await app.request(`/orders/${order.id}`, { headers: { "x-user-id": "u_alice" } });
    expect(res.status).toBe(200);
  });
  it("hides another customer's order with a 404", async () => {
    const order = await placeOrder("u_alice");
    const res = await app.request(`/orders/${order.id}`, { headers: { "x-user-id": "u_bob" } });
    expect(res.status).toBe(404);
  });
  it("needs a logged-in user", async () => {
    const order = await placeOrder("u_alice");
    const res = await app.request(`/orders/${order.id}`);
    expect(res.status).toBe(401);
  });
});

// Bug 6: the same "paid" webhook arriving twice was processed twice
describe("payment webhook retries", () => {
  const placeOrder = async (userId: string) => {
    const res = await post("/orders", { lines: [{ productId: 1, quantity: 1 }] }, { "x-user-id": userId });
    return ((await res.json()) as { data: { id: number } }).data;
  };
  const payWebhook = (orderId: number, paymentId = "pay_1") =>
    post("/webhooks/payment", { orderId, paymentId, status: "paid" }, { "x-webhook-secret": WEBHOOK_SECRET });
  const credit = (id: string) => db.users.find((u) => u.id === id)?.credit;

  it("marks the order paid and gives the referrer GBP 5", async () => {
    const order = await placeOrder("u_bob");
    expect((await payWebhook(order.id)).status).toBe(200);
    expect(db.orders[0]?.status).toBe("paid");
    expect(credit("u_alice")).toBe("5.00");
  });
  it("does not pay the reward again when the same webhook arrives twice", async () => {
    const order = await placeOrder("u_bob");
    await payWebhook(order.id);
    const repeat = await payWebhook(order.id);
    expect(repeat.status).toBe(200);
    expect(credit("u_alice")).toBe("5.00");
  });
  it("does not move a dispatched order back to paid on a late retry", async () => {
    const order = await placeOrder("u_bob");
    await payWebhook(order.id);
    db.orders[0]!.status = "dispatched";
    await payWebhook(order.id);
    expect(db.orders[0]?.status).toBe("dispatched");
  });
  it("rejects a webhook with the wrong secret", async () => {
    const order = await placeOrder("u_bob");
    const res = await post(
      "/webhooks/payment",
      { orderId: order.id, paymentId: "x", status: "paid" },
      { "x-webhook-secret": "wrong" },
    );
    expect(res.status).toBe(401);
  });
});

// Bug 7: the referral reward was paid on every order, not just the first
describe("referral reward is paid once", () => {
  const placeOrder = async (userId: string) => {
    const res = await post("/orders", { lines: [{ productId: 1, quantity: 1 }] }, { "x-user-id": userId });
    return ((await res.json()) as { data: { id: number } }).data;
  };
  const payWebhook = (orderId: number, paymentId: string) =>
    post("/webhooks/payment", { orderId, paymentId, status: "paid" }, { "x-webhook-secret": WEBHOOK_SECRET });
  const credit = (id: string) => db.users.find((u) => u.id === id)?.credit;

  it("does not pay the referrer for the referred customer's second order", async () => {
    const first = await placeOrder("u_bob");
    await payWebhook(first.id, "pay_1");
    const second = await placeOrder("u_bob");
    await payWebhook(second.id, "pay_2");
    expect(credit("u_alice")).toBe("5.00");
  });
  it("still pays if the first order failed and the second is the first paid", async () => {
    await placeOrder("u_bob"); // never paid
    const second = await placeOrder("u_bob");
    await payWebhook(second.id, "pay_2");
    expect(credit("u_alice")).toBe("5.00");
  });
  it("gives no reward to a customer who wasn't referred", async () => {
    const order = await placeOrder("u_alice");
    await payWebhook(order.id, "pay_1");
    expect(credit("u_alice")).toBe("0.00");
  });
});

// Bug 8: any number was accepted as a quantity
describe("order quantity validation", () => {
  for (const quantity of [0, -1, 1.5]) {
    it(`rejects quantity ${quantity}`, async () => {
      const res = await post("/orders", { lines: [{ productId: 1, quantity }] }, { "x-user-id": "u_alice" });
      expect(res.status).toBe(400);
    });
  }
  it("accepts a normal quantity of 2", async () => {
    const res = await post("/orders", { lines: [{ productId: 3, quantity: 2 }] }, { "x-user-id": "u_alice" });
    expect(res.status).toBe(201);
  });
});
