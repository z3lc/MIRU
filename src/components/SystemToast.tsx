import { useEffect, useState } from "react";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { dismissToast, subscribeToToasts, type ToastNotice } from "../lib/toast";

function ToastItem({toast}:{toast:ToastNotice}) {
  const [exiting,setExiting]=useState(false);
  useEffect(()=>{
    setExiting(false);
    const exit=window.setTimeout(()=>setExiting(true),6500);
    const dismiss=window.setTimeout(()=>dismissToast(toast.id),7000);
    return ()=>{window.clearTimeout(exit);window.clearTimeout(dismiss);};
  },[toast.id]);
  const Icon=toast.tone==="success"?CircleCheck:toast.tone==="warning"||toast.tone==="error"?CircleAlert:Info;
  return <article className={`download-toast system-toast tone-${toast.tone} ${exiting?"exiting":""}`}>
    <span className="system-toast-icon"><Icon size={19}/></span>
    <div className="download-toast-info"><strong>{toast.title}</strong><span>{toast.message}</span></div>
    <button className="download-toast-action" onClick={()=>dismissToast(toast.id)} aria-label="Dismiss notification"><X size={16}/></button>
  </article>;
}

export function SystemToast() {
  const [items,setItems]=useState<ToastNotice[]>([]);
  useEffect(()=>subscribeToToasts(setItems),[]);
  if(!items.length) return null;
  return <div className="download-toasts system-toast-container">{items.map(item=><ToastItem key={item.id} toast={item}/>)}</div>;
}
