'use strict';
// This module is loaded before app.js. Only the per-volume summary travels via cloud.
const diskView = {device:'', token:0, state:null, tab:'large', volumes:'', hosts:'', busy:false};

function diskSize(n){
  if(!Number.isFinite(n)||n<0)return '—';
  const i=Math.min(5,Math.floor(Math.log2(Math.max(1,n))/10)), x=n/1024**i;
  return x.toLocaleString('zh-CN',{maximumFractionDigits:i<1||x>=100?0:i>=4?2:1})+' '+['B','KB','MB','GB','TB','PB'][i];
}
function diskRate(a,b){return b>0?Math.max(0,Math.min(100,a*100/b)):0}
function diskCard(d){
  const volumes=Array.isArray(d.storage)?d.storage.filter(p=>Number.isFinite(p?.total)&&p.total>0):[];
  return `<section class="box disk-card">
    <div class="between"><h3 class="row truncate">${ic('HardDrive')}<span class="truncate">${esc(d.name)}</span></h3>
      <small>${d.status!=='online'?'离线':volumes.length?stamp(volumes[0].ts):'在线'}</small></div>
    ${volumes.map(p=>{
      const rate=diskRate(p.used,p.total), low=p.free/p.total<.1;
      return `<div class="disk-volume${low?' disk-low':''}">
        <div class="between"><strong class="truncate">${esc(p.label)}</strong>
          <span><b>${diskSize(p.free)}</b> 可用</span></div>
        <div class="disk-bar" role="meter" aria-label="${esc(p.label)} 已用容量" aria-valuenow="${Math.round(rate)}"><i style="width:${rate}%"></i></div>
        <div class="between"><small>已用 ${diskSize(p.used)} / ${diskSize(p.total)}</small><small>${Math.floor(rate)}%</small></div>
      </div>`;
    }).join('')||'<p class="sub mt">暂无分区数据</p>'}</section>`;
}

function diskRows(rows,bin=false){
  return rows.map(f=>`<div class="disk-row">
    <div class="grow"><bdi class="disk-path">~/${esc(f.path)}</bdi><small>${bin?'已隔离':esc(f.category)} · ${stamp(f.ts)}</small></div>
    <strong>${diskSize(f.bytes)}</strong>
    ${desktop&&(bin||f.eligible)?btn(bin?'diskRestore':'diskTrash','',bin?'恢复':'隔离','disk-file-action',f.id,bin?'恢复到原位置':'移到隔离回收站'):''}
  </div>`).join('');
}
function diskResults(s){
  const duplicate=diskView.tab==='duplicates', groups=s.duplicates||[];
  const tabs=`<div class="disk-tabs row">${btn('diskLarge','','大文件',duplicate?'quiet':'quiet chosen')}${btn('diskDuplicates','','重复文件',duplicate?'quiet chosen':'quiet')}</div>`;
  if(!duplicate)return tabs+(diskRows(s.largest||[])||'<p class="sub m8">没有可列出的大文件。</p>')+
    '<p class="disk-caption">按文件大小列出前 50 项。环境、缓存、隐藏项和硬链接不在列表中。</p>';
  if(!s.checked)return tabs+'<p class="sub m8">勾选「查找重复文件」重新扫描，即可核对内容。</p>';
  return tabs+(groups.map(g=>`<div class="disk-group"><strong>相同内容 · ${g.files.length} 份 · 每份 ${diskSize(g.bytes)}</strong>${diskRows(g.files)}</div>`).join('')||
    '<p class="sub m8">已核对的文件中没有发现重复内容。</p>')+
    '<p class="disk-caption">仅核对 1 MB 以上的同尺寸科研文件，最多读取 8 GB。即便内容相同，不同路径也可能各有用途。</p>';
}
function diskProgress(s){
  if(!s||s.state==='idle')return '';
  const active=s.state==='scanning',done=s.state==='done';
  const label=active?s.stage||'正在扫描':({done:'扫描完成',cancelled:'已取消',partial:'部分结果',error:'扫描未完成'})[s.state]||'';
  const n=x=>Number(x||0).toLocaleString('zh-CN');
  const pct=diskRate(s.progress,100);
  return `<div class="disk-analysis">
    <div class="between wrap"><strong>${esc(label)}${active&&pct?' · '+Math.floor(pct)+'%':''}</strong>
      <small class="disk-path">${s.scope==='.'?'个人目录':'~/'+esc(s.scope)}${s.ts?' · '+stamp(s.ts):''}</small></div>
    ${active?`<progress class="disk-progress" max="100" ${pct?'value="'+pct+'"':''} aria-label="扫描进度"></progress>`:''}
    <div class="disk-total">${diskSize(s.bytes)} <small>${n(s.files)} 个文件 · ${n(s.dirs)} 个目录${s.skipped?' · 跳过 '+n(s.skipped)+' 项':''}</small></div>
    ${(s.hints||[]).map(h=>`<p class="disk-caption">${esc(h)}</p>`).join('')}
    ${(s.categories||[]).map(c=>`<div class="disk-category">
      <span>${esc(c.name)} <small>${n(c.count)} 项</small></span>
      <div class="disk-bar"><i style="width:${diskRate(c.bytes,s.bytes)}%"></i></div>
      <span>${diskSize(c.bytes)}</span></div>`).join('')}
    ${done?diskResults(s):''}
  </div>`;
}
function diskPaint(){
  const s=diskView.state, running=s?.state==='scanning';
  const slot=$('#diskRun');
  if(!slot)return;
  if(!slot.querySelector(running?'[data-do=diskCancel]':'[data-do=diskScan]'))
    slot.innerHTML=running?btn('diskCancel','','取消扫描'):btn('diskScan','Search','开始扫描','primary');
  slot.firstElementChild.disabled=!diskView.device;
  for(const id of ['#diskPath','#diskCompare'])$(id).disabled=running||!diskView.device;
  $('#diskOutput').innerHTML=diskProgress(s);
}
function diskLive(id,token){
  return page==='storage'&&local&&id===diskView.device&&token===diskView.token&&!!$('#diskOutput');
}
async function diskQuery(op,data={}){
  const id=diskView.device,token=++diskView.token;
  if(!id||!diskLive(id,token))return;
  diskView.busy=true;
  try{
    const s=await action(op,{device:id,...data});
    if(!diskLive(id,token))return;
    diskView.state=s;
    $('#diskError').textContent='';
    diskPaint();
  }catch(e){
    if(diskLive(id,token))$('#diskError').textContent=e.message||'无法读取，请稍后重试。';
  }finally{
    if(token===diskView.token)diskView.busy=false;
  }
}
function diskSelect(id){
  Object.assign(diskView,{device:id,token:diskView.token+1,state:null,tab:'large',busy:false});
  $('#diskPath').value='';
  $('#diskCompare').checked=false;
  $('#diskError').textContent=id?'':'等待设备上线';
  diskPaint();
  if(id)diskQuery('storageStatus');
}

function storagePage(){
  diskView.token++;
  diskView.volumes=diskView.hosts='';
  diskView.state=null;
  $('#content').innerHTML=`<div class="disk-page stack">
    <div id="diskVolumes" class="disk-grid"></div>
    ${local?`<section class="box disk-controls">
      <div class="between wrap"><h3>个人目录分析</h3>${desktop?btn('diskBin','Trash2','隔离回收站','quiet'):''}</div>
      <div class="disk-toolbar">
        <select aria-label="选择分析设备" id="diskHost"></select>
        <label class="disk-scope"><span>~/</span><input aria-label="个人目录内的相对路径" id="diskPath" placeholder="留空扫描个人目录，或输入子目录" maxlength="640" spellcheck="false" autocomplete="off"></label>
        <div id="diskRun"></div>
      </div>
      <div class="disk-options">${sw('diskCompare',false,'查找重复文件')}<small>会额外读取文件内容</small></div>
      <p class="disk-caption">按需统计数据集、模型权重、实验输出和环境等。已知缓存只统计大小，跳过链接、跨盘目录和其他隐藏项。</p>
      <div id="diskError" class="danger" role="alert"></div><div id="diskOutput" aria-live="polite"></div>
    </section>`:`<p class="disk-caption">${ic('Lock')} 外网只显示分区容量。验证直连后可分析个人目录。</p>`}
  </div>`;
  if(local){
    $('#diskHost').onchange=e=>diskSelect(e.target.value);
    $('#diskPath').onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing)$('#diskRun [data-do=diskScan]')?.click();
    };
  }
  storageTick();
}
function storageTick(){
  if(page!=='storage'||!$('#diskVolumes')||dlg)return;
  if(local!==!!$('#diskHost'))return storagePage();
  const volumes=devices.map(diskCard).join('')||'<p class="sub">等待设备上线</p>';
  if(diskView.volumes!==volumes){
    $('#diskVolumes').innerHTML=volumes;
    diskView.volumes=volumes;
  }
  if(!local)return;
  const id=eligible().find(d=>d.id===diskView.device)?.id||eligible()[0]?.id||'';
  const choices=hosts(id)||'<option value="">暂无在线设备</option>';
  if(diskView.hosts!==choices){
    const first=!diskView.hosts;
    $('#diskHost').innerHTML=choices;
    diskView.hosts=choices;
    if(first||diskView.device!==id)return diskSelect(id);
  }
  if(id&&!diskView.busy&&diskView.state?.state==='scanning')diskQuery('storageStatus');
}

async function storageHandle(a,v){
  if(page!=='storage'||!local||!$('#diskOutput'))return;
  const d=diskView, id=d.device;
  if(!id||host(id)?.status!=='online')return toast('请先选择在线设备');
  if(a==='diskLarge'||a==='diskDuplicates'){
    d.tab=a==='diskLarge'?'large':'duplicates';
    return diskPaint();
  }
  if(a==='diskScan'){
    if(d.state?.state==='scanning')return;
    d.tab='large';
    return diskQuery('storageScan',{path:$('#diskPath').value.trim()||'.',duplicates:$('#diskCompare').checked});
  }
  if(a==='diskCancel')return diskQuery('storageCancel');
  if(!desktop||!['diskBin','diskRestore','diskTrash'].includes(a))return;
  if(d.busy&&d.state?.state==='scanning')return toast('请等待本次读取完成');
  const token=++d.token, machine=esc(host(id).name);
  d.busy=false;
  if(a==='diskBin'){
    show('隔离回收站','<p class="sub">正在读取…</p>');
    const title=dlg;
    try{
      const rows=await action('storageBin',{device:id});
      if(diskLive(id,token)&&dlg===title)
        show('隔离回收站',`<p class="sub">${machine} · 文件保留在原机器上，仍占用空间。可恢复到原目录，不覆盖同名文件。</p>
          <div class="m8">${diskRows(rows,true)||'<p class="disk-caption">暂无可恢复的文件</p>'}</div>`,true);
    }catch(e){if(diskLive(id,token)&&dlg===title)warn(e)}
    return;
  }
  const restore=a==='diskRestore', title=dlg;
  try{
    const prepared=await action('storagePrepare',{device:id,id:v,restore});
    if(!diskLive(id,token)||dlg!==title)return;
    const verb=restore?'恢复到原位置':'移到隔离回收站';
    show(verb,form(`<div>
      <strong>${machine} · ${diskSize(prepared.bytes)}</strong>
      <p class="disk-path m8"><bdi>~/${esc(prepared.path)}</bdi></p></div>
      <p class="sub">${restore?'原目录必须存在。遇到同名文件时会停止恢复。':
        '移动后，原路径将无法使用。请先确认没有任务需要该文件。文件仍占用磁盘空间，可从这台机器的隔离回收站恢复。'}</p>
      <label class="switch"><input type="checkbox" required>我已核对设备、路径和文件大小</label>`,'确认'+verb));
    submit(async()=>{
      if(!diskLive(id,token)||host(id)?.status!=='online')throw Error('设备状态已变，请重新选择文件。');
      await action(restore?'storageRestore':'storageTrash',{device:id,id:v,ticket:prepared.ticket,confirmed:true});
      if(diskLive(id,token)){
        d.state=null;
        diskPaint();
        toast(restore?'已恢复到原位置':'已移到隔离回收站');
      }
    });
  }catch(e){if(diskLive(id,token))dlg?warn(e):toast(e.message)}
}
