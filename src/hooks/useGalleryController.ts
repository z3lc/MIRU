import { useState } from "react";
import type { BooruPost } from "../booru";
import { postKey } from "../lib/media";

export type ContextMenuState = { post:BooruPost; x:number; y:number };

export function useGalleryController(visiblePosts:BooruPost[],setPosts:(updater:(posts:BooruPost[])=>BooruPost[])=>void,selected:BooruPost|null,setSelected:(post:BooruPost|null)=>void) {
  const [contextMenu,setContextMenu] = useState<ContextMenuState|null>(null);
  function openContextMenu(event:React.MouseEvent,post:BooruPost) {
    event.preventDefault();
    setContextMenu({post,x:Math.max(8,Math.min(event.clientX,window.innerWidth-225)),y:Math.max(8,Math.min(event.clientY,window.innerHeight-310))});
  }
  function hidePost(post:BooruPost) {
    setPosts(current=>current.filter(item=>postKey(item)!==postKey(post)));
    if(selected && postKey(selected)===postKey(post)) setSelected(null);
    setContextMenu(null);
  }
  function closeViewer(){setSelected(null);}
  function moveViewer(direction:number) {
    if(!selected)return;
    const index=visiblePosts.findIndex(post=>postKey(post)===postKey(selected));
    const next=index+direction;
    if(next>=0&&next<visiblePosts.length)setSelected(visiblePosts[next]);
  }
  return {selected,setSelected,contextMenu,setContextMenu,openContextMenu,hidePost,closeViewer,moveViewer};
}
