import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { api, useFetch } from '../api';
import { useAuth } from '../auth';
import { Empty, notify, Seg, SegBtn, useConfirm } from '../components/ui';
import { DCOL, DEPTS, fmt, labelOf, nextOf, PAIRS, timeOf } from '../lib/util';
import type { Card, LogRow } from '../types';

export default function Scan({ prefill }: { prefill: string }) {
  const { canDept } = useAuth();
  const allowed = DEPTS.map((_, i) => i).filter((i) => canDept(i + 1));
  const [dept, setDept] = useState(allowed[0] ?? 0);
  const [act, setAct] = useState<'IN' | 'OUT'>('IN');
  const [jc, setJc] = useState(prefill);
  const [card, setCard] = useState<Card | null>(null);
  const [notFound, setNotFound] = useState(false);
  const { confirm, dialog } = useConfirm();
  const [mode, setMode] = useState<'scanned' | 'notscanned'>('scanned');
  const [search, setSearch] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const log = useFetch<{ scannedPairs: number; rows: LogRow[] }>(
    allowed.includes(dept) ? `/scan/log?dept=${dept + 1}&mode=${mode}&search=${encodeURIComponent(search)}` : null,
  );
  const name = DEPTS[dept];

  // look up the typed / scanned job card
  const [stamp, setStamp] = useState(0);
  useEffect(() => {
    const id = jc.trim().toUpperCase();
    setCard(null);
    setNotFound(false);
    if (!id) return;
    let live = true;
    const t = setTimeout(() => {
      api.get<Card>(`/jobcards/${encodeURIComponent(id)}`)
        .then((c) => live && setCard(c))
        .catch(() => live && setNotFound(true));
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [jc, stamp]);

  useEffect(() => input.current?.focus(), []);

  // Default action: IN, unless this job card is already IN at the selected department -> OUT.
  const cardOpen = card?.open ?? 0;
  useEffect(() => {
    setAct(cardOpen === dept + 1 ? 'OUT' : 'IN');
  }, [card?.id, cardOpen, dept]);

  async function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    try {
      // A scanner types and presses Enter faster than the lookup, so work out the default action here.
      let action = act;
      const id = jc.trim().toUpperCase();
      if (card?.id !== id) {
        const c = await api.get<Card>(`/jobcards/${encodeURIComponent(id)}`).catch(() => null);
        action = c && c.open === dept + 1 ? 'OUT' : 'IN';
      }
      const r = await api.post<{ message: string }>('/scan', { cardNo: jc, dept: dept + 1, action });
      notify({ text: r.message, ok: true });
      setJc('');
      setStamp((s) => s + 1);
      log.reload();
    } catch (err) {
      notify({ text: (err as Error).message, ok: false });
    }
    input.current?.focus();
  }

  async function undo() {
    const id = jc.trim().toUpperCase();
    if (!id) return notify({ text: 'Enter or click a job card to undo its last scan.', ok: false });
    if (!(await confirm(`Undo the last scan of ${id}?`))) return;
    try {
      const r = await api.post<{ message: string }>('/scan/undo', { cardNo: id });
      notify({ text: r.message, ok: true });
      setStamp((s) => s + 1);
      log.reload();
    } catch (err) {
      notify({ text: (err as Error).message, ok: false });
    }
  }

  const hint = !jc.trim()
    ? 'Scan the barcode or type the job card number, then press Enter.'
    : notFound
      ? 'Job card not found.'
      : card
        ? `${card.id} · ${card.batch} · currently ${labelOf(card)} · next step: ${nextOf(card)}`
        : '';

  if (!allowed.length) return <div className="panel">Your role cannot scan any department. Ask an administrator.</div>;

  return (
    <div className="grid gap-3.5 min-[921px]:grid-cols-[1.25fr_1fr]">
      {dialog}
      <form className="panel !mb-0" onSubmit={(e) => e.preventDefault()}>
        <h2>Job card scan</h2>
        <div className="mb-1.5 text-xs text-ft-muted">Department</div>
        <Seg>
          {allowed.map((i) => (
            <SegBtn key={DEPTS[i]} on={dept === i} color={DCOL[i]} onClick={() => setDept(i)}>{DEPTS[i]}</SegBtn>
          ))}
        </Seg>
        <div className="mb-1.5 text-xs text-ft-muted">Action</div>
        <Seg cols={2}>
          <SegBtn on={act === 'IN'} color="#22A552" onClick={() => setAct('IN')}>IN</SegBtn>
          <SegBtn on={act === 'OUT'} color="#E8730C" onClick={() => setAct('OUT')}>OUT</SegBtn>
        </Seg>

        <div className="mb-3.5">
          <label className="lbl" htmlFor="jc">Job card / barcode</label>
          <input
            id="jc" ref={input} className="input" autoComplete="off"
            placeholder="Scan the barcode, then press Enter"
            value={jc} onChange={(e) => setJc(e.target.value)} onKeyDown={onKey}
          />
          <div className={`hint ${notFound ? '!text-ft-red' : ''}`}>{hint}</div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {([['Customer', card?.customer], ['Article', card?.article], ['Customer/Style no', card?.part]] as const).map(([l, v]) => (
            <div key={l} className="mb-3.5"><label className="lbl">{l}</label><input className="input" readOnly value={v || ''} /></div>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="mb-3.5">
            <label className="lbl">Total pairs scanned at {name}</label>
            <input className="input" readOnly value={fmt(log.data?.scannedPairs ?? 0)} />
          </div>
          <div className="mb-3.5">
            <label className="lbl">Pairs on this job card</label>
            <input className="input" readOnly value={PAIRS} />
            <div className="hint">One job card = 12 pairs.</div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button className="btn btn-ghost" type="button" onClick={() => { setJc(''); input.current?.focus(); }}>Clear</button>
          <button className="btn !border-ft-red !bg-white !text-ft-red" type="button" onClick={undo}>Undo last scan</button>
        </div>
      </form>

      <div className="panel !mb-0">
        <h2>Scan log</h2>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-3.5">
            {([['scanned', 'Scanned job cards'], ['notscanned', 'Not scanned job cards']] as const).map(([k, l]) => (
              <label key={k} className="inline-flex cursor-pointer items-center gap-1.5 font-semibold">
                <input type="radio" name="logMode" checked={mode === k} onChange={() => setMode(k)} /> {l}
              </label>
            ))}
          </div>
          <input className="input-sm" type="search" placeholder="Search job card, batch, customer, style no" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="hint mb-2">
          {fmt(log.data?.rows.length ?? 0)} job cards {mode === 'scanned' ? 'scanned' : 'not scanned'} at {name}
          {search ? ' matching the search' : ''}
        </div>
        <div className="scroll">
          <table className="tbl">
            <thead><tr>{['Job card', 'Batch', 'Customer', 'Customer/Style no', `Status at ${name}`, 'Last scan'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {(log.data?.rows || []).map((r) => (
                <tr key={r.id} className="click" title="Click to load this job card" onClick={() => { setJc(r.id); input.current?.focus(); }}>
                  <td><b>{r.id}</b></td><td>{r.batch}</td><td>{r.customer}</td><td>{r.part}</td><td>{r.status}</td><td>{timeOf(r.lastScan)}</td>
                </tr>
              ))}
              {log.data?.rows.length === 0 && (
                <Empty cols={6} text={mode === 'scanned' ? `No job cards scanned at ${name} yet.` : `Every job card is scanned at ${name}.`} />
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
