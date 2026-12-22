const enc=new TextEncoder(),dec=new TextDecoder()
export const pack=b=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
export const unpack=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
const random=n=>crypto.getRandomValues(new Uint8Array(n))
export async function link({fragment,relay,onURL,onReady,onData,onEnd,permission='r'}){
 const host=!fragment
 let [room,token,mode]=fragment?.split('.')||['new',pack(random(32)),relay?'ws':'rtc','r']
 if(!host&&!/^[a-f0-9-]{36}\.[\w-]{43}\.(rtc|ws)\.[rw]c?p?$/.test(fragment))throw Error('分享链接格式错误')
 const key=await crypto.subtle.importKey('raw',unpack(token),'AES-GCM',false,['encrypt','decrypt'])
 const ws=new WebSocket(location.origin.replace(/^http/,'ws')+'/link/'+room)
 let session='',peer,channel,ready=false,stopped=false,activeTransport='',out=0,inc=0,sending=Promise.resolve(),receiving=Promise.resolve(),pending=0
 const timeout=setTimeout(()=>stop('共享已到期'),3600000)
 let handshake,startTimeout=setTimeout(()=>stop('连接服务器超时，请检查网络后重试'),15000)
 function stop(reason='共享已结束'){
 if(stopped)return
 stopped=true;clearTimeout(timeout);clearTimeout(handshake);clearTimeout(startTimeout);ws.close();peer?.close();onEnd(typeof reason==='string'?reason:'共享连接失败或已结束')
 }
 const aad=(dir,num,type)=>enc.encode([room,mode,permission,session,dir,num,type].join('|'))
 function send(data,type='D'){
 if(stopped||(!ready&&type==='D'))return
 if(++pending>128)return stop('共享发送积压，已停止')
 sending=sending.then(async()=>{
 if(stopped)return
 const iv=random(12)
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(host,++out,type)},key,enc.encode(JSON.stringify(data)))
 const conn=type==='D'&&channel?channel:ws
 if(conn.bufferedAmount>1e6)throw Error()
 if(!stopped)conn.send(type+pack(iv)+pack(new Uint8Array(ciphertext)))
 pending--
 }).catch(()=>stop('发送失败，已停止共享'))
 }
 function open(transport='rtc'){if(stopped||ready)return;ready=true;activeTransport=transport;clearTimeout(handshake);clearTimeout(fallbackTimer);onReady(transport)}
 let fallbackTimer
 function activateRelay(){if(mode!=='ws'||ready)return;activeTransport='ws';peer?.close();peer=null;channel=null;open('ws')}
 function bind(ch){channel=ch;ch.onopen=()=>open('rtc');ch.onmessage=receive;ch.onclose=()=>{if(activeTransport==='rtc')stop('WebRTC 连接已断开')}}
 async function negotiate(desc){
 if(!peer){
 peer=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'}]})
 peer.onconnectionstatechange=()=>{if(peer.connectionState==='failed'&&mode==='rtc')stop('WebRTC 连接失败')}
 if(host)bind(peer.createDataChannel('serial'))
 else peer.ondatachannel=e=>bind(e.channel)
 }
 if(desc)await peer.setRemoteDescription(desc)
 if(desc?.type==='answer')return
 await peer.setLocalDescription()
 if(peer.iceGatheringState!=='complete')await new Promise(resolve=>{
 const timer=setTimeout(resolve,3500)
 peer.onicegatheringstatechange=()=>{if(peer.iceGatheringState==='complete'){clearTimeout(timer);resolve()}}
 })
 send(peer.localDescription,'S')
 }
 async function handle({data:m,target}){
 if(stopped)return
 clearTimeout(startTimeout)
 if(m.startsWith('{')){
 const r=JSON.parse(m).room
 if(host){room=r;onURL(location.origin+location.pathname+'#'+room+'.'+token+'.'+mode+'.'+permission)}
 return
 }
 if(!session){
 handshake=setTimeout(()=>stop('连接超时，请检查链接或网络'),20000)
 if(host&&m==='"join"'){session=pack(random(24));ws.send('N'+session);return}
 if(!host&&/^N[\w-]{32}$/.test(m)){session=m.slice(1);if(mode==='ws')fallbackTimer=setTimeout(()=>send('fallback','S'),12000);send('hello','S');return}
 throw Error()
 }
 const type=m[0]
 const value=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unpack(m.slice(1,17)),additionalData:aad(!host,++inc,type)},key,unpack(m.slice(17)))))
 if(stopped)return
 if(type==='D'&&ready&&target===(channel||ws))return onData(value)
 if(type!=='S')throw Error()
 if(mode==='ws'&&value==='fallback'){
 if(host)send('fallback-ack','S')
 activateRelay();return
 }
 if(mode==='ws'&&value==='fallback-ack'){activateRelay();return}
 if(ready)return
 await negotiate(value==='hello'?null:value)
 }
 function receive(e){receiving=receiving.then(()=>handle(e)).catch(err=>{console.error('share protocol error',err);if(mode==='ws'&&session&&!ready){send('fallback','S');activateRelay();return}stop('链接校验或连接失败')})}
 ws.onmessage=receive;ws.onclose=ws.onerror=stop
 return {send,stop}
}
