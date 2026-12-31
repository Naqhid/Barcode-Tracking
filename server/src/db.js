import 'dotenv/config';
import mysql from 'mysql2/promise';

export const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'barcode_tracking',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
});

/** Second database (florence). Read-only use is recommended unless you need to write. */
export const florence = mysql.createPool({
  host: process.env.DB2_HOST || process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB2_PORT || process.env.DB_PORT || 3306),
  user: process.env.DB2_USER || process.env.DB_USER || 'root',
  password: process.env.DB2_PASSWORD ?? process.env.DB_PASSWORD ?? '',
  database: process.env.DB2_NAME || 'florence',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
});
