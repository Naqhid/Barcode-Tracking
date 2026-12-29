CREATE DATABASE IF NOT EXISTS barcode_tracking CHARACTER SET utf8mb4;
USE barcode_tracking;

CREATE TABLE IF NOT EXISTS size_master (
  size_no TINYINT UNSIGNED PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_no VARCHAR(40) NOT NULL UNIQUE,
  customer VARCHAR(120) NOT NULL,
  party_no VARCHAR(60) NOT NULL,
  article VARCHAR(120) NOT NULL,
  part_no VARCHAR(60) NOT NULL,
  color VARCHAR(60) NOT NULL,
  due_date DATE NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS order_sizes (
  order_id INT NOT NULL,
  size_no TINYINT UNSIGNED NOT NULL,
  qty INT NOT NULL,
  PRIMARY KEY (order_id, size_no),
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS batches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  batch_no VARCHAR(20) NOT NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- done_depts: departments completed (0-4, 4 = packed). open_dept: department currently IN (0 = none).
CREATE TABLE IF NOT EXISTS job_cards (
  id INT AUTO_INCREMENT PRIMARY KEY,
  card_no VARCHAR(20) NOT NULL UNIQUE,
  batch_id INT NOT NULL,
  order_id INT NOT NULL,
  done_depts TINYINT NOT NULL DEFAULT 0,
  open_dept TINYINT NOT NULL DEFAULT 0,
  FOREIGN KEY (batch_id) REFERENCES batches(id),
  FOREIGN KEY (order_id) REFERENCES orders(id),
  INDEX idx_order (order_id),
  INDEX idx_batch (batch_id)
);

CREATE TABLE IF NOT EXISTS scan_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  job_card_id INT NOT NULL,
  dept TINYINT NOT NULL,
  action ENUM('IN','OUT') NOT NULL,
  scanned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_card_id) REFERENCES job_cards(id),
  INDEX idx_card_dept (job_card_id, dept)
);

-- Sample data (same as the HTML mockup)
INSERT IGNORE INTO size_master (size_no) VALUES (6),(7),(8),(9),(10),(11);

INSERT IGNORE INTO orders (order_no, customer, party_no, article, part_no, color) VALUES
 ('ORD-2601','Alpha Footwear Co','AF-55101','Derby Classic','UP-1001','Tan'),
 ('ORD-2602','Coastline Shoes','CS-7720','Slip-on Loafer','UP-1002','Black'),
 ('ORD-2603','Urban Step Inc','US-3308','Strap Sandal','UP-1003','Brown');

INSERT IGNORE INTO order_sizes (order_id, size_no, qty)
SELECT o.id, v.s, v.q FROM orders o JOIN (
  SELECT 'ORD-2601' n, 6 s, 60 q UNION ALL SELECT 'ORD-2601',7,120 UNION ALL SELECT 'ORD-2601',8,156
  UNION ALL SELECT 'ORD-2601',9,180 UNION ALL SELECT 'ORD-2601',10,144 UNION ALL SELECT 'ORD-2601',11,132
  UNION ALL SELECT 'ORD-2602',6,36 UNION ALL SELECT 'ORD-2602',7,72 UNION ALL SELECT 'ORD-2602',8,96
  UNION ALL SELECT 'ORD-2602',9,108 UNION ALL SELECT 'ORD-2602',10,96 UNION ALL SELECT 'ORD-2602',11,72
  UNION ALL SELECT 'ORD-2603',7,24 UNION ALL SELECT 'ORD-2603',8,36 UNION ALL SELECT 'ORD-2603',9,36
  UNION ALL SELECT 'ORD-2603',10,36 UNION ALL SELECT 'ORD-2603',11,36
) v ON v.n = o.order_no;
