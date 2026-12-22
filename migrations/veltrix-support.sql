CREATE TABLE IF NOT EXISTS support_tickets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    category TEXT NOT NULL CHECK(category IN (
        'deposit','withdrawal','kyc',
        'account','trade','other'
    )),
    subject TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open'
        CHECK(status IN ('open','answered','closed')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS support_messages (
    id TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL,
    sender_role TEXT NOT NULL
        CHECK(sender_role IN ('user','admin')),
    message TEXT NOT NULL
        CHECK(length(message) BETWEEN 1 AND 4000),
    created_at INTEGER NOT NULL,
    FOREIGN KEY (ticket_id)
        REFERENCES support_tickets(id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_support_user
ON support_tickets(user_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_support_status
ON support_tickets(status, updated_at);

CREATE INDEX IF NOT EXISTS idx_support_messages
ON support_messages(ticket_id, created_at);
