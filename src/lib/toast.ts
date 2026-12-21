export type ToastTone="info"|"success"|"warning"|"error";
export type ToastNotice={id:number;title:string;message:string;tone:ToastTone};
type Listener=(items:ToastNotice[])=>void;
let sequence=0;
let notices:ToastNotice[]=[];
const listeners=new Set<Listener>();
function publish(){for(const listener of listeners) listener([...notices]);}
export function notifyToast(message:string,options:{title?:string;tone?:ToastTone}={}):number {
  const id=++sequence;
  notices=[...notices,{id,title:options.title||"MIRU",message,tone:options.tone||"info"}].slice(-4);
  publish();
  return id;
}
export function dismissToast(id:number){notices=notices.filter(item=>item.id!==id);publish();}
export function subscribeToToasts(listener:Listener){
  listeners.add(listener); listener([...notices]);
  return ()=>{listeners.delete(listener);};
}
