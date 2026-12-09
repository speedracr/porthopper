CREATE TABLE customer_provisioning (
  customerId TEXT PRIMARY KEY NOT NULL REFERENCES customers(id),
  target TEXT NOT NULL,
  ident TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL CHECK (json_valid(payload))
) STRICT;
