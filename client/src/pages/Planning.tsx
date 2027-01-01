import { useState, type ChangeEvent } from 'react';
import { api, useFetch } from '../api';
import { Badge, Empty, hit, notify, SearchBox, SortTh, Tabs, useConfirm, useSort } from '../components/ui';
import { Code39 } from '../lib/barcode';
import { DCOL, DEPTS, fmt, GREEN, GREY, PAIRS } from '../lib/util';
import type { Card, Order, PlanResult, PlanRow } from '../types';

interface BatchRow {
  batch: string;
  orders: string;
  cards: number;
  pairs: number;
  started: boolean;
}

const setPickMsg = notify;
const setBulkMsg = notify;

type InRow = { row: number; orderNo: string; pairs: string };

/** Read an Excel (.xlsx/.xls) or CSV plan file. Rows with no pairs are skipped (an unfilled template row). */
async function parseSheet(file: File): Promise<{ rows?: InRow[]; error?: string }> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) return { error: 'The file is empty.' };
  const data = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', blankrows: false });
  if (!data.length) return { error: 'The file is empty.' };
  const norm = (h: unknown) => String(h).trim().toLowerCase().replace(/[\s-]+/g, '_');
  const head = data[0].map(norm);
  const iNo = head.indexOf('order_no');
  const iQ = head.findIndex((h) => h === 'pairs' || h === 'qty');
  if (iNo < 0 || iQ < 0) return { error: 'The header must contain order_no and pairs columns. Download the template.' };
  const rows: InRow[] = [];
  data.slice(1).forEach((r, i) => {
    const orderNo = String(r[iNo] ?? '').trim();
    const pairs = String(r[iQ] ?? '').trim();
    if (pairs !== '' || orderNo !== '') rows.push({ row: i + 2, orderNo, pairs });
  });
  // rows that only name an order (pairs blank) are template leftovers
  return { rows: rows.filter((x) => x.pairs !== '') };
}

/** Excel template: one row per order that still has unplanned pairs; fill in "pairs". */
async function downloadTemplate(open: Order[]) {
  const XLSX = await import('xlsx');
  const head = ['order_no', 'pairs', 'customer', 'article', 'customer_style_no', 'order_total', 'unplanned', 'balance_after_plan'];
  const body = open.map((o, i) => [o.orderNo, '', o.customer, o.article, o.part, o.total, o.total - o.planned, { t: 'n', f: `G${i + 2}-N(B${i + 2})` }]);
  const ws = XLSX.utils.aoa_to_sheet([head, ...(body.length ? body : [['', '']])]);
  ws['!cols'] = head.map((h) => ({ wch: Math.max(h.length + 2, 16) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Plan');
  XLSX.writeFile(wb, 'plan-template.xlsx');
}

export default function Planning() {
  const orders = useFetch<Order[]>('/orders');
  const [mode, setMode] = useState<'orders' | 'bulk'>('orders');

  /* select orders */
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [qty, setQty] = useState<Record<string, string>>({});
  const batches = useFetch<BatchRow[]>('/plan/batches');
  const { confirm, dialog } = useConfirm();
  const open = (orders.data || []).filter((o) => o.total - o.planned > 0);

  async function createPlan() {
    const sel = open.filter((o) => picked[o.orderNo]);
    if (!sel.length) return setPickMsg({ text: 'Tick at least one order.', ok: false });
    const rows = sel.map((o) => ({ orderNo: o.orderNo, pairs: qty[o.orderNo] ?? String(o.total - o.planned) }));
    try {
      const r = await api.post<PlanResult>('/plan', { rows, commit: true });
      if (!r.ok) {
        const bad = r.rows.find((x) => x.error)!;
        return setPickMsg({ text: `${bad.orderNo}: ${bad.error}`, ok: false });
      }
      setPickMsg({ text: `Plan ${r.batch} created: ${r.cards} job cards (${fmt(r.cards! * PAIRS)} pairs).`, ok: true });
      setPicked({});
      setQty({});
      orders.reload();
      batches.reload();
    } catch (e) {
      setPickMsg({ text: (e as Error).message, ok: false });
    }
  }

  /* bulk upload */
  const [bulk, setBulk] = useState<PlanRow[]>([]);
  const [bulkIn, setBulkIn] = useState<InRow[]>([]);
  const [qOpen, setQOpen] = useState('');
  const [qStatus, setQStatus] = useState('');
  const [qBatch, setQBatch] = useState('');
  const [qBulk, setQBulk] = useState('');
  const [bulkOk, setBulkOk] = useState(false);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setBulk([]);
    setBulkOk(false);
    setBulkMsg(null);
    if (!f) return;
    const p = await parseSheet(f).catch(() => ({ error: 'Could not read the file. Use the Excel template or a CSV.' }) as { rows?: InRow[]; error?: string });
    if (p.error || !p.rows) return setBulkMsg({ text: p.error || 'Invalid file.', ok: false });
    if (!p.rows.length) return setBulkMsg({ text: 'No plan rows found. Fill in the pairs column.', ok: false });
    try {
      const r = await api.post<PlanResult>('/plan', { rows: p.rows, commit: false });
      setBulk(r.rows);
      setBulkIn(p.rows);
      const bad = r.rows.filter((x) => x.error).length;
      if (bad) setBulkMsg({ text: `${bad} of ${r.rows.length} rows failed. Fix the file and upload it again. Nothing will be imported.`, ok: false });
      else {
        setBulkMsg({ text: `All ${r.rows.length} rows are valid. Press Import plan to create it.`, ok: true });
        setBulkOk(true);
      }
    } catch (err) {
      setBulkMsg({ text: (err as Error).message, ok: false });
    }
  }

  async function importPlan() {
    try {
      const r = await api.post<PlanResult>('/plan', { rows: bulkIn, commit: true });
      if (!r.ok) return setBulkMsg({ text: 'Some rows are no longer valid. Upload the file again.', ok: false });
      setBulkMsg({ text: `Plan ${r.batch} imported: ${r.cards} job cards (${fmt(r.cards! * PAIRS)} pairs).`, ok: true });
      setBulk([]);
      setBulkIn([]);
      setBulkOk(false);
      orders.reload();
      batches.reload();
    } catch (err) {
      setBulkMsg({ text: (err as Error).message, ok: false });
    }
  }

  const statusOf = (o: Order) => (o.planned === 0 ? 0 : o.total - o.planned === 0 ? 2 : 1);
  const openS = useSort(
    open.filter((o) => hit(qOpen, o.orderNo, o.customer, o.article, o.part, o.color)),
    (o, k) => (k === 'total' ? o.total : k === 'unplanned' ? o.total - o.planned : k === 'plan' ? Number(qty[o.orderNo] ?? o.total - o.planned) : o[k as keyof Order]),
  );
  const bulkS = useSort(bulk.filter((r) => hit(qBulk, r.orderNo, r.pairs, r.error)), (r, k) => (k === 'check' ? r.error : r[k as keyof PlanRow]));
  const statusS = useSort(
    (orders.data || []).filter((o) => hit(qStatus, o.party, o.orderNo, o.customer)),
    (o, k) => (k === 'total' ? o.total : k === 'planned' ? o.planned : k === 'balance' ? o.total - o.planned : k === 'status' ? statusOf(o) : o[k as keyof Order]),
  );
  const batchS = useSort((batches.data || []).filter((b) => hit(qBatch, b.batch, b.orders)), (b, k) => (k === 'started' ? Number(b.started) : b[k as keyof BatchRow]));

  /* job card workflow */
  const [dept, setDept] = useState(0);
  const [sheet, setSheet] = useState<Card[] | null>(null);
  const [genInfo, setGenInfo] = useState('Select a process, then generate the job cards.');

  async function deleteBatch(b: BatchRow) {
    if (!(await confirm(`Delete plan batch ${b.batch} (${b.cards} job cards, ${fmt(b.pairs)} pairs)? Its pairs go back to unplanned.`))) return;
    try {
      await api.del(`/plan/${b.batch}`);
      notify({ text: `Batch ${b.batch} deleted.`, ok: true });
      setSheet(null);
      orders.reload();
      batches.reload();
    } catch (e) {
      notify({ text: (e as Error).message, ok: false });
    }
  }

  async function generate() {
    const cards = await api.get<Card[]>('/jobcards?limit=10000');
    setSheet(cards);
    setGenInfo(`${cards.length} ${DEPTS[dept]} job cards generated.`);
    setTimeout(() => document.getElementById('jcPanel')?.scrollIntoView({ behavior: 'smooth' }), 50);
  }

  return (
    <>
      {dialog}
      <div className="panel">
        <h2>1 · Create production plan</h2>
        <Tabs items={[['orders', 'Select saved orders'], ['bulk', 'Bulk upload plan']]} value={mode} onChange={setMode} />

        {mode === 'orders' ? (
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2.5">
              <div className="hint">Tick the orders to plan and check the pairs. Only unplanned pairs can be planned, in multiples of 12.</div>
              <SearchBox value={qOpen} onChange={setQOpen} placeholder="Search orders" />
            </div>
            <div className="scroll">
              <table className="tbl">
                <thead>
                  <tr>
                    <th className="w-9">
                      <input type="checkbox" onChange={(e) => setPicked(Object.fromEntries(open.map((o) => [o.orderNo, e.target.checked])))} />
                    </th>
                    {([['orderNo', 'Order no'], ['customer', 'Customer'], ['article', 'Article'], ['part', 'Customer/Style no'], ['color', 'Colour'], ['total', 'Order total'], ['unplanned', 'Unplanned'], ['plan', 'Plan pairs']] as const).map(([k, h]) => (
                      <SortTh key={k} sort={openS.sort} k={k}>{h}</SortTh>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {openS.rows.map((o) => (
                    <tr key={o.orderNo}>
                      <td><input type="checkbox" checked={!!picked[o.orderNo]} onChange={(e) => setPicked({ ...picked, [o.orderNo]: e.target.checked })} /></td>
                      <td><b>{o.orderNo}</b></td><td>{o.customer}</td><td>{o.article}</td><td>{o.part}</td><td>{o.color}</td>
                      <td>{fmt(o.total)}</td><td>{fmt(o.total - o.planned)}</td>
                      <td>
                        <input
                          type="number" min={0} step={12}
                          className="w-[110px] rounded-md border border-ft-field p-1.5"
                          value={qty[o.orderNo] ?? String(o.total - o.planned)}
                          onChange={(e) => setQty({ ...qty, [o.orderNo]: e.target.value })}
                        />
                      </td>
                    </tr>
                  ))}
                  {orders.data && open.length === 0 && <Empty cols={9} text="All saved orders are fully planned. Add a new order first." />}
                </tbody>
              </table>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
              <button className="btn" type="button" onClick={createPlan}>Create plan</button>
            </div>
          </div>
        ) : (
          <div>
            <div className="hint mb-2.5">
              Download the Excel template (it lists every order with unplanned pairs), fill in the <b>pairs</b> column and upload it (.xlsx or .csv). Every row is checked against the saved orders, and the balance pairs are calculated after upload. If any row fails, nothing is imported.
            </div>
            <div className="mb-2.5 flex flex-wrap items-center gap-2.5">
              <button className="btn btn-ghost" type="button" onClick={() => downloadTemplate(open)}>Download Excel template</button>
              <input type="file" accept=".xlsx,.xls,.csv,text/csv" className="text-[13px]" onChange={onFile} />
            </div>
            {bulk.length > 0 && (
              <div className="mt-2.5">
                <div className="mb-2"><SearchBox value={qBulk} onChange={setQBulk} placeholder="Search uploaded rows" /></div>
              <div className="scroll">
                <table className="tbl">
                  <thead>
                    <tr>
                      {([['row', 'Row'], ['orderNo', 'Order no'], ['pairs', 'Pairs'], ['unplanned', 'Unplanned before'], ['balance', 'Balance pairs'], ['check', 'Check']] as const).map(([k, h]) => (
                        <SortTh key={k} sort={bulkS.sort} k={k}>{h}</SortTh>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {bulkS.rows.map((r) => (
                      <tr key={r.row}>
                        <td>{r.row}</td><td><b>{r.orderNo || '—'}</b></td><td>{r.pairs || '—'}</td>
                        <td>{r.unplanned == null ? '—' : fmt(r.unplanned)}</td>
                        <td><b>{r.balance == null ? '—' : fmt(r.balance)}</b></td>
                        <td>{r.error ? <Badge color="#D93B3B">{r.error}</Badge> : <Badge color={GREEN}>OK</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </div>
            )}
            <div className="mt-1.5">
              <button className="btn" type="button" disabled={!bulkOk} onClick={importPlan}>Import plan</button>
            </div>
          </div>
        )}
      </div>

      <div className="panel">
        <h2>2 · Job card workflow</h2>
        <div className="mb-2 grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
          {[
            ['1', 'Select process', (
              <select className="w-full rounded-lg border border-ft-field bg-white p-2.5" value={dept} onChange={(e) => setDept(+e.target.value)}>
                {DEPTS.map((d, i) => <option key={d} value={i}>{d}</option>)}
              </select>
            )],
            ['2', 'Generate job card', <button className="btn" type="button" onClick={generate}>Generate job card</button>],
            ['3', 'Print job card', <button className="btn btn-ghost" type="button" disabled={!sheet} onClick={() => window.print()}>Print job card</button>],
          ].map(([n, label, body]) => (
            <div key={n as string} className="flex items-start gap-3 rounded-[10px] border border-ft-line bg-white p-3.5">
              <div className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-ft-navy font-bold text-white">{n}</div>
              <div className="min-w-0 flex-1">
                <div className="mb-2 font-semibold">{label}</div>
                {body}
              </div>
            </div>
          ))}
        </div>
        <div className="hint">{genInfo}</div>
      </div>

      {sheet && (
        <div className="panel" id="jcPanel">
          <div className="mb-3">
            <h2 className="!mb-0">{DEPTS[dept]} job cards</h2>
            <div className="hint">{sheet.length} cards · {PAIRS} pairs each</div>
          </div>
          <div className="print-area mt-3 grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
            {sheet.map((c) => (
              <div key={c.id} className="break-inside-avoid rounded-lg border-2 border-ft-text bg-white p-2.5 text-xs">
                <div className="mb-2 flex justify-between border-b-2 border-ft-text pb-1.5 text-[13px]"><b>JOB CARD</b><span>{DEPTS[dept]}</span></div>
                <div className="mb-1 h-11"><Code39 text={c.id} /></div>
                <div className="mb-1.5 text-[13px] font-bold">{c.id} · {c.batch}</div>
                <table className="w-full border-collapse">
                  <tbody>
                    {[['Customer', c.customer], ['Article', c.article], ['Color', c.color], ['Order no', c.orderNo], ['Customer/Style no', c.part], ['Pairs', PAIRS]].map(([k, v]) => (
                      <tr key={k as string}>
                        <td className="w-2/5 border-b border-ft-line px-1 py-[3px] text-ft-muted">{k}</td>
                        <td className="border-b border-ft-line px-1 py-[3px]">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="mt-2 flex items-center gap-2 font-bold">
                  <span>IN</span><i className="inline-block h-3.5 w-3.5 border-2 border-ft-text" />
                  <span>OUT</span><i className="inline-block h-3.5 w-3.5 border-2 border-ft-text" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="panel">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="!mb-0">3 · Plan status by order</h2>
          <SearchBox value={qStatus} onChange={setQStatus} placeholder="Search party or order" />
        </div>
        <div className="scroll">
          <table className="tbl">
<thead>
              <tr>
                {([['party', 'Party no'], ['orderNo', 'Order no'], ['total', 'Order pairs'], ['planned', 'Planned pairs'], ['balance', 'Balance pairs'], ['status', 'Status']] as const).map(([k, h]) => (
                  <SortTh key={k} sort={statusS.sort} k={k}>{h}</SortTh>
                ))}
              </tr>
            </thead>
            <tbody>
              {statusS.rows.map((o) => {
                const bal = o.total - o.planned;
                const status = o.planned === 0 ? 'Not planned' : bal === 0 ? 'Fully planned' : 'Partly planned';
                const col = o.planned === 0 ? GREY : bal === 0 ? GREEN : DCOL[1];
                return (
                  <tr key={o.orderNo}>
                    <td>{o.party}</td><td><b>{o.orderNo}</b></td><td>{fmt(o.total)}</td><td>{fmt(o.planned)}</td><td>{fmt(bal)}</td>
                    <td><Badge color={col}>{status}</Badge></td>
                  </tr>
                );
              })}
              {orders.data?.length === 0 && <Empty cols={6} text="No orders saved yet." />}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="!mb-0">4 · Plan batches</h2>
          <SearchBox value={qBatch} onChange={setQBatch} placeholder="Search batch or order" />
        </div>
        <div className="hint mb-2">A batch can be deleted only while none of its job cards has been scanned.</div>
        <div className="scroll">
          <table className="tbl">
<thead>
              <tr>
                {([['batch', 'Batch'], ['orders', 'Orders'], ['cards', 'Job cards'], ['pairs', 'Pairs'], ['started', 'Status']] as const).map(([k, h]) => (
                  <SortTh key={k} sort={batchS.sort} k={k}>{h}</SortTh>
                ))}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {batchS.rows.map((b) => (
                <tr key={b.batch}>
                  <td><b>{b.batch}</b></td><td>{b.orders || '—'}</td><td>{b.cards}</td><td>{fmt(b.pairs)}</td>
                  <td><Badge color={b.started ? DCOL[1] : GREY}>{b.started ? 'In progress' : 'Not started'}</Badge></td>
                  <td>
                    <button
                      className="cursor-pointer rounded-md border border-ft-red bg-white px-2.5 py-1 text-xs text-ft-red disabled:cursor-not-allowed disabled:opacity-40"
                      disabled={b.started}
                      title={b.started ? 'Scanned batches cannot be deleted' : ''}
                      onClick={() => deleteBatch(b)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
              {batches.data?.length === 0 && <Empty cols={6} text="No plan batches yet." />}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
