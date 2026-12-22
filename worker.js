import {DurableObject} from 'cloudflare:workers'
export default {
 fetch(req,env){
 const path=new URL(req.url).pathname
 if(path==='/capabilities')return Response.json({relay:env.RELAY==='true'})
 if(!path.startsWith('/link/'))return env.ASSETS.fetch(req)
 if(!/^\/link\/(new|[a-f0-9-]{36})$/.test(path)||req.headers.get('Upgrade')?.toLowerCase()!=='websocket'||new URL(req.url).origin!==req.headers.get('Origin'))return new Response(null,{status:403})
 return env.HUB.getByName('global').fetch(req)
 }
}
export class Hub extends DurableObject{
 // Reserve batches before use. Hibernation discards unused credits.
 take(kind,size,limit){
 const day=Math.floor(Date.now()/86400000)
 if(day!==this.day){this.day=day;this.left={}}
 if(!this.left[kind]){
 const kv=this.ctx.storage.kv
 const old=kv.get(kind)
 const used=old?.day===day?old.used:0
 if(used+size>limit)return false
 kv.put(kind,{day,used:used+size})
 this.left[kind]=size
 }
 this.left[kind]--
 return true
 }
 fetch(req){
 const id=new URL(req.url).pathname.split('/').pop(), host=id==='new', room=host?crypto.randomUUID():id
 const peers=this.ctx.getWebSockets(room)
 if(!this.take('opens',10,2000)||(!host&&(peers.length!==1||!peers[0].deserializeAttachment().host)))return new Response(null,{status:409})
 const [client,s]=Object.values(new WebSocketPair())
 this.ctx.acceptWebSocket(s,[room])
 s.serializeAttachment({room,host,start:Date.now(),count:0})
 s.send(JSON.stringify({room}))
 if(!host)peers[0].send('"join"')
 return new Response(null,{status:101,webSocket:client})
 }
 webSocketMessage(s,msg){
 const state=s.deserializeAttachment()
 const relay=msg[0]==='D'
 if(typeof msg!=='string'||msg.length>60000||Date.now()-state.start>3600000||!this.take('frames',500,300000)||(relay?this.env.RELAY!=='true':++state.count>12)){s.close(1008,'limit');return}
 if(!relay)s.serializeAttachment(state)
 for(const p of this.ctx.getWebSockets(state.room))if(p!==s&&p.readyState===1)p.send(msg)
 }
 webSocketClose(s,code,reason){
 s.close(1000)
 for(const p of this.ctx.getWebSockets(s.deserializeAttachment().room))if(p!==s)p.close(1000,'ended')
 }
}
