import { useEffect, useState } from "react";
import { dismissToast, subscribeToToasts, type ToastNotice } from "../lib/toast";

function ToastItem({toast}:{toast:ToastNotice}) {
  const [exiting,setExiting]=useState(false);
  useEffect(()=>{
    setExiting(false);
    const exit=window.setTimeout(()=>setExiting(true),6500);
    const dismiss=window.setTimeout(()=>dismissToast(toast.id),7000);
    return ()=>{window.clearTimeout(exit);window.clearTimeout(dismiss);};
  },[toast.id]);
  const icon=toast.tone==="success"?"check_circle":toast.tone==="warning"||toast.tone==="error"?"error":"info";
  return <article
    className={`download-toast system-toast tone-${toast.tone} ${exiting?"exiting":""}`}
    role="button"
    tabIndex={0}
    onClick={()=>dismissToast(toast.id)}
    onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();dismissToast(toast.id);}}}
    aria-label={`Dismiss notification: ${toast.title}`}
  >
    <span className="system-toast-icon"><span className="miru-symbol" style={{fontSize:19}} aria-hidden="true">{icon}</span></span>
    <div className="download-toast-info"><strong>{toast.title}</strong><span>{toast.message}</span></div>
    <button className="download-toast-action" onClick={event=>{event.stopPropagation();dismissToast(toast.id);}} aria-label="Dismiss notification"><span className="miru-symbol" style={{fontSize:16}} aria-hidden="true">close</span></button>
  </article>;
}

export function SystemToast() {
  const [items,setItems]=useState<ToastNotice[]>([]);
  useEffect(()=>subscribeToToasts(setItems),[]);
  if(!items.length) return null;
  return <div className="download-toasts system-toast-container">{items.map(item=><ToastItem key={item.id} toast={item}/>)}</div>;
}
