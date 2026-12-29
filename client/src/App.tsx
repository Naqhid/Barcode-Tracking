import { Navigate, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Orders from './pages/Orders';
import Planning from './pages/Planning';
import Scan from './pages/Scan';
import JobCards from './pages/JobCards';
import Reports from './pages/Reports';

/** /scan?jc=JC0001 opens the scan form with that job card filled in. */
function ScanRoute() {
  const [params] = useSearchParams();
  return <Scan prefill={params.get('jc') || ''} />;
}

function JobsRoute() {
  const nav = useNavigate();
  return <JobCards onOpen={(id) => nav(`/scan?jc=${encodeURIComponent(id)}`)} />;
}

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/planning" element={<Planning />} />
        <Route path="/scan" element={<ScanRoute />} />
        <Route path="/jobs" element={<JobsRoute />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Layout>
  );
}
