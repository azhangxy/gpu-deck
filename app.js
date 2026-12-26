'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ic=(k,css='')=>`<svg aria-hidden="true" class="icon ${css}" viewBox="0 0 24 24">${icons[k]||icons.CircleDot}</svg>`;
const btn=(act,icon,title='',cls='',v='',hint='')=>`<button type="button" data-do="${act}" data-v="${esc(v)}" class="${cls}" ${hint?`title="${esc(hint)}" aria-label="${esc(hint)}"`:''}>${icon?ic(icon):''}${title}</button>`;
const ib=(act,icon,hint,v='')=>btn(act,icon,'','iconbtn',v,hint);
const brand=`<div class="brand"><img src="./mark.svg" alt="">GPU Deck</div>`;
const mob=matchMedia('(max-width:760px)');
let local=location.hostname==='127.0.0.1'||location.hostname==='localhost';

const desktop=local;
let peer=null,wire=null,seq=0,linked=false,termSink=null,remoteReady=false;
const pending=new Map();
function disconnect(msg){
 let old=peer;peer=null;wire=null;if(old)old.close();
 for(const req of pending.values()){clearTimeout(req.timer);req.reject(Error('直连已断开'))}
 pending.clear();
 if(linked){
  if(closeTerm)closeTerm();
  linked=false;local=false;devices=[];info={};hide();page='home';device='*';gpu='';$('#content').innerHTML='';
  refresh(true)
 }
 if(msg)toast(msg)
}
async function peerRequest(path,body={},code){
 if(!wire||wire.readyState!=='open')throw Error('直连未建立');
 const id=++seq;const m=JSON.stringify({id,path,body,code});
 for(let i=0;i<m.length;i+=14000)wire.send((i+14000<m.length?'+':'=')+m.slice(i,i+14000));
 if(['ttyclose','ttydata'].includes(path))return;
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{pending.delete(id);reject(Error('连接超时，请核实结果后再操作'))},50000);
  pending.set(id,{resolve,reject,timer})
 })
}
async function unlock(){
 if(!remoteReady)throw Error('请先在工作站设置中开启外网控制');
 disconnect();
 const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'}]});
 peer=pc;
 show('验证远程控制','<p class="note" id="handshake">正在与工作站建立加密直连，可能需要 30 秒。请准备身份验证器。</p>');
 const channel=pc.createDataChannel('gpu-deck');wire=channel;
 let partial='';
 channel.onmessage=e=>{
  partial+=e.data.slice(1);if(e.data[0]==='+')return;
  const data=JSON.parse(partial);partial='';
  if(data.event==='term')return termSink?.(data.data);
  const r=pending.get(data.id);
  if(r){clearTimeout(r.timer);pending.delete(data.id);if(data.error)r.reject(Error(data.error));else r.resolve(data.value)}
 };
 channel.onclose=()=>{if(pc===peer)disconnect('直连已断开，已恢复只读模式')};
 channel.onopen=()=>{
  if(pc!==peer||dlg!=='验证远程控制'){pc.close();return}
  show('验证远程控制',form('<p class="note">已连接工作站。验证后可管理自己的任务、使用终端和传输文件，会话有效期 30 分钟。</p>'+field('身份验证器的 6 位动态码','<input name="otp" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>'),'验证'));
  submit(async data=>{await peerRequest('verify',{},data.otp);linked=true;local=true;device='*';gpu='';page='home';toast('已开启加密直连')})
 };
 await pc.setLocalDescription(await pc.createOffer());
 for(let i=0;i<65&&pc.iceGatheringState!=='complete';i++)await new Promise(r=>setTimeout(r,100));
 if(pc!==peer||dlg!=='验证远程控制')return;
 const req=await cloud('offer',{sdp:pc.localDescription.sdp});
 for(let n=0;n<29;n++){
  await new Promise(r=>setTimeout(r,1700));
  if(pc!==peer||dlg!=='验证远程控制')return;
  const res=await cloud('answer',{id:req.id});
  if(res.sdp){await pc.setRemoteDescription({type:'answer',sdp:res.sdp});break}
 }
 for(let i=0;i<80&&channel.readyState==='connecting';i++)await new Promise(r=>setTimeout(r,150));
 if(pc===peer&&channel.readyState!=='open'){
  disconnect();if($('#handshake'))$('#handshake').textContent='未能建立直连。请检查工作站是否开启或更换网络。监控仍可使用。'
 }
}
async function bind(){
 const qr=await action('bind');
 show('开启外网控制',form(`<p class="note">扫描后此身份验证器可批准远程命令和文件访问。请使用个人验证器应用扫描，妥善保管，勿截图分享。</p>${qr}`+
 field('输入验证器中的 6 位动态码','<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required>'),'确认开启'));
 submit(async data=>{await action('enable',data);toast('验证器已绑定，请等待工作站同步')})
}
async function remoteDownload(f){
 let out=null;const chunks=[];
 if(window.showSaveFilePicker)out=await (await showSaveFilePicker({suggestedName:f.name})).createWritable();
 else if(f.size>256*1024*1024)throw Error('大文件请通过支持保存文件的浏览器下载');
 try{
  let pos=0;
  while(pos<f.size){
   const r=await action('read',{device:fileHost,path:f.path,offset:pos,length:262144});
   if(r.size!==f.size||r.ts!==f.ts||!r.content)throw Error('文件已发生变化');
   const block=Uint8Array.from(atob(r.content),c=>c.charCodeAt(0));pos+=block.length;
   if(out)await out.write(block);else chunks.push(block);
   progress(f.name+' · '+Math.round(100*pos/f.size)+'%')
  }
  if(out)await out.close();
  else{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(chunks));a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
 }catch(e){if(out)await out.abort();throw e}finally{progress('')}
}

const endpoint='https://dhsbchgezfqvljgxudcy.supabase.co/functions/v1/gpu-monitor';
const publicSite='https://azhangxy.github.io/gpu-deck/';
const init=new URLSearchParams(location.hash.slice(1));
const routable=['home','jobs','accounts','storage','deadlines',...(desktop?['access']:[])];
const requested=new URLSearchParams(location.search).get('page');
const landing=routable.includes(requested)?requested:'deadlines';
if(location.hash) history.replaceState(null,'',location.pathname+'?page='+landing);
if(desktop&&init.has('entry'))sessionStorage.entry=init.get('entry');
let access=local?sessionStorage.entry:localStorage.viewer;
let page=landing, device='*', gpu='', mine=false, graphics=false, query='', order='mem',ascending=false, info={}, onlineAt=0, compact=false, dlg='', hist={}, range=60, metric=1;
let devices=[],loading=false,alerts=[],oldEvents=[],sparkID=0,cloudSeries={},waiting=false,retryAfter=0;
let fileHost='',filePath='.',files=[],fileBusy='',jobLog=null,jobTimer,closeTerm,focusKey='',lastFocusAt=0,latestTime=0;
let inspecting='',procSamples=new Map();
function rememberProcesses(){
 const onScreen=new Set();
 for(const p of anyProcs()){
  const d=host(p.device);if(d.status!=='online')continue;
  onScreen.add(p.k);
  const series=procSamples.get(p.k)||[];
  if(series.at(-1)?.[0]!==d.ts)series.push([d.ts,p.mem,p.util]);
  procSamples.set(p.k,series.slice(-120))
 }
 for(const k of procSamples.keys())if(!onScreen.has(k)&&k!==inspecting)procSamples.delete(k)
 if(inspecting&&$('#liveproc')){
  const p=anyProcs().find(x=>x.k===inspecting);
  if(p&&onScreen.has(inspecting))$('#liveproc').innerHTML=processStats(p);
  else if(!$('#inactiveProc')){
   $('#liveproc').insertAdjacentHTML('afterbegin','<p id="inactiveProc" class="note">已结束或连接中断，保留最后一次采样。</p>');
   const x=$('#panel [data-do=stopProc]');if(x)x.disabled=true
  }
 }
}
const entries=[['home','LayoutDashboard','概览'],['jobs','ListChecks','任务'],['files','ArrowRightLeft','文件传输'],['storage','HardDrive','存储空间'],['history','History','历史记录'],['events','Bell','通知'],['accounts','Users','账号与额度'],['deadlines','DdlCalendar','投稿日历'],['settings','Settings','设置']];
const modes={light:'浅色',dark:'深色',system:'跟随系统'};
const theme=()=>{const m=localStorage.mode||'system';document.documentElement.dataset.mode=m==='system'?(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'):m};
theme();matchMedia('(prefers-color-scheme:dark)').addEventListener('change',theme);
const clock=t=>t?new Date(t*1000).toLocaleTimeString('zh-CN',{hour12:false}):'—';
const stamp=t=>t?new Date(t*1000).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'—';
const dur=s=>{if(!Number.isFinite(s)||s<0)return '—';const n=Math.floor(s);return (n>=86400?Math.floor(n/86400)+' 天 ':'')+[Math.floor(n/3600)%24,Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,'0')).join(':')};
const fmt=(v,u='',p=0)=>Number.isFinite(v)?v.toFixed(p)+u:'—';
const gb=(n,p=1)=>n==null?'—':fmt(n/1024,' GB',p);
const memory=n=>n==null?'—':n<1024?fmt(n,' MB'):gb(n);
const disk=n=>n<1024?n+' B':n<1048576?fmt(n/1024,' KB',1):n<1073741824?fmt(n/1048576,' MB',1):fmt(n/1073741824,' GB',2);
const host=id=>devices.find(x=>x.id===id);
const selected=()=>device==='*'?devices:devices.filter(d=>d.id===device);
const eligible=()=>devices.filter(d=>d.status==='online');
const key=(d,c)=>d.id+'/'+c.id;
const deck=(d,c)=>d.id+' · '+c.idx;
const cardsOf=main=>main.flatMap(d=>(d.cards||[]).map(c=>({d,c,k:key(d,c)})));
const procList=()=>selected().flatMap(d=>d.status==='online'?(d.procs||[]).map(p=>({...p,device:d.id,k:d.id+'/'+p.gpu+'/'+p.pid+'/'+p.start})):[]);
const anyProcs=()=>devices.flatMap(d=>(d.procs||[]).map(p=>({...p,device:d.id,k:d.id+'/'+p.gpu+'/'+p.pid+'/'+p.start})));
const options=(pairs,v)=>pairs.map(([k,t])=>`<option value="${esc(k)}" ${String(k)===String(v)?'selected':''}>${esc(t)}</option>`).join('');
const hosts=(v,all=false)=>options([...(all?[['*','全部机器']]:[]),...(all?devices:eligible()).map(d=>[d.id,d.name])],v);
const sw=(id,on,text)=>`<label class="switch"><input type="checkbox" id="${id}" ${on?'checked':''}>${text}</label>`;
const field=(title,html)=>`<label class="field"><span>${title}</span>${html}</label>`;
const empty=(ico,t,s,action='')=>`<div class="empty">${ic(ico)}<strong>${t}</strong><p>${s}</p>${action}</div>`;
const params=pairs=>`<div class="params">${pairs.map(([k,v])=>`<div><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join('')}</div>`;
function toast(msg){clearTimeout(toast.t);$('#toast').textContent=msg;$('#toast').classList.add('on');toast.t=setTimeout(()=>$('#toast').classList.remove('on'),3900)}
function hide(){
  clearInterval(jobTimer);if(closeTerm){closeTerm();closeTerm=null}
  $('#over').hidden=true;$('#panel').innerHTML='';dlg='';inspecting='';document.body.style.overflow='';
}
function show(t,html,wide=false){
  hide();dlg=t;$('#over').hidden=false;$('#panel').className=wide?'wide':'';$('#panel').setAttribute('aria-label',t);
  $('#panel').innerHTML=`<div class="between"><h2>${esc(t)}</h2>${ib('close','X','关闭')}</div>${html}<div class="errorline m8" id="perror"></div>`;
  $('#panel').scrollTop=0;document.body.style.overflow='hidden';
}
function warn(e){let s=e?.message||String(e);if($('#perror'))$('#perror').textContent=s;else toast(s)}
async function request(path,body){
  if(linked)return peerRequest(path,body);
  const r=await fetch('./api/'+path,{method:body?'POST':'GET',headers:{'X-Deck-Key':access,'Content-Type':'application/json'},body:body?JSON.stringify(body):null,cache:'no-store',signal:AbortSignal.timeout(45000)});
  if(r.status===401)throw Error('auth');
  if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'服务暂时不可用');
  return r.json();
}
async function cloud(op,payload,token=access){
  const r=await fetch(endpoint,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,token,payload}),signal:AbortSignal.timeout(18000)});
  if(r.status===401)throw Error('auth');
  if(!r.ok)throw Error('云服务暂时不可用，稍后会自动重试');
  return r.json()
}
const action=(op,data={})=>request('action',{op,...data});
function lock(message=''){
  submissionCalendar.reset();
  accountsPage.previous='';trainingPage.previous='';jobLog=null;
  hide();devices=[];info={};hist={};cloudSeries={};procSamples.clear();onlineAt=0;
  alerts=[];oldEvents=[];remoteReady=false;page=landing;device='*';gpu='';mine=false;query='';graphics=false;
  for(const el of ['#content','#heading','#side','#machines','#bottom','#tabs','#mobilebar'])$(el).replaceChildren();
  $('#shell').hidden=true;$('#welcome').hidden=false;
  $('#welcome').innerHTML=`<section class="login">${brand}<h1>${local?'打开本机控制台':'连接你的设备'}</h1>
  <p>${local?'从工作站运行「启动 GPU Deck」，浏览器将自动打开已验证的本机页面。':'在工作站打开 GPU Deck 的「设置 → 配对外网设备」，扫描二维码，或输入一次性配对码。'}</p>
  ${local?'':`<form class="stack mt" id="signin"><input id="code" autocomplete="one-time-code" placeholder="一次性配对码" aria-label="一次性配对码" required maxlength="40" spellcheck="false"><button class="primary">${ic('ShieldCheck')}验证并查看</button></form>`}
  <div id="authmsg" class="errorline m8">${esc(message)}</div><div class="auth-foot">${ic('Lock')}${local?'仅限这台工作站':'仅允许已配对的设备访问'}</div></section>`;
  if(!local)$('#signin').onsubmit=e=>{e.preventDefault();redeem($('#code').value)}
}
async function redeem(code){
  $('#signin button').disabled=true;
  try{
    const r=await cloud('redeem',null,code.replace(/[-\s]/g,'').toUpperCase());
    localStorage.viewer=access=r.session;await refresh(true);
  }catch(e){lock(e.message==='auth'?'配对码无效或已过期，请重新生成。':'连接失败，请检查网络后重试。')}
}
async function fetchCloud(){
  const v=await cloud('latest');
  const rows=v.records.sort((a,b)=>b.device.localeCompare(a.device));
  const work=rows.find(r=>r.device==='workstation');
  remoteReady=!!work?.snapshot.control&&v.now-Date.parse(work.updated_at)/1000<90;
  const training=rows.find(r=>r.device==='training');
  if(work?.snapshot.fallback && v.now-Date.parse(work.updated_at)/1000<90 &&
     (!training || Date.parse(work.updated_at)-Date.parse(training.updated_at)>60000)){
    const backup={device:'training',snapshot:work.snapshot.fallback,updated_at:work.updated_at};
    if(training)Object.assign(training,backup);else rows.push(backup)
  }
  for(const s of work?.snapshot.extra||[])rows.push({device:s.device,snapshot:s,updated_at:work.updated_at});
  const result=rows.map(row=>{
    const d={...row.snapshot,id:row.device,received:Date.parse(row.updated_at)/1000,issue:'',recent:{},jobs:row.snapshot.jobs||[]};
    d.status=v.now-d.received>90?'offline':'online';
    for(const c of d.cards){
      const arr=cloudSeries[key(d,c)]??=[];
      if(arr.at(-1)?.[0]!==d.received)arr.push([d.received,c.util,c.free,c.temp,c.power]);
      if(arr.length>160)arr.shift();
      d.recent[c.id]=arr;
    }
    return d;
  });
  return {devices:result,now:v.now,viewer:v.viewer,accounts:work?.snapshot.accounts||[],accountsOffline:!work||v.now-Date.parse(work.updated_at)/1000>90,
    events:work?.snapshot.events||[],rule:JSON.parse(localStorage.rules||'{"enabled":false,"device":"*","gb":10,"minutes":5}')}
}
function remind(next){
  if(local){
    const recent=next.events?.[0];
    if(recent && latestTime && recent.ts>latestTime && NotificationAllowed())new Notification(recent.title,{body:recent.body});
    latestTime=next.now;alerts=next.events||[];return
  }
  const rule=next.rule;
  oldEvents=JSON.parse(localStorage.events||'[]');
  function push(title,body){
    oldEvents.unshift({ts:next.now,title,body});
    if(NotificationAllowed())new Notification(title,{body})
  }
  for(const d of next.devices){
    const prev=host(d.id);
    if(prev&&prev.status!==d.status)push(d.name+(d.status==='online'?' 已恢复':' 已离线'),stamp(next.now));
    if(d.status!=='online')continue;
    for(const c of d.cards){
      const k='alert-'+key(d,c), old=localStorage[k];
      if(rule.enabled && ['*',d.id].includes(rule.device) && c.free>=rule.gb*1024){
        if(!old)localStorage[k]=String(next.now);
        else if(old!=='sent'&&next.now-Number(old)>rule.minutes*60){push(d.name+' · GPU '+c.idx, '可用显存 '+gb(c.free));localStorage[k]='sent'}
      }else localStorage.removeItem(k)
    }
  }
  alerts=[...oldEvents,...(next.events||[])].sort((a,b)=>b.ts-a.ts).slice(0,60);localStorage.events=JSON.stringify(oldEvents.slice(0,50))
}
const NotificationAllowed=()=>('Notification' in window)&&Notification.permission==='granted';
async function refresh(force=false){
  if(!access||(!force&&(waiting||document.hidden||Date.now()<retryAfter)))return;
  const session=access,mode=local;
  waiting=true;
  try{
    const n=local?await request('overview'):await fetchCloud();
    if(session!==access||mode!==local)return;
    remind(n);info=n;devices=n.devices;onlineAt=Date.now();retryAfter=0;rememberProcesses();
    if(!devices.some(d=>d.id===device))device='*';
    $('#welcome').hidden=true;$('#shell').hidden=false;
    if(!local&&!Object.keys(hist).length&&devices.length&&!loading)readHistory(60).then(()=>{if(page==='home'&&!linked)updateHome()}).catch(()=>{});
    if(force||!$('#side').childElementCount)render();
    else{sidebar();header();if(page==='home')updateHome();else if(page==='jobs')jobsPage();else if(page==='events')eventPage();else if(page==='settings'&&!dlg)settingsPage();else if(page==='accounts'&&!dlg)accountsPage();else if(page==='access'&&desktop)accessTick();else if(page==='storage')storageTick()}
  }catch(e){
    if(session!==access||mode!==local)return;
    if(e.message==='auth'){if(!local)localStorage.removeItem('viewer');access='';lock('验证已过期，请重新打开。');return}
    retryAfter=Date.now()+5000;
    if(!onlineAt){$('#welcome').innerHTML=`<div class="login">${brand}<h2>暂时无法连接</h2><p class="mt">请检查网络和采集服务，页面会自动重试。</p><div class="mt">${btn('retry','RefreshCw','重试')}</div></div>`}
    else{devices.forEach(d=>d.status='offline');info.accountsOffline=true;header();if(page==='home')updateHome();else if(page==='accounts'&&!dlg)accountsPage()}
    if(force)console.warn('GPU Deck:',e.message)
  }finally{waiting=false}
}
function navitem([id,icon,name],tab=false){
  const active=(page===id||id==='more'&&!['home','jobs','files'].includes(page))&&(id!=='home'||device==='*'||tab);
  return btn('nav',icon,tab&&id==='files'?'文件':name,active?'active':'',id,name)
}
function sidebar(){
  $('#side').innerHTML=entries.filter(e=>e[0]!=='settings').map(e=>navitem(e)).join('');
  $('#machines').innerHTML=devices.map(d=>btn('machine',d.os==='Windows'?'Monitor':'Server',`<span class="truncate">${esc(d.name)}</span><span class="end"><small>${d.cards?.length||'–'} 卡</small><i class="dot ${d.status}"></i></span>`,device===d.id&&page==='home'?'active':'',d.id,d.name)).join('')+(desktop?btn('add','Plus','添加机器','add'):'');
  $('#bottom').innerHTML=navitem(entries.find(e=>e[0]==='settings'))+`<div class="conn row">${ic(local?'ShieldCheck':'Cloud')}${linked?'直连 · 已验证':local?'本机控制台':'外网 · 只读'}</div>`;
  $('#mobilebar').innerHTML=brand+`<div class="row">${ib('nav','Bell','通知','events')}${ib('nav','Settings','设置','settings')}</div>`;
  $('#tabs').innerHTML=[...entries.slice(0,3),['more','Ellipsis','更多']].map(e=>navitem(e,true)).join('');
}
function header(){
  const d=host(device);
  const title=page==='access'?'设备与访问':page==='home'&&d?d.name:entries.find(e=>e[0]===page)?.[2];
  const count=devices.filter(x=>x.status==='online').length;
  const summary=page==='home'?(d?`${d.os||'SSH'} · ${esc(d.user||'—')} · CPU ${fmt(d.cpu,'%')} · 内存 ${fmt(d.ram,'%')}`:
    `${count} 台${mob.matches?'':'机器'}在线 · ${cardsOf(devices).length} 张显卡`):
    ({deadlines:'会议与期刊的投稿节点、倒计时与历年录用率',jobs:'查看训练进度、指标曲线与运行状态',storage:'查看磁盘容量与个人目录占用',access:'管理已配对的浏览器与远程控制记录',files:'浏览个人目录，在机器之间传输文件',history:'利用率、显存、温度与功耗',events:'资源提醒与任务动态',accounts:'工作站已登录的服务与手动添加的账号',settings:'管理设备、访问权限与显示偏好'})[page];
  const last=Math.max(0,...devices.map(h=>h.received||0));
  let actions='';
  if(local&&['jobs','home'].includes(page))actions=btn('terminal','SquareTerminal','打开终端')+btn('new','Plus','新建任务','primary');
  if(!local&&page==='home')actions=remoteReady?btn('unlock','ShieldCheck','验证控制','primary'):btn('nav','Lock','只读模式','','settings');
  if(linked&&page==='home')actions=btn('disconnect','Lock','结束控制')+actions;
  if(desktop&&page==='settings')actions=btn('add','Plus','添加机器','primary');
  if(page==='events')actions=btn('rule','Bell','提醒规则','primary');
  $('#heading').innerHTML=`<div><h1>${esc(title)}</h1><p>${summary}${page==='home'&&!d?`<span class="desktop muted">·　${retryAfter?'连接异常':'更新于 '+clock(last)}</span>`:''}</p></div><div class="actions">${['accounts','access','storage','deadlines'].includes(page)?'':actions||btn('retry','RefreshCw','刷新')}</div>${page==='home'?`<div class="mobile">${linked?ib('disconnect','Lock','结束控制'):local?ib('new','Plus','新建任务'):remoteReady?ib('unlock','ShieldCheck','验证控制'):`<small>${retryAfter?'连接异常':clock(last)}</small>`}</div>`:''}`;
  document.title=title+' · GPU Deck';
}
function navigate(id){
  if(id==='access'&&!desktop)return;
  hide();
  if(id==='deadlines')submissionCalendar.reset();
  page=id;device='*';gpu='';query='';filePath='.';fileHost='';
  scrollTo(0,0);render()
}
function accountsPage(){
  const next=accountView(), area=$('#content');
  if(!area.childElementCount||accountsPage.previous!==next){
    area.innerHTML=next;
    accountsPage.previous=next
  }
}
function render(){
  if(page!=='accounts')accountsPage.previous='';
  const route=routable.includes(page)?page:null;
  if(new URLSearchParams(location.search).get('page')!==route)
    history.replaceState(null,'',location.pathname+(route?'?page='+route:''));
  sidebar();header();
  const area=$('#content');
  area.innerHTML='';
  if(page==='home')homePage();
  if(page==='jobs')jobsPage();
  if(page==='history')historyPage();
  if(page==='files')filesPage();
  if(page==='settings')settingsPage();
  if(page==='accounts')accountsPage();
  if(page==='storage')storagePage();
  if(page==='deadlines')submissionCalendar.start().catch(warn);
  if(page==='access'&&desktop)accessPage();
  if(page==='events')eventPage()
}
function trace(values,max=100,large=false){
  const id='trace'+(++sparkID);
  const a=values.filter(v=>v!=null&&Number.isFinite(v)).slice(-500);
  if(!a.length)return `<div class="spark"></div>`;
  if(a.length===1)return '<div class="spark row right"><small>首次采样</small></div>';
  const xy=a.map((v,i)=>[a.length===1?99.5:Math.round(i*1000/(a.length-1))/10,Math.round((39-36*(v/Math.max(max,1)))*10)/10]);
  let path=`M${xy[0].join(' ')}`;
  for(let i=1;i<xy.length;i++){let x=(xy[i-1][0]+xy[i][0])/2;path+=` C${x},${xy[i-1][1]} ${x},${xy[i][1]} ${xy[i].join(',')}`}
  return `<svg class="spark" viewBox="0 0 100 42" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient x1="0" y1="0" x2="0" y2="1" id="${id}"><stop stop-color="var(--trace)" stop-opacity=".2"/><stop offset="100%" stop-color="var(--trace)" stop-opacity=".02"/></linearGradient></defs>${large?[1,10,20,30,40].map(y=>`<path d="M0 ${y}H100" stroke="var(--line)" stroke-width=".25"/>`).join(''):''}<path d="${path} L100 42H0Z" fill="url(#${id})"/><path d="${path}" fill="none" stroke="var(--trace)" stroke-width="${large?2.2:1.85}" vector-effect="non-scaling-stroke" stroke-linecap="round"/></svg>`
}
function plot(d,c){
  const v=d.recent?.[c.id]||[];
  return trace([...(v.length<18?(hist[key(d,c)]||[]).slice(-40):[]),...v].map(r=>r[1]))
}
function usage(c,mobile=false){
  return `<div class="between cap">${mobile?'':`<span>显存 ${gb(c.total,0)}</span>`}<strong>剩余 ${gb(c.free)}</strong>${mobile?`<span>共 ${gb(c.total,0)}</span>`:''}</div><div class="meter"><i style="width:${(c.used||0)/(c.total||1)*100}%"></i></div>`;
}
function card(d,c,k){
  const off=d.status!=='online';
  const ps=d.procs.filter(p=>p.gpu===c.idx&&!p.graphics);
  return `<div tabindex="0" role="button" data-do="gpu" data-v="${k}" class="card ${gpu===k?'selected':''} ${off?'dim':''}" title="点击筛选这张卡的进程">
  <div class="top row"><i class="dot ${d.status}"></i><span class="truncate grow">${esc(d.name)} · GPU ${c.idx}</span>${ib('gpuInfo','Ellipsis','显卡详情',k)}</div>
  <div class="model">${esc(c.name)}</div><div class="reading">${off?'离线 · 上次读数 '+clock(d.received):'GPU 利用率'}</div>
  <div class="numline"><b>${fmt(c.util,'%')}</b>${plot(d,c)}</div>${usage(c)}
  <div class="stats"><span>${ic('Thermometer')}${fmt(c.temp,'°C')}</span><span>${ic('Zap')}${fmt(c.power,' W')}</span><span>${ps.length} 个计算进程</span></div></div>`
}
function mobileGroup(d){
  return `<div class="group ${device===d.id?'selected':''}"><div class="row top"><i class="dot ${d.status}"></i>${esc(d.name)} <small class="grow">${esc(d.os)} ${d.status==='offline'?'已离线':''}</small>${ib('machine','ChevronRight','按机器筛选',d.id)}</div>
  ${(d.cards||[]).map(c=>{
    const group=d.procs.filter(p=>p.gpu===c.idx&&!p.graphics);
    const owners=Array.from(new Set(group.map(p=>p.user+(p.mine?'（我）':'')))).join(' · ');
    return `<div class="mobileCard ${gpu===key(d,c)?'selected':''}" data-do="gpu" data-v="${key(d,c)}"><div class="numline"><div class="gpu-label"><strong>GPU ${c.idx}</strong><small>${esc(c.name)}</small></div><b>${fmt(c.util,'%')}</b>${plot(d,c)}</div>${usage(c,true)}<div class="between owners"><span>${esc(owners)||'无计算进程'}</span>${btn('gpuInfo','',group.length+' 个进程 ›','link',key(d,c))}</div></div>`
  }).join('')}</div>`
}
function homePage(){
  $('#content').innerHTML=`<div id="grids"></div><div class="section-head"><h2>GPU 进程<span id="count" class="count"></span></h2>
  <div class="tools">${sw('mine',mine,'只看我的')}${sw('graphics',graphics,'图形进程')}
  <select id="filter" aria-label="机器筛选">${hosts(device,true)}</select>
  <label class="search">${ic('Search')}<input placeholder="搜索用户、进程或 PID" aria-label="搜索进程" value="${esc(query)}" id="query"></label></div></div>
  <div id="scope"></div><div id="processes"></div>`;
  $('#mine').onchange=e=>{mine=e.target.checked;processes()};
  $('#graphics').onchange=e=>{graphics=e.target.checked;processes()};
  $('#filter').onchange=e=>{device=e.target.value;gpu='';sidebar();header();updateHome()};
  $('#query').oninput=e=>{query=e.target.value;processes()};
  updateHome()
}
function updateHome(){
  if(!$('#grids'))return;
  const active=selected(),cards=cardsOf(active);
  const note=active.filter(d=>d.status!=='online').map(d=>`<p class="note m8">${esc(d.name)} · ${d.status==='pending'?'正在采样…':esc(d.issue||'连接超时，显示上次读数')} ${d.received?stamp(d.received):''}</p>`).join('');
  const rule=info.rule;
  const reminder=`<div class="between mini-alert" data-do="rule">${ic('Bell')}<div class="grow"><strong>显存空闲提醒</strong><p class="sub">${rule.enabled?esc(host(rule.device)?.name||'全部机器')+' · 剩余 ≥ '+rule.gb+' GB，持续 '+rule.minutes+' 分钟':'设置可用显存和持续时长'}</p></div>${ic('ChevronRight')}</div>`;
  $('#grids').innerHTML=(mob.matches?active.map(mobileGroup).join('')+reminder:`<div class="cards n${cards.length} ${cards.length>3?'many':''}">${cards.map(({d,c,k})=>card(d,c,k)).join('')}</div>`)+note+(!devices.length?empty('Server','等待设备上线','连接后将自动识别显卡。',local?btn('add','Plus','添加机器'):''):'');
  const hit=cards.find(x=>x.k===gpu);
  $('#scope').innerHTML=hit?`<div class="row">${btn('gpu','X',esc(hit.d.name)+' · GPU '+hit.c.idx,'quiet good',gpu)}${btn('gpuInfo','', '查看详情','link',gpu)}</div>`:'';
  if(!$('#processes')?.matches(':hover')||Date.now()-lastFocusAt>4500)processes();
}
function processes(){
  if(!$('#processes'))return;
  const sortFactor=ascending?1:-1;
  const rows=procList().filter(p=>{
    const d=host(p.device),c=d.cards.find(c=>c.idx===p.gpu);
    return c&&(!gpu||key(d,c)===gpu)&&(!mine||p.mine)&&(graphics||!p.graphics)&&[p.user,p.name,p.pid,d.name].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  }).sort((a,b)=>typeof a[order]==='string'?sortFactor*a[order].localeCompare(b[order]):sortFactor*((a[order]??-1)-(b[order]??-1)));
  $('#count').textContent=rows.length;
  const target=$('#processes');
  if(!rows.length){target.innerHTML=empty('Activity','暂无匹配进程',query||gpu||mine?'可以清除搜索或显卡筛选。':'可开启「图形进程」查看其他占用。',query||gpu||mine?btn('clear','X','清除筛选'):'');return}
  const owner=p=>esc(p.user)+(p.mine?' <span class="sub tiny">（我）</span>':'');
  const title=(t,k)=>`<th>${k?btn('sort',order===k?(ascending?'ArrowUp':'ArrowDown'):'',t,'quiet',k):t}</th>`;
  const accessIcon=p=>p.mine&&!p.graphics&&local?ib('proc','Ellipsis','查看进程',p.k):`<small>${ic('Lock')} 只读</small>`;
  if(mob.matches){
    target.innerHTML=rows.map(p=>`<div class="mobrow" data-do="proc" data-v="${p.k}"><div class="between"><strong class="truncate">${esc(p.name)}</strong>${memory(p.mem)}</div><div class="between sub"><span>${esc(host(p.device).name)} · GPU ${p.gpu}</span><span>${owner(p)}</span>${ic('ChevronRight')}</div></div>`).join('');return
  }
  target.innerHTML=`<div class="tablewrap"><table><thead><tr>${title('进程名','name')}${title('用户','user')}${device==='*'?title('机器'):''}${title('GPU','gpu')}${title('PID','pid')}${title('显存占用','mem')}<th class="optional">利用率</th><th class="optional">运行时长</th><th>操作</th></tr></thead><tbody>${rows.map(p=>`<tr data-do="proc" data-v="${p.k}"><td><strong class="truncate" style="display:block">${esc(p.name)}</strong></td><td>${owner(p)}</td>${device==='*'?`<td>${esc(host(p.device).name)}</td>`:''}<td>GPU ${p.gpu}</td><td>${p.pid}</td><td>${memory(p.mem)}</td><td class="optional">${fmt(p.util,'%')}</td><td class="optional">${p.start?dur(host(p.device).ts-p.start):'—'}</td><td>${accessIcon(p)}</td></tr>`).join('')}</tbody></table></div>`;
  target.onpointermove=()=>lastFocusAt=Date.now();
}


function gpuInfo(k){
 const item=cardsOf(devices).find(x=>x.k===k);if(!item)return;
 const {d,c}=item;
 const byUser={};
 d.procs.filter(p=>p.gpu===c.idx&&!p.graphics).forEach(p=>{const a=byUser[p.user]??={count:0,mb:0};a.count++;a.mb+=p.mem||0});
 show('显卡详情',`<div class="stack"><h3>${esc(d.name)} · GPU ${c.idx}</h3><span class="sub">${esc(c.name)} · ${esc(d.os)}</span>${usage(c)}<div class="historygraph">${plot(d,c)}</div>
 ${params([['GPU 利用率',fmt(c.util,'%')],['已用显存',gb(c.used)],['温度',fmt(c.temp,'°C')],['功耗',fmt(c.power,' W')],['整机 CPU',fmt(d.cpu,'%')],['整机内存',fmt(d.ram,'%')]])}
 <h3 class="mt">按用户汇总计算进程</h3>${Object.entries(byUser).map(([name,a])=>`<div class="between"><span>${esc(name)} · ${a.count} 个进程</span>${a.mb?memory(a.mb):'—'}</div>`).join('')||'<p class="sub">无计算进程</p>'}
 ${btn('inspect','ListChecks','查看进程','',k)}${local?btn('new','Plus','在这张卡上新建任务','primary',k):''}</div>`)
}
function processStats(p){
 const d=host(p.device),series=procSamples.get(p.k)||[],max=d.cards.find(c=>c.idx===p.gpu)?.total||1;
 const row=(title,val,i,limit)=>`<div class="mt"><div class="between"><strong>${title}</strong>${val}</div><div class="historygraph" style="height:82px">${trace(series.map(s=>s[i]),limit,true)}</div></div>`;
 return params([['用户',p.user+(p.mine?'（我）':'')],['PID',p.pid],['运行时长',p.start?dur(d.ts-p.start):'—'],['CPU（单核 100%）',fmt(p.cpu,'%',1)]])+
 row('专用显存',memory(p.mem),1,max)+row(d.os==='Windows'?'最繁忙 GPU 引擎':'GPU 计算利用率',fmt(p.util,'%'),2,100)+
 `<div class="between mt"><small>本次浏览 · 最近 ${series.length} 次采样</small><small>${clock(d.ts)}</small></div>`
}
function processInfo(id){
 const p=anyProcs().find(p=>p.k===id);if(!p)return toast('进程已退出');
 const d=host(p.device);
 show('进程详情',`<h2>${esc(p.name)}</h2><p class="sub m8">${esc(d.name)} · GPU ${p.gpu}</p><div class="line"></div>
 <div id="liveproc">${processStats(p)}</div>
 <div class="line"></div><div class="stack">${p.mine&&local&&!p.graphics?btn('stopProc','CircleStop','停止此进程','danger',id):'<p class="note">此进程只读，无法在这里停止。</p>'}<small>未提供的采样值显示为「—」。系统和共享内存可能使进程之和与整卡用量不同。</small></div>`)
 inspecting=id;
}
function form(fields,submit='保存'){return `<form class="stack" id="modalform">${fields}<div class="formactions">${btn('close','','取消')}<button class="primary" type="submit">${submit}</button></div></form>`}
function submit(fn){
 $('#modalform').onsubmit=async e=>{e.preventDefault();const f=e.target,button=f.querySelector('[type=submit]');button.disabled=true;
 try{await fn(Object.fromEntries(new FormData(f)),f);if(f.isConnected)hide();await refresh(true)}catch(e){warn(e)}finally{button.disabled=false}}
}
function confirmAction(t,detail,fn){
 show(t,form(`<p>${esc(detail)}</p>`,'确认'));submit(fn)
}
function settingsPage(){
 $('#content').innerHTML=`<div class="tiles"><div class="box"><h3>已连接的机器</h3>
 ${devices.map(d=>`<div class="entry"><span class="round">${ic(d.os==='Windows'?'Monitor':'Server')}</span><div class="grow"><strong>${esc(d.name)}</strong>
 <p class="sub">${esc(d.os)} · ${d.cards?.length||0} 张卡 · ${esc(d.user||'连接中')}</p></div>${desktop?ib('rename','Pencil','修改别名',d.id)+(d.id==='local'?'':ib('remove','Trash2','移除机器',d.id)):''}</div>`).join('')}
 ${desktop?btn('add','Plus','添加 SSH 机器','quiet mt'):''}</div>
 <div class="box"><h3>${desktop?'外网访问':'访问权限'}</h3>
 ${desktop?`<p class="sub mt">${info.cloud.enabled?(info.cloud.issue?'同步失败，正在重试':'监控数据上报于 '+clock(info.cloud.ts)):'尚未配置同步'}</p>
 <p class="sub m8">从手机或其他浏览器配对即可查看，如需远程操作，请另外绑定动态验证码。</p>
 <div class="cluster mt">${info.cloud.enabled?btn('pair','QrCode','配对外网设备','primary')+btn('nav','ShieldCheck','设备与访问','','access'):''}</div> <div class="mt">${info.cloud.control?btn('disable','Lock','关闭外网控制','danger'):info.cloud.enabled?btn('bind','ShieldCheck','开启外网控制') : ''}</div>`:linked?`<p class="mt sub">已验证，有效期 30 分钟。直连中断后将恢复只读状态。</p><div class="mt">${btn('disconnect','Lock','结束控制')}</div>`:`<p class="sub mt">当前仅可查看监控。${info.viewer?.expires?'配对有效期至 '+stamp(info.viewer.expires)+'。':''}${remoteReady?'使用身份验证器解锁远程操作。':'如需控制，请在工作站上开启二次验证。'}</p><div class="cluster mt">${remoteReady?btn('unlock','ShieldCheck','验证控制','primary'):''}${btn('logout','LogOut','退出此设备')}</div>`}
 </div><div class="box"><h3>外观</h3><div class="cluster mt">${Object.entries(modes).map(([v,t])=>btn('theme',v==='dark'?'Moon':v==='light'?'Sun':'Monitor',t,(localStorage.mode||'system')===v?'primary':'',v)).join('')}</div></div>
 <div class="box"><h3>通知</h3><div class="cluster mt">${btn('notify','Bell',NotificationAllowed()?'浏览器通知已启用':'开启浏览器通知')}${btn('rule','Pencil','提醒规则')}</div></div></div>`
}
async function pairing(){
 show('配对外网设备','<p class="sub">正在生成一次性配对码…</p>');
 const code=await action('pair');
 if(dlg!=='配对外网设备')return;
 show('配对外网设备',`<div class="stack"><p>用自己的手机扫码，或用另一台设备打开 <a href="${publicSite}" target="_blank" rel="noopener">GPU Deck</a> 并输入下方配对码。</p>
 <div id="qr"></div><div class="copycode" id="ticket">${esc(code)}</div><div class="between">${btn('copyCode','Copy','复制配对码')}${btn('visit','ExternalLink','此浏览器配对','primary')}</div>
 <p class="note">配对码 5 分钟内有效，只能使用一次。已配对浏览器可查看 30 天。请勿分享二维码或链接。</p></div>`);
 const qr=await action('qr',{code});if($('#qr'))$('#qr').innerHTML=qr
}
function addMachine(){
 show('添加机器',form(field('显示名称','<input name="name" required maxlength="36" placeholder="例如 实验室工作站">')+field('SSH 别名、主机名或 IP','<input name="host" required placeholder="SSH 配置中的 Host">')+`<div class="formgrid">${field('用户名','<input name="login" placeholder="沿用 SSH 设置">')}${field('端口','<input type="number" name="port" min="1" max="65535" placeholder="默认">')}</div><div class="note">使用工作站已有的 SSH 密钥与已验证的主机记录。连接成功后自动识别 Linux 设备上的显卡与 Conda 环境。成功接入后，监控摘要会同步到已配对设备。</div>`,'验证并添加'));
 submit(async d=>{await action('add',d);toast('已添加机器')})
}
function eventPage(){
 $('#content').innerHTML=`<div class="stack"><div class="box between wrap"><div class="grow"><h3>显存空闲提醒</h3><p class="sub m8">${info.rule.enabled?esc(host(info.rule.device)?.name||'全部机器')+' · 剩余显存至少 '+info.rule.gb+' GB，持续 '+info.rule.minutes+' 分钟':'尚未开启'}${!local?' · 此网页打开时检测':''}</p></div>${btn('rule','Pencil','设置规则')}</div>
 <div class="box"><h3>最近动态</h3>${alerts.map(a=>`<div class="entry"><span class="round">${ic('Bell')}</span><div class="grow"><strong>${esc(a.title)}</strong><p class="sub">${esc(a.body)}</p></div><small>${stamp(a.ts)}</small></div>`).join('')||empty('Bell','暂时没有通知','显存空闲、设备连接与任务动态将显示在这里。')}</div></div>`
}
function ruleForm(){
 const r=info.rule;
 show('显存空闲提醒',form(sw('enabled',r.enabled,'开启提醒')+field('监控范围',`<select name="device">${hosts(r.device,true)}</select>`)+field('单卡可用显存至少（GB）',`<input name="gb" type="number" min=".1" step=".1" max="2048" required value="${r.gb}">`)+field('持续时间（分钟）',`<input name="minutes" type="number" min="1" max="1440" required value="${r.minutes}">`)+'<p class="note">达到阈值时提醒一次，显存降到阈值以下后重新计时。浏览器弹窗需要通知权限，网页关闭后不发送弹窗。</p>'));
 submit(async data=>{
   data.enabled=$('#enabled').checked;
   if(local)await action('rule',data);else{localStorage.rules=JSON.stringify(data);Object.keys(localStorage).filter(k=>k.startsWith('alert-')).forEach(k=>localStorage.removeItem(k))}
   toast('已保存提醒规则')
 })
}
async function readHistory(minutes){
 loading=true;
 try{
   if(local)hist=await request('history?minutes='+minutes);
   else{
     const v=await cloud('history',{minutes});hist={};
     for(const r of v.points.reverse())for(const [id,a] of Object.entries(r.points))(hist[r.device+'/'+id]??=[]).push([r.bucket*60,...a])
   }
 }finally{loading=false}
}
async function historyPage(){
 $('#content').innerHTML=`<div class="section-head no-top"><div class="tools"><select id="metric" aria-label="指标">${options([[1,'GPU 利用率'],[2,'可用显存'],[3,'温度'],[4,'功耗']],metric)}</select><select aria-label="时间范围" id="range">${options([[15,'15 分钟'],[60,'1 小时'],[360,'6 小时'],[1440,'24 小时'],...(local?[[10080,'7 天']]:[])],range)}</select></div>${btn('retry','RefreshCw','刷新')}</div><div id="plots" class="tiles"><p class="sub">正在读取历史…</p></div>`;
 $('#metric').onchange=e=>{metric=+e.target.value;historyPage()};$('#range').onchange=e=>{range=+e.target.value;historyPage()};
 await readHistory(range);
 if(!$('#plots'))return;
 $('#plots').innerHTML=cardsOf(devices).map(({d,c,k})=>{
  const data=hist[k]||[],y=data.map(r=>r[metric]).filter(v=>v!=null);
  const max=[0,100,c.total,100,Math.max(100,...y)*1.1][metric];
  const format=v=>metric===2?gb(v):fmt(v,['','%','','°C',' W'][metric]);
  return `<div class="box"><div class="between"><h3>${esc(d.name)} · GPU ${c.idx}</h3><span class="sub">${esc(c.name)}</span></div>${y.length>1?`<div class="historygraph">${trace(y,max,true)}</div><div class="between"><small>${stamp(data[0][0])}</small><small>${stamp(data.at(-1)[0])}</small></div><div class="between mt"><span>平均 ${format(y.reduce((a,b)=>a+b,0)/y.length)}</span><span>最低 ${format(Math.min(...y))}</span><span>最高 ${format(Math.max(...y))}</span></div>`:empty('ChartSpline','正在积累历史数据','采集到两个有效样本后显示趋势。')}</div>`
 }).join('')
}


function restricted(){
 $('#content').innerHTML=`<div class="box">${empty('Lock','当前使用外网只读权限','任务、终端与文件操作要求工作站验证。请先在工作站的设置中开启二次验证。',remoteReady?btn('unlock','ShieldCheck','验证控制','primary'):btn('nav','LayoutDashboard','返回概览','','home'))}</div>`
}
const allJobs=()=>devices.flatMap(d=>(d.jobs||[]).map(j=>({...j,device:d.id,k:d.id+'/'+j.id}))).sort((a,b)=>b.start-a.start);
function jobsPage(){trainingPage()}
async function jobInfo(k){
 const j=allJobs().find(j=>j.k===k);if(!j)return;
 show('任务日志',`<div class="stack"><h3>${esc(j.name)}</h3>${params([['机器',host(j.device).name],['状态',j.state],['环境',j.env],['PID',j.pid],['开始时间',stamp(j.start)],['退出码',j.code??'—']])}
 <div class="between"><strong>最近输出</strong>${btn('tail','ArrowDown','回到最新','link')}</div><pre id="log">正在读取…</pre>${j.state==='运行中'?btn('stopJob','CircleStop','停止任务','danger',k):''}</div>`,true);
 async function load(){
  const t=$('#log');if(!t)return;
  const atEnd=t.scrollHeight-t.scrollTop-t.clientHeight<24;
  const output=await action('log',{device:j.device,id:j.id});
  if(!t.isConnected)return;
  if(output!==jobLog)t.textContent=output||'暂无输出';
  jobLog=output;if(atEnd)t.scrollTop=t.scrollHeight;
  if(j.state==='运行中'&&allJobs().find(x=>x.k===k)?.state!=='运行中')jobInfo(k)
 }
 jobLog=null;await load();if(j.state==='运行中'&&$('#log'))jobTimer=setInterval(()=>load().catch(warn),3000)
}
async function newJob(k,preset=null){
 const gpuItem=cardsOf(devices).find(x=>x.k===(k||gpu));
 const dest=(preset?eligible().find(d=>d.id===k)?.id:gpuItem?.d.id)||(!preset&&eligible().find(d=>d.id===device)?.id)||(!preset&&eligible()[0]?.id);
 if(!dest)throw Error('没有在线设备');
 show('新建任务',form(field('任务名称','<input name="name" maxlength="60" placeholder="例如 图像分类 · 第一次训练" required>')+
 field('目标机器',`<select name="device" id="jobhost">${hosts(dest)}</select>`)+
 '<div id="chooseGpu"></div>'+field('Conda 环境','<select name="env" id="envs"><option value="">系统环境</option></select>')+
 field('工作目录','<input name="cwd" value="." required placeholder="相对于个人目录的路径">')+
 field('运行命令','<textarea class="mono" name="command" rows="4" required spellcheck="false" placeholder="python train.py --epochs 20"></textarea>')+
 '<p class="note" id="osinfo"></p>','核对并启动'));
 const jobform=$('#modalform');
 if(preset){
  for(const key of ['name','cwd','command'])jobform.elements[key].value=preset[key]||'';
 }
 let configured=false;
 async function setup(){
  configured=false;
  const d=host($('#jobhost').value);
  const reuse=preset&&d.id===dest;
  $('#chooseGpu').innerHTML=`<p class="sub">显卡 · 可多选</p><div class="options m8">${d.cards.map(c=>`<label class="choice"><input type="checkbox" name="card" value="${esc(c.id)}" ${(reuse?preset.cards.includes(c.id):key(d,c)===gpuItem?.k)?'checked':''}>GPU ${c.idx}<small>余 ${gb(c.free)}</small></label>`).join('')}</div>`;
  $('#osinfo').textContent=(d.os==='Windows'?'PowerShell':'Bash')+' · '+d.user+' · '+d.home+'。未勾选显卡时沿用默认设置。选卡仅设置 CUDA 可见设备，不独占显卡。请勿在命令中填写密钥。';
  $('#envs').innerHTML='<option value="">系统环境</option>';
  const vals=await action('envs',{device:d.id});
  if(!jobform.isConnected||$('#jobhost')?.value!==d.id)return;
  $('#envs').innerHTML+=options(vals.map(v=>[v.value,v.name]),reuse?preset.env:'');
  if(reuse){
   const missing=preset.cards.some(id=>!d.cards.some(c=>c.id===id));
   const envMissing=preset.env&&!vals.some(v=>v.value===preset.env);
   if(missing||envMissing)$('#osinfo').textContent+=' 原显卡或环境有变化，请重新核对选择。'
  }
  configured=true
 }
 $('#jobhost').onchange=()=>setup().catch(warn);
 submit(async (data,f)=>{
  if(!configured)throw Error('正在加载目标机器的运行环境，请稍后再试');
  data.cards=new FormData(f).getAll('card');delete data.card;
  const d=host(data.device);
  if(!confirm('在 '+d.name+'（'+d.user+'）启动任务「'+data.name+'」？\n'+data.command))throw Error('已取消，未启动任务');
  await action('start',data);toast('任务已提交');page='jobs'
 });
 await setup()
}
async function termForm(target=eligible().find(d=>d.id===device)?.id){
 if(!eligible().length)throw Error('没有在线设备');
 show('打开终端',form(field('登录目标',`<select name="device">${hosts(target)}</select>`)+'<p class="note">使用此机器当前账号的权限。关闭窗口会断开交互终端，长时间训练请用「新建任务」。</p>','连接'));
 submit(async data=>terminal(data.device))
}
async function terminal(id){
 if(!window.Terminal){
  document.head.insertAdjacentHTML('beforeend','<link href="./lib/xterm.css" rel="stylesheet">');
  for(const lib of ['xterm','addon-fit'])await new Promise((ok,no)=>{const s=document.createElement('script');s.onload=ok;s.onerror=no;s.src='./lib/'+lib+'.js';document.head.append(s)})
 }
 const d=host(id);
 show(d.name+' · '+d.user,`<p class="sub">${esc(d.os)} · ${esc(d.name)} · 关闭面板将断开连接</p><div id="tty" class="terminal mt"></div>`,true);
 const term=new Terminal({cursorBlink:true,fontSize:14,fontFamily:'Consolas, monospace',theme:{background:'#161b18',foreground:'#e7f0e4'},scrollback:3000});
 const fit=new FitAddon.FitAddon();term.loadAddon(fit);term.open($('#tty'));fit.fit();term.focus();
 if(linked){
   await peerRequest('ttyopen',{device:id});
   termSink=s=>term.write(s);
   const resize=()=>{fit.fit();peerRequest('ttydata',{resize:[term.rows,term.cols]}).catch(warn)};
   term.onData(input=>peerRequest('ttydata',{input}).catch(warn));
   resize();window.addEventListener('resize',resize);
   closeTerm=()=>{termSink=null;peerRequest('ttyclose').catch(()=>{});term.dispose();window.removeEventListener('resize',resize)};
   return
 }
 const socket=new WebSocket('ws://'+location.host+'/api/terminal?device='+encodeURIComponent(id),['gpu-deck',access]);
 function send(data){if(socket.readyState===1)socket.send(JSON.stringify(data))}
 const resize=()=>{fit.fit();send({resize:[term.rows,term.cols]})};
 socket.onopen=resize;socket.onmessage=e=>term.write(e.data);socket.onclose=()=>term.writeln('\r\n[已断开]');
 term.onData(input=>send({input}));window.addEventListener('resize',resize);
 closeTerm=()=>{socket.onclose=null;socket.close();term.dispose();window.removeEventListener('resize',resize)}
}
const pathJoin=(a,b)=>a==='.'?b:a+'/'+b;
const fileRequest=(x)=>action('files',{device:fileHost,path:x});
let fileRead=0;
async function filesPage(){
 if(!local)return restricted();
 if(!fileHost)fileHost=eligible()[0]?.id;
 if(!fileHost){$('#content').innerHTML=empty('WifiOff','暂无在线机器','连接设备后再试');return}
 const n=++fileRead;
 $('#content').innerHTML=`<div class="section-head no-top"><div class="tools"><select aria-label="文件所在机器" id="filedevice">${hosts(fileHost)}</select>${btn('up','ArrowUp','上一级')}${ib('reloadFiles','RefreshCw','刷新目录')}</div>${btn('upload','Upload','上传','primary')}<input type="file" id="choose" multiple hidden></div>
 <div id="drop" class="file-drop"><strong>${esc(host(fileHost)?.name)} · ~/​${esc(filePath==='.'?'':filePath)}</strong><p class="sub tiny">拖入文件或点击上传 · 重选相同文件可续传 · 不覆盖已有文件</p><div id="progress" class="good m8">${esc(fileBusy)}</div></div>
 <div id="files" class="file-list mt"><p class="sub">正在读取目录…</p></div>`;
 $('#filedevice').onchange=e=>{fileHost=e.target.value;filePath='.';filesPage().catch(warn)};
 $('#choose').onchange=e=>upload([...e.target.files]).catch(warn);
 const drop=$('#drop');drop.ondragover=e=>{e.preventDefault();drop.classList.add('hot')};drop.ondragleave=()=>drop.classList.remove('hot');
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove('hot');upload([...e.dataTransfer.files]).catch(warn)};
 try{
   const res=await fileRequest(filePath);if(n!==fileRead||!$('#files'))return;
   files=res.files;filePath=res.path;
   $('#files').innerHTML=files.map((f,i)=>`<div class="entry"><div class="round">${ic(f.dir?'Folder':'FileText')}</div>
   <div class="grow truncate" ${f.dir?`data-do="dir" data-v="${i}" style="cursor:pointer"`:''}><strong>${esc(f.name)}</strong><div class="sub">${f.dir?'文件夹':disk(f.size)} · ${stamp(f.ts)}</div></div>
   ${f.dir?ib('dir','ChevronRight','打开',i):ib('copyFile','ArrowRightLeft','传到其他机器',i)+ib('download','Download','下载',i)}</div>`).join('')||empty('Folder','此目录为空','可将文件拖放到上方区域。')
 }catch(e){if($('#files'))$('#files').textContent=e.message}
}
function progress(v){fileBusy=v;if($('#progress'))$('#progress').textContent=v}
function to64(buffer){
 const a=new Uint8Array(buffer);let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(s)
}
async function upload(list){
 if(fileBusy)throw Error('已有文件正在传输');
 const where=fileHost,dir=filePath;
 try{
  for(const file of list){
   progress('准备上传 '+file.name);
   const opts={device:where,path:pathJoin(dir,file.name),size:file.size,tag:file.lastModified};
   let pos=await action('write',{...opts,check:true});
   do{
    const content=to64(await file.slice(pos,pos+1048576).arrayBuffer());
    pos=await action('write',{...opts,content,offset:pos});progress(file.name+' · '+Math.round(pos/Math.max(1,file.size)*100)+'%')
   }while(pos<file.size);
  }
  toast('上传完成')
 }finally{progress('');if(page==='files')filesPage()}
}
async function downloadFile(f){
 if(linked)return remoteDownload(f);
 const r=await fetch('./api/download',{method:'POST',headers:{'X-Deck-Key':access,'Content-Type':'application/json'},body:JSON.stringify({device:fileHost,path:f.path})});
 if(!r.ok)throw Error('无法下载该文件');
 if(window.showSaveFilePicker&&f.size>64*1024*1024){
  const handle=await showSaveFilePicker({suggestedName:f.name});const stream=await handle.createWritable();await r.body.pipeTo(stream)
 }else{
  const a=document.createElement('a');a.href=URL.createObjectURL(await r.blob());a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
}
function copyFile(f){
 if(fileBusy)throw Error('已有文件正在传输');
 const dest=eligible().filter(d=>d.id!==fileHost);
 if(!dest.length)throw Error('需要另一台在线设备');
 const from=fileHost;
 show('传到其他机器',form(`<p>${esc(f.name)} · ${disk(f.size)}</p>`+field('目标机器',`<select name="target">${options(dest.map(d=>[d.id,d.name]))}</select>`)+field('目标路径（相对于个人目录）',`<input name="dest" required value="${esc(f.name)}">`)+'<div id="copyProgress" class="sub"></div>','开始传输'));
 submit(async data=>{
   let pos=0;
   try{do{
    progress(f.name+' · '+Math.round(pos/Math.max(1,f.size)*100)+'%');if($('#copyProgress'))$('#copyProgress').textContent=fileBusy;
    pos=await action('copy',{device:from,path:f.path,size:f.size,tag:f.ts,...data})
   }while(pos<f.size);
   toast('文件已传输')
   }finally{progress('')}
 })
}


async function handle(a,v){
 if(a.startsWith('ddl'))return submissionCalendar.handle(a,v);
 if(a.startsWith('acct'))return accountHandle(a,v);
 if(a.startsWith('access'))return accessHandle(a,v);
 if(a.startsWith('train'))return trainingHandle(a,v);
 if(a.startsWith('disk'))return storageHandle(a,v);
 if(a==='close'){if(dlg==='验证远程控制'&&!linked)disconnect();return hide()}
 if(a==='unlock')return unlock();
 if(a==='disconnect')return disconnect('已恢复只读模式');
 if(a==='bind'&&desktop)return bind();
 if(a==='disable'&&desktop)return confirmAction('关闭外网控制','将移除验证器并断开全部远程控制会话。',()=>action('disable'));
 if(a==='retry')return refresh(true);
 if(a==='nav'){
  if(v==='more')return show('更多',`<div class="stack">${entries.slice(3).map(([id,icon,t])=>btn('nav',icon,t,'',id)).join('')}${local?btn('terminal','Terminal','打开终端')+(desktop?btn('add','Plus','添加机器'):btn('disconnect','Lock','结束控制')):remoteReady?btn('unlock','ShieldCheck','验证控制'):''}</div>`);
  return navigate(v)
 }
 if(a==='machine'){device=device===v?'*':v;page='home';gpu='';query='';render();return}
 if(a==='gpu'||a==='inspect'){hide();gpu=gpu===v&&a==='gpu'?'':v;render();if(mob.matches||a==='inspect')$('#scope').previousElementSibling.scrollIntoView({behavior:'smooth'});return}
 if(a==='gpuInfo')return gpuInfo(v);
 if(a==='proc')return processInfo(v);
 if(a==='clear'){gpu='';mine=false;query='';return render()}
 if(a==='sort'){ascending=order===v?!ascending:v==='name'||v==='user';order=v;return processes()}
 if(a==='theme'){localStorage.mode=v;theme();return settingsPage()}
 if(a==='logout'){
  const token=access;access='';localStorage.removeItem('viewer');localStorage.removeItem('events');lock();await cloud('logout',{},token);return
 }
 if(a==='rule')return ruleForm();
 if(a==='notify'){if(!('Notification' in window))throw Error('浏览器不支持通知');const allowed=await Notification.requestPermission();toast(allowed==='granted'?'浏览器通知已开启':'浏览器未授权');return settingsPage()}
 if(!local)return toast('外网配对为只读权限');
 if(a==='add')return addMachine();
 if(a==='remove')return confirmAction('移除机器','从工作站移除「'+host(v).name+'」？不会停止训练任务或删除机器上的文件。',async()=>{await action('remove',{device:v})});
 if(a==='rename'){show('机器别名',form(field('名称',`<input required name="name" value="${esc(host(v).name)}" maxlength="36">`)));return submit(async data=>action('rename',{device:v,...data}))}
 if(a==='stopProc'){
   const p=anyProcs().find(x=>x.k===v);if(!p)return toast('进程已退出');
   return confirmAction('停止进程','确认停止 '+host(p.device).name+' 上的 '+p.name+'（用户 '+p.user+'，PID '+p.pid+'，启动于 '+stamp(p.start)+'）？未保存的进度可能丢失。',async()=>action('stop',{device:p.device,pid:p.pid,start:p.start}))
 }
 if(a==='stopJob'){
   const j=allJobs().find(x=>x.k===v);if(!j)return;
   return confirmAction('停止任务','确认停止 '+host(j.device).name+' 上的「'+j.name+'」及其子进程？',async()=>action('stop',{device:j.device,id:j.id}))
 }
 if(a==='pair')return pairing();
 if(a==='visit')return window.open(publicSite+'#pair='+$('#ticket').textContent,'_blank','noopener,noreferrer');
 if(a==='copyCode'){await navigator.clipboard.writeText($('#ticket').textContent);return toast('配对码已复制')}
 if(a==='revoke')return confirmAction('撤销所有配对','已配对的浏览器将无法继续读取数据。',async()=>{await action('revoke');toast('已撤销所有配对')});
 if(a==='new')return newJob(v);
 if(a==='job')return jobInfo(v);
 if(a==='tail'){$('#log').scrollTop=$('#log').scrollHeight;return}
 if(a==='terminal')return termForm();
 if(a==='up'){filePath=filePath.split('/').slice(0,-1).join('/')||'.';return filesPage()}
 if(a==='dir'){filePath=files[v].path;return filesPage()}
 if(a==='upload')return $('#choose').click();
 if(a==='download')return downloadFile(files[v]);
 if(a==='copyFile')return copyFile(files[v]);
 if(a==='reloadFiles')return filesPage()
}
document.addEventListener('click',e=>{
  if(e.target.classList.contains('veil'))return hide();
  const el=e.target.closest('[data-do]');if(!el||el.disabled)return;
  handle(el.dataset.do,el.dataset.v).catch(warn)
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!closeTerm)hide();
 if(e.key==='Enter'&&e.target.classList.contains('card'))e.target.click()
});
mob.addEventListener('change',()=>{if(onlineAt)render()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
window.addEventListener('storage',e=>{
 if(!desktop&&e.key==='viewer'&&!e.newValue){
  access='';disconnect();lock('已在其他页面退出。')
 }
});
if(desktop&&init.has('open')){
 fetch('./api/launch',{method:'POST',headers:{'X-Deck-Launch':init.get('open')}}).then(r=>r.json()).then(async r=>{sessionStorage.entry=access=r.entry;await refresh(true);if(init.has('pairing')){navigate('settings');pairing().catch(warn)}}).catch(()=>lock('启动链接已失效，请重新运行启动程序。'))
}
else if(!local&&init.has('pair')){lock();redeem(init.get('pair'))}
else if(access)refresh(true);else lock();
setInterval(()=>refresh(),local?2600:8500);
