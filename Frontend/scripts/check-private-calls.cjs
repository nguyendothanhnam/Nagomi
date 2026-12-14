const fs=require('node:fs');
const assert=require('node:assert/strict');
const babel=require('@babel/core');
const path=require('node:path');
const net=require('node:net');
const {spawn}=require('node:child_process');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const source=babel.transformSync(fs.readFileSync(path.join(__dirname,'../src/screens/VideoCallScreen.js'),'utf8'),{babelrc:false,configFile:false,plugins:['@babel/plugin-transform-react-jsx','@babel/plugin-transform-modules-commonjs']}).code;
(async()=>{
 const probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
 const executable=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);assert(executable,'Chrome or Edge is required');
 const chrome=spawn(executable,['--headless=new','--no-first-run','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required',`--remote-debugging-port=${port}`,`--user-data-dir=${path.join(__dirname,'../.chat-qa/call-browser-'+Date.now())}`,'about:blank'],{windowsHide:true,stdio:'ignore'});
 let page;
 try{for(let i=0;i<50;i++){try{page=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT',signal:AbortSignal.timeout(800)})).json();break;}catch{await pause(200);}}assert(page,'Browser startup timeout');
 const socket=new WebSocket(page.webSocketDebuggerUrl);await new Promise(r=>socket.addEventListener('open',r,{once:true}));
 let seq=0;const pending=new Map();
 const command=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
 socket.addEventListener('message',async event=>{const d=JSON.parse(event.data);if(d.id){const p=pending.get(d.id);pending.delete(d.id);d.error?p.reject(d.error):p.resolve(d.result);}if(d.method==='Fetch.requestPaused')await command('Fetch.fulfillRequest',{requestId:d.params.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'text/html'}],body:Buffer.from('<html><body></body></html>').toString('base64')});});
 try{
 await command('Page.enable');await command('Runtime.enable');await command('Fetch.enable',{patterns:[{resourceType:'Document'}]});
 await command('Page.navigate',{url:'http://127.0.0.1:4173/call-qa'});await new Promise(r=>setTimeout(r,300));
 const result=await command('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression:`(async()=>{
 const check=(value,label)=>{if(!value)throw Error(label);};
 const wait=async(predicate,label)=>{for(let i=0;i<150;i++){if(predicate())return;await new Promise(r=>setTimeout(r,100));}throw Error(label);};
 // Generate independent media for each peer so a shared fake camera driver
 // cannot terminate another peer's capture between test scenarios.
 navigator.mediaDevices.getUserMedia=async constraints=>{
  const context=new AudioContext();await context.resume();
  const oscillator=context.createOscillator(),destination=context.createMediaStreamDestination();
  oscillator.connect(destination);oscillator.start();
  const stream=new MediaStream(destination.stream.getAudioTracks());let timer;
  if(constraints.video){
   const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;
   const paint=canvas.getContext('2d');let frame=0;
   const draw=()=>{paint.fillStyle='hsl('+(frame++%360)+',80%,50%)';paint.fillRect(0,0,320,180);};
   draw();timer=setInterval(draw,60);canvas.captureStream(15).getVideoTracks().forEach(t=>stream.addTrack(t));
  }
  for(const track of stream.getTracks()){
   const stop=track.stop.bind(track);track.stop=()=>{stop();if(stream.getTracks().every(t=>t.readyState==='ended')){clearInterval(timer);oscillator.stop();context.close();}};
  }
  return stream;
 };
 const nativePeer=window.RTCPeerConnection, peers=[];
 window.RTCPeerConnection=class extends nativePeer{
  constructor(){super({iceServers:[]});this.streamless=window.__streamless;peers.push(this);}
  set ontrack(handler){super.ontrack=handler&&((event)=>handler(this.streamless?{track:event.track,streams:[]}:event));}
 };
 let active;const instances=[],mediaElements=[],signals=[],subscriptions=new Set(),alerts=[];
 window.alert=message=>alerts.push(message);
 const react={createElement(type,props,...children){if(type==='video'||type==='audio'){const e=document.createElement(type);e.autoplay=true;e.muted=!!props.muted;e.playsInline=true;document.body.appendChild(e);props.ref.current=e;mediaElements.push(e);}return {type,props:{...props,children}};},useState(initial){const owner=active,index=owner.cursor++;if(!(index in owner.slots))owner.slots[index]=initial;return [owner.slots[index],value=>{if(owner.dead)throw Error('state after unmount');owner.slots[index]=typeof value==='function'?value(owner.slots[index]):value;}];},useRef(initial){const index=active.cursor++;if(!(index in active.slots))active.slots[index]={current:initial};return active.slots[index];},useEffect(callback,deps){const owner=active,index=owner.ec++;if(!owner.effects[index])owner.pending.push(()=>owner.effects[index]={cleanup:callback()});}};
 let mode,callee;
 const client={connected:true,subscribe(topic,handler){const sub={topic,handler};subscriptions.add(sub);return{unsubscribe(){subscriptions.delete(sub);}};},send(destination,headers,body){const signal=JSON.parse(body);signals.push(signal);queueMicrotask(()=>{if(signal.type==='CALL_REQUEST'){callee=mount(2,false,mode);return;}for(const sub of subscriptions)if(sub.topic==='/topic/call.'+signal.toUserId)sub.handler({body});});}};
 const appGlobal={stompClient:client};const module={exports:{}};
 const rn=new Proxy({Platform:{OS:'web'},StyleSheet:{create:x=>x,absoluteFillObject:{position:'absolute',inset:0}},Alert:{alert:(...args)=>alerts.push(args)}},{get:(o,k)=>k in o?o[k]:k});
 const require=name=>{if(name==='react')return react;if(name==='react-native')return rn;if(name==='@expo/vector-icons')return{Ionicons:'Ionicons'};if(name==='expo')return{isRunningInExpoGo:()=>false};if(name==='../components/Avatar')return'Avatar';if(name==='../utils/notifications')return{notify:(...args)=>alerts.push(args)};throw Error(name);};
 new Function('require','module','exports','React','global','process',${JSON.stringify(source)})(require,module,module.exports,react,appGlobal,{env:{}});
 function mount(id,isCaller,callType){const owner={cursor:0,ec:0,slots:[],effects:[],pending:[],dead:false,backs:0};const props={route:{params:{myId:id,myUsername:'User '+id,friendId:id===1?2:1,friendUsername:'Peer',isCaller,callType}},navigation:{goBack(){owner.backs++;}}};owner.render=()=>{active=owner;owner.cursor=0;owner.ec=0;owner.tree=module.exports.default(props);owner.pending.splice(0).forEach(f=>f());return owner.tree;};owner.unmount=()=>{owner.effects.forEach(e=>e.cleanup?.());owner.dead=true;};owner.render();instances.push(owner);return owner;}
 function find(node,predicate){if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of(node.props?.children||[]).flat(Infinity)){const found=find(child,predicate);if(found)return found;}return null;}
 const button=(owner,label)=>{const n=find(owner.render(),n=>n.props?.accessibilityLabel===label);check(n,label);return n;};
 const results=[];
 for(const scenario of ['audio','video','streamless-video']){
  mode=scenario==='audio'?'audio':'video';window.__streamless=scenario==='streamless-video';
  callee=null;const before=peers.length,caller=mount(1,true,mode);
  await wait(()=>callee&&peers.length===before+2&&peers.slice(before).every(p=>p.connectionState==='connected'),'real peer connection '+mode);
  const local=peers[before].getSenders().map(s=>s.track).filter(Boolean);
  check(local.some(t=>t.kind==='audio'),'audio sent');check(local.some(t=>t.kind==='video')===(mode==='video'),'camera mode');
  button(caller,'Tắt micro').props.onPress();check(local.find(t=>t.kind==='audio').enabled===false,'mute microphone');button(caller,'Bật micro').props.onPress();
  const child=find(caller.render(),n=>typeof n.type==='function'&&n.type.name==='BrowserCallMedia'&&!n.props.muted);
  check(child,'remote browser media');const renderer={cursor:0,ec:0,slots:[],effects:[],pending:[]};active=renderer;child.type(child.props);renderer.pending.splice(0).forEach(f=>f());
  await wait(()=>mediaElements.at(-1).srcObject?.getTracks().length>0,'stream attached to browser element');
  const stats=await peers[before].getStats();check([...stats.values()].some(s=>s.type==='outbound-rtp'),'outbound media RTP');
  if(mode==='video'){
   let decoded=false;
   for(let i=0;i<100&&!decoded;i++){
    const stats=await Promise.all(peers.slice(before).map(p=>p.getStats()));
    decoded=stats.every(report=>[...report.values()].some(s=>s.type==='inbound-rtp'&&s.kind==='video'&&s.framesDecoded>0));
    if(!decoded)await new Promise(r=>setTimeout(r,100));
   }
   if(!decoded){
    const details=await Promise.all(peers.slice(before).map(async p=>({state:p.connectionState,senders:p.getSenders().map(s=>({kind:s.track?.kind,state:s.track?.readyState,enabled:s.track?.enabled})),rtp:[...(await p.getStats()).values()].filter(s=>s.type==='inbound-rtp'||s.type==='outbound-rtp')})));
    throw Error('video frames decoded in both directions: '+scenario+' '+JSON.stringify(details));
   }
  }
  button(caller,'Kết thúc cuộc gọi').props.onPress();await wait(()=>callee.backs===1,'remote hangup');
  check(local.every(t=>t.readyState==='ended'),'local tracks stopped');check(peers.slice(before).every(p=>p.connectionState==='closed'),'peer cleanup');
  renderer.effects.forEach(e=>e.cleanup?.());caller.unmount();callee.unmount();check(subscriptions.size===0,'unsubscribe');
  results.push(scenario+': browser peers connected, SDP/ICE, RTP, video decoding, browser media, mute, hangup and cleanup');
 }
 check(alerts.length===0,'unexpected alerts '+JSON.stringify(alerts));return{results,signalTypes:[...new Set(signals.map(s=>s.type))]};
})()`});
 if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
 console.log('PASS:',JSON.stringify(result.result.value));
 }finally{await command('Page.navigate',{url:'about:blank'});await new Promise(r=>setTimeout(r,100));await command('Fetch.disable');socket.close();}
 }finally{chrome.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
