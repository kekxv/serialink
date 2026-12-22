import {AudioLines,createIcons,Plug,Zap,Plus,Trash2,RotateCcw,RefreshCw,SlidersHorizontal,Send,Download,Search,Maximize,Pause,PanelTop,SquareTerminal,CircleHelp,Moon,Sun,Share2,CirclePlay,Clock3,Copy,ShieldCheck,Link2,X,Eye,Lock,Wifi,Radio,Settings,Users,ExternalLink,AlertTriangle,Unplug,ScanSearch,ChartNoAxesCombined} from 'lucide'
import {Terminal} from '@xterm/xterm'
import {FitAddon} from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import {link,pack,unpack} from './link.js'
const $=s=>document.querySelector(s),$$=s=>document.querySelectorAll(s),icons={AudioLines,Plug,Zap,Plus,Trash2,RotateCcw,RefreshCw,SlidersHorizontal,Send,Download,Search,Maximize,Pause,PanelTop,SquareTerminal,CircleHelp,Moon,Sun,Share2,CirclePlay,Clock3,Copy,ShieldCheck,Link2,X,Eye,Lock,Wifi,Radio,Settings,Users,ExternalLink,AlertTriangle,Unplug,ScanSearch,ChartNoAxesCombined}
function paint(){createIcons({icons,attrs:{'stroke-width':1.8}})}
paint()
const fragment=location.hash.slice(1),guest=!!fragment
const enc=new TextEncoder(),dec=new TextDecoder()
const defs={baudRate:['波特率 (baud)',115200,1200,2400,4800,9600,19200,38400,57600,230400,460800,921600],dataBits:['数据位',8,7],parity:['校验位','none','even','odd'],stopBits:['停止位',1,2],flowControl:['流控','none','hardware']}
for(const [k,[label,...values]] of Object.entries(defs)){
 const box=document.createElement('div')
 box.innerHTML='<label>'+label+'</label><select id="'+k+'"></select>'
 $('#fields').append(box)
 $('#'+k).onchange=()=>{if(guest)ui();else sync()}
 for(const v of values)$('#'+k).add(new Option(({none:'无',even:'偶校验',odd:'奇校验',hardware:'硬件'})[v]||v,v))
}
function config(){return Object.fromEntries(Object.keys(defs).map(k=>[k,Number($('#'+k).value)||$('#'+k).value]))}
function setConfig(c){for(const k in defs)$('#'+k).value=c[k]}
let ports=[],selected='',device,reader,writer,reading,busy=false,online=false,since=0,rx=0,tx=0,cycle,paused=false,shell=false,view='assistant',history=[],timer,share,url='',ready=false,remote=[],rights={},demoLine='',protocolBuffer=[],samples=[]
function toast(s){const t=$('#toast');($('#dialog').open?$('#dialog'):document.body).append(t);t.textContent=s;t.hidden=false;clearTimeout(timer);timer=setTimeout(()=>t.hidden=true,3500)}
function modal(html){$('#content').innerHTML=html;$('#dialog').showModal()}
const term=new Terminal({cursorBlink:true,theme:{background:'#101725'},fontSize:14}),fit=new FitAddon()
term.loadAddon(fit);term.open($('#terminal'))
function syncTerminalTheme(){const dark=document.body.classList.contains('dark');term.options.theme=dark?{background:'#101725',foreground:'#eef3ff',cursor:'#9bb8ff',selectionBackground:'#34466a'}:{background:'#fff',foreground:'#1c273e',cursor:'#3469ee',selectionBackground:'#c8d8ff'}}
syncTerminalTheme()
new ResizeObserver(()=>{if(shell&&$('#terminal').clientWidth)fit.fit();drawChart()}).observe($('#stage'))
function chooseView(v){
 view=v;shell=v==='shell';$('#log').hidden=v!=='assistant';$('#terminal').hidden=!shell;$('#protocolView').hidden=v!=='protocol';$('#analyzerView').hidden=v!=='analyzer';$('#composer').hidden=shell;$('#monitor .tools').hidden=v!=='assistant'
 for(const k of ['assistant','shell','protocol','analyzer'])$('#'+k).classList.toggle('active',k===v)
 for(const k of ['filter','search','save'])$('#'+k).hidden=v!=='assistant'
 $('#filter').value='';draw();if(shell){fit.fit();term.focus()}if(v==='analyzer')drawChart()
}
$('#assistant').onclick=()=>chooseView('assistant');$('#shell').onclick=()=>chooseView('shell');$('#protocol').onclick=()=>chooseView('protocol');$('#analyzer').onclick=()=>chooseView('analyzer')
function counts(){$('#rx').textContent='↓ RX  '+rx+' B';$('#tx').textContent='↑ TX  '+tx+' B'}
function addFrame(name,result,b){
 const tr=document.createElement('tr'),hex=Array.from(b,x=>x.toString(16).padStart(2,'0')).join(' ').toUpperCase()
 for(const value of [new Date().toTimeString().slice(0,8),name,result,hex]){const td=document.createElement('td');td.textContent=value;tr.append(td)}
 $('#frames').prepend(tr);while($('#frames').children.length>200)$('#frames').lastElementChild.remove()
}
function modbusCrc(a){let crc=0xffff;for(const b of a){crc^=b;for(let i=0;i<8;i++)crc=crc&1?(crc>>>1)^0xa001:crc>>>1}return crc}
function inspectProtocols(b){
 const text=new TextDecoder().decode(b)
 for(const line of text.split(/[\r\n]+/).filter(x=>x.trim())){
  const s=line.trim()
  if(s.startsWith('$')&&s.includes('*')){const [body,sum]=s.slice(1).split('*');let x=0;for(const c of body)x^=c.charCodeAt(0);addFrame('NMEA 0183',`XOR ${x.toString(16).padStart(2,'0').toUpperCase()} ${x===parseInt(sum,16)?'校验通过':'校验失败'}`,enc.encode(s));continue}
  if((s.startsWith('{')||s.startsWith('['))){try{const obj=JSON.parse(s);addFrame('JSON',`有效 JSON · ${Array.isArray(obj)?'数组':typeof obj==='object'?'对象':'值'}`,enc.encode(s));continue}catch{}}
  if(/^[\x20-\x7e]+(?:,[\x20-\x7e]*)+$/.test(s))addFrame('CSV / ASCII',`文本字段 ${s.split(',').length} 项`,enc.encode(s))
 }
 protocolBuffer.push(...b);if(protocolBuffer.length>4096)protocolBuffer=protocolBuffer.slice(-512)
 while(protocolBuffer.length>=5){
  const fn=protocolBuffer[1],validFn=[1,2,3,4,5,6,15,16].includes(fn)
  if(protocolBuffer[0]<1||protocolBuffer[0]>247||!validFn){protocolBuffer.shift();continue}
  const len=[1,2,3,4].includes(fn)?5+protocolBuffer[2]:8
  if(protocolBuffer.length<len)break
  const frame=protocolBuffer.slice(0,len),got=frame[len-2]|frame[len-1]<<8,ok=modbusCrc(frame.slice(0,-2))===got
  if(ok){addFrame('Modbus RTU',`地址 ${frame[0]} · 功能码 0x${fn.toString(16).padStart(2,'0')} · CRC 正确`,Uint8Array.from(frame));protocolBuffer=protocolBuffer.slice(len)}else protocolBuffer.shift()
 }
}
let sampleRemainder=new Uint8Array(0)
function sampleValues(b){
 const type=$('#sampleType').value,size=type.endsWith('8')?1:type.endsWith('16')?2:4,little=$('#littleEndian').checked
 const bytes=new Uint8Array(sampleRemainder.length+b.length);bytes.set(sampleRemainder);bytes.set(b,sampleRemainder.length)
 const usable=bytes.length-bytes.length%size;sampleRemainder=bytes.slice(usable);const viewBytes=new DataView(bytes.buffer,bytes.byteOffset,usable)
 for(let i=0;i<usable;i+=size){let v;switch(type){case'u8':v=viewBytes.getUint8(i);break;case'i8':v=viewBytes.getInt8(i);break;case'u16':v=viewBytes.getUint16(i,little);break;case'i16':v=viewBytes.getInt16(i,little);break;case'u32':v=viewBytes.getUint32(i,little);break;case'i32':v=viewBytes.getInt32(i,little);break;default:v=viewBytes.getFloat32(i,little)}if(Number.isFinite(v))samples.push(v)}
 if(samples.length>400)samples=samples.slice(-400);$('#sampleCount').textContent=`已解析 ${samples.length} 个样本 · ${type.toUpperCase()}`;drawChart()
}
function drawChart(){
 const c=$('#chart');if(!c||$('#analyzerView').hidden)return;const r=c.getBoundingClientRect();if(!r.width||!r.height)return
 const dpr=devicePixelRatio||1;c.width=Math.floor(r.width*dpr);c.height=Math.floor(r.height*dpr);const x=c.getContext('2d');x.scale(dpr,dpr);const w=r.width,h=r.height,p={l:58,r:20,t:18,b:30},vals=samples.slice(-240)
 x.clearRect(0,0,w,h);x.font='12px Arial';x.strokeStyle=getComputedStyle(document.body).getPropertyValue('--line');x.fillStyle=getComputedStyle(document.body).getPropertyValue('--muted')
 if(!vals.length){x.fillText('收到串口数据后将显示数值曲线',p.l+12,h/2);return}
 let min=Math.min(...vals),max=Math.max(...vals);if(min===max){min-=1;max+=1}const pad=(max-min)*.08;min-=pad;max+=pad
 for(let i=0;i<=4;i++){const y=p.t+(h-p.t-p.b)*i/4;x.beginPath();x.moveTo(p.l,y);x.lineTo(w-p.r,y);x.stroke();x.fillText((max-(max-min)*i/4).toPrecision(5),4,y+4)}
 x.strokeStyle='#3469ee';x.lineWidth=2;x.beginPath();vals.forEach((v,i)=>{const px=p.l+(w-p.l-p.r)*(i/Math.max(1,vals.length-1)),py=p.t+(h-p.t-p.b)*(max-v)/(max-min);if(!i)x.moveTo(px,py);else x.lineTo(px,py)});x.stroke();$('#chartRange').textContent=`范围 ${min.toPrecision(4)} 至 ${max.toPrecision(4)}`
}
function append({dir,b,text,time}){
 const row=document.createElement('div'),stamp=document.createElement('small'),tag=document.createElement('b')
 const s=$('#hex').checked?Array.from(b,x=>x.toString(16).padStart(2,'0')).join(' ').toUpperCase():text.replace(/\r?\n$/,'')
 if(!s.toLowerCase().includes($('#filter').value.toLowerCase()))return
 stamp.textContent=$('#time').checked?time+'  ':''
 tag.className=dir;tag.textContent=dir.toUpperCase()+'  '
 row.append(stamp,tag,s);$('#log').append(row)
}
function scroll(){if($('#scroll').checked)$('#log').scrollTop=$('#log').scrollHeight}
function draw(){if(paused)return;$('#log').replaceChildren();history.forEach(append);scroll()}
function record(dir,b){
 if(dir==='rx'){rx+=b.length;term.write(b)}else tx+=b.length
 if(dir==='rx'){inspectProtocols(b);sampleValues(b)}
 counts()
 const entry={dir,b,text:dir==='rx'?dec.decode(b,{stream:true}):new TextDecoder().decode(b),time:new Date().toTimeString().slice(0,8)}
 history.push(entry)
 if(history.length>1000)history.shift()
 if(!paused){append(entry);if($('#log').childElementCount>1000)$('#log').firstChild.remove();scroll()}
 if(!guest&&ready)for(let i=0;i<b.length;i+=8192)share.send({dir,b:pack(b.slice(i,i+8192))})
}
function clear(){history=[];$('#log').replaceChildren();term.reset();dec.decode()}
$('#clear').onclick=clear
$('#clearFrames').onclick=()=>{$('#frames').replaceChildren();protocolBuffer=[]}
$('#clearSamples').onclick=()=>{samples=[];sampleRemainder=new Uint8Array(0);$('#sampleCount').textContent='等待接收数据';drawChart()}
$('#sampleType').onchange=()=>{sampleRemainder=new Uint8Array(0);$('#sampleCount').textContent=`后续数据按 ${$('#sampleType').value.toUpperCase()} 解析`}
$('#littleEndian').onchange=()=>{sampleRemainder=new Uint8Array(0);$('#sampleCount').textContent=`字节序已设为${$('#littleEndian').checked?'小端':'大端'}`}
$('#pause').onclick=()=>{paused=!paused;$('#pause').textContent=paused?'继续显示':'暂停显示';draw()}
for(const id of ['time','hex','scroll','filter'])$('#'+id).oninput=draw
$('#search').onclick=()=>{const f=$('#filter');f.hidden=!f.hidden;f.value='';draw();if(!f.hidden)f.focus()}
$('#save').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([$('#log').innerText]));a.download='serial.log';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
$('#zero').onclick=()=>{rx=tx=0;counts()}
$('#expand').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('#monitor').requestFullscreen()
$('#theme').onclick=()=>{const dark=document.body.classList.toggle('dark');$('#theme').innerHTML='<i data-lucide="'+(dark?'sun':'moon')+'"></i>';syncTerminalTheme();paint()}
function options(){
 const p=$('#port');p.replaceChildren()
 if(!guest)p.add(new Option('选择串口设备…',''))
 const choices=guest?remote:ports.map((port,i)=>[String(i),'串口 '+(i+1)+' · '+(port.getInfo().usbProductId?.toString(16)||'UART')])
 for(const [id,name] of choices)p.add(new Option(name,id))
 if(!guest)p.add(new Option('模拟串口','demo'))
 p.value=selected
}
async function refresh(){
 if(guest)return
 try{ports=await navigator.serial?.getPorts()||[]}catch{toast('请在独立浏览器窗口打开')}
 options()
}
function stopCycle(){clearInterval(cycle);$('#cycle').checked=false}
function ui(){
 const writable=online&&(!guest||rights.write)
 $('#status').classList.toggle('on',online)
 $('#status').textContent=online?(guest?'远程已连接':selected==='demo'?'模拟串口':'已连接'):(guest?'远程未连接':'未连接')
 $('#empty').hidden=online||shell||!!history.length
 $('#connect').disabled=busy||(guest&&(!online||!(rights.config||rights.port)))
 $('#connect').innerHTML=guest?'应用远程设置':online?'<i data-lucide="unplug"></i>断开串口':'<i data-lucide="plug"></i>连接串口'
 $('#port').disabled=busy||(guest?!rights.port:online)
 $('#refresh').hidden=guest;$('#refresh').disabled=online||busy
 $('#reset').disabled=busy||(guest?!rights.config:online)
 $$('[id=fields] select').forEach(x=>x.disabled=$('#reset').disabled)
 for(const k of ['send','message','cycle'])$('#'+k).disabled=guest&&!writable
 if(!writable)stopCycle()
 term.options.disableStdin=!writable
 paint()
}
function sync(){
 if(guest||!ready)return
 const choices=rights.port&&selected!=='demo'?ports.map((_,i)=>[String(i),'串口 '+(i+1)]):[[selected,selected==='demo'?'模拟串口':'当前串口']]
 share.send({state:true,selected,choices,c:config(),rights,online})
}
async function close(){
 online=false;since=0;stopCycle()
 try{await reader?.cancel();await reading}catch{}
 try{await writer?.close()}catch{}
 writer?.releaseLock();writer=null
 try{await device?.close()}catch{}
 device=null;reader=null;reading=null;demoLine=''
}
async function read(r){
 try{while(online){const {done,value}=await r.read();if(done)break;record('rx',value)}}
 catch(e){if(online)toast(e.message)}
 finally{r.releaseLock();if(online&&reader===r)setTimeout(()=>{if(online&&reader===r)toggle()},0)}
}
async function open(id){
 if(id!=='demo'){
 if(!navigator.serial)throw Error('请使用 HTTPS 或 localhost 下的桌面 Chrome / Edge')
 device=ports[id]||await navigator.serial.requestPort()
 if(!ports.includes(device))ports.push(device)
 id=String(ports.indexOf(device))
 await device.open(config())
 writer=device.writable.getWriter();reader=device.readable.getReader()
 }
 selected=id;options();clear();since=Date.now();online=true;sync()
 if(reader)reading=read(reader)
 else record('rx',enc.encode('Serialink Demo UART\r\nready> '))
}
async function toggle(){
 if(busy)return
 if(guest){share?.send({apply:true,id:$('#port').value,c:config()});return}
 busy=true;ui()
 try{if(online){share?.stop();await close()}else await open($('#port').value)}
 catch(e){await close();if(e.name!=='NotFoundError')toast(e.message)}
 finally{busy=false;ui()}
}
$('#connect').onclick=toggle
$('#demo').onclick=()=>{selected='demo';options();toggle()}
$('#refresh').onclick=refresh
$('#reset').onclick=()=>{$$('#fields select').forEach(x=>x.selectedIndex=0);sync()}
setInterval(()=>$('#elapsed').textContent=new Date(since?Date.now()-since:0).toISOString().slice(11,19),1000)
async function write(b){
 if(!online||busy)return toast('请先连接串口')
 if(b.length>8192)return toast('单次最多发送 8192 字节')
 if(guest){if(rights.write)share.send({write:pack(b)});return}
 try{
 if(writer){const w=writer;await w.write(b);if(w!==writer)return}
 record('tx',b)
 if(!writer){
 const text=new TextDecoder().decode(b)
 demoLine=(demoLine+text).slice(-8192)
 const done=/[\r\n]/.test(text)
 record('rx',enc.encode(text+(done?'\r\n'+(demoLine.trim()==='AT+GMR'?'Serialink v1.0\r\n':'')+'OK\r\nready> ':'')))
 if(done)demoLine=''
 }
 }catch(e){stopCycle();toast(e.message)}
}
term.onData(s=>write(enc.encode(s)))
function send(){
 const text=$('#message').value
 let b
 if($('#raw').checked){
 const hex=text.replace(/\s/g,'')
 if(!/^([a-f\d]{2})+$/i.test(hex)){stopCycle();return toast('请输入成对的 HEX 字节')}
 b=Uint8Array.from(hex.match(/../g),x=>parseInt(x,16))
 }else b=enc.encode(text)
 return write(new Uint8Array([...b,...[[],[10],[13],[13,10]][$('#ending').value]]))
}
$('#send').onclick=send
$('#message').onkeydown=e=>{const mac=/Mac|iPhone|iPad/.test(navigator.platform);if((mac?e.metaKey:e.ctrlKey)&&e.key==='Enter'&&!e.isComposing){e.preventDefault();send()}}
$('#cycle').onchange=e=>{if(!e.target.checked||!online){stopCycle();return}cycle=setInterval(send,Math.max(100,+$('#period').value))}
const commands=JSON.parse(localStorage.commands||'["AT","AT+GMR","AT+RST","ATI"]')
function render(){
 $('#commands').replaceChildren()
 commands.forEach((cmd,i)=>{
 const row=document.createElement('div');row.className='row'
 row.innerHTML='<button></button><button title="删除指令"><i data-lucide="trash-2"></i></button>'
 row.firstChild.textContent=cmd;row.firstChild.onclick=()=>{$('#message').value=cmd;$('#raw').checked=false;send()}
 row.lastChild.onclick=()=>{commands.splice(i,1);render()}
 $('#commands').append(row)
 })
 localStorage.commands=JSON.stringify(commands);paint()
}
$('#add').onclick=()=>{const s=prompt('快捷指令');if(s){commands.push(s);render()}}
render()
function onShareData(data){
 if(!guest&&data.request){sync();return}
 if(guest){
 if(data.state){
 rights=data.rights||{};online=!!data.online;selected=data.selected||''
 remote=data.choices||[]
 if(data.c)setConfig(data.c)
 options();if(guest){$('#port').disabled=!rights.port;$$('#fields select').forEach(x=>x.disabled=!rights.config)}ui();return
 }
 if(data.b){record(data.dir==='tx'?'rx':'rx',unpack(data.b));return}
 if(data.notice){toast(data.notice);return}
 return
 }
 if(data.write){
 if(!rights.write||!online)return share?.send({notice:'发送权限未开启或本地串口未连接'})
 const b=unpack(data.write);write(b);return
 }
 if(data.apply){
 if(!rights.config)return share?.send({notice:'修改串口配置权限未开启'})
 if(online)return share?.send({notice:'请先断开本地串口，再应用远端设置'})
 setConfig(data.c);selected=data.id;options();ui();sync();return
 }
}
function shareEnded(reason){share=null;ready=false;$('#transport').textContent='本地模式';toast(reason);ui()}
async function createShare(){
 if(share)share.stop()
 const createButton=$('#create');createButton.disabled=true;createButton.textContent='正在创建分享链接…';$('#sharelink').value='正在连接服务器…'
 const allow={write:$('#allowTx').checked,config:$('#allowChange').checked,port:$('#allowPort').checked}
 const relay=$('#allowRelay').checked
 if(relay&&!relayAvailable)throw Error('WebSocket 中继未启用，请配置 RELAY=true 并重新部署')
 rights=allow
 share=await link({relay,permission:(allow.write?'w':'r')+(allow.config?'c':'')+(allow.port?'p':''),
 onURL:u=>{url=u;$('#sharelink').value=u;createButton.disabled=false;createButton.textContent='重新生成分享链接'},onReady:m=>{ready=true;$('#transport').textContent=m==='rtc'?'WebRTC P2P':'WebSocket relay';ui();sync();toast('共享连接已建立')},
 onData:onShareData,onEnd:reason=>{shareEnded(reason);if(createButton.isConnected){createButton.disabled=false;createButton.textContent='创建分享链接'}}})
 ui()
}
let relayAvailable=false;fetch('/capabilities').then(r=>r.json()).then(x=>{relayAvailable=!!x.relay;updateRelayOption()}).catch(()=>{})
function updateRelayOption(){const box=$('#allowRelay'),hint=$('#relayHint');if(!box||!hint)return;box.disabled=!relayAvailable;box.title=relayAvailable?'':'服务器当前未启用 WebSocket 中继';hint.textContent=relayAvailable?'WebSocket 中继会消耗 Cloudflare Worker / Durable Objects 用量，默认使用 WebRTC。':'WebSocket 中继当前未启用。服务器 RELAY=false，需修改部署配置并重新部署后才能选择。'}
function sharingDialog(){
 modal('<h2>分享会话</h2><p>链接密钥保存在 URL hash 中。只读权限默认关闭串口写入。</p><label><input id="allowTx" type="checkbox">允许接收者向当前串口发送</label><label><input id="allowChange" type="checkbox">允许接收者修改当前串口参数</label><label><input id="allowPort" type="checkbox">允许接收者切换已授权的其他串口</label><label><input id="allowRelay" type="checkbox">使用 Cloudflare WebSocket 转发（增加平台用量）</label><small id="relayHint"></small><div class="row"><input id="sharelink" readonly placeholder="点击生成分享链接"><button id="copy" class="border"><i data-lucide="copy"></i></button></div><button id="create" class="primary wide">创建分享链接</button><button id="stopshare" class="wide">结束共享</button>')
 paint()
 updateRelayOption();$('#create').onclick=()=>createShare().catch(e=>{const b=$('#create');if(b){b.disabled=false;b.textContent='创建分享链接'}toast(e.message)})
 $('#copy').onclick=async()=>{if(!url)return toast('请先创建链接');try{await navigator.clipboard.writeText(url);toast('已复制')}catch{$('#sharelink').select();document.execCommand('copy')}}
 $('#stopshare').onclick=()=>{share?.stop();share=null;url='';toast('共享已结束')}
}
$('#share').onclick=sharingDialog
function join(){
 try{
 const [room,key,mode,perm]=fragment.split('.')
 if(!/^[a-f0-9-]{36}\.[\w-]{43}\.(rtc|ws)\.[rw]c?p?$/.test(fragment))throw Error('分享链接格式无效')
 rights={write:perm.includes('w'),config:perm.includes('c'),port:perm.includes('p')}
 modal('<h2>加入共享会话</h2><p>访问权限由分享者设定。</p><p>'+ (rights.write?'允许发送串口数据':'只读访问')+' · '+(rights.config?'允许修改参数':'串口参数锁定')+' · '+(rights.port?'可选其他串口':'仅使用指定串口')+'</p><button id="join" class="primary wide">安全连接</button>')
 $('#join').onclick=async()=>{
 const button=$('#join');button.disabled=true;button.textContent='正在建立安全连接…'
 $$('[data-k]').forEach(()=>{})
 try{share=await link({fragment,relay:mode==='ws',permission:perm,onReady:m=>{$('#dialog').close();$('#transport').textContent=m==='rtc'?'WebRTC P2P':'WebSocket relay';$('#empty h2').textContent='等待串口共享';$('#empty p').textContent='连接成功后显示共享数据';share.send({request:true});toast('共享连接已建立')},onData:onShareData,onEnd:reason=>{shareEnded(reason);if($('#dialog').open){button.disabled=false;button.textContent='重试连接'}},onURL:()=>{}})}catch(e){button.disabled=false;button.textContent='重试连接';toast(e.message);return}
 $('#port').disabled=!rights.port;$('#port').onchange=()=>ui();$$('#fields select').forEach(x=>x.onchange=()=>ui());options();ui()
 }
 }catch(e){modal('<h2>无法加入</h2><p>'+e.message+'</p>')}
}
if(guest)join()
else refresh().then(()=>ui())
navigator.serial?.addEventListener('disconnect',e=>{if(device===e.target)toggle()})
$('#help').onclick=()=>modal('<h2>串口工作台</h2><p>连接 USB 串口设备后即可收发数据。使用模拟串口可在无硬件时体验。</p><p>Web Serial 需要 Chrome/Edge 且运行在 HTTPS 或 localhost。Shell 支持键盘交互、上下方向键历史、常见控制字符和 ANSI 终端控制序列。</p><p>分享链接使用 AES-GCM 认证加密。只读、写入、修改配置、切换设备均可单独授权。WebRTC 默认直连，Cloudflare WebSocket 中继可选。免费额度不是账户全局硬限额，上线前请查看 Cloudflare 控制台。</p>')
document.addEventListener('keydown',e=>{if(shell&&e.ctrlKey&&e.key==='l'){e.preventDefault();term.clear()}if(shell&&e.key==='ArrowUp'){e.preventDefault();if(history.length){term.write('\x1b[A')}}})
window.addEventListener('beforeunload',()=>share?.stop())
window.addEventListener('hashchange',()=>{if(location.hash&& !guest)location.reload()})
ui()
