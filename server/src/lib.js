export const PAIRS = 12;
export const DEPTS = ['Cutting', 'Pre-fitting', 'Closing Line', 'Packing'];

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const asyncH = (fn) => (req, res, next) => fn(req, res, next).catch(next);

export const CARD_SELECT = `
  SELECT j.id, j.card_no, j.done_depts, j.open_dept, b.batch_no,
         o.order_no, o.customer, o.party_no, o.article, o.part_no, o.color,
         o.id AS order_pk, o.size_group_id, o.leather_group, o.leather, o.norms, o.classement_no, o.fit,
         (SELECT COUNT(*) FROM job_cards j2 WHERE j2.order_id = j.order_id AND j2.id < j.id) AS tray_idx
  FROM job_cards j
  JOIN batches b ON b.id = j.batch_id
  JOIN orders o ON o.id = j.order_id`;

export const cardDto = (r) => ({
  id: r.card_no,
  batch: r.batch_no,
  orderNo: r.order_no,
  party: r.party_no,
  customer: r.customer,
  article: r.article,
  part: r.part_no,
  color: r.color,
  leatherGroup: r.leather_group ?? '',
  leather: r.leather ?? '',
  norms: r.norms ?? '',
  classement: r.classement_no ?? '',
  fit: r.fit ?? '',
  done: r.done_depts,
  open: r.open_dept,
});

/**
 * Job cards plus their tray slip: each card takes the next 12 pairs of its order's
 * size quantities (smallest size first), so a card can span two sizes.
 */
export async function withTray(db, rows) {
  const cards = rows.map(cardDto);
  if (!rows.length) return cards;
  const orderIds = [...new Set(rows.map((r) => r.order_pk))];
  const groupIds = [...new Set(rows.map((r) => r.size_group_id).filter((g) => g != null))];
  const [qtys] = await db.query('SELECT order_id, size_no, qty FROM order_sizes WHERE order_id IN (?) ORDER BY size_no', [orderIds]);
  const [gsizes] = groupIds.length
    ? await db.query('SELECT group_id, size_no FROM size_group_sizes WHERE group_id IN (?) ORDER BY size_no', [groupIds])
    : [[]];
  return cards.map((c, i) => {
    const r = rows[i];
    const mine = qtys.filter((q) => q.order_id === r.order_pk);
    const from = r.tray_idx * PAIRS;
    const got = new Map();
    let pos = 0;
    for (const q of mine) {
      const take = Math.min(pos + q.qty, from + PAIRS) - Math.max(pos, from);
      if (take > 0) got.set(q.size_no, take);
      pos += q.qty;
    }
    const sizes = new Set([...gsizes.filter((g) => g.group_id === r.size_group_id).map((g) => g.size_no), ...mine.map((q) => q.size_no)]);
    return {
      ...c,
      tray: {
        no: r.tray_idx + 1,
        total: [...got.values()].reduce((a, b) => a + b, 0),
        sizes: [...sizes].sort((a, b) => a - b).map((s) => ({ size: s, qty: got.get(s) || 0 })),
      },
    };
  });
}

/** All orders with size map, total pairs and planned pairs. */
export async function loadOrders(db) {
  const [orders] = await db.query(`
    SELECT o.id, o.order_no, o.customer, o.party_no, o.article, o.part_no, o.color,
           o.due_date AS due, o.size_group_id, g.gender, g.size_type,
           o.leather_group, o.leather, o.norms, o.classement_no, o.fit,
           COALESCE((SELECT SUM(s.qty) FROM order_sizes s WHERE s.order_id = o.id), 0) AS total,
           (SELECT COUNT(*) FROM job_cards j WHERE j.order_id = o.id) AS cards
    FROM orders o LEFT JOIN size_groups g ON g.id = o.size_group_id ORDER BY o.id`);
  const [sizes] = await db.query('SELECT order_id, size_no, qty FROM order_sizes ORDER BY size_no');
  const map = new Map(orders.map((o) => [o.id, {}]));
  sizes.forEach((s) => (map.get(s.order_id)[s.size_no] = s.qty));
  return orders.map((o) => ({
    id: o.id,
    orderNo: o.order_no,
    customer: o.customer,
    party: o.party_no,
    article: o.article,
    part: o.part_no,
    color: o.color,
    due: o.due || '',
    leatherGroup: o.leather_group,
    leather: o.leather,
    norms: o.norms,
    classement: o.classement_no,
    fit: o.fit,
    sizeGroupId: o.size_group_id,
    gender: o.gender || '',
    sizeType: o.size_type || '',
    sizes: map.get(o.id),
    total: Number(o.total),
    planned: Number(o.cards) * PAIRS,
  }));
}
