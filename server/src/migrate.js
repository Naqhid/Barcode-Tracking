import { pool } from './db.js';
import { hashPassword } from './auth.js';

/** Idempotent upgrade of an existing database (also runs on a fresh one after schema.sql). */
export async function migrate() {
  await pool.query(`CREATE TABLE IF NOT EXISTS size_master (size_no TINYINT UNSIGNED PRIMARY KEY)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS size_groups (
    id INT AUTO_INCREMENT PRIMARY KEY,
    gender VARCHAR(30) NOT NULL,
    size_type VARCHAR(40) NOT NULL,
    UNIQUE KEY uq_group (gender, size_type)
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS size_group_sizes (
    group_id INT NOT NULL,
    size_no TINYINT UNSIGNED NOT NULL,
    PRIMARY KEY (group_id, size_no),
    FOREIGN KEY (group_id) REFERENCES size_groups(id) ON DELETE CASCADE
  )`);

  const [[col]] = await pool.query(
    `SELECT COUNT(*) n FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'size_group_id'`);
  if (!col.n) await pool.query('ALTER TABLE orders ADD COLUMN size_group_id INT NULL');

  // carry the old flat size master into a default group
  const [[g]] = await pool.query('SELECT COUNT(*) n FROM size_groups');
  if (!g.n) {
    const [ins] = await pool.query("INSERT INTO size_groups (gender, size_type) VALUES ('Unisex', 'Standard')");
    await pool.query('INSERT IGNORE INTO size_group_sizes (group_id, size_no) SELECT ?, size_no FROM size_master', [ins.insertId]);
  }
  const [[first]] = await pool.query('SELECT id FROM size_groups ORDER BY id LIMIT 1');
  if (first) await pool.query('UPDATE orders SET size_group_id = ? WHERE size_group_id IS NULL', [first.id]);

  await pool.query(`CREATE TABLE IF NOT EXISTS roles (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(60) NOT NULL UNIQUE,
    is_admin TINYINT(1) NOT NULL DEFAULT 0,
    pages TEXT NOT NULL,
    depts TEXT NOT NULL
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(60) NOT NULL UNIQUE,
    full_name VARCHAR(120) NOT NULL DEFAULT '',
    password_hash VARCHAR(200) NOT NULL,
    role_id INT NOT NULL,
    active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (role_id) REFERENCES roles(id)
  )`);

  const [[adminRole]] = await pool.query('SELECT COUNT(*) n FROM roles WHERE is_admin = 1');
  if (!adminRole.n) await pool.query("INSERT INTO roles (name, is_admin, pages, depts) VALUES ('Admin', 1, '[]', '[]')");

  const [[u]] = await pool.query('SELECT COUNT(*) n FROM users');
  if (!u.n) {
    const [[r]] = await pool.query('SELECT id FROM roles WHERE is_admin = 1 ORDER BY id LIMIT 1');
    const pw = process.env.ADMIN_PASSWORD || 'admin123';
    await pool.query("INSERT INTO users (username, full_name, password_hash, role_id) VALUES ('admin', 'Administrator', ?, ?)",
      [hashPassword(pw), r.id]);
    console.log(`Created user "admin" (password: ${process.env.ADMIN_PASSWORD ? 'from ADMIN_PASSWORD' : 'admin123'}). Change it after the first sign-in.`);
  }
}
