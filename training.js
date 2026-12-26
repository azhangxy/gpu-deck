'use strict';

// Only resolved job information is rendered here. Private actions recheck the live session.
function trainValue(value,key){
 if(!Number.isFinite(value))return '—';
 if(key==='acc')return (value>0&&value<.01?'<0.01':Number(value.toFixed(2)))+'%';
 if(value!==0&&(Math.abs(value)<.0001||Math.abs(value)>=1000000))return value.toExponential(2).replace(/\.?0+e/,'e');
 return String(Number(value.toFixed(key==='lr'?8:5)))
}
function trainSeries(m,key,large=false){
 const vals=(m.series||[]).map(p=>p[key]).filter(Number.isFinite);
 if(vals.length<2)return '';
 const lo=Math.min(...vals),hi=Math.max(...vals),span=hi-lo;
 const line=vals.map((v,i)=>{
  const y=span&&Number.isFinite(span)?92-(v-lo)/span*84:50;
  return (100*i/(vals.length-1)).toFixed(2)+','+y.toFixed(2)
 }).join(' ');
 const range='最低 '+trainValue(lo,key)+'　最高 '+trainValue(hi,key);
 return `<svg class="train-curve" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="${esc(range)}"><title>${esc(range)}</title>
  <polygon points="0,100 ${line} 100,100" fill="currentColor" fill-opacity=".075"/>
  <polyline points="${line}" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" stroke-width="${large?2:1.7}"/></svg>${large?`<small>${esc(range)}</small>`:''}`
}
function trainReadings(m,large=false){
 const present=['loss','acc','lr'].some(k=>Number.isFinite(m[k]))||m.series?.length;
 if(!present&&!large)return '';
 const items=[['loss','Loss'],['acc','Acc'],['lr','学习率 · LR']];
 return `<div class="train-readings${large?' train-large':''}">${items.map(([k,n])=>{
  const curve=trainSeries(m,k,large);
  return `<div><small>${n}</small><strong>${esc(trainValue(m[k],k))}</strong>${curve||(large?'<span class="train-no-curve">暂无足够采样</span>':'')}</div>`
 }).join('')}</div>`
}
function trainProgress(m,live){
 const parts=[];
 let percent=null;
 for(const [key,title] of [['epoch','Epoch'],['step','Step']]){
  const cur=m[key],total=m[key+'s'];
  if(!Number.isFinite(cur))continue;
  const hasTotal=Number.isFinite(total)&&total>0;
  parts.push(`<span>${title} <strong>${esc(trainValue(cur,key))}</strong>${hasTotal?' / '+esc(trainValue(total,key)):''}</span>`);
  if(percent===null&&hasTotal)percent=Math.max(0,Math.min(100,cur/total*100))
 }
 if(!parts.length&&!(live&&Number.isFinite(m.eta)))return '';
 return `<div class="train-progress"><div class="between wrap"><div class="cluster">${parts.join('')}</div>${live?`<span title="取自日志或根据训练进度估算，以上次输出为准">预计剩余 <strong>${dur(m.eta)}</strong></span>`:''}</div>${percent===null?'':`<div class="meter"><i style="width:${percent}%"></i></div>`}</div>`
}
function trainWarnings(m,j){
 const issue=['显存不足','数值异常','CUDA 错误','训练异常'].includes(m.issue)?m.issue:'';
 let text=issue?`<p class="train-alert">${ic('AlertTriangle')}日志提示${issue}</p>`:'';
 if(j.state==='运行中'&&m.changed&&host(j.device)?.ts-m.changed>=600)
   text+=`<p class="train-note">${ic('Clock3')}日志已超过 10 分钟没有更新</p>`;
 return text
}
function trainBadge(j){
 const active=j.state==='运行中',offline=host(j.device)?.status!=='online';
 const result=active&&offline?'上次运行中':j.state;
 const tone=active&&!offline?'good':j.state==='异常退出'||j.state==='已中断'?'danger':'';
 return `<span class="pill ${tone}">${esc(result)}</span>`
}
function trainName(j){
 return local&&j.name?j.name:'训练任务 · '+stamp(j.start)
}
function trainMeta(j){
 const d=host(j.device),cards=j.cards?.length?'GPU '+j.cards.join('、'):'自动选卡';
 const items=[d?.name,cards,local?j.env:'',local?stamp(j.start):''];
 return `<p class="train-meta">${items.filter(Boolean).map(esc).join(' · ')}</p>`
}
function trainButtons(j,details=false){
 const controls=local&&host(j.device)?.status==='online';
 const result=[];
 if(!details)result.push(btn('trainDetail','ChartSpline','训练详情','',j.k));
 if(controls){
  result.push(btn('job','FileText','查看日志','',j.k));
  if(j.reusable)result.push(btn('trainPreset','Copy','复用配置','',j.k));
  if(details&&j.state==='运行中')result.push(btn('stopJob','CircleStop','停止任务','danger',j.k))
 }
 return `<div class="train-actions">${result.join('')}</div>`
}
function trainCard(j){
 const m=j.metrics||{},d=host(j.device);
 const progress=trainProgress(m,true),readings=trainReadings(m);
 return `<article class="box train-card">
   <div class="between"><h3 class="grow">${esc(trainName(j))}</h3>${trainBadge(j)}</div>${trainMeta(j)}
   ${progress}${readings}
   ${progress||readings?'':'<p class="train-note">等待日志中的训练指标</p>'}
   ${trainWarnings(m,j)}
   <div class="train-foot"><small>已运行 ${dur(d?.ts-j.start)}${m.checkpoint?' · 日志已记录检查点':''}</small>${trainButtons(j)}</div>
 </article>`
}
function trainRecent(j){
 const m=j.metrics||{};
 const stats=[['epoch','Epoch'],['loss','Loss'],['acc','Acc']].filter(([k])=>Number.isFinite(m[k]))
   .map(([k,t])=>t+' '+esc(trainValue(m[k],k))).join('　');
 return `<div class="entry train-item"><div class="grow"><div class="row"><strong class="grow">${esc(trainName(j))}</strong>${trainBadge(j)}</div>
  ${trainMeta(j)}${stats?`<p class="train-result">${stats}</p>`:''}${trainWarnings(m,j)}</div>${trainButtons(j)}</div>`
}
function trainExternalJobs(){
 if(!local)return [];
 const entries=[];
 for(const d of devices){
  if(d.status!=='online')continue;
  const managed=new Map();
  for(const j of d.jobs||[]){
   if(j.state!=='运行中')continue;
   for(const p of [j,...(j.workers||[])])managed.set(p.pid,p.start)
  }
  const unique=new Map();
  for(const p of d.procs||[]){
   if(!p.mine||p.graphics||!p.start||!p.pid||Math.abs(managed.get(p.pid)-p.start)<.01)continue;
   const id=p.pid+'/'+p.start;
   if(!unique.has(id))unique.set(id,{...p,device:d.id,k:d.id+'/'+p.gpu+'/'+id,cards:[],mb:null});
   const row=unique.get(id);
   if(row.cards.includes(p.gpu))continue;
   row.cards.push(p.gpu);
   if(Number.isFinite(p.mem))row.mb=(row.mb??0)+p.mem
  }
  entries.push(...unique.values())
 }
 return entries
}
function trainExternalRow(p){
 const d=host(p.device);
 return `<div class="entry train-item"><div class="grow"><div class="between"><strong class="grow">${esc(p.name)}</strong><strong>${memory(p.mb)}</strong></div>
  <p class="train-meta">${esc(d.name)} · GPU ${esc(p.cards.join('、'))} · ${esc(p.user)} · PID ${esc(p.pid)} · ${dur(d.ts-p.start)}</p></div>
  <div class="train-actions">${btn('trainExternal','FileText','关联日志','',p.k)}${btn('proc','Activity','进程详情','',p.k)}</div></div>`
}
function trainingPage(){
 const area=$('#content'),jobs=allJobs(),live=jobs.filter(j=>j.state==='运行中'),recent=jobs.filter(j=>j.state!=='运行中');
 const outside=trainExternalJobs();
 const heading=(title,count,caption='')=>`<div class="section-head"><h3>${title}<span class="count">${count}</span></h3>${caption?`<small>${caption}</small>`:''}</div>`;
 const blocks=[];
 if(local)blocks.push(`<div class="mobile train-mobile">${btn('terminal','SquareTerminal','打开终端')}${btn('new','Plus','新建任务','primary')}</div>`);
 else blocks.push(`<div class="note train-viewer"><span>${ic('Lock')}只读摘要 · 验证后可查看完整日志和配置</span>${remoteReady?btn('unlock','ShieldCheck','验证控制','link'):''}</div>`);
 if(live.length)blocks.push(heading('运行中',live.length)+`<div class="train-grid">${live.map(trainCard).join('')}</div>`);
 if(outside.length)blocks.push(heading('我的其他计算进程',outside.length,'可关联同一进程的训练日志')+`<div class="box train-list">${outside.map(trainExternalRow).join('')}</div>`);
 if(recent.length){
  const n=trainingPage.count||8;
  blocks.push(heading('最近任务',recent.length)+`<div class="box train-list">${recent.slice(0,n).map(trainRecent).join('')}</div>${recent.length>n?btn('trainMore','ChevronDown','显示更多任务','quiet train-more'):''}`)
 }
 if(!jobs.length&&!outside.length)blocks.push(`<div class="box">${empty('ListChecks',local?'还没有训练任务':'暂无训练摘要',
  local?'新建任务后，训练会在后台运行。日志中出现 Epoch、Loss 等指标时，这里会自动展示进度和曲线。':'工作站同步训练进度后，你可以在这里查看最近的任务。')}</div>`);
 const html=`<div class="train-page">${blocks.join('')}</div>`;
 if(!area.querySelector('.train-page')||trainingPage.previous!==html){
  if(area.querySelector('button:active'))return;
  const focused=area.contains(document.activeElement)?document.activeElement.dataset:null;
  area.innerHTML=html;
  trainingPage.previous=html;
  if(focused)Array.from(area.querySelectorAll('button')).find(b=>b.dataset.do===focused.do&&b.dataset.v===focused.v)?.focus({preventScroll:true})
 }
}
function trainFiles(detail,deviceId){
 const cp=detail.checkpoint;
 const open=(path,label)=>btn('trainFolder','FolderOpen',label,'',JSON.stringify([deviceId,path]));
 return `<div class="train-files">
  <div class="train-item"><div class="grow"><small>工作目录</small><p>${detail.cwd?esc(detail.cwd==='.'?'~':'~/'+detail.cwd):'未记录或当前不可用'}</p></div>${detail.cwd?open(detail.cwd,'打开目录'):''}</div>
  <div class="train-item"><div class="grow"><small>最近的检查点</small><p>${cp?esc(cp.name):detail.metrics?.checkpoint?'日志中有保存记录，未定位到文件':'未在常用目录中发现'}</p>
  ${cp?`<small>${stamp(cp.ts)} · ${disk(cp.size)} · 同一时间段的候选文件</small>`:''}</div>${cp?open(cp.folder,'查看所在目录'):''}</div></div>`
}
function trainAnalysis(j,m){
 const live=j.state==='运行中',d=host(j.device);
 const duration=(live?d?.ts:j.end)-j.start;
 return `<div class="train-analysis"><div class="between wrap"><strong>${live?'已运行':'运行时长'} ${dur(duration)}</strong>${m.changed?`<small>日志更新于 ${stamp(m.changed)}</small>`:''}</div>
 ${trainProgress(m,live)}${trainWarnings(m,j)}
 ${trainReadings(m,true)}
 <p class="train-note">${m.series?.length?'按日志顺序展示近期采样，各曲线使用独立刻度。':'暂无可绘制的指标，需在日志中输出 Loss、Acc 或学习率。'}</p></div>`
}
async function trainDetail(k){
 const j=allJobs().find(x=>x.k===k);
 if(!j)return toast('任务记录已更新，请重新选择');
 const controls=local&&host(j.device)?.status==='online';
 show('训练详情',`<div class="stack train-drawer"><div><div class="between"><h3 class="grow">${esc(trainName(j))}</h3>${trainBadge(j)}</div>${trainMeta(j)}</div>
 <div id="train-analysis">${trainAnalysis(j,j.metrics||{})}</div>
 <div id="train-detail">${controls?'<p class="sub">正在检查工作目录与近期输出…</p>':local?'<p class="sub">机器离线，当前仅显示最后一次采样。</p>':j.metrics?.checkpoint?'<p class="good">日志中有保存检查点的记录</p>':''}</div>
 <div class="train-actions">${btn('trainDetail','RefreshCw','刷新','',k)}${trainButtons(j,true)}</div></div>`,true);
 const area=$('#train-detail');
 let updating=false;
 async function update(){
  if(updating||!area.isConnected||document.hidden)return;
  const row=allJobs().find(x=>x.k===k);
  if(!row){clearInterval(jobTimer);return}
  if(row.state!==j.state)return trainDetail(k);
  if(!controls||!local||host(row.device)?.status!=='online'){
   $('#train-analysis').innerHTML=trainAnalysis(row,row.metrics||{});return
  }
  updating=true;
  try{
   const detail=await action('trainingDetail',{device:row.device,id:row.id});
   if(!local||!area.isConnected)return;
   $('#train-analysis').innerHTML=trainAnalysis(row,detail.metrics||row.metrics||{});
   area.innerHTML=trainFiles(detail,row.device);
   $('#perror').textContent=''
  }catch(e){if(area.isConnected){area.replaceChildren();warn(e)}}
  finally{updating=false}
 }
 if(j.state==='运行中')jobTimer=setInterval(update,10000);
 await update()
}
async function trainExternal(k,candidate){
 const p=trainExternalJobs().find(x=>x.k===k);
 if(!p)return toast('进程已退出或身份已变化');
 show('关联训练日志',`<div class="stack train-drawer"><div><h3>${esc(p.name)}</h3><p class="train-meta">${esc(host(p.device).name)} · GPU ${esc(p.cards.join('、'))} · PID ${esc(p.pid)}</p></div>
 <div id="train-external">正在核对进程和日志位置…</div><div class="train-actions">${btn('proc','Activity','进程详情','',p.k)}</div></div>`,true);
 const area=$('#train-external');
 try{
  const detail=await action('trainingExternal',{device:p.device,pid:p.pid,start:p.start,candidate});
  if(!local||!area.isConnected)return;
  const select=(path,title)=>btn('trainCandidate','FileText',esc(title),'',JSON.stringify([k,path]));
  const choices=(detail.candidates||[]).filter(path=>path!==detail.file);
  area.className='stack';
  area.innerHTML=`${detail.file?`<div class="train-item"><div class="grow"><small>${detail.linked?'进程输出日志':'本次手动选择的日志'}</small><p>${esc(detail.file)}</p></div>${select(detail.file,'刷新日志')}</div>
   ${trainAnalysis({...p,state:'运行中'},detail.metrics||{})}`:`<p class="note">${choices.length?'无法确认进程的输出文件，请核对下方的候选日志。':'没有找到可安全关联的日志。可将训练输出写入个人项目目录中的 train.log 文件。'}</p>`}
   ${choices.length?`<div><small>同一目录下的近期日志 · 仅本次查看</small><div class="train-choices">${choices.map(path=>select(path,path)).join('')}</div></div>`:''}
   ${trainFiles(detail,p.device)}
   ${detail.file?`<div><strong>最近输出</strong><pre class="m8">${esc(detail.log||'暂无输出')}</pre></div>`:''}`;
  const log=area.querySelector('pre');if(log)log.scrollTop=log.scrollHeight
 }catch(e){if(area.isConnected){area.replaceChildren();throw e}}
}
async function trainingHandle(a,v){
 if(a==='trainMore'){trainingPage.count=(trainingPage.count||8)+12;return trainingPage()}
 if(a==='trainDetail')return trainDetail(v);
 if(!local)return toast('外网配对为只读权限');
 if(a==='trainExternal')return trainExternal(v);
 if(a==='trainCandidate')return trainExternal(...JSON.parse(v));
 if(a==='trainFolder'){
  const [id,path]=JSON.parse(v);
  if(host(id)?.status!=='online')return toast('机器已离线');
  hide();page='files';device='*';gpu='';query='';fileHost=id;filePath=path;scrollTo(0,0);return render()
 }
 if(a==='trainPreset'){
  const j=allJobs().find(x=>x.k===v);
  if(!j||!j.reusable||host(j.device)?.status!=='online')return toast('此任务的配置暂不可用');
  const previous=$('#panel').firstElementChild;
  const preset=await action('trainingConfig',{device:j.device,id:j.id});
  if(local&&page==='jobs'&&previous===$('#panel').firstElementChild&&host(j.device)?.status==='online')return newJob(j.device,preset)
 }
}
