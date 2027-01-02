import { Router } from 'express';
import { pool } from '../db.js';
import { canDept, canLine, need } from '../auth.js';
import { florence } from '../db.js';
import { asyncH, CARD_SELECT, DEPTS, HttpError, PAIRS, withTray } from '../lib.js';

const r = Router();
const noDept = (d) => new HttpError(403, `Your role cannot scan ${DEPTS[d - 1]}.`);

/* ---------- Job cards ---------- */
r.get('/jobcards', need('jobs', 'scan', 'planning'), asyncH(async (req, res) => {
  const q = String(req.query.search || '').trim();
  const status = String(req.query.status || 'all');
  const limit = Math.min(Number(req.query.limit) || 1000, 10000);
  const where = [];
  const args = [];
  if (q) {
    where.push('(j.card_no LIKE ? OR b.batch_no LIKE ? OR o.customer LIKE ? OR o.part_no LIKE ?)');
    args.push(...Array(4).fill(`%${q}%`));
  }
  if (status === 'packed') where.push('j.done_depts = 4');
  else if (status === 'planned') where.push('j.done_depts = 0 AND j.open_dept = 0');
  else if (status === 'wip') where.push('j.done_depts < 4 AND (j.done_depts > 0 OR j.open_dept > 0)');
  const [rows] = await pool.query(
    `${CARD_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY j.id LIMIT ?`,
    [...args, limit]);
  res.json(await withTray(pool, rows));
}));

r.get('/jobcards/:cardNo', need('jobs', 'scan', 'planning'), asyncH(async (req, res) => {
  const [rows] = await pool.query(`${CARD_SELECT} WHERE j.card_no = ?`, [req.params.cardNo.toUpperCase()]);
  if (!rows.length) throw new HttpError(404, 'Job card not found.');
  res.json((await withTray(pool, rows))[0]);
}));

/* ---------- Scan ----------
   IN  to process d : card must have completed process d-1 (OUT) and must not be IN anywhere.
   OUT from process d: card must currently be IN at process d. */
r.post('/scan', need('scan'), asyncH(async (req, res) => {
  const cardNo = String(req.body.cardNo || '').trim().toUpperCase();
  const d = Number(req.body.dept);
  const act = req.body.action;
  if (!cardNo) throw new HttpError(400, 'Scan or type a job card number first.');
  if (![1, 2, 3, 4].includes(d) || !['IN', 'OUT'].includes(act)) throw new HttpError(400, 'Invalid department or action.');
  if (!canDept(req.user, d)) throw noDept(d);
  const name = DEPTS[d - 1];

  // Closing Line IN must say which production line (florence work centre) is taking the card.
  let lineId = null;
  if (d === 3 && act === 'IN') {
    lineId = Number(req.body.lineId);
    if (!Number.isInteger(lineId) || lineId <= 0) throw new HttpError(400, 'Choose the line for Closing Line IN.');
    if (!canLine(req.user, lineId)) throw new HttpError(403, 'Your role cannot scan for this line.');
    const [[ln]] = await florence.query(
      'SELECT COUNT(*) n FROM work_centres WHERE id = ? AND is_active = 1 AND deleted_at IS NULL', [lineId]);
    if (!ln.n) throw new HttpError(400, 'That line is not available.');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT id, card_no, done_depts, open_dept FROM job_cards WHERE card_no = ? FOR UPDATE', [cardNo]);
    if (!rows.length) throw new HttpError(404, `Job card ${cardNo} was not found.`);
    const c = rows[0];
    let done = c.done_depts;
    let open = c.open_dept;

    if (act === 'IN') {
      if (open) throw new HttpError(400, `${cardNo} is already IN at ${DEPTS[open - 1]}. Scan OUT first.`);
      if (done >= d) throw new HttpError(400, `${cardNo} has already completed ${name}.`);
      if (done < d - 1) throw new HttpError(400, `${cardNo} must complete ${DEPTS[done]} OUT before ${name} IN.`);
      open = d;
    } else {
      if (open !== d) {
        throw new HttpError(400, open
          ? `${cardNo} is IN at ${DEPTS[open - 1]}, not ${name}.`
          : `${cardNo} is not IN at ${name}. Scan IN first.`);
      }
      done = d;
      open = 0;
    }
    await conn.query('UPDATE job_cards SET done_depts = ?, open_dept = ?, line_id = COALESCE(?, line_id) WHERE id = ?', [done, open, lineId, c.id]);
    await conn.query('INSERT INTO scan_logs (job_card_id, dept, action) VALUES (?,?,?)', [c.id, d, act]);
    await conn.commit();
    res.json({ message: `${cardNo} · ${name} ${act} recorded.` });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}));

/* ---------- Undo the most recent scan of a job card ---------- */
r.post('/scan/undo', need('scan'), asyncH(async (req, res) => {
  const cardNo = String(req.body.cardNo || '').trim().toUpperCase();
  if (!cardNo) throw new HttpError(400, 'Enter a job card number first.');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT id FROM job_cards WHERE card_no = ? FOR UPDATE', [cardNo]);
    if (!rows.length) throw new HttpError(404, `Job card ${cardNo} was not found.`);
    const [logs] = await conn.query('SELECT id, dept, action FROM scan_logs WHERE job_card_id = ? ORDER BY id DESC LIMIT 1', [rows[0].id]);
    if (!logs.length) throw new HttpError(400, `${cardNo} has no scans to undo.`);
    const { id, dept, action } = logs[0];
    if (!canDept(req.user, dept)) throw noDept(dept);
    // IN at d  -> back to "completed d-1, not IN". OUT at d -> back to "IN at d".
    if (action === 'IN') await conn.query('UPDATE job_cards SET open_dept = 0, line_id = IF(?, NULL, line_id) WHERE id = ?', [dept === 3, rows[0].id]);
    else await conn.query('UPDATE job_cards SET done_depts = ?, open_dept = ? WHERE id = ?', [dept - 1, dept, rows[0].id]);
    await conn.query('DELETE FROM scan_logs WHERE id = ?', [id]);
    await conn.commit();
    res.json({ message: `${cardNo} · ${DEPTS[dept - 1]} ${action} undone.` });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}));

/* ---------- Scan log (scanned / not scanned at a department) ---------- */
r.get('/scan/log', need('scan'), asyncH(async (req, res) => {
  const d = Number(req.query.dept);
  if (![1, 2, 3, 4].includes(d)) throw new HttpError(400, 'Invalid department.');
  if (!canDept(req.user, d)) throw noDept(d);
  const scanned = req.query.mode !== 'notscanned';
  const q = String(req.query.search || '').trim();
  const cond = '(j.done_depts >= ? OR j.open_dept = ?)';

  const [[tot]] = await pool.query(`SELECT COUNT(*) n FROM job_cards j WHERE ${cond}`, [d, d]);
  const where = [scanned ? cond : `NOT ${cond}`];
  const args = [d, d];
  if (q) {
    where.push('(j.card_no LIKE ? OR b.batch_no LIKE ? OR o.customer LIKE ? OR o.part_no LIKE ?)');
    args.push(...Array(4).fill(`%${q}%`));
  }
  const [rows] = await pool.query(
    `SELECT j.card_no, j.done_depts, j.open_dept, b.batch_no, o.customer, o.part_no,
            (SELECT MAX(l.scanned_at) FROM scan_logs l WHERE l.job_card_id = j.id AND l.dept = ?) AS last_scan
     FROM job_cards j JOIN batches b ON b.id = j.batch_id JOIN orders o ON o.id = j.order_id
     WHERE ${where.join(' AND ')} ORDER BY j.id LIMIT 500`,
    [d, ...args]);

  res.json({
    scannedPairs: tot.n * PAIRS,
    rows: rows.map((x) => ({
      id: x.card_no,
      batch: x.batch_no,
      customer: x.customer,
      part: x.part_no,
      status: x.open_dept === d ? `IN at ${DEPTS[d - 1]}` : x.done_depts >= d ? `${DEPTS[d - 1]} OUT` : 'Not scanned',
      lastScan: x.last_scan,
    })),
  });
}));

export default r;
