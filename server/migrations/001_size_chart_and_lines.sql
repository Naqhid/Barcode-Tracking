-- 001: standard Men / Women / Kids size charts, remove Boys / Girls / Unisex,
--      and line-wise tracking (lines come from florence.work_centres).

-- Helper: digits 0-99 used to expand size ranges
DROP TEMPORARY TABLE IF EXISTS tmp_nums;
CREATE TEMPORARY TABLE tmp_nums (n INT PRIMARY KEY);
INSERT INTO tmp_nums (n)
SELECT a.d + b.d * 10 FROM
  (SELECT 0 d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
   UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) a,
  (SELECT 0 d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
   UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) b;

-- Standard size chart: gender, size type, first size, last size
DROP TEMPORARY TABLE IF EXISTS tmp_chart;
CREATE TEMPORARY TABLE tmp_chart (gender VARCHAR(30), size_type VARCHAR(40), lo INT, hi INT);
INSERT INTO tmp_chart (gender, size_type, lo, hi) VALUES
  ('Men',   'UK',  6, 12),
  ('Men',   'EU', 39, 47),
  ('Men',   'US',  7, 13),
  ('Women', 'UK',  3,  9),
  ('Women', 'EU', 36, 42),
  ('Women', 'US',  5, 11),
  ('Kids',  'UK',  1, 13),
  ('Kids',  'EU', 19, 35),
  ('Kids',  'US',  1, 13);

INSERT IGNORE INTO size_groups (gender, size_type) SELECT gender, size_type FROM tmp_chart;

INSERT IGNORE INTO size_group_sizes (group_id, size_no)
SELECT g.id, n.n
FROM tmp_chart c
JOIN size_groups g ON g.gender = c.gender AND g.size_type = c.size_type
JOIN tmp_nums n ON n.n BETWEEN c.lo AND c.hi AND n.n >= 1;

-- Orders that used Boys / Girls / Unisex move to Men UK (keeping their sizes)
SET @men_uk := (SELECT id FROM size_groups WHERE gender = 'Men' AND size_type = 'UK');

INSERT IGNORE INTO size_group_sizes (group_id, size_no)
SELECT DISTINCT @men_uk, os.size_no
FROM order_sizes os JOIN orders o ON o.id = os.order_id JOIN size_groups g ON g.id = o.size_group_id
WHERE g.gender IN ('Boys', 'Girls', 'Unisex');

UPDATE orders SET size_group_id = @men_uk
WHERE size_group_id IN (SELECT id FROM size_groups WHERE gender IN ('Boys', 'Girls', 'Unisex'));

DELETE FROM size_groups WHERE gender IN ('Boys', 'Girls', 'Unisex');

DROP TEMPORARY TABLE IF EXISTS tmp_chart;
DROP TEMPORARY TABLE IF EXISTS tmp_nums;

-- Line-wise roles and job cards (line ids = florence.work_centres.id)
ALTER TABLE roles ADD COLUMN line_ids TEXT NULL;
ALTER TABLE job_cards ADD COLUMN line_id INT NULL, ADD INDEX idx_line (line_id);
