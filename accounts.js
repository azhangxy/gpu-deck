'use strict';

// Loaded before app.js. Read the active session only when rendering or handling an action.
function acctList(){
  return Array.isArray(info.accounts) ? info.accounts : [];
}

function acctTime(seconds){
  if(!Number.isFinite(seconds) || seconds <= 0) return '';
  const d = new Date(seconds * 1000);
  if(!Number.isFinite(d.getTime())) return '';
  const two = n => String(n).padStart(2,'0');
  const year = d.getFullYear() === new Date().getFullYear() ? '' : d.getFullYear() + ' 年 ';
  return year + (d.getMonth()+1) + ' 月 ' + d.getDate() + ' 日 ' + two(d.getHours()) + ':' + two(d.getMinutes());
}

function acctDuration(seconds){
  const m = Math.ceil(Math.abs(seconds)/60);
  if(m < 1) return '不到 1 分钟';
  if(m < 60) return m + ' 分钟';
  if(m < 1440) return Math.floor(m/60) + ' 小时' + (m%60 ? ' ' + (m%60) + ' 分钟' : '');
  return Math.floor(m/1440) + ' 天' + (Math.floor(m%1440/60) ? ' ' + Math.floor(m%1440/60) + ' 小时' : '');
}

function acctWindow(w, now, manual, stale, extra){
  const unit = String(w.unit || '');
  const counted = Number.isFinite(w.remaining) && w.remaining >= 0;
  const total = unit === '%' ? 100 : w.total;
  const ratio = counted && Number.isFinite(total) && total > 0 ? w.remaining / total : null;
  const reset = acctTime(w.reset);
  const expired = reset && w.reset <= now;
  const tone = expired || stale ? 'old' : w.remaining === 0 ? 'none' : ratio !== null && ratio <= .2 ? 'low' : '';
  const number = v => {
    const percent=unit==='%';
    if(v>0 && v<(percent ? .1 : .0001))return percent ? '&lt;0.1' : '&lt;0.0001';
    if(percent && v<100 && v>99.9)return '&gt;99.9';
    return v.toLocaleString('zh-CN',{maximumFractionDigits:percent?1:4});
  };
  const measured = counted ? '<b>' + number(w.remaining) + '</b>' +
    (unit === '%' ? '<b>%</b>' : (ratio !== null ? ' / ' + number(total) : '') + ' ' + esc(unit)) : '未提供';
  const width = Math.min(100, Math.max(0, ratio * 100));
  const meter = ratio === null ? '' : '<div class="meter acct-meter" aria-hidden="true"><i style="width:' + width + '%"></i></div>';
  const next = !reset ? (extra?'':'未提供重置时间') : expired ? (manual ? '已到重置时间，请更新记录' : '已到重置时间，等待新数据') :
    acctDuration(w.reset-now) + '后重置';
  return `<section class="acct-window ${tone}">
    <div class="acct-window-top"><strong>${esc(w.name || '额度')}</strong>
      <span class="acct-data"><span class="acct-type">${expired || stale ? '上次剩余' : '剩余'}</span>${measured}</span>
    </div>
    ${meter}
    ${next ? '<div class="acct-reset"><span>'+next+'</span>'+(reset?'<span>'+reset+'</span>':'')+'</div>' : ''}
  </section>`;
}

function acctState(account, now){
  const {status,manual,updated,updating} = account;
  const delayed = !manual && updated && now-updated > 15*60;
  const stale = !!(info.accountsOffline || delayed || (!manual && ['missing','error','signedOut'].includes(status)));
  let message = '';
  if(status === 'signedOut') message = '请在工作站登录此服务。';
  else if(status === 'missing') message = '工作站暂未检测到可用的账号数据。';
  else if(status === 'error') message = '本次读取失败，稍后会自动重试。';
  else if(delayed && !info.accountsOffline) message = '超过 15 分钟未更新，请检查工作站连接。';
  else if((updating || status === 'loading') && !updated) message = '正在读取套餐与额度…';
  return {message,stale};
}

function acctCard(account, now){
  const {id,provider,label,plan,planSource,manual,updated,updating,status} = account;
  const {message,stale} = acctState(account,now);
  const groups = (Array.isArray(account.groups) ? account.groups : []).filter(g=>g?.windows?.length);
  const editable = desktop && !manual && !updating && status==='ok' && (!plan || ['manual','verified'].includes(planSource));
  const badge = plan ? `<span class="pill good acct-plan">${esc(plan)}</span>` : '<span class="pill">套餐未提供</span>';
  const source = manual ? '手动记录' : planSource === 'manual' ? '套餐手填' : planSource === 'verified' ? '已核对' : '';
  const controls = !desktop ? '' : manual ?
    ib('acctEdit','Pencil','编辑账号',id)+ib('acctRemove','Trash2','移除账号',id) :
    editable ? (plan ? ib('acctPlan','Pencil','编辑套餐',id) : btn('acctPlan','Plus','补充套餐','link',id)) : '';
  const parts = groups.map(g=>`<div class="acct-group">
      ${g.name ? '<h4>' + esc(g.name) + '</h4>' : ''}
      ${g.windows.map(w=>acctWindow(w,now,manual,stale,g.name==='额外权益')).join('')}
    </div>`).join('');
  const changed = acctTime(updated);
  const footer = !info.accountsOffline && (updating || status === 'loading') ? '正在更新…' :
    changed ? (manual ? '记录于 ' : '更新于 ') + changed : '尚未更新';
  return `<article class="box acct-card">
    <div class="acct-heading">
      <div class="grow"><h3>${esc(provider || '其他服务')}</h3>
        ${label ? '<div class="acct-label">' + esc(label) + '</div>' : ''}</div>
      <div class="acct-tags">${badge}${source ? '<small' + (planSource === 'verified' ? ' title="已在桌面端核对套餐，套餐变化后请手动修改。"' : '') + '>' + source + '</small>' : ''}</div>
    </div>
    ${message ? '<p class="acct-message">' + message + '</p>' : ''}
    ${parts || (!message ? '<p class="acct-message">暂未提供可用额度。</p>' : '')}
    <div class="acct-foot">
      <small>${footer}</small>
      ${controls ? '<span class="acct-controls">' + controls + '</span>' : ''}
    </div></article>`;
}

function accountView(){
  const rows = acctList();
  const updating = rows.some(a=>a.updating || a.status === 'loading');
  const now = Date.now()/1000;
  const notice = (desktop ? '' : '只读 · ') + '登录账号的额度每 5 分钟自动更新';
  const controls = desktop ? `<div class="acct-actions">
    <button type="button" data-do="acctRefresh" ${updating ? 'disabled' : ''}>${ic('RefreshCw')}${updating ? '更新中' : '刷新额度'}</button>
    ${btn('acctAdd','Plus','添加账号','primary')}</div>` : '';
  return `<div class="acct-page">
    <div class="acct-toolbar"><div class="row sub">${ic('Clock3')}${notice}</div>${controls}</div>
    ${info.accountsOffline ? '<p class="note acct-offline">工作站暂未同步，账号数据可能已过期。</p>' : ''}
    ${rows.length ? '<div class="acct-grid">' + rows.map(a=>acctCard(a,now)).join('') + '</div>' :
      '<div class="box">' + empty('Users','暂无账号数据',desktop ? '请在工作站登录服务，或手动添加账号。' : '正在等待工作站同步账号摘要。') + '</div>'}
    <p class="acct-help">额度条表示剩余比例。重置时间按本设备的时区显示。</p>
  </div>`;
}

function acctInput(name, value, attrs=''){
  return `<input name="${name}" autocomplete="off" value="${esc(value)}" ${attrs}>`;
}

function acctEditRecord(account){
  const a = account || {};
  const w = a.groups?.[0]?.windows?.[0] || {};
  const time = new Date(w.reset * 1000);
  const reset = acctTime(w.reset) ? new Date(time.getTime()-time.getTimezoneOffset()*60000).toISOString().slice(0,16) : '';
  const label = account ? '账号标识 · 留空保留原标识' : '账号标识 · 可选';
  const html = [
    '<p class="note">手动记录只保存套餐和额度。邮箱会自动脱敏，请勿输入密码、令牌或密钥。</p>',
    field('服务名称',acctInput('provider',a.provider,'maxlength="48" required placeholder="例如 Claude"')),
    field(label,acctInput('label','','maxlength="150" placeholder="昵称或邮箱"')),
    field('套餐',acctInput('plan',a.plan,'maxlength="60" placeholder="例如 Pro"')),
    field('额度窗口',acctInput('name',w.name,'maxlength="48" placeholder="例如 每周额度"')),
    '<div class="formgrid">' +
      field('剩余量',acctInput('remaining',w.remaining,'type="number" required min="0" step="any" placeholder="0"')) +
      field('单位',acctInput('unit',w.unit || '%','required maxlength="12" placeholder="%、次、积分"')) +
    '</div>',
    field('总量 · 可选',acctInput('total',w.total,'type="number" min="0" step="any" placeholder="未知时留空"')),
    field('下次重置时间 · 可选',acctInput('reset',reset,'type="datetime-local"')),
  ].join('');
  show(account ? '编辑账号' : '添加账号',form('<div class="stack acct-form">'+html+'</div>'));
  const f = $('#modalform');
  const unit = f.elements.unit, total = f.elements.total;
  let savedTotal=w.unit==='%'?'':total.value;
  const updateTotal = ()=>{
    const percent = unit.value.trim() === '%';
    if(percent && !total.disabled){
      if(!w.unit || w.unit!=='%' || total.value!=='100')savedTotal=total.value;
      total.value='100';
    }
    if(!percent && total.disabled)total.value=savedTotal;
    total.disabled = percent;
    total.placeholder = percent ? '100' : '未知时留空';
  };
  unit.oninput = updateTotal;
  updateTotal();
  submit(async values=>{
    const {provider,label,plan,name,unit} = Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v.trim()]));
    const remaining = Number(values.remaining);
    const total = unit === '%' ? 100 : values.total ? Number(values.total) : null;
    if(!provider || !unit) throw Error('请填写服务名称和单位。');
    if(!Number.isFinite(remaining) || remaining<0) throw Error('请填写有效的剩余量。');
    if(total!==null && (!Number.isFinite(total) || total<=0 || remaining>total)) throw Error('总量须大于零，且不能小于剩余量。');
    const reset = values.reset ? Math.floor(new Date(values.reset).getTime()/1000) : null;
    if(reset!==null && (!Number.isFinite(reset)||reset<=0)) throw Error('请检查重置时间。');
    await action('accountUpsert',{id:a.id || '',provider,label,plan,name:name || '额度',remaining,total,unit,reset});
    toast(account ? '记录已更新' : '已添加账号');
  });
}

async function accountHandle(a,v){
  if(!desktop) return toast('请在工作站管理账号。');
  if(a === 'acctRefresh'){
    if(acctList().some(item=>item.updating || item.status==='loading'))return;
    const button = $('[data-do="acctRefresh"]');
    if(button) button.disabled=true;
    try{
      await action('accountRefresh',{});
      toast('正在刷新自动采集的额度');
      await refresh(true);
    }finally{ if(button?.isConnected) button.disabled=false }
    return;
  }
  if(a === 'acctAdd')return acctEditRecord();
  const row = acctList().find(item=>item.id===v);
  if(!row) return toast('账号记录已变化，请刷新页面。');
  if(a === 'acctEdit' && row.manual) return acctEditRecord(row);
  if(a === 'acctRemove' && row.manual){
    return confirmAction('移除账号','确定移除「'+row.provider+'」的手动记录？此操作不会影响原服务。',async()=>{
      await action('accountRemove',{id:v});
      toast('已移除记录');
    });
  }
  if(a === 'acctPlan' && !row.manual && (!row.plan || ['manual','verified'].includes(row.planSource))){
    show(row.plan?'编辑套餐':'补充套餐',form(field(esc(row.provider)+' 的套餐',acctInput('plan',row.plan,'maxlength="60" placeholder="仅填写套餐名"')) +
      '<p class="note">此操作只修改工作台的套餐标注，额度仍自动采集。清空后可取消标注。</p>'));
    submit(async values=>{
      const current=acctList().find(item=>item.id===v);
      if(!current || current.label!==row.label || current.status!=='ok' || current.updating)
        throw Error('账号状态有变化，请关闭后重新核对。');
      await action('accountPlan',{id:v,plan:values.plan.trim()});
      toast('已更新套餐标注');
    });
  }
}
