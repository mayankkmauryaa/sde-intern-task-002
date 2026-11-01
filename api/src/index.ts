import { Hono } from "hono";
import { D1Database } from "d1";

type Env = {
  DB: D1Database;
};

const app = new Hono<{ Bindings: Env }>();

// --- Homes ---

app.post("/api/homes", async (c) => {
  const body = await c.json<{ name: string }>();
  if (!body?.name) {
    return c.json({ error: "name is required" }, 422);
  }
  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  await c
    .env()
    .exec(`INSERT INTO homes (id, name, created_at) VALUES (?, ?, ?)`, [
      id,
      body.name,
      now,
    ]);
  return c.json({ id, name: body.name }, 201);
});

app.post("/api/homes/:homeId/members", async (c) => {
  const homeId = c.param("homeId");
  const body = await c.json<{ name: string }>();
  if (!body?.name) {
    return c.json({ error: "name is required" }, 422);
  }
  // Check home exists
  const home = await c
    .env()
    .exec(`SELECT id FROM homes WHERE id = ?`, [homeId]);
  if ((home as any).results?.length === 0) {
    return c.json({ error: "home not found" }, 404);
  }
  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  await c
    .env()
    .exec(
      `INSERT INTO members (id, home_id, name, created_at) VALUES (?, ?, ?, ?)`,
      [id, homeId, body.name, now],
    );
  return c.json({ id, homeId, name: body.name }, 201);
});

app.get("/api/homes/:homeId/members", async (c) => {
  const homeId = c.param("homeId");
  const members = await c
    .env()
    .exec(
      `SELECT id, name FROM members WHERE home_id = ? ORDER BY created_at`,
      [homeId],
    );
  return c.json({ members: (members as any).results });
});

// --- Bills ---

app.post("/api/homes/:homeId/bills", async (c) => {
  const homeId = c.param("homeId");
  const body = await c.json<{ title: string; totalCents: number }>();

  if (
    !body?.title ||
    typeof body.totalCents !== "number" ||
    !Number.isInteger(body.totalCents) ||
    body.totalCents <= 0
  ) {
    return c.json({ error: "totalCents must be a positive whole number" }, 422);
  }

  // Check home has members
  const members = await c
    .env()
    .exec(
      `SELECT id, name FROM members WHERE home_id = ? ORDER BY created_at`,
      [homeId],
    );
  const memberList = (members as any).results;
  if (memberList.length === 0) {
    return c.json({ error: "home has no members" }, 422);
  }

  // Check home exists
  const home = await c
    .env()
    .exec(`SELECT id FROM homes WHERE id = ?`, [homeId]);
  if ((home as any).results?.length === 0) {
    return c.json({ error: "home not found" }, 404);
  }

  const billId = crypto.randomUUID();
  const totalCents = body.totalCents;
  const now = Math.floor(Date.now() / 1000);

  // Insert bill
  await c
    .env()
    .exec(
      `INSERT INTO bills (id, home_id, title, total_cents, created_at) VALUES (?, ?, ?, ?, ?)`,
      [billId, homeId, body.title, totalCents, now],
    );

  // Calculate shares - split evenly, extra cents go to first members in order
  const shareAmount = Math.floor(totalCents / memberList.length);
  const extra = totalCents % memberList.length;

  const shares: Array<{ id: string; memberId: string; amountCents: number }> =
    [];
  let remaining = totalCents;

  for (let i = 0; i < memberList.length; i++) {
    const member = memberList[i];
    const amount =
      i < memberList.length - 1 ? shareAmount : shareAmount + extra;
    const shareId = crypto.randomUUID();

    await c
      .env()
      .exec(
        `INSERT INTO shares (id, bill_id, member_id, amount_cents, paid, idempotency_key) VALUES (?, ?, ?, ?, 0, NULL)`,
        [shareId, billId, member.id, amount],
      );
    shares.push({ id: shareId, memberId: member.id, amountCents: amount });
    remaining -= amount;
  }

  return c.json(
    { id: billId, homeId, title: body.title, totalCents, shares },
    201,
  );
});

app.post("/api/bills/:billId/shares/:shareId/pay", async (c) => {
  const billId = c.param("billId");
  const shareId = c.param("shareId");
  const idempotencyKey = c.req.header("Idempotency-Key");

  if (!idempotencyKey) {
    return c.json({ error: "Idempotency-Key header is required" }, 400);
  }

  // Check bill exists
  const bill = await c
    .env()
    .exec(`SELECT id FROM bills WHERE id = ?`, [billId]);
  if ((bill as any).results?.length === 0) {
    return c.json({ error: "bill not found" }, 404);
  }

  // Check share exists and get details
  const share = await c
    .env()
    .exec(
      `SELECT id, member_id, amount_cents, paid, paid_at, idempotency_key FROM shares WHERE id = ?`,
      [shareId],
    );
  const shareResults = (share as any).results;
  if (shareResults.length === 0) {
    return c.json({ error: "share not found" }, 404);
  }
  const s = shareResults[0];

  // If share is already paid
  if (s.paid === 1) {
    // If the same idempotency key was used, return the same result
    if (s.idempotency_key === idempotencyKey) {
      return c.json(
        {
          id: s.id,
          memberId: s.member_id,
          amountCents: s.amount_cents,
          paidAt: s.paid_at,
        },
        200,
      );
    }
    // If a different key was used, reject with 409
    return c.json({ error: "share already paid with a different key" }, 409);
  }

  // Share is not paid - proceed with atomic payment
  const now = Math.floor(Date.now() / 1000);
  await c
    .env()
    .exec(
      `UPDATE shares SET paid = 1, paid_at = ?, idempotency_key = ? WHERE id = ?`,
      [now, idempotencyKey, shareId],
    );

  return c.json(
    {
      id: s.id,
      memberId: s.member_id,
      amountCents: s.amount_cents,
      paidAt: now,
    },
    200,
  );
});

app.get("/api/homes/:homeId/balances", async (c) => {
  const homeId = c.param("homeId");

  // Check home exists
  const home = await c
    .env()
    .exec(`SELECT id FROM homes WHERE id = ?`, [homeId]);
  if ((home as any).results?.length === 0) {
    return c.json({ error: "home not found" }, 404);
  }

  // Get members in order
  const members = await c
    .env()
    .exec(
      `SELECT id, name FROM members WHERE home_id = ? ORDER BY created_at`,
      [homeId],
    );
  const memberList = (members as any).results;

  // Get all unpaid shares across all bills for this home
  const shares = await c.env().exec(
    `
    SELECT member_id, SUM(amount_cents) as unpaidCents
    FROM shares
    WHERE bill_id IN (SELECT id FROM bills WHERE home_id = ?)
      AND paid = 0
    GROUP BY member_id
  `,
    [homeId],
  );

  const memberShares = (shares as any).results;

  // Build balances - members in order, with their unpaid amounts
  const balances = memberList.map((member) => {
    const shareRow = memberShares.find((s: any) => s.member_id === member.id);
    const outstandingCents = shareRow ? shareRow.unpaidCents : 0;
    return { memberId: member.id, name: member.name, outstandingCents };
  });

  return c.json({ balances });
});

// Missing endpoint: GET /api/homes/:homeId/bills
app.get("/api/homes/:homeId/bills", async (c) => {
  const homeId = c.param("homeId");

  // Check home exists
  const home = await c
    .env()
    .exec(`SELECT id FROM homes WHERE id = ?`, [homeId]);
  if ((home as any).results?.length === 0) {
    return c.json({ error: "home not found" }, 404);
  }

  const bills = await c.env().exec(
    `
    SELECT b.id, b.title, b.total_cents,
           s.id as share_id, s.member_id, s.amount_cents, s.paid
    FROM bills b
    LEFT JOIN shares s ON b.id = s.bill_id
    WHERE b.home_id = ?
    ORDER BY b.created_at DESC
  `,
    [homeId],
  );

  const result: Record<string, any> = { bills: [] };
  const billMap: Record<string, any> = {};

  for (const row of (bills as any).results) {
    const billId = row.id;
    if (!billMap[billId]) {
      billMap[billId] = {
        id: billId,
        homeId,
        title: row.title,
        totalCents: row.total_cents,
        shares: [],
      };
      result.bills.push(billMap[billId]);
    }

    if (row.share_id) {
      billMap[billId].shares.push({
        id: row.share_id,
        memberId: row.member_id,
        amountCents: row.amount_cents,
        paidAt: row.paid ? new Date(row.paid).toISOString() : null,
      });
    }
  }

  return c.json(result);
});

// Health check
app.get("/api/health", (c) => c.json({ status: "ok" }));

export default app;
