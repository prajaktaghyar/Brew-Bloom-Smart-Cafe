import { Link } from 'react-router-dom';
export default function NoZone() {
  return (
    <div className="card empty">
      <h2>Claim a zone to get started</h2>
      <p className="muted">Tables and requests appear once you take responsibility for a zone.</p>
      <Link className="btn btn-primary" to="/zones">Go to Zone Management</Link>
    </div>
  );
}
