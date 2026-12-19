import { Navigate, Route, Routes } from 'react-router-dom';
import { useApp } from './context/AppContext.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Zones from './pages/Zones.jsx';
import Tables from './pages/Tables.jsx';
import Requests from './pages/Requests.jsx';
import History from './pages/History.jsx';
import Hardware from './pages/Hardware.jsx';
import Profile from './pages/Profile.jsx';

export default function App() {
  const { user, authReady } = useApp();
  if (!authReady) {
    return (
      <div className="loading-screen">
        <div className="card">Loading Brew &amp; Bloom...</div>
      </div>
    );
  }
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/zones" element={<Zones />} />
        <Route path="/tables" element={<Tables />} />
        <Route path="/requests" element={<Requests />} />
        <Route path="/history" element={<History />} />
        <Route path="/hardware" element={<Hardware />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
