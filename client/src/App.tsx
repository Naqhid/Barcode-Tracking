import type { ReactElement } from 'react';
import { Navigate, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthGate, PAGE_LIST, useAuth } from './auth';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import Orders from './pages/Orders';
import Planning from './pages/Planning';
import Scan from './pages/Scan';
import JobCards from './pages/JobCards';
import Reports from './pages/Reports';
import SizeMaster from './pages/SizeMaster';
import Users from './pages/Users';

/** /scan?jc=JC0001 opens the scan form with that job card filled in. */
function ScanRoute() {
  const [params] = useSearchParams();
  return <Scan prefill={params.get('jc') || ''} />;
}

function JobsRoute() {
  const nav = useNavigate();
  const { can } = useAuth();
  return <JobCards onOpen={(id) => can('scan') && nav(`/scan?jc=${encodeURIComponent(id)}`)} />;
}

function Guard({ page, children }: { page: string; children: ReactElement }) {
  const { can } = useAuth();
  return can(page) ? children : <Navigate to="/" replace />;
}

function Routed() {
  const { can } = useAuth();
  const first = PAGE_LIST.find(([, key]) => can(key));
  if (!first) return <div className="p-6">Your role has no page access. Ask an administrator.</div>;
  const g = (page: string, el: ReactElement) => <Guard page={page}>{el}</Guard>;
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to={first[0]} replace />} />
        <Route path="/dashboard" element={g('dashboard', <Dashboard />)} />
        <Route path="/orders" element={g('orders', <Orders />)} />
        <Route path="/sizes" element={g('sizes', <SizeMaster />)} />
        <Route path="/planning" element={g('planning', <Planning />)} />
        <Route path="/scan" element={g('scan', <ScanRoute />)} />
        <Route path="/jobs" element={g('jobs', <JobsRoute />)} />
        <Route path="/reports" element={g('reports', <Reports />)} />
        <Route path="/users" element={g('users', <Users />)} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default function App() {
  return (
    <AuthGate login={(onDone) => <Login onDone={onDone} />}>
      <Routed />
    </AuthGate>
  );
}
