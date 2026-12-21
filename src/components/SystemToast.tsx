import { useEffect, useState } from "react";
import { CircleAlert, X } from "lucide-react";

export function SystemToast({message,onDismiss}:{message:string|null;onDismiss:()=>void}) {
  const [exiting,setExiting]=useState(false);
  useEffect(()=>{
    if(!message) return;
    setExiting(false);
    const exit=window.setTimeout(()=>setExiting(true),6500);
    const dismiss=window.setTimeout(onDismiss,7000);
    return ()=>{window.clearTimeout(exit);window.clearTimeout(dismiss);};
  },[message,onDismiss]);
  if(!message) return null;
  return <div className="download-toasts system-toast-container"><article className={`download-toast system-toast ${exiting?"exiting":""}`}>
    <span className="system-toast-icon"><CircleAlert size={19}/></span>
    <div className="download-toast-info"><strong>MIRU Server</strong><span>{message}</span></div>
    <button className="download-toast-action" onClick={onDismiss} aria-label="Dismiss notification"><X size={16}/></button>
  </article></div>;
}
