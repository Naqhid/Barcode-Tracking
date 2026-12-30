import { useState, type ReactNode } from 'react';
import { useFetch } from '../api';
import { Badge, CardBadge, Empty, Tabs } from '../components/ui';
import ExportMenu from '../components/ExportMenu';
import { DCOL, fmt, nextOf, PAIRS } from '../lib/util';
import type { Card } from '../types';

type Rep = 'dept' | 'wip' | 'batch' | 'detail';
const TITLES: Record<Rep, string> = {
  dept: 'Department output',
  wip: 'WIP & arrears',
  batch: 'Batch progress',
  detail: 'Detailed report',
};
type Cell = string | number | { csv: string | number; node: ReactNode };
interface Model {
  summary: ReactNode;
  head: string[];
  rows: Cell[][];
  total?: (string | number)[];
  empty: string;
}

const csvOf = (c: Cell) => (typeof c === 'object' ? c.csv : c);
const S = ({ l, v, suffix }: { l: string; v: ReactNode; suffix?: string }) => (
  <span>{l} <b className="text-[15px] text-ft-text">{v}</b>{suffix}</span>
);

export default function Reports() {
  const [rep, setRep] = useState<Rep>('dept');
  const { data } = useFetch<any>(`/reports/${rep}`);

  function build(): Model | null {
    if (!data) return null;
    if (rep === 'dept') {
      return {
        summary: <><S l="Achievement" v={`${data.achievement}%`} /><S l="Packed" v={fmt(data.packed)} suffix=" pairs" /><S l="Planned" v={fmt(data.planned)} suffix=" pairs" /></>,
        head: ['Department', 'Pairs completed', 'Pairs IN now', 'Job cards IN now'],
        rows: data.rows.map((r: any, i: number) => [
          { csv: r.dept, node: <Badge color={DCOL[i]}>{r.dept}</Badge> }, fmt(r.pairsDone), fmt(r.pairsIn), r.cardsIn,
        ]),
        empty: '',
      };
    }
    if (rep === 'wip') {
      const cards: Card[] = data.cards;
      return {
        summary: <><S l="WIP" v={fmt(cards.length * PAIRS)} suffix=" pairs" /><S l="Not started" v={fmt(data.notStarted)} suffix=" pairs" /><S l="Job cards in progress" v={cards.length} /></>,
        head: ['Job card', 'Batch', 'Customer', 'Location / status', 'Next step', 'Pairs'],
        rows: cards.map((c) => [c.id, c.batch, c.customer, { csv: nextOf(c), node: <CardBadge c={c} /> }, nextOf(c), PAIRS]),
        empty: 'No work in progress.',
      };
    }
    if (rep === 'batch') {
      const rows = data as { batch: string; target: number; packed: number }[];
      const packed = rows.reduce((a, r) => a + r.packed, 0);
      const planned = rows.reduce((a, r) => a + r.target, 0);
      return {
        summary: <><S l="Batches" v={rows.length} /><S l="Packed" v={fmt(packed)} suffix={` of ${fmt(planned)} pairs`} /></>,
        head: ['Batch', 'Packed pairs', 'Target', 'Progress'],
        rows: rows.map((r) => [
          r.batch, fmt(r.packed), fmt(r.target),
          {
            csv: `${r.target ? Math.round((r.packed / r.target) * 100) : 0}%`,
            node: (
              <div className="h-2.5 min-w-[120px] overflow-hidden rounded-[5px] bg-ft-line">
                <i className="block h-full bg-ft-green" style={{ width: `${r.target ? (r.packed / r.target) * 100 : 0}%` }} />
              </div>
            ),
          },
        ]),
        empty: 'No batches planned yet.',
      };
    }
    // detail
    const rows = data as { customer: string; style: string; party: string; planned: number; stages: { in: number; out: number; wip: number }[] }[];
    const head = ['Customer', 'Style', 'Party No', 'Planned Qty',
      'Cutting IN', 'Cutting OUT', 'Cutting WIP', 'Pre-fitting IN', 'Pre-fitting OUT', 'Pre-fitting WIP',
      'Closing IN', 'Closing OUT', 'Closing WIP', 'Packing IN', 'Packing OUT', 'Packing Stock'];
    const nums = rows.map((r) => [r.planned, ...r.stages.flatMap((s, i) => [s.in, s.out, i === 3 ? s.out : s.wip])]);
    const total = head.slice(3).map((_, i) => nums.reduce((a, n) => a + n[i], 0));
    return {
      summary: <><S l="Planned" v={fmt(total[0])} suffix=" pairs" /><S l="Packed" v={fmt(total[11])} /><S l="WIP in processes" v={fmt(total[3] + total[6] + total[9])} /></>,
      head,
      rows: rows.map((r, i) => [r.customer, r.style, { csv: r.party, node: <b>{r.party}</b> }, ...nums[i].map(fmt)]),
      total,
      empty: 'No orders saved yet.',
    };
  }

  const m = build();

  return (
    <div className="panel">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <Tabs<Rep>
          items={[['dept', 'Department output'], ['wip', 'WIP & arrears'], ['batch', 'Batch progress'], ['detail', 'Detailed report']]}
          value={rep}
          onChange={setRep}
        />
        <ExportMenu
          title={TITLES[rep]}
          fileName={`report-${rep}`}
          getData={() => {
            if (!m) return null;
            const rows = m.rows.map((r) => r.map(csvOf));
            if (m.total) rows.push(['Total', '', '', ...m.total.map(fmt)]);
            return { head: m.head, rows };
          }}
        />
      </div>
      {m && (
        <>
          <div className="mb-3 flex flex-wrap gap-[18px] text-[13px] text-ft-muted">{m.summary}</div>
          <div className="scroll">
            <table className="tbl">
              <thead><tr>{m.head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {m.rows.map((r, i) => (
                  <tr key={i}>{r.map((c, j) => <td key={j}>{typeof c === 'object' ? c.node : c}</td>)}</tr>
                ))}
                {m.total && (
                  <tr className="bg-ft-bg font-bold">
                    <td colSpan={3}>Total</td>
                    {m.total.map((v, i) => <td key={i}>{fmt(v)}</td>)}
                  </tr>
                )}
                {m.rows.length === 0 && m.empty && <Empty cols={m.head.length} text={m.empty} />}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
