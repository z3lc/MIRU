import { useEffect, useRef, useState } from "react";
type ServerController = {
  serverUrl:string; setServerUrl:(value:string)=>void; online:boolean|null; paired:boolean; busy:boolean;
  lastSync:number|null; error:string; pair:(code:string,name:string)=>Promise<void>; unpair:()=>Promise<void>;
  probe:()=>Promise<void>; sync:()=>Promise<void>;
};

type Detector = { detect:(source:HTMLVideoElement)=>Promise<Array<{rawValue:string}>> };

export function MiruServerSettings({server}: {server:ServerController}) {
  const [code,setCode]=useState("");
  const [deviceName,setDeviceName]=useState(()=>navigator.userAgent.includes("iPhone")?"MIRU iPhone":"MIRU desktop");
  const [cameraOpen,setCameraOpen]=useState(false);
  const [cameraError,setCameraError]=useState("");
  const videoRef=useRef<HTMLVideoElement>(null);
  const streamRef=useRef<MediaStream|null>(null);
  const scanningRef=useRef(false);

  useEffect(()=>()=>{streamRef.current?.getTracks().forEach(track=>track.stop());},[]);

  async function startScanner() {
    const DetectorClass=(window as unknown as { BarcodeDetector?: new(options:{formats:string[]})=>Detector }).BarcodeDetector;
    if(!DetectorClass) { setCameraError("QR scanning is not supported by this browser. Enter the 8-digit code instead."); return; }
    if(!navigator.mediaDevices?.getUserMedia) { setCameraError("Camera access is unavailable. Enter the 8-digit code instead."); return; }
    try {
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
      streamRef.current=stream;
      setCameraError(""); setCameraOpen(true);
      const detector=new DetectorClass({formats:["qr_code"]});
      scanningRef.current=true;
      const scan=async()=>{
        if(!scanningRef.current || !videoRef.current) return;
        try {
          const found=await detector.detect(videoRef.current);
          const raw=found[0]?.rawValue;
          if(raw) {
            const match=raw.match(/[?&]code=(\d{8})/i) || raw.match(/\b(\d{8})\b/);
            if(match) { setCode(match[1]); stopScanner(); return; }
          }
        } catch { /* Wait for the next camera frame. */ }
        if(scanningRef.current) window.setTimeout(()=>void scan(),250);
      };
      window.setTimeout(()=>{if(videoRef.current) {videoRef.current.srcObject=stream;void videoRef.current.play().then(()=>void scan());}},100);
    } catch { setCameraError("Could not open the camera. Check camera permissions or enter the code manually."); }
  }

  function stopScanner() {
    scanningRef.current=false;
    streamRef.current?.getTracks().forEach(track=>track.stop());
    streamRef.current=null;
    setCameraOpen(false);
  }

  async function submitPair() {
    try { await server.pair(code,deviceName); setCode(""); }
    catch { /* The hook exposes the server error below. */ }
  }

  async function submitUnpair() {
    try { await server.unpair(); }
    catch { /* The hook exposes the server error below. */ }
  }

  return <div className="miru-server-settings">
    <section className="settings-card miru-server-card">
      <div className="miru-server-status">
        <span className={server.online ? "status-dot online" : server.online===false ? "status-dot offline" : "status-dot"} />
        <strong>{server.online ? "Server reachable" : server.online===false ? "Server unavailable" : "Not checked"}</strong>
        <span className="miru-server-pair-state">{server.paired ? "Paired" : "Not paired"}</span>
      </div>
      <section className="miru-server-section">
        <div className="miru-server-section-heading">
          <h2>Connection</h2>
          <p>Choose the MIRU-SERVER address this device should connect to.</p>
        </div>
        <label className="miru-server-label md-field md-field--filled"><span className="md-field__label">Server address</span>
        <input className="miru-server-input" value={server.serverUrl} onChange={event=>server.setServerUrl(event.target.value)} placeholder="http://100.x.x.x:8787" spellCheck={false} />
        </label>
        <div className="miru-server-actions">
          <button className="miru-server-button tonal" onClick={()=>void server.probe()} disabled={!server.serverUrl || server.busy}><span className="miru-symbol" style={{ fontSize: 15 }} aria-hidden="true">refresh</span> Test connection</button>
          {server.paired && <button className="miru-server-button tonal" onClick={()=>void server.sync()} disabled={server.busy}><span className="miru-symbol" style={{ fontSize: 15 }} aria-hidden="true">refresh</span> Sync now</button>}
        </div>
      </section>
      <div className="miru-server-divider"/>
      {server.paired ? <section className="miru-server-section miru-server-paired-section">
        <div className="miru-server-section-heading">
          <h2>Device pairing</h2>
          <p>This device is linked to your MIRU-SERVER instance.</p>
        </div>
        {server.lastSync && <p className="miru-server-muted">Last sync: {new Date(server.lastSync).toLocaleString()}</p>}
        <button className="miru-server-button danger" onClick={()=>void submitUnpair()} disabled={server.busy}><span className="miru-symbol" style={{ fontSize: 15 }} aria-hidden="true">link_off</span> Unpair this device</button>
      </section> : <section className="miru-server-section miru-server-pairing-section">
        <div className="miru-server-section-heading">
          <h2>Pair this device</h2>
          <p>Create a pairing code in the MIRU-SERVER dashboard, then enter it here or scan its QR code.</p>
        </div>
        <label className="miru-server-label md-field md-field--filled"><span className="md-field__label">Device name</span>
        <input className="miru-server-input" value={deviceName} onChange={event=>setDeviceName(event.target.value)} maxLength={64}/>
        </label>
        <div className="miru-server-code-row">
          <label className="miru-server-label md-field md-field--filled"><span className="md-field__label">8-digit pairing code</span>
          <input className="miru-server-input code" value={code} onChange={event=>setCode(event.target.value.replace(/\D/g,"").slice(0,8))} inputMode="numeric" placeholder="00000000" maxLength={8}/>
          </label>
          <button className="miru-server-button scan" onClick={()=>void startScanner()}><span className="miru-symbol" style={{ fontSize: 16 }} aria-hidden="true">qr_code_2</span> Scan QR</button>
        </div>
        <button className="miru-server-button primary" disabled={code.length!==8 || !server.serverUrl || server.busy} onClick={()=>void submitPair()}>{server.busy?"Pairing…":"Pair device"}</button>
      </section>}
      {cameraOpen && <div className="miru-server-camera"><video ref={videoRef} playsInline muted/><button className="miru-server-button scan" onClick={stopScanner}><span className="miru-symbol" style={{ fontSize: 16 }} aria-hidden="true">close</span> Close scanner</button></div>}
      {cameraError && <p className="miru-server-error">{cameraError}</p>}
      {server.error && <p className="miru-server-error"><span className="miru-symbol" style={{ fontSize: 15 }} aria-hidden="true">error</span>{server.error}</p>}
    </section>
    <p className="miru-server-footnote">Use HTTPS outside your trusted LAN or Tailscale network.</p>
  </div>;
}
