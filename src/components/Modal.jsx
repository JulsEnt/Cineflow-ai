import { X } from 'lucide-react';
export default function Modal({ title, children, onClose }) {
  return <div className="modal-backdrop" onMouseDown={onClose}><section className="modal" onMouseDown={(e)=>e.stopPropagation()}><header><h2>{title}</h2><button className="icon-btn" onClick={onClose}><X size={20}/></button></header>{children}</section></div>;
}
