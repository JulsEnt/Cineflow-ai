import { Play } from 'lucide-react';
export default function Logo({ compact = false }) {
  return <div className="logo-wrap"><div className="logo-mark"><Play size={18} fill="currentColor" /></div>{!compact && <div><strong>CineFlow</strong><span>AI Studio</span></div>}</div>;
}
