import { useFetch } from '../api';
import { DCOL, DEPTS, fmt, timeOf } from '../lib/util';

interface Dash {
  planned: number;
  packed: number;
  wip: number;
  balance: number;
  output: number[];
  recent: { time: string; jc: string; dept: string; act: string }[];
}

export default function Dashboard() {
  const { data: d } = useFetch<Dash>('/dashboard');
  if (!d) return <div className="text-ft-muted">Loading…</div>;

  const kpis = [
    ['Planned', d.planned, '#1E6FD9'],
    ['Packed', d.packed, '#22A552'],
    ['In Progress', d.wip, '#E8730C'],
    ['Balance', d.balance, '#6B2FA0'],
  ] as const;

  return (
    <>
      <div className="mb-3.5 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3.5">
        {kpis.map(([label, val, c]) => (
          <div key={label} className="rounded-xl bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,.06)]" style={{ borderTop: `4px solid ${c}` }}>
            <div className="text-[13px] text-ft-muted">{label}</div>
            <div className="text-[30px] font-bold" style={{ color: c }}>{fmt(val)}</div>
            <div className="text-xs text-ft-muted">Pairs</div>
          </div>
        ))}
      </div>

      <div className="mb-3.5 grid gap-3.5 min-[921px]:grid-cols-[1.25fr_1fr]">
        <div className="panel !mb-0">
          <h2>Output by process (pairs reached)</h2>
          <div className="flex h-[220px] items-end gap-4 pt-2">
            {DEPTS.map((n, i) => (
              <div key={n} className="flex h-full flex-1 flex-col items-center justify-end">
                <div className="mb-1 font-bold">{fmt(d.output[i])}</div>
                <div
                  className="w-full rounded-t-lg transition-[height] duration-300"
                  style={{ background: DCOL[i], height: `${(d.output[i] / Math.max(d.planned, 1)) * 100}%` }}
                />
                <div className="mt-1.5 text-center text-xs text-ft-muted">{n}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="panel !mb-0">
          <h2>Recent scans</h2>
          {d.recent.length ? (
            <table className="tbl">
              <tbody>
                {d.recent.map((l, i) => (
                  <tr key={i}>
                    <td>{timeOf(l.time)}</td>
                    <td><b>{l.jc}</b></td>
                    <td>{l.dept}</td>
                    <td>{l.act}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="p-[18px] text-center text-ft-muted">No scans recorded yet.</div>
          )}
        </div>
      </div>
    </>
  );
}
