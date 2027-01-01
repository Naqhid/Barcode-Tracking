import { useState } from 'react';
import { useFetch } from '../api';
import { CardBadge, Empty, SortTh, useSort } from '../components/ui';
import ExportMenu from '../components/ExportMenu';
import { labelOf, nextOf, PAIRS } from '../lib/util';
import type { Card } from '../types';

export default function JobCards({ onOpen }: { onOpen: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const { data } = useFetch<Card[]>(`/jobcards?status=${status}&search=${encodeURIComponent(search)}`);
  const { rows, sort } = useSort(data || [], (c, k) => (k === 'status' ? labelOf(c) : k === 'next' ? nextOf(c) : k === 'pairs' ? PAIRS : c[k as keyof Card]));

  return (
    <div className="panel">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <input className="input-sm" type="search" placeholder="Search job card, batch, customer or style no" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All status</option>
          <option value="planned">Planned</option>
          <option value="wip">In progress</option>
          <option value="packed">Packed</option>
        </select>
      </div>
      <div className="mb-2">
        <ExportMenu
          title="Job cards"
          fileName="job-cards"
          getData={() => ({
            head: ['Job card', 'Batch', 'Customer', 'Article', 'Customer/Style no', 'Pairs', 'Location / status', 'Next step'],
            rows: (data || []).map((c) => [c.id, c.batch, c.customer, c.article, c.part, PAIRS, labelOf(c), nextOf(c)]),
          })}
        />
      </div>
      <div className="hint mb-2">Click a job card to open it in the scan form.</div>
      <div className="scroll">
        <table className="tbl">
          <thead>
            <tr>
              {([['id', 'Job card'], ['batch', 'Batch'], ['customer', 'Customer'], ['article', 'Article'], ['part', 'Customer/Style no'], ['pairs', 'Pairs'], ['status', 'Location / status'], ['next', 'Next step']] as const).map(([k, h]) => (
                <SortTh key={k} sort={sort} k={k}>{h}</SortTh>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className="click" onClick={() => onOpen(c.id)}>
                <td><b>{c.id}</b></td><td>{c.batch}</td><td>{c.customer}</td><td>{c.article}</td><td>{c.part}</td>
                <td>{PAIRS}</td><td><CardBadge c={c} /></td><td>{nextOf(c)}</td>
              </tr>
            ))}
            {data?.length === 0 && <Empty cols={8} text="No job cards match this search." />}
          </tbody>
        </table>
      </div>
    </div>
  );
}
