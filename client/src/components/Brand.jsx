import { Waves } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function Brand({ light = false }) {
  return (
    <Link className={`brand ${light ? 'brand-light' : ''}`} to="/" aria-label="LG-6 Laundry home">
      <span className="brand-mark"><Waves size={19} strokeWidth={2.4} /></span>
      <span className="brand-name">laundry<span>co.</span><small>LG-6 SERVICE</small></span>
    </Link>
  );
}
