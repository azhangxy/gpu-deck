'use strict';

// The page owns its snapshot. A late response cannot repopulate a closed page.
function accessPage(){
 if(!desktop||page!=='access')return;
 $('#content').innerHTML=`<div class="stack" id="access-page">
  <div class="between access-toolbar">
   ${btn('nav','ChevronLeft','返回设置','quiet','settings')}
   <div class="row">${ib('accessRefresh','RefreshCw','刷新设备与访问记录')}${info.cloud?.enabled?btn('pair','QrCode','配对新设备','primary'):''}</div>
  </div>
  <div class="access-error danger" role="status"></div>
  <div class="access-body stack"><div class="box sub" role="status">正在读取配对设备…</div></div>
 </div>`;
 return accessTick()
}

async function accessTick(force=false){
 const root=$('#access-page');
 if(!desktop||page!=='access'||!root||dlg||root.busy||(!force&&Date.now()<root.next))return;
 const refreshBtn=root.querySelector('[data-do="accessRefresh"]');
 root.busy=refreshBtn.disabled=true;
 const current=()=>root.isConnected&&page==='access'&&!dlg;
 try{
  const data=await action('accessList');
  if(!current())return;
  if(!Array.isArray(data?.sessions)||!Array.isArray(data?.events))throw Error('设备列表不完整');
  root.snapshot=data;
  root.querySelector('.access-error').textContent='';
  accessRender(root)
 }catch(e){
  if(!current())return;
  if(!root.snapshot)root.querySelector('.access-body').innerHTML='';
  root.querySelector('.access-error').textContent=root.snapshot?'更新失败，仍显示上次读取的设备与记录。':'暂时无法读取设备与记录，请稍后刷新。'
 }finally{
  root.next=dlg?0:Date.now()+30000;
  root.busy=refreshBtn.disabled=false
 }
}

function accessTime(ts,seconds=false){
 if(!ts)return '—';
 const t=new Date(ts*1000),pad=n=>String(n).padStart(2,'0');
 if(!Number.isFinite(+t))return '—';
 return `${t.getFullYear()}/${pad(t.getMonth()+1)}/${pad(t.getDate())} ${pad(t.getHours())}:${pad(t.getMinutes())}${seconds?':'+pad(t.getSeconds()):''}`
}
function accessRender(root){
 const {sessions,events}=root.snapshot,now=Date.now()/1000;
 const active=s=>s.expires>now;
 const online=s=>active(s)&&(s.linked||s.seen>now-90);
 const count=sessions.filter(active).length;
 const row=s=>{
  const client=s.client||'未知浏览器',name=s.name||client;
  const status=!active(s)?'已过期':s.linked?'直连中':online(s)?'在线':s.seen?'离线':'暂无记录';
  const icon=/iOS|Android|iPhone|iPad/i.test(client)?'Smartphone':'Monitor';
  const tools=active(s)?btn('accessEdit','Pencil','编辑','quiet',s.id,'编辑 '+name)+btn('accessRevoke','','撤销','quiet danger',s.id,'撤销 '+name):'';
  return `<div class="access-session">
   <div class="row access-identity"><span class="round">${ic(icon)}</span>
    <div><strong>${esc(name)}</strong>${client!==name?'<small>'+esc(client)+'</small>':''}</div>
   </div>
   <span class="pill${online(s)?' good':''}"><i class="dot${online(s)?'':' offline'}"></i>${status}</span>
   <div class="access-tools row">${tools}</div>
   <dl class="access-times">
    <div><dt>最近访问</dt><dd>${s.seen?accessTime(s.seen):'暂无记录'}</dd></div>
    <div><dt>配对时间</dt><dd>${accessTime(s.created)}</dd></div>
    <div><dt>${active(s)?'到期时间':'过期时间'}</dt><dd>${accessTime(s.expires)}</dd></div>
   </dl>
  </div>`
 };
 const logs=[...events].sort((a,b)=>b.ts-a.ts).slice(0,root.expanded?events.length:8);
 const note=sessions.some(s=>!s.seen&&active(s))?'旧设备下次访问时会补充浏览器与访问时间。':'';
 const html=`<section class="box">
  <div class="between access-intro"><h3>已配对设备</h3><small>${sessions.filter(online).length} 台在线 · ${count} 台有效</small></div>
  ${sessions.length?[...sessions].sort((a,b)=>Number(active(b))-Number(active(a))).map(row).join(''):empty('Monitor','还没有配对设备',info.cloud?.enabled?'点击「配对新设备」，可在手机或其他浏览器上查看监控。':'请先配置外网访问。')}
  ${sessions.length?`<div class="access-foot between"><small>在线表示最近 90 秒内有访问或正在直连。${note}${count<sessions.length?'已过期设备需重新配对。':''}</small>${count?btn('revoke','Lock','撤销所有配对','quiet danger'):''}</div>`:''}
 </section>
 <section class="box">
  <div class="between access-intro"><h3>访问记录</h3><small>按本机时间显示</small></div>
  ${logs.length?logs.map(e=>`<div class="access-log"><span>${esc(e.action)}</span><span class="sub">${esc(e.device||'未知设备')}</span><small>${accessTime(e.ts,true)}</small></div>`).join(''):'<p class="sub mt">暂无访问记录</p>'}
  ${events.length>8?btn('accessExpand',root.expanded?'ChevronUp':'ChevronDown',root.expanded?'收起记录':'查看全部 '+events.length+' 条记录','link m8'):''}
 </section>`;
 if(html!==root.lastHTML){
  root.querySelector('.access-body').innerHTML=html;
  root.lastHTML=html
 }
}

function accessHandle(a,v){
 const root=$('#access-page');
 if(!desktop||page!=='access'||dlg||!root)return;
 if(a==='accessRefresh')return accessTick(true);
 if(!root.snapshot)return;
 if(a==='accessExpand'){root.expanded=!root.expanded;accessRender(root);return}
 const s=root.snapshot.sessions.find(x=>x.id===v);
 if(!s)return;
 if(!(s.expires>Date.now()/1000)){accessRender(root);toast('此设备已过期，请重新配对');return}
 const id=s.id,name=s.name||s.client||'未知浏览器';
 if(a==='accessRevoke'){
  confirmAction('撤销此设备的配对',`「${name}」将无法继续访问。其他设备不受影响，再次使用需重新配对。`,async()=>{
   await action('accessRevoke',{id});toast('已撤销此设备的配对')
  })
 }
 if(a==='accessEdit'){
  const durations=[['','保留当前到期时间'],...[1,7,30,90].map(d=>[d,`从现在起 ${d} 天`])];
  show('编辑配对设备',form(
   field('设备名称',`<input name="name" maxlength="40" required autocomplete="off" value="${esc(name)}">`)+
   field('有效期',`<select name="days">${options(durations,'')}</select>`)+
   `<small>当前到期时间为 ${accessTime(s.expires)}。更改有效期后，将从保存时重新计算。</small>`
  ));
  submit(async values=>{
   const name=values.name.trim();
   if(!name)throw Error('请输入设备名称');
   const data={id,name};
   if(values.days)data.days=Number(values.days);
   await action('accessEdit',data);toast('已更新配对设备')
  })
 }
}
