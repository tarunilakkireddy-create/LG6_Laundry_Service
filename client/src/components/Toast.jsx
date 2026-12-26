import { CheckCircle2, CircleAlert, X } from 'lucide-react';

export default function Toast({ toast, onClose }) {
  if (!toast) return null;
  const Icon = toast.type === 'error' ? CircleAlert : CheckCircle2;
  return (
    <div className={`toast toast-${toast.type || 'success'}`} role="status">
      <Icon size={19} />
      <span>{toast.message}</span>
      <button className="icon-button" onClick={onClose} aria-label="Dismiss"><X size={16} /></button>
    </div>
  );
}
