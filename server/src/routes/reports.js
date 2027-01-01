import { Router } from 'express';
import { florence, pool } from '../db.js';
import { need } from '../auth.js';
import { asyncH, CARD_SELECT, cardDto, DEPTS, loadOrders, PAIRS } from '../lib.js';

const r = Router();
const WIP = 'j.done_depts < 4 AND (j.done_depts > 0 OR j.open_dept > 0)';
const rep = need('reports');

r.get('/dashboard', need('dashboard'), asyncH(async (req, res) => {
  const [[k]] = await pool.query(`
    SELECT COUNT(*) AS total,
           COALESCE(SUM(done_depts = 4), 0) AS packed,
           COALESCE(SUM(done_depts < 4 AND (done_depts > 0 OR open_dept > 0)), 0) AS wip,
           COALESCE(SUM(done_depts = 0 AND open_dept = 0), 0) AS balance,
           COALESCE(SUM(done_depts >= 1), 0) AS d1, COALESCE(SUM(done_depts >= 2), 0) AS d2,
           COALESCE(SUM(done_depts >= 3), 0) AS d3, COALESCE(SUM(done_depts >= 4), 0) AS d4
    FROM job_cards`);
  const [recent] = await pool.query(`
    SELECT l.scanned_at, c.card_no, l.dept, l.action
    FROM scan_logs l JOIN job_cards c ON c.id = l.job_card_id
    ORDER BY l.id DESC LIMIT 6`);
  res.json({
    planned: k.total * PAIRS,
    packed: Number(k.packed) * PAIRS,
    wip: Number(k.wip) * PAIRS,
    balance: Number(k.balance) * PAIRS,
    output: [k.d1, k.d2, k.d3, k.d4].map((n) => Number(n) * PAIRS),
    recent: recent.map((x) => ({ time: x.scanned_at, jc: x.card_no, dept: DEPTS[x.dept - 1], act: x.action })),
  });
}));

/** Department output: total in, total out and WIP (in - out) per department. */
r.get('/reports/dept', rep, asyncH(async (req, res) => {
  const [[k]] = await pool.query(`
    SELECT COALESCE(SUM(done_depts >= 1 OR open_dept = 1),0) i1, COALESCE(SUM(done_depts >= 1),0) o1,
           COALESCE(SUM(done_depts >= 2 OR open_dept = 2),0) i2, COALESCE(SUM(done_depts >= 2),0) o2,
           COALESCE(SUM(done_depts >= 3 OR open_dept = 3),0) i3, COALESCE(SUM(done_depts >= 3),0) o3,
           COALESCE(SUM(done_depts >= 4 OR open_dept = 4),0) i4, COALESCE(SUM(done_depts >= 4),0) o4
    FROM job_cards`);
  const rows = DEPTS.map((dept, i) => {
    const totalIn = Number(k[`i${i + 1}`]) * PAIRS;
    const totalOut = Number(k[`o${i + 1}`]) * PAIRS;
    return { dept, totalIn, totalOut, wip: totalIn - totalOut };
  });
  res.json({ rows });
}));

r.get('/reports/wip', rep, asyncH(async (req, res) => {
  const [rows] = await pool.query(`${CARD_SELECT} WHERE ${WIP} ORDER BY j.id`);
  const [[n]] = await pool.query('SELECT COUNT(*) n FROM job_cards j WHERE j.done_depts = 0 AND j.open_dept = 0');
  res.json({ notStarted: n.n * PAIRS, cards: rows.map(cardDto) });
}));

const stageOf = (done, open, d) => {
  const inQ = done >= d || open === d ? PAIRS : 0;
  const outQ = done >= d ? PAIRS : 0;
  return { in: inQ, out: outQ, wip: inQ - outQ };
};

/** Summary report: one row per order with IN / OUT / WIP at every department. */
r.get('/reports/summary', rep, asyncH(async (req, res) => {
  const orders = await loadOrders(pool);
  const [groups] = await pool.query(
    'SELECT order_id, done_depts AS d, open_dept AS o, COUNT(*) AS n FROM job_cards GROUP BY order_id, done_depts, open_dept');
  res.json(orders.map((o) => {
    const mine = groups.filter((g) => g.order_id === o.id);
    const stages = [1, 2, 3, 4].map((d) => {
      const inQ = mine.filter((g) => g.d >= d || g.o === d).reduce((a, g) => a + g.n, 0) * PAIRS;
      const outQ = mine.filter((g) => g.d >= d).reduce((a, g) => a + g.n, 0) * PAIRS;
      return { in: inQ, out: outQ, wip: inQ - outQ };
    });
    return { customer: o.customer, article: o.article, part: o.part, party: o.party, planned: o.total, stages };
  }));
}));

/** Detailed report: the summary report split by line (the line that took the card at Closing Line IN). */
r.get('/reports/detailed', rep, asyncH(async (req, res) => {
  const orders = await loadOrders(pool);
  const [groups] = await pool.query(
    'SELECT order_id, line_id, done_depts AS d, open_dept AS o, COUNT(*) AS n FROM job_cards GROUP BY order_id, line_id, done_depts, open_dept');
  const [lines] = await florence.query('SELECT id, name FROM work_centres');
  const lineName = new Map(lines.map((l) => [l.id, l.name]));

  // One row per order + line. Every order is listed: pairs not yet on a line (including
  // unplanned pairs) sit in the "Not assigned" row, so totals match the summary report.
  const keys = [];
  for (const o of orders) {
    const mine = groups.filter((g) => g.order_id === o.id);
    const lineIds = [...new Set(mine.filter((g) => g.line_id != null).map((g) => g.line_id))];
    for (const lineId of lineIds) keys.push({ order: o, lineId, mine: mine.filter((g) => g.line_id === lineId) });
    const assigned = mine.filter((g) => g.line_id != null).reduce((a, g) => a + g.n, 0) * PAIRS;
    if (o.total - assigned > 0) {
      keys.push({ order: o, lineId: null, mine: mine.filter((g) => g.line_id == null), planned: o.total - assigned });
    }
  }
  const rows = keys.map(({ order: o, lineId, mine, planned }) => {
    const stages = [1, 2, 3, 4].map((d) => {
      const inQ = mine.filter((g) => g.d >= d || g.o === d).reduce((a, g) => a + g.n, 0) * PAIRS;
      const outQ = mine.filter((g) => g.d >= d).reduce((a, g) => a + g.n, 0) * PAIRS;
      return { in: inQ, out: outQ, wip: inQ - outQ };
    });
    return {
      line: lineId == null ? 'Not assigned' : lineName.get(lineId) || `Line ${lineId}`,
      customer: o.customer, article: o.article, part: o.part, party: o.party,
      planned: planned ?? mine.reduce((a, g) => a + g.n, 0) * PAIRS,
      stages,
    };
  });
  rows.sort((a, b) => a.line.localeCompare(b.line, undefined, { numeric: true }) || a.part.localeCompare(b.part));
  res.json(rows);
}));

/** Job card tracking report: the same figures, one row per job card. */
r.get('/reports/jobcards', rep, asyncH(async (req, res) => {
  const [rows] = await pool.query(`${CARD_SELECT} ORDER BY j.id`);
  res.json(rows.map((x) => ({
    card: x.card_no,
    batch: x.batch_no,
    customer: x.customer,
    article: x.article,
    part: x.part_no,
    party: x.party_no,
    pairs: PAIRS,
    stages: [1, 2, 3, 4].map((d) => stageOf(x.done_depts, x.open_dept, d)),
  })));
}));

export default r;
