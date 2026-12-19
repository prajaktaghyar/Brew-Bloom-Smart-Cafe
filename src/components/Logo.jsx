import { Coffee } from 'lucide-react';
export default function Logo({ light }) {
  return (
    <div className={'logo' + (light ? ' logo-light' : '')}>
      <span className="logo-mark"><Coffee size={20} /></span>
      <span className="logo-text">Brew &amp; Bloom</span>
    </div>
  );
}
