import { useState, type ReactNode } from 'react';
import { useFetch } from '../api';
import { Badge, CardBadge, Empty, hit, SearchBox, SortTh, Tabs, useSort } from '../components/ui';
import ExportMenu from '../components/ExportMenu';
import { DCOL, fmt, nextOf, PAIRS } from '../lib/util';
import type { Card } from '../types';

type Rep = 'summary' | 'detailed' | 'jobcards' | 'dept' | 'wip';
const TITLES: Record<Rep, string> = {
  summary: 'Summary report',
  detailed: 'Detailed report',
  jobcards: 'Job card tracking report',
  dept: 'Department output',
  wip: 'WIP & arrears',
};
type Cell = string | number | { csv: string | number; node: ReactNode };
interface Row {
  cells: Cell[];
  nums?: number[]; // numeric columns that are totalled
}
interface Model {
  rows: Row[];
  head: string[];
  lead: number; // columns before the numeric columns (for the Total row label)
  empty: string;
  summary: (rows: Row[]) => ReactNode;
  totals: boolean;
}

interface Stage { in: number; out: number; wip: number }

const csvOf = (c: Cell) => (typeof c === 'object' ? c.csv : c);
/** Sort value of a cell: formatted numbers ("1,234", "85%") sort as numbers. */
const sortVal = (c: Cell | undefined) => {
  const v = c === undefined ? '' : csvOf(c);
  if (typeof v === 'string' && /^-?[\d,]+(\.\d+)?%?$/.test(v)) return Number(v.replace(/[,%]/g, ''));
  return v;
};
const S = ({ l, v, suffix }: { l: string; v: ReactNode; suffix?: string }) => (
  <span>{l} <b className="text-[15px] text-ft-text">{v}</b>{suffix}</span>
);
const pct = (out: number, inn: number) => `${inn ? Number(((out / inn) * 100).toFixed(1)) : 0}%`;
const sum = (rows: Row[], i: number) => rows.reduce((a, r) => a + (r.nums?.[i] ?? 0), 0);

/** Total in / out / WIP / achievement line. `at` = index of the first stage column inside nums. */
function stageSummary(rows: Row[], at: number): ReactNode {
  let inn = 0;
  let out = 0;
  for (let s = 0; s < 4; s++) {
    inn += sum(rows, at + s * 3);
    out += sum(rows, at + s * 3 + 1);
  }
  return (
    <>
      <S l="Total in" v={fmt(inn)} suffix=" pairs" />
      <S l="Total out" v={fmt(out)} suffix=" pairs" />
      <S l="WIP total" v={fmt(inn - out)} suffix=" pairs" />
      <S l="Achievement" v={pct(out, inn)} />
    </>
  );
}

const STAGE_HEAD = [
  'Cutting IN', 'Cutting OUT', 'Cutting WIP', 'Pre-fitting IN', 'Pre-fitting OUT', 'Pre-fitting WIP',
  'Closing IN', 'Closing OUT', 'Closing WIP', 'Packing IN', 'Packing OUT', 'Packing Stock',
];
const stageNums = (stages: Stage[]) => stages.flatMap((s, i) => [s.in, s.out, i === 3 ? s.out : s.wip]);

export default function Reports() {
  const [rep, setRep] = useState<Rep>('summary');
  const [search, setSearch] = useState('');
  const { data } = useFetch<any>(`/reports/${rep}`);

  function build(): Model | null {
    if (!data) return null;
    if (rep === 'summary') {
      const rows = (data as { customer: string; article: string; part: string; party: string; planned: number; stages: Stage[] }[]).map((r) => ({
        cells: [r.customer, r.article, r.part, { csv: r.party, node: <b>{r.party}</b> }, ...[r.planned, ...stageNums(r.stages)].map(fmt)],
        nums: [r.planned, ...stageNums(r.stages)],
      }));
      return {
        rows,
        head: ['Customer', 'Article', 'Customer/Style no', 'Party No', 'Planned Qty', ...STAGE_HEAD],
        lead: 4,
        empty: 'No orders saved yet.',
        totals: true,
        summary: (v) => stageSummary(v, 1),
      };
    }
    if (rep === 'detailed') {
      const rows = (data as { line: string; customer: string; article: string; part: string; party: string; planned: number; stages: Stage[] }[]).map((r) => ({
        cells: [
          { csv: r.line, node: <b>{r.line}</b> }, r.customer, r.article, r.part, { csv: r.party, node: <b>{r.party}</b> },
          ...[r.planned, ...stageNums(r.stages)].map(fmt),
        ],
        nums: [r.planned, ...stageNums(r.stages)],
      }));
      return {
        rows,
        head: ['Line', 'Customer', 'Article', 'Customer/Style no', 'Party No', 'Planned Qty', ...STAGE_HEAD],
        lead: 5,
        empty: 'No job cards planned yet.',
        totals: true,
        summary: (v) => stageSummary(v, 1),
      };
    }
    if (rep === 'jobcards') {
      const rows = (data as { card: string; batch: string; customer: string; article: string; part: string; party: string; pairs: number; stages: Stage[] }[]).map((r) => ({
        cells: [
          { csv: r.card, node: <b>{r.card}</b> }, r.batch, r.customer, r.article, r.part, r.party,
          ...[r.pairs, ...stageNums(r.stages)].map(fmt),
        ],
        nums: [r.pairs, ...stageNums(r.stages)],
      }));
      return {
        rows,
        head: ['Job card', 'Batch', 'Customer', 'Article', 'Customer/Style no', 'Party No', 'Pairs', ...STAGE_HEAD],
        lead: 6,
        empty: 'No job cards planned yet.',
        totals: true,
        summary: (v) => stageSummary(v, 1),
      };
    }
    if (rep === 'dept') {
      const rows = (data.rows as { dept: string; totalIn: number; totalOut: number; wip: number }[]).map((r, i) => ({
        cells: [
          { csv: r.dept, node: <Badge color={DCOL[i]}>{r.dept}</Badge> }, fmt(r.totalIn), fmt(r.totalOut), fmt(r.wip), pct(r.totalOut, r.totalIn),
        ],
        nums: [r.totalIn, r.totalOut, r.wip],
      }));
      return {
        rows,
        head: ['Department', 'Total in', 'Total out', 'WIP', 'Achievement %'],
        lead: 1,
        empty: '',
        totals: false,
        summary: (v) => (
          <>
            <S l="Total in" v={fmt(sum(v, 0))} suffix=" pairs" />
            <S l="Total out" v={fmt(sum(v, 1))} suffix=" pairs" />
            <S l="WIP total" v={fmt(sum(v, 2))} suffix=" pairs" />
            <S l="Achievement" v={pct(sum(v, 1), sum(v, 0))} />
          </>
        ),
      };
    }
    const cards: Card[] = data.cards;
    return {
      rows: cards.map((c) => ({ cells: [c.id, c.batch, c.customer, { csv: nextOf(c), node: <CardBadge c={c} /> }, nextOf(c), PAIRS] })),
      head: ['Job card', 'Batch', 'Customer', 'Location / status', 'Next step', 'Pairs'],
      lead: 0,
      empty: 'No work in progress.',
      totals: false,
      summary: (v) => <><S l="WIP" v={fmt(v.length * PAIRS)} suffix=" pairs" /><S l="Not started" v={fmt(data.notStarted)} suffix=" pairs" /><S l="Job cards in progress" v={v.length} /></>,
    };
  }

  const m = build();
  const { rows, sort } = useSort(
    m ? m.rows.filter((r) => hit(search, ...r.cells.map(csvOf))) : [],
    (r, k) => sortVal(r.cells[Number(k)]),
  );

  const changeRep = (r: Rep) => {
    setRep(r);
    setSearch('');
    sort.reset();
  };

  return (
    <div className="panel">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <Tabs<Rep>
          items={[['summary', 'Summary report'], ['detailed', 'Detailed report'], ['jobcards', 'Job card tracking report'], ['dept', 'Department output'], ['wip', 'WIP & arrears']]}
          value={rep}
          onChange={changeRep}
        />
        <div className="mb-3 flex flex-wrap items-center gap-2.5">
          <SearchBox value={search} onChange={setSearch} placeholder={`Search ${TITLES[rep].toLowerCase()}`} />
          <ExportMenu
            title={TITLES[rep]}
            fileName={`report-${rep}`}
            getData={() => {
              if (!m) return null;
              const out = rows.map((r) => r.cells.map(csvOf));
              if (m.totals && rows.length) {
                out.push(['Total', ...Array(m.lead - 1).fill(''), ...m.rows[0].nums!.map((_, i) => fmt(sum(rows, i)))]);
              }
              return { head: m.head, rows: out };
            }}
          />
        </div>
      </div>
      {m && (
        <>
          <div className="mb-3 flex flex-wrap gap-[18px] text-[13px] text-ft-muted">{m.summary(rows)}</div>
          <div className="scroll">
            <table className="tbl">
              <thead><tr>{m.head.map((h, i) => <SortTh key={h} sort={sort} k={String(i)}>{h}</SortTh>)}</tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>{r.cells.map((c, j) => <td key={j}>{typeof c === 'object' ? c.node : c}</td>)}</tr>
                ))}
                {m.totals && rows.length > 0 && (
                  <tr className="bg-ft-bg font-bold">
                    <td colSpan={m.lead}>Total</td>
                    {m.rows[0].nums!.map((_, i) => <td key={i}>{fmt(sum(rows, i))}</td>)}
                  </tr>
                )}
                {rows.length === 0 && (m.empty || search) && <Empty cols={m.head.length} text={search ? 'No rows match the search.' : m.empty} />}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
