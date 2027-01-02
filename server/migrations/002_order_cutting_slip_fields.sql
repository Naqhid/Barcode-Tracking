-- 002: optional order details printed on the assortment plan cum cutting slip
ALTER TABLE orders
  ADD COLUMN leather_group VARCHAR(80) NOT NULL DEFAULT '',
  ADD COLUMN leather VARCHAR(160) NOT NULL DEFAULT '',
  ADD COLUMN norms VARCHAR(40) NOT NULL DEFAULT '',
  ADD COLUMN classement_no VARCHAR(60) NOT NULL DEFAULT '',
  ADD COLUMN fit VARCHAR(60) NOT NULL DEFAULT '';
