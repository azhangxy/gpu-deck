'use strict';

// Submission calendar. Never send an identity, search, or saved list to a data provider.
icons.DdlCalendar='<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7.5 3v4m9-4v4M3 10h18m-13 4h2m4 0h2m-8 3h2"/>';
icons.DdlStar='<path d="M12 2.7l2.9 5.93 6.56.95-4.75 4.63 1.12 6.54L12 17.66l-5.83 3.09 1.12-6.54-4.75-4.63 6.56-.95z"/>';
const submissionCalendar=(()=>{
 const topics={ml:'机器学习',nlp:'大模型与 NLP',rec:'推荐系统',ir:'信息检索',dm:'数据挖掘',cv:'视觉与多模态',ai:'综合 AI'};
 const zones={beijing:'北京时间',local:'设备时区',aoe:'AoE',utc:'UTC'};
 const urlBase='https://ccfddl.com/conference/',cacheKey='deck.ddl.feed.v1';
 const DAY=86400000;
 let base,items=[],updateAt=0,loading=false,failed=false,lastAttempt=0,clockId,rollAt=0;
 let tab,text,topic,rank,year,month,scope,sort;
 function reset(nextTab='saved'){
  tab=nextTab;text=month=topic=rank=scope=year='';sort='time'
 }
 reset();
 function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
 function save(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}}
 const saved=new Set([read('deck.ddl.saved',[])].flat().filter(s=>typeof s==='string'));
 let zone=read('deck.ddl.zone','beijing');
 if(!Object.hasOwn(zones,zone))zone='beijing';
 const two=v=>String(v).padStart(2,'0');
 const dateOnly=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v);
 const zoneName=()=>({beijing:'Asia/Shanghai',aoe:'Etc/GMT+12',local:Intl.DateTimeFormat().resolvedOptions().timeZone,utc:'UTC'})[zone];
 const formatters=new Map();
 function parts(ts,tz=zoneName()){
  if(!formatters.has(tz))formatters.set(tz,new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));
  const p=Object.fromEntries(formatters.get(tz).formatToParts(ts).map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day+' '+p.hour+':'+p.minute
 }

 function instant(raw,tz){
  if(typeof raw!=='string'||!raw||/TBD/i.test(raw))return null;
  if(dateOnly(raw))return raw;
  if(!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d)?$/.test(raw))return null;
  const utc=Date.parse(raw.replace(' ','T')+'Z');
  if(!Number.isFinite(utc))return null;
  if(tz==='PT'){
   const la='America/Los_Angeles';
   const corrected=utc+8*3600000;
   // Resolve the UTC offset at the target date, including Pacific daylight time.
   const offset=Date.parse(parts(corrected,la).replace(' ','T')+':00Z')-Math.floor(corrected/60000)*60000;
   return utc-offset
  }
  const hours=tz==='AoE'?-12:/^UTC([+-]\d{1,2})?$/.test(tz)?Number(tz.slice(3)||0):NaN;
  return Math.abs(hours)<=14?utc-hours*3600000:raw.slice(0,10)
 }
 const iso=v=>!v?null:dateOnly(v)?v:Date.parse(v)||null;
 const dateLabel=v=>!v?'':dateOnly(v)?v:parts(v);
 const sortAt=v=>dateOnly(v)?Date.parse(v+'T00:00:00Z'):v||Infinity;
 const future=v=>v&&(dateOnly(v)?v>=parts(Date.now()).slice(0,10):v>Date.now());
 function safe(href){
  try{
   const u=new URL(href);
   if(!/^https?:$/.test(u.protocol)||u.username||u.password||!u.hostname.includes('.')||/(\.local|\.internal|\.localhost|\.\d+)$/i.test(u.hostname))return '';
   return u.href
  }catch{return ''}
 }
 function link(url,label,cls=''){
  const href=safe(url);
  return href?'<a class="ddl-link '+cls+'" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">'+esc(label)+ic('ExternalLink')+'</a>':''
 }
 function normalizeConf(v,c){
  if(!Array.isArray(c?.confs))return [];
  return c.confs.filter(e=>Number.isInteger(e.year)&&e.year>=2025&&e.year<=new Date().getFullYear()+4&&safe(e.link)&&Array.isArray(e.timeline)&&e.timeline.length<=32)
   .map(e=>({year:e.year,link:safe(e.link),date:String(e.date||'').slice(0,96),place:String(e.place||'').slice(0,110),timezone:String(e.timezone||'').slice(0,15),
    timeline:e.timeline.filter(t=>t&&typeof t.deadline==='string').map(t=>({deadline:t.deadline.slice(0,32),abstract_deadline:String(t.abstract_deadline||'').slice(0,32),comment:String(t.comment||'').slice(0,200)}))}))
 }
 function buildFeed(raw,rates){
  if(!Array.isArray(raw)||raw.length<100)throw Error('日程数据不完整');
  const byKey=new Map(raw.map(x=>[x.conference_key,x]));
  const byRate=new Map((rates||[]).map(x=>[x.conference_key,x.accept_rates]));
  const entries={};
  for(const v of base.conferences){
   const editions=normalizeConf(v,byKey.get(v.id));
   if(!editions.length)continue;
   const rr=(byRate.get(v.id)||[]).filter(r=>Number.isInteger(r.year)&&r.year>=2024&&Number.isFinite(r.rate)&&r.rate>0&&r.rate<=1&&safe(r.source))
    .map(r=>({year:r.year,value:Math.round(10000*r.rate)/100,source:safe(r.source),label:'CCFDDL 统计',accepted:Number(r.accepted)||null,submitted:Number(r.submitted)||null}));
   entries[v.key]={editions,rates:rr}
  }
  if(Object.keys(entries).length<base.conferences.length*.8)throw Error('会议数据不完整');
  return {entries,updated:Date.now()}
 }
 function rounds(v,e){
  const checks=base.checks.filter(x=>x.key===v.key&&x.year===e.year);
  const rows=e.timeline.filter(t=>!/commitment|short paper|fast track|AAAI track|journal track|workshop|demo paper/i.test(t.comment||''));
  const masked=rows.map((t,i)=>{
   const full=instant(t.deadline,e.timezone),abstract=instant(t.abstract_deadline,e.timezone);
   const c=t.comment||'';
   let round=rows.length>1?'第 '+(i+1)+' 轮':'主会';
   if(v.key==='VLDB'&&full)round=Number(t.deadline.slice(5,7))+' 月轮';
   if(/ARR/i.test(c))round='ARR 投稿'+(rows.length>1?' · '+(i+1):'');
   const match=checks.find(a=>a.full&&t.deadline.slice(0,10)===a.full.slice(0,10))||
    (checks.length===1&&rows.length===1?checks[0]:null);
   const sourceZone=['UTC-12','AoE'].includes(e.timezone)?'AoE':e.timezone;
   const common={year:e.year,site:e.link,date:e.date,place:e.place,zone:sourceZone};
   if(match){
    const time=iso(match.full);
    const diff=Number.isFinite(time)&&Number.isFinite(full)&&Math.abs(full-time)>60000;
    return {...common,round:match.round,link:match.link,abstract:iso(match.abstract),full:time,commit:iso(match.commit),
     official:true,zone:dateOnly(time)?'时区未公布':match.full.endsWith('-12:00')?'AoE':sourceZone,
     note:match.note+(diff?' 汇总数据与官网核对记录不一致，请复核最新征稿通知。':'')}
   }
   let note=/tentative|subject to change|preliminary/i.test(c)?'暂定日期，可能调整。':'';
   if(/date-only/i.test(c))note+='仅公布日期，按 AoE 当日结束估算。';
   if(v.key==='ICCV'&&e.year===2027)note+='汇总日程，尚待主会通知确认。';
   return {...common,abstract,full,round,link:e.link,note}
  });
  if(!masked.length)return [{year:e.year,site:e.link,link:e.link,round:'主会',date:e.date,place:e.place}];
  return masked
 }
 function compile(feed){
  const next=[];
  for(const v of base.conferences){
   const live=feed?.entries?.[v.key]||{};
   const editions=new Map(v.editions.map(e=>[e.year,e]));
   for(const e of live.editions||[]){
    const prev=editions.get(e.year);
    if(e.timeline.length&&(!prev||!prev.timeline.some(t=>/^\d{4}-/.test(t.deadline))||e.timeline.some(t=>/^\d{4}-/.test(t.deadline))))editions.set(e.year,e)
   }
   const rates=[...v.rates];
   for(const r of live.rates||[])if(!rates.some(x=>x.year===r.year))rates.push(r);
   const all=[...editions.values()].sort((a,b)=>b.year-a.year).flatMap(e=>rounds(v,e));
   next.push({...v,kind:'conf',uid:'c-'+v.key,rows:all,rates:rates.sort((a,b)=>b.year-a.year).slice(0,4)})
  }
  for(const v of base.journals){
   const rows=base.specials.filter(x=>x.key===v.key).map(x=>({round:x.title,full:iso(x.full),abstract:iso(x.abstract),note:x.note,link:x.link,site:v.link,official:true,special:true}));
   if(v.key==='TACL'){
    const now=new Date(Date.now()-10*3600000);
    for(let i=0;i<13;i++){
     const t=Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+i,1,23,59)+10*3600000;
     if(future(t))rows.push({round:'每月投稿批次',full:t,link:v.link,zone:'夏威夷时间',official:true})
    }
   }
   next.push({...v,kind:'journal',uid:'j-'+v.key,rows,rates:v.rate?[v.rate]:[]})
  }
  items=next;updateAt=feed?.updated||0
 }
 function choose(v){
  const journal=v.kind==='journal';
  let range=v.rows.filter(r=>journal||!year||r.year===Number(year));
  if(month){
   range=range.filter(r=>[r.abstract,r.full].some(t=>future(t)&&dateLabel(t).startsWith(month)));
   if(!range.length)return null
  }
  if(!journal&&!range.length)return null;
  const pending=range.filter(r=>!r.full&&!r.abstract);
  const ordered=range.filter(r=>r.full||r.abstract).sort((a,b)=>sortAt(a.full||a.abstract)-sortAt(b.full||b.abstract));
  let row=ordered.find(r=>future(r.full)||future(r.abstract));
  if(!row)row=journal?{link:v.link,round:v.mode}:pending.find(x=>x.year>=(ordered.at(-1)?.year||0))||ordered.at(-1)||pending[0];
  if(!row)return null;
  const state=future(row.abstract)||future(row.full)?'live':journal?'rolling':row.full||row.abstract?'closed':'pending';
  const step=future(row.abstract)&&(!month||dateLabel(row.abstract).startsWith(month))?'摘要':future(row.full)?'全文':'';
  const deadline=step==='摘要'?row.abstract:step==='全文'?row.full:null;
  return {...v,row,state,step,deadline}
 }
 function match(v){
  if((tab==='saved'?!saved.has(v.uid):tab!==v.kind)||rank&&v.rank!==rank||topic&&!v.topics.includes(topic))return false;
  const aliases={NeurIPS:'nips',KDD:'sigkdd',WWW:'the web conference',ACL:'arr',COLING:'arr',EMNLP:'arr',NAACL:'arr'};
  const haystack=[v.key,v.title,aliases[v.key],v.topics.includes('ml')?'深度学习 deep learning DL':'',v.topics.includes('nlp')?'LLM 语言模型 自然语言处理':'',...v.topics.map(t=>topics[t]),...v.rows.filter(r=>r.special).map(r=>r.round)].join(' ').toLowerCase();
  return text.toLowerCase().trim().split(/\s+/).every(term=>haystack.includes(term)||haystack.replace(/[\s-]/g,'').includes(term))
 }
 function scoped(x){
  if(!scope)return true;
  if(scope==='30')return x.state==='live'&&sortAt(x.deadline)-Date.now()<=30*DAY;
  if(scope==='fresh')return x.state==='live'&&(!x.row.abstract||future(x.row.abstract));
  return scope===x.state
 }
 function countdown(t){
  if(dateOnly(t)){
   const n=Math.round((sortAt(t)-Date.parse(parts(Date.now()).slice(0,10)+'T00:00Z'))/DAY);
   return n>0?n+' 天后':n===0?'今天':'已截止'
  }
  const seconds=Math.max(0,Math.ceil((t-Date.now())/1000));
  const d=Math.floor(seconds/86400);
  return (d?d+' 天 ':'')+[Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60].map(two).join(':')
 }
 function tick(){
  if(page!=='deadlines'||!$('.ddl-page')){clearInterval(clockId);return}
  if(document.hidden)return;
  if(Date.now()>=rollAt&&!dlg)renderList();
  for(const el of $$('[data-ddl-time]')){
   const t=el.dataset.ddlTime;
   el.textContent=dateOnly(t)?countdown(t):+t<=Date.now()?'已截止':countdown(+t)
  }
  if(!loading&&Date.now()-Math.max(updateAt,lastAttempt)>DAY)refreshFeed()
 }
 function when(v,alt='未单列',focus=false){
  if(!v)return '<span class="ddl-na">'+esc(alt)+'</span>';
  const [day,hour]=dateLabel(v).split(' ');
  return '<span class="ddl-stamp'+(focus?' is-next':'')+'">'+day.slice(5).replace('-','/')+' <strong>'+(hour||'时刻待定')+'</strong><small>'+day.slice(0,4)+' 年</small></span>'
 }
 function ratesHtml(v){
  const r=v.rates[0];
  if(!r)return '<span class="ddl-na">未公布</span>';
  return '<span class="ddl-rate">'+Number(r.value).toFixed(1)+'%<small>'+esc(r.year?r.year+' 届':r.label||'期刊统计')+'</small></span>'
 }
 function timer(x){
  if(x.deadline){
   const warning=sortAt(x.deadline)-Date.now()<7*DAY;
   const desc=dateOnly(x.deadline)?'仅公布日期':x.row.abstract&&x.step==='全文'&&!future(x.row.abstract)?'全文 · 摘要已截止':x.step+'截止';
   return '<div class="ddl-time'+(warning?' urgent':'')+'"><b data-ddl-time="'+x.deadline+'">'+countdown(x.deadline)+'</b><small>'+desc+'</small></div>'
  }
  return '<div class="ddl-quiet">'+esc(x.state==='closed'?'已截止':x.state==='pending'?'待公布':x.mode||'常年投稿')+(x.state==='closed'&&!year?'<small>下届日期待公布</small>':'')+'</div>'
 }
 function star(v){
  const on=saved.has(v.uid);
  return btn('ddlSave','DdlStar','','ddl-star'+(on?' marked':''),v.uid,(on?'取消关注 ':'关注 ')+v.key)
 }
 function entry(x){
  const r=x.row, journal=x.kind==='journal',unknown=x.state==='pending';
  const sub=journal?(r.special?(r.round.includes('Journal Track')?'期刊赛道 · ':'特刊 · ')+r.round:x.title):r.round==='主会'?topics[x.topics[0]]:r.round;
  const alt=unknown?'待公布':'未单列';
  const rowName=journal?x.key:x.key+' '+r.year;
  return '<article class="ddl-entry'+(x.state==='closed'?' past':'')+'">'+
   '<div class="ddl-name">'+star(x)+'<button type="button" class="ddl-inspect" data-do="ddlOpen" data-v="'+esc(x.uid)+'" title="'+esc(x.title)+'"><span><b>'+esc(rowName)+'</b><em class="ddl-rank '+x.rank+'">'+x.rank+'</em></span><small>'+esc(sub)+'</small></button></div>'+
   '<div class="ddl-start"><small class="ddl-small">摘要截止</small>'+when(r.abstract,journal&&!r.special?'—':alt,x.step==='摘要')+'</div>'+
   '<div class="ddl-end"><small class="ddl-small">全文截止</small>'+when(r.full,journal?x.mode:alt,x.step==='全文')+'</div>'+
   '<div class="ddl-clock">'+timer(x)+'</div>'+
   '<div class="ddl-history"><small class="ddl-small">录用率</small>'+ratesHtml(x)+'</div>'+
   '<div class="ddl-links">'+link(r.link,r.special?'征稿':'官网')+ib('ddlOpen','ChevronRight','查看 '+x.key+' 详情',x.uid)+'</div></article>'
 }

 const zoneTitle=()=>zone==='local'?zoneName():zones[zone];
 function monthsOf(v){
  return new Set(v.rows.flatMap(r=>[r.abstract,r.full]).filter(future).map(x=>dateLabel(x).slice(0,7)))
 }
 function monthsBar(source){
  if(year)return '';
  const start=parts(Date.now()).slice(0,7);
  const counts=new Map();
  for(const v of source)for(const k of monthsOf(v))counts.set(k,1+(counts.get(k)||0));
  const span=Array.from({length:12},(_,i)=>{
   const t=new Date(start+'-01T00:00:00Z');t.setUTCMonth(t.getUTCMonth()+i);return t.toISOString().slice(0,7)
  });
  const peak=Math.max(1,...counts.values());
  return `<div class="ddl-year"><div class="ddl-year-label"><strong>未来一年</strong><small>按截止月份筛选</small></div><div class="ddl-months">${span.map((k,i)=>{
   const n=counts.get(k)||0;
   const cap=(i===0||k.endsWith('-01')?k.slice(2,4)+'年':'')+Number(k.slice(-2))+'月';
   return `<button type="button" class="ddl-month ${k===month?'chosen':''}" data-do="ddlMonth" data-v="${k}" ${n||month===k?'':'disabled'} aria-pressed="${k===month}" title="${k} · ${n} 个投稿目标"><span>${cap}</span><i><b style="height:${Math.max(9,100*n/peak)}%"></b></i><strong>${n||'–'}</strong></button>`
  }).join('')}</div></div>`
 }
 function tabs(){
  return [['saved','我的关注',saved.size],['conf','会议',base.conferences.length],['journal','期刊',base.journals.length]].map(([id,name,n])=>
   btn('ddlTab',id==='saved'?'DdlStar':'',name+'<small>'+n+'</small>',tab===id?'is-on':'',id)).join('')
 }
 function renderList(){
  if(!$('#ddl-list')||!base)return;
  $('#ddl-tabs').innerHTML=tabs();
  const noSaved=tab==='saved'&&!saved.size;
  $('.ddl-filters').hidden=$('#ddl-month-strip').hidden=$('#ddl-headline').hidden=noSaved;
  $('[data-do=ddlBundle]').disabled=!saved.size;
  if(noSaved){
   $('#ddl-list').innerHTML=empty('DdlStar','还没有关注的会议或期刊','点击会议或期刊名称旁的星标，首页就会显示它的投稿日程。',
    '<div class="row">'+btn('ddlTab','','浏览会议','primary','conf')+btn('ddlTab','','浏览期刊','','journal')+'</div>');
   rollAt=Date.now()+60000;syncLabel();return
  }
  const source=items.filter(match);
  const rows=source.map(choose).filter(x=>x&&scoped(x));
  const priorities={live:0,pending:1,rolling:2,closed:3};
  rows.sort((a,b)=>{
   const name=a.key.localeCompare(b.key);
   if(sort==='name')return name;
   if(sort==='ccf'&&a.rank!==b.rank)return a.rank.localeCompare(b.rank);
   if(sort==='rate')return (b.rates[0]?.value||0)-(a.rates[0]?.value||0)||name;
   return priorities[a.state]-priorities[b.state]||sortAt(a.deadline)-sortAt(b.deadline)||name
  });
  $('#ddl-month-strip').innerHTML=monthsBar(source);
  const display=month?' · '+month.replace('-',' 年 ')+' 月':'';
  const clearing=month||topic||rank||year||scope||text||sort!=='time';
  $('#ddl-headline').innerHTML=`<span>共 <b>${rows.length}</b> 项${display}　<span class="ddl-live">${rows.filter(x=>x.state==='live').length} 项倒计时中</span></span>${clearing?btn('ddlReset','','清除筛选','link'):''}`;
  $('#ddl-list').innerHTML=rows.length?`<div class="ddl-thead"><span>${tab==='conf'?'会议':tab==='journal'?'期刊':'投稿目标'} / CCF</span><span>摘要截止</span><span>全文截止</span><span>下一节点倒计时</span><span>历史录用率</span><span>链接</span></div>`+rows.map(entry).join(''):
   empty('DdlCalendar','没有符合条件的结果','试试其他关键词、领域或届次。',btn('ddlReset','','重置筛选'));
  const upcoming=items.flatMap(v=>v.rows.flatMap(r=>[r.abstract,r.full])).filter(d=>typeof d==='number'&&d>Date.now());
  rollAt=Math.min(Date.now()+60000,...upcoming);
  syncLabel()
 }
 function syncLabel(){
  if(!$('#ddl-sync'))return;
  const label=updateAt?'会议数据更新于 '+parts(updateAt).slice(5).replace('-','/'):'内置日程 · '+base.asOf;
  $('#ddl-sync').textContent=loading?'正在核对会议数据…':failed?'在线更新未完成 · '+label:label;
  const refresh=$('[data-do=ddlRefresh]');if(refresh)refresh.disabled=loading
 }
 function view(){
  if(!base||page!=='deadlines')return;
  const years=[...new Set(items.filter(x=>x.kind==='conf').flatMap(x=>x.rows.map(r=>r.year)))].sort((a,b)=>b-a);
  const sel=(id,name,list,val)=>`<select id="ddl-${id}" aria-label="${name}">${options(list,val)}</select>`;
  $('#content').innerHTML=`<div class="ddl-page">
   <div class="ddl-mainbar"><div id="ddl-tabs"></div><div class="ddl-tools">
    ${sel('zone','显示时区',Object.entries(zones),zone)}
    ${ib('ddlRefresh','RefreshCw','更新会议数据')}
    ${btn('ddlBundle','Download','导出关注','ddl-bundle','','导出关注的未来节点为日历文件')}
   </div></div>
   <div class="ddl-filters">
    <label class="ddl-search">${ic('Search')}<input id="ddl-search" type="search" value="${esc(text)}" aria-label="搜索会议与期刊" placeholder="搜索简称、全称或方向" autocomplete="off"></label>
    ${sel('topic','研究方向',[['','全部方向'],...Object.entries(topics)],topic)}
    ${sel('rank','CCF 等级',[['','全部等级'],['A','CCF A'],['B','CCF B']],rank)}
    ${tab==='journal'?'':sel('year','会议届次',[['','最新届次'],...years.map(y=>[y,y+' 届'])],year)}
    ${sel('scope','截止状态',[['','全部状态'],['fresh','可准备新稿'],['live','有倒计时'],['30','30 天内'],...(tab!=='conf'?[['rolling','常年投稿']]:[]),...(tab!=='journal'?[['pending','待公布'],['closed','已截止']]:[])],scope)}
    ${sel('sort','排序方式',[['time','截止时间 ↑'],['ccf','CCF 等级'],['rate','录用率 ↓'],['name','名称 A–Z']],sort)}
   </div>
   <div id="ddl-month-strip"></div>
   <div class="ddl-subhead"><div id="ddl-headline"></div><small id="ddl-sync"></small></div>
   <section id="ddl-list" class="box" aria-label="投稿日程"></section>
   <footer class="ddl-foot"><span>日期按${esc(zoneTitle())}显示。仅公布日期的节点保留原日。点击名称查看轮次、来源与录用口径。星标保存在此浏览器。期刊征稿信息核对于 ${base.asOf}。</span>
   <span>${link('https://www.ccf.org.cn/Academic_Evaluation/By_category/','CCF 第七版')} · ${link('https://github.com/ccfddl/ccf-deadlines','CCFDDL')} · <a href="./CCFDDL-LICENSE.txt" target="_blank" rel="noopener">MIT 许可</a>　请以当届官网为准。</span></footer>
  </div>`;
  $('#ddl-search').oninput=e=>{text=e.target.value;month='';renderList()};
  for(const [k,fn] of Object.entries({topic:x=>topic=x,rank:x=>rank=x,scope:x=>scope=x,year:x=>year=x,sort:x=>sort=x,zone:x=>{zone=x;save('deck.ddl.zone',zone)}})){
   const el=$('#ddl-'+k);
   if(el)el.onchange=()=>{
    fn(el.value);if(k!=='sort')month='';
    if(k==='zone')view();else renderList()
   }
  }
  renderList();clearInterval(clockId);clockId=setInterval(tick,1000)
 }
 function tagged(r){
  const plain=r.special?r.round:r.year?r.year+' · '+r.round:r.round;
  const mark=r.official?'官网核对':r.full?'CCFDDL 汇总':'待公布';
  const lines=[['摘要截止',r.abstract],['全文截止',r.full],['ARR 承诺',r.commit]].filter(a=>a[1]);
  return `<section class="ddl-round"><div class="ddl-between"><strong>${esc(plain)}</strong>${link(r.link,mark)}</div>
   ${lines.map(([name,val])=>`<div class="ddl-line"><span>${name}</span><b>${dateLabel(val)}${dateOnly(val)?' · 时刻未公布':''}</b>
     <small>${future(val)?dateOnly(val)?'日期待核时':'<span data-ddl-time="'+val+'">'+countdown(val)+'</span>':'已截止'}</small></div>`).join('')}
   ${!lines.length?'<p class="sub">投稿日程尚未公布</p>':''}
   ${r.note?'<p class="ddl-note">'+esc(r.note)+'</p>':''}</section>`
 }
 function detail(uid){
  const v=items.find(x=>x.uid===uid);
  const x=v&&choose(v);if(!x)return;
  const row=x.row,conf=x.kind==='conf';
  const selected=v.rows.filter(r=>!conf||r.year===row.year);
  const history=conf?v.rows.filter(r=>r.year!==row.year):[];
  const upcoming=selected.filter(r=>[r.abstract,r.full,r.commit].some(future));
  const fields=selected.filter(r=>r.place&&r.place!=='TBD'||r.date&&r.date!=='TBD')[0];
  const source=v.rates.map(r=>`<div class="ddl-stat"><div><strong>${esc(r.year||'期刊')} · ${Number(r.value).toFixed(2).replace(/0$/,'')}%</strong><small>${esc(r.label)}${r.accepted&&r.submitted?' · '+Number(r.accepted).toLocaleString()+' / '+Number(r.submitted).toLocaleString():''}</small></div>${link(r.source,'来源')}</div>`).join('');
  show(v.key+(conf?' '+row.year:''),`<div class="ddl-detail">
   <div class="ddl-between"><span class="ddl-grade"><em class="ddl-rank ${v.rank}">CCF ${v.rank}</em>${esc(v.topics.map(t=>topics[t]).join(' · '))}</span>${star(v)}</div>
   <p class="ddl-fullname">${esc(v.title)}</p>
   ${fields?'<p class="ddl-note">'+esc([fields.date,fields.place].filter(z=>z&&z!=='TBD').join(' · '))+'</p>':''}
   ${v.note?'<p class="ddl-note">'+esc(v.note)+'</p>':''}
   <div class="ddl-actions">${link(conf?row.site:v.link,conf?'会议官网':'期刊官网')}${upcoming.length?btn('ddlExport','Download','加入日历','',v.uid):''}</div>
   <h3>${conf?'投稿节点':'常规投稿 · '+esc(v.mode)}</h3>
   <p class="ddl-note">${esc(zoneTitle())}${conf&&row.zone?' · 原始时区 '+esc(row.zone):''}。${conf?'未单列摘要时，请查阅当届投稿要求。':'特刊和期刊赛道各有独立截止日期。'}</p>
   ${selected.map(tagged).join('')}
   <h3>历史录用率</h3>
   ${source||'<p class="ddl-note">暂无可核实的公开录用率。</p>'}
   ${history.length?'<details><summary>其他届次与轮次</summary>'+history.map(tagged).join('')+'</details>':''}
   <p class="ddl-note">${conf?'CCF 等级按正式长文展示。各届录用率的分母可能不同。':'仅展示已核实的历史数据。'}日期与录用率均以原始来源为准。</p>
  </div>`,true)
 }

 function exportCalendar(uid){
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//GPU Deck//Submission Calendar//ZH','CALSCALE:GREGORIAN'];
  const utc=t=>new Date(t).toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
  const clean=s=>String(s).replace(/\\/g,'\\\\').replace(/[\r\n]+/g,'\\n').replace(/[;,]/g,'\\$&');
  const used=new Set();
  for(const v of items){
   if(uid?uid!==v.uid:!saved.has(v.uid))continue;
   const focus=uid?choose(v)?.row.year:null;
   for(const r of v.rows){
    if(focus&&r.year!==focus)continue;
    for(const [tag,t] of [['摘要截止',r.abstract],['全文截止',r.full],['ARR 承诺',r.commit]]){
     if(!future(t))continue;
     const id=encodeURIComponent([v.uid,r.year,r.round,tag,t].join('-'))+'@gpu-deck';
     if(used.has(id))continue;
     used.add(id);
     const allDay=dateOnly(t);
     lines.push('BEGIN:VEVENT','UID:'+id,'DTSTAMP:'+utc(Date.now()),
      allDay?'DTSTART;VALUE=DATE:'+t.replace(/-/g,''):'DTSTART:'+utc(t),
      'SUMMARY:'+clean([v.key,r.year,r.round,tag].filter(Boolean).join(' ')),
      'DESCRIPTION:'+clean((allDay?'仅公布日期，请核实具体时区。':'')+(r.note||'')+' '+safe(r.link)),
      'URL:'+safe(r.link),'END:VEVENT')
    }
   }
  }
  if(!used.size)return toast('没有可导出的未来节点，请先关注有排期的会议或期刊。');
  lines.push('END:VCALENDAR');
  const encoder=new TextEncoder();
  const fold=line=>{
   let res='',bytes=0;
   for(const c of line){
    const len=encoder.encode(c).length;
    if(bytes+len>74){res+='\r\n ';bytes=1}
    res+=c;bytes+=len
   }
   return res
  };
  const file=new Blob([lines.map(fold).join('\r\n')+'\r\n'],{type:'text/calendar;charset=utf-8'});
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download='GPU-Deck-'+(uid||'saved')+'.ics';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  toast('已导出 '+used.size+' 个未来节点，日程变化后请重新导出。')
 }
 function handle(a,v){
  if(a==='ddlOpen')return detail(v);
  if(a==='ddlSave'){
   if(saved.has(v))saved.delete(v);else saved.add(v);
   if(!save('deck.ddl.saved',[...saved]))toast('请允许此网页使用本地存储。');
   if(dlg&&$('#panel .ddl-star'))$('#panel .ddl-star').outerHTML=star(items.find(x=>x.uid===v));
   return renderList()
  }
  if(a==='ddlExport'||a==='ddlBundle')return exportCalendar(a==='ddlExport'?v:'');
  if(a==='ddlRefresh')return refreshFeed(true);
  if(a==='ddlMonth'){month=month===v?'':v;scope='';$('#ddl-scope').value='';return renderList()}
  if(a==='ddlTab'||a==='ddlReset'){
   reset(a==='ddlTab'?v:tab);view()
  }
 }
 async function download(url){
  const r=await fetch(url,{credentials:'omit',cache:'no-cache',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(16000)});
  if(!r.ok)throw Error('日程数据不可用');
  const raw=await r.text();
  if(raw.length>5000000)throw Error('日程数据过大');
  return JSON.parse(raw)
 }
 async function refreshFeed(force=false){
  if(!base||loading)return;
  loading=true;lastAttempt=Date.now();syncLabel();
  try{
   const [conf,acc]=await Promise.all([download(urlBase+'allconf.json'),download(urlBase+'allacc.json').catch(()=>null)]);
   const feed=buildFeed(conf,acc);
   if(!acc){
    const old=read(cacheKey,null);
    for(const k of Object.keys(feed.entries))feed.entries[k].rates=old?.entries?.[k]?.rates||[]
   }
   compile(feed);save(cacheKey,feed);failed=false;
   if(force)toast(acc?'已更新会议与录用率数据':'会议已更新，录用率沿用已有数据。');
  }catch{
   failed=true;
   if(force)toast('在线更新未完成，保留当前日程。')
  }finally{
   loading=false;
   if(page==='deadlines'&&!dlg&&$('#ddl-list')){
    const years=new Set(items.filter(v=>v.kind==='conf').flatMap(v=>v.rows.map(r=>r.year)));
    if($('#ddl-year')&&$('#ddl-year').length!==years.size+1)view();else renderList()
   }else syncLabel()
  }
 }
 async function start(){
  if(!base){
   $('#content').innerHTML='<div class="box sub">正在读取投稿日程…</div>';
   try{
    base=await download('./deadlines.json?v=1.3.0');
    const cache=read(cacheKey,null);
    try{compile(cache?.entries?cache:null)}catch{compile(null)}
   }catch{
    base=null;
    if(page==='deadlines')$('#content').innerHTML=empty('DdlCalendar','日程加载失败','请检查网络后重新加载。',btn('retry','RefreshCw','重试'));
    return
   }
  }
  if(page!=='deadlines')return;
  view();
  if(Date.now()-Math.max(updateAt,lastAttempt)>DAY)refreshFeed()
 }
 return {start,handle,reset}
})();


