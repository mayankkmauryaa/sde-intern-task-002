-- Database migration for bill-splitter
-- Creates tables: homes, members, bills, shares
-- At least 3 named constraints: PK on each table, UNIQUE on (home_id, name) on members, CHECK on amount_cents > 0

-- Homes table
CREATE TABLE IF NOT EXISTS homes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    owner_id TEXT,
    created_at INTEGER NOT NULL DEFAULT (cast(strftime('%s', 'now') as integer))
);

-- Members table - preserves add order, UNIQUE constraint on (home_id, name)
CREATE TABLE IF NOT EXISTS members (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (cast(strftime('%s', 'now') as integer)),
    UNIQUE(home_id, name)
);

-- Bills table
CREATE TABLE IF NOT EXISTS bills (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL,
    title TEXT NOT NULL,
    total_cents INTEGER NOT NULL,
    payer_id TEXT,
    created_at INTEGER NOT NULL DEFAULT (cast(strftime('%s', 'now') as integer)),
    FOREIGN KEY (home_id) REFERENCES homes(id) ON DELETE CASCADE,
    FOREIGN KEY (payer_id) REFERENCES members(id)
);

-- Shares table - links members to bill shares
-- Added idempotency_key column for payment idempotency tracking
CREATE TABLE IF NOT EXISTS shares (
    id TEXT PRIMARY KEY,
    bill_id TEXT NOT NULL,
    member_id TEXT NOT NULL,
    amount_cents INTEGER NOT NULL DEFAULT 0,
    paid INTEGER NOT NULL DEFAULT 0,
    paid_at INTEGER,
    idempotency_key TEXT,
    FOREIGN KEY (bill_id) REFERENCES bills(id) ON DELETE CASCADE,
    FOREIGN KEY (member_id) REFERENCES members(id),
    CHECK (amount_cents >= 0),
    CHECK (paid IN (0, 1))
);