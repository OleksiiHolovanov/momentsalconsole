'use strict';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,d=0)=>Number(v||0).toLocaleString('en-US',{maximumFractionDigits:d});
const STORAGE_PREFIX='momentalconsole:v2:';
function read(k,f){try{return JSON.parse(localStorage.getItem(STORAGE_PREFIX+k))??f}catch{return f}}
function save(k,v){try{localStorage.setItem(STORAGE_PREFIX+k,JSON.stringify(v))}catch{toast('Your browser does not allow saving settings.')}}
const DEFAULT_GROUPS=[{id:'projects',name:'My projects'},{id:'clients',name:'Clients'},{id:'commerce',name:'Online stores'}];
const sessions=new Map();
let currentAccount=null,authGeneration=0,loadController=null,accountError='',loadedRange=null,loadingState=null;
function persistSessions(){if(currentAccount)save('last-account',{id:currentAccount.id,email:currentAccount.email,name:currentAccount.name});try{sessionStorage.setItem(STORAGE_PREFIX+'sessions',JSON.stringify({activeId:currentAccount?.id||null,demo,accounts:[...sessions.values()].map(({id,email,name,token,expires})=>({id,email,name,token:expires>Date.now()?token:null,expires}))}))}catch{toast('Your browser does not allow saving this tab’s session.')}}
function bootstrap(){let saved;try{saved=JSON.parse(sessionStorage.getItem(STORAGE_PREFIX+'sessions'))}catch{}
  if(saved&&Array.isArray(saved.accounts)){for(const a of saved.accounts)if(typeof a.id==='string'&&typeof a.email==='string'&&Number.isFinite(a.expires)){sessions.set(a.id,{...a,token:a.expires>Date.now()&&typeof a.token==='string'?a.token:null,sites:[]})}
    const account=sessions.get(saved.activeId);if(account&&!saved.demo){activateAccount(account);return}}
  const remembered=read('last-account',null);if(remembered?.id&&remembered?.email){const account={...remembered,token:null,expires:0,sites:[]};sessions.set(account.id,account);activateAccount(account);return}
  setupDemo();
}
function workspaceKey(name){return 'workspace:'+ (demo?'demo':currentAccount?.id||'signed-out')+':'+name}
function persistWorkspace(){save(workspaceKey('groups'),groups);save(workspaceKey('assignments'),assignments);save(workspaceKey('sheet-assignments'),sheetAssignments)}
function restoreWorkspace(){groups=read(workspaceKey('groups'),demo?DEFAULT_GROUPS.map(g=>({...g})):[]);assignments=read(workspaceKey('assignments'),{});sheetAssignments=demo?{}:read(workspaceKey('sheet-assignments'),{});sheetError='';active='all';$('#search').value='';const charts=read(workspaceKey('chart-metrics'),null);selectedMetrics=new Set(charts?.main?.filter(k=>labels[k])||['clicks']);if(!selectedMetrics.size)selectedMetrics.add('clicks');siteMetrics=charts?.sites||{};if(catalogActive())applySavedCatalog()}
function cancelPending(){loadingState=null;loadedRange=null;accountError='';loadGeneration++;reportGeneration++;authGeneration++;loadController?.abort();loadController=null;busy=false;setLoading(false);if($('#modal').open)$('#modal').close()}
function setLoading(loading){$('#refresh').disabled=loading;document.querySelectorAll('#period,#device,[data-type]').forEach(el=>el.disabled=loading);$('#refresh').textContent=loading?'Loading…':'↻ Refresh'}
let groups=DEFAULT_GROUPS.map(g=>({...g}));
let sheetAssignments={},sheetError='',demo=true,assignments={},token=null,expires=0,sites=[],data={},active='all',metric='clicks',type='web',busy=false,reportGeneration=0,loadGeneration=0;
const names=[['momental.agency','projects',1420],['designjournal.ru','projects',890],['nordic-store.com','commerce',1100],['urbanliving.ru','clients',540],['travelnotes.ru','clients',710],['botanica.shop','commerce',360]];
const labels={clicks:'Clicks',impressions:'Impressions',ctr:'Average CTR',position:'Average position'};
const iso=d=>d.toISOString().slice(0,10);
let customRange=read('custom-range',null),previousPeriod='28';
function dates(){let end=new Date();end.setUTCDate(end.getUTCDate()-3);let start,n;
  if($('#period').value==='custom'&&customRange){start=new Date(customRange.start+'T00:00:00Z');end=new Date(customRange.end+'T00:00:00Z');n=Math.round((end-start)/86400000)+1}
  else{n=Number($('#period').value)||28;start=new Date(end);start.setUTCDate(end.getUTCDate()-n+1)}
  let pe=new Date(start);pe.setUTCDate(pe.getUTCDate()-1);let ps=new Date(pe);ps.setUTCDate(pe.getUTCDate()-n+1);return{start:iso(start),end:iso(end),ps:iso(ps),pe:iso(pe),n}}
function chooseDates(){const d=dates();modal('Custom date range',`<label for="date-start">Start date (YYYY-MM-DD)</label><input type="text" inputmode="numeric" placeholder="YYYY-MM-DD" maxlength="10" id="date-start" value="${customRange?.start||d.start}"><label for="date-end">End date (YYYY-MM-DD)</label><input type="text" inputmode="numeric" placeholder="YYYY-MM-DD" maxlength="10" id="date-end" value="${customRange?.end||d.end}"><p>Compared with the preceding period of equal length. Google may not have finalized data for the most recent days.</p><button class="button primary" id="apply-dates">Apply</button>`)}
function applyDates(){const start=$('#date-start').value.trim(),end=$('#date-end').value.trim();const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&iso(new Date(s+'T00:00:00Z'))===s;if(!validDate(start)||!validDate(end)||start>end||end>iso(new Date())){toast('Choose a valid range: the start must precede or match the end, and the end cannot be in the future.');return}if((new Date(end)-new Date(start))/86400000>490){toast('Choose a range of up to 491 days.');return}customRange={start,end};save('custom-range',customRange);$('#period').value='custom';previousPeriod='custom';$('#modal').close();load()}
function demoRows(seed,start,end,previous=false){let a=[],d=new Date(start),last=new Date(end),i=0;while(d<=last){const t=d.getTime()/86400000;let f=1+Math.sin(t*.8+seed)*.15+Math.sin(t*.21)*.14;const mode=type==='all'?1.35:type==='web'?1:type==='image'?.21:type==='video'?.06:.03,filters=($('#device').value?.58:1);let clicks=Math.round(seed*f*mode*filters*(previous?.83:1));const impressions=Math.round(clicks*(19+Math.sin(t*.2)*3));a.push({keys:[iso(d)],clicks,impressions,ctr:clicks/impressions,position:8.2+Math.sin(t*.09+seed)*1.3});d.setUTCDate(d.getUTCDate()+1);i++}return a}
function setupDemo(){cancelPending();demo=true;currentAccount=null;token=null;expires=0;data={};save('last-account',null);restoreWorkspace();persistSessions();sites=names.map(([name,group,seed])=>({siteUrl:'https://'+name+'/',permissionLevel:'siteOwner',name,seed,defaultGroup:group}));load()}
function visible(){return sites.filter(s=>active==='all'||groupFor(s)===active)}
function groupFor(s){return (!demo?sheetAssignments[s.siteUrl]:undefined)??assignments[(demo?'demo:':'live:')+s.siteUrl]??s.defaultGroup??''}

const SHEETS_SCOPE='https://www.googleapis.com/auth/spreadsheets.readonly';
function sheetSource(){return read(workspaceKey('sheet-source'),'')}
function spreadsheetId(value){const s=String(value||'').trim();return s.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]+)(?:[/?#]|$)/)?.[1]||(/^[A-Za-z0-9_-]{20,}$/.test(s)?s:'')}
function normalizedDomain(value){
 const raw=String(value||'').trim().replace(/^sc-domain:/i,'');
 if(!raw||/[\s@\\]/.test(raw))return '';
 try{const u=new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw);
 const host=u.hostname.toLowerCase().replace(/^www\./,'').replace(/\.$/,'');
 return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(host)&&/[a-z]/.test(host.split('.').at(-1))?host:''}catch{return ''}
}
function parseDomainGroups(rows,prefix=''){
 if(String(rows?.[0]?.[0]||'').trim().toLowerCase()!=='domain')throw new Error('Expected Domain in cell A1 on both sheets.');
 const result=new Map();let group='';
 for(const row of rows.slice(1)){
  const value=String(row?.[0]||'').trim();if(!value)continue;
  if(/^inbox\s+e-?mail$/i.test(value))break;
  const domain=normalizedDomain(value);
  if(domain){if(group&&!result.has(domain))result.set(domain,prefix+group);continue}
  if(/^[\p{L}][\p{L}\p{N} &()/-]{0,59}$/u.test(value))group=value;
 }
 return result;
}

function savedCatalog(){return read('domain-group-catalog',null)}
function catalogActive(){return !demo&&!!currentAccount&&!!savedCatalog()}
function validateCatalog(payload){
 if(payload?.version!==1||!payload.groups||typeof payload.groups!=='object'||Array.isArray(payload.groups))throw new Error('Invalid group file. Expected version 1 and a groups object.');
 const groups=Object.entries(payload.groups),seen=new Set(),clean=Object.create(null);
 if(!groups.length||groups.length>500)throw new Error('Expected between 1 and 500 groups.');
 for(const [name,domains] of groups){
  if(!name.trim()||name.length>60||name!==name.trim()||!Array.isArray(domains))throw new Error('Invalid group name or domain list.');
  clean[name]=[];
  for(const raw of domains){
   const domain=typeof raw==='string'?normalizedDomain(raw):'';
   if(!domain)throw new Error('Invalid domain in group '+name+'.');
   if(!seen.has(domain)){seen.add(domain);clean[name].push(domain)}
  }
 }
 if(!seen.size)throw new Error('No domains found; existing groups were not changed.');
 return {version:1,groups:clean};
}
function applySavedCatalog(){
 if(!catalogActive())return false;
 const catalog=savedCatalog(),index=new Map();
 groups=Object.entries(catalog.groups).map(([name,domains])=>{const id='sheet:'+name;for(const domain of domains)index.set(domain,id);return{id,name,sheetManaged:true}});
 assignments={};sheetAssignments={};
 for(const site of sites){const id=index.get(normalizedDomain(site.siteUrl));if(id)sheetAssignments[site.siteUrl]=id}
 if(active!=='all'&&!groups.some(g=>g.id===active))active='all';
 sheetError='';persistWorkspace();return true;
}
function installCatalog(payload){
 const clean=validateCatalog(payload);
 save('domain-group-catalog',clean);
 if(JSON.stringify(savedCatalog())!==JSON.stringify(clean))throw new Error('Could not save groups in browser storage.');
 applySavedCatalog();
 return Object.keys(clean.groups).length;
}
function applySheetGroups(first,second){
 const index=parseDomainGroups(first),pbn=parseDomainGroups(second,'PBN ');
 for(const [domain,group] of pbn)if(!index.has(domain))index.set(domain,group);
 const grouped=Object.create(null);
 for(const [domain,group] of index)(grouped[group]??=[]).push(domain);
 return installCatalog({version:1,groups:grouped});
}
function sheetControlled(id){return catalogActive()||Object.values(sheetAssignments).includes(id)}
function catalogImportMarkup(){return '<h3>One-time group import</h3><p>Import a private JSON file to replace all old groups and assignments for Google accounts in this browser. Future refreshes use the saved domain catalog without accessing Google Sheets. Unlisted sites remain ungrouped.</p><div class="settings-actions"><input type="file" id="group-catalog-file" accept=".json,application/json" hidden><button type="button" class="button" id="choose-group-catalog">Choose file</button><span id="group-catalog-filename" role="status">No file selected</span><button class="button primary" id="import-group-catalog">Replace groups</button></div>'+(catalogActive()?'<p>Saved catalog active: '+Object.keys(savedCatalog().groups).length+' groups.</p>':'')}
async function importGroupCatalog(){
 if(!currentAccount||demo)return;
 const account=currentAccount,file=$('#group-catalog-file')?.files?.[0];
 if(!file){toast('Choose the group JSON file first.');return}
 if(file.size>2e6){toast('Group file is too large.');return}
 try{
  let payload;try{payload=JSON.parse(await file.text())}catch{throw new Error('Could not read the file as valid JSON.')}
  if(currentAccount!==account||demo)return;
  const count=installCatalog(payload);save(workspaceKey('sheet-source'),'');$('#modal').close();render();toast('Imported '+count+' groups. Old groups replaced.');
 }catch(e){if(currentAccount===account)toast('Import failed: '+e.message)}
}
async function syncSheetGroups(account,generation){
 if(applySavedCatalog())return;
 const id=sheetSource();if(!id)return;
 const valid=()=>currentAccount===account&&generation===loadGeneration&&sheetSource()===id&&!catalogActive();
 const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id);
 const get=async url=>{const response=await fetch(url,{headers:{Authorization:'Bearer '+account.token,'Accept-Language':'en-US'}});if(!response.ok)throw new Error('Google Sheets access failed ('+response.status+'). Enable the Sheets API, sign in again and allow spreadsheet read access, and check sharing.');return response.json()};
 try{
  const metadata=await get(base+'?fields=sheets(properties(title,index))');
  if(!valid())return;
  const tabs=(metadata.sheets||[]).map(s=>s.properties).sort((a,b)=>a.index-b.index).slice(0,2);
  if(tabs.length!==2)throw new Error('The spreadsheet must contain at least two tabs.');
  const ranges=tabs.map(t=>'ranges='+encodeURIComponent("'"+t.title.replace(/'/g,"''")+"'!A:A")).join('&');
  const response=await get(base+'/values:batchGet?'+ranges+'&majorDimension=ROWS');
  if(!valid())return;
  if(response.valueRanges?.length!==2)throw new Error('Google Sheets did not return both tabs.');
  const count=applySheetGroups(response.valueRanges[0].values,response.valueRanges[1].values);
  save(workspaceKey('sheet-source'),'');sheetError='';toast('Imported '+count+' groups. Google Sheets is no longer needed.');
 }catch(e){if(valid()){sheetError='Group sync: '+e.message+' Last successful assignments are retained.';toast(sheetError)}}
}
function saveSheetSource(){
 if(!currentAccount||demo||catalogActive())return;
 const value=$('#sheet-source').value.trim(),id=spreadsheetId(value);
 if(value&&!id){toast('Enter a valid Google Sheets link or spreadsheet ID.');return}
 save(workspaceKey('sheet-source'),id);
 if(!id){sheetAssignments={};groups=groups.filter(g=>!g.sheetManaged||Object.values(assignments).includes(g.id));if(active!=='all'&&!groups.some(g=>g.id===active))active='all';sheetError='';persistWorkspace();render();connectionSettings();return}
 $('#modal').close();connect(currentAccount.email);
}

function totals(rows){const r=rows.reduce((a,r)=>({clicks:a.clicks+r.clicks,impressions:a.impressions+r.impressions,weighted:a.weighted+(Number.isFinite(r.position)?r.position*(r.positionImpressions??r.impressions):0),positionImpressions:a.positionImpressions+(Number.isFinite(r.position)?(r.positionImpressions??r.impressions):0)}),{clicks:0,impressions:0,weighted:0,positionImpressions:0});return{...r,ctr:r.impressions?r.clicks/r.impressions:0,position:r.positionImpressions?r.weighted/r.positionImpressions:r.impressions?null:0}}
function aggregate(list,prev=false){const map=new Map;for(const s of list)for(const r of data[s.siteUrl]?.[prev?'previous':'current']||[]){const key=r.keys[0],v=map.get(key)||{keys:[key],clicks:0,impressions:0,weighted:0,positionImpressions:0};v.clicks+=r.clicks;v.impressions+=r.impressions;if(Number.isFinite(r.position)){const weight=r.positionImpressions??r.impressions;v.weighted+=r.position*weight;v.positionImpressions+=weight}map.set(key,v)}const range=loadedRange||dates();let day=new Date(prev?range.ps:range.start),end=new Date(prev?range.pe:range.end),rows=[];while(day<=end){const key=iso(day),r=map.get(key)||{keys:[key],clicks:0,impressions:0,weighted:0,positionImpressions:0};rows.push({...r,ctr:r.impressions?r.clicks/r.impressions:0,position:r.positionImpressions?r.weighted/r.positionImpressions:r.impressions?null:0});day.setUTCDate(day.getUTCDate()+1)}return rows}
function value(v,k){if(v===null)return '—';return k==='ctr'?fmt(v*100,2)+'%':k==='position'?fmt(v,1):fmt(v)}
function change(now,prev,k){if(!prev)return '<span class="change">— <span>no comparison</span></span>';const delta=(now-prev)/prev*100,positive=k==='position'?delta<=0:delta>=0;return `<span class="change ${positive?'':'negative'}">${delta>=0?'↗':'↘'} ${fmt(Math.abs(delta),1)}%<span>vs. previous period</span></span>`}
const chartColors={clicks:'#4285f4',impressions:'#8b5cf6',ctr:'#089b88',position:'#ef8936'};
let selectedMetrics=new Set(['clicks']),siteMetrics={};
const chartRegistry=new Map();let chartSequence=0;
function metricToggles(site){const chosen=siteMetrics[site.siteUrl]||['clicks'];return `<div class="site-chart-toggles">${Object.keys(labels).map(k=>`<button data-site-metric="${k}" data-chart-site="${esc(site.siteUrl)}" aria-pressed="${chosen.includes(k)}" style="--series:${chartColors[k]}" class="series-toggle ${chosen.includes(k)?'enabled':''}">${k==='ctr'?'CTR':k==='position'?'Position':labels[k]}</button>`).join('')}</div>`}
function chartRows(rows,previous=false){const d=loadedRange||dates(),map=new Map(rows.map(r=>[r.keys[0],r])),result=[];let day=new Date((previous?d.ps:d.start)+'T00:00:00Z'),end=new Date((previous?d.pe:d.end)+'T00:00:00Z');while(day<=end){const date=iso(day);result.push(map.get(date)||{keys:[date],clicks:0,impressions:0,ctr:0,position:0,missing:true});day.setUTCDate(day.getUTCDate()+1)}return result}
function lineChart(rows,previous=[],small=false,keys=metric){
  keys=Array.isArray(keys)?keys:[keys];rows=chartRows(rows);previous=chartRows(previous,true);
  const id='chart-'+(++chartSequence),w=1000,h=small?130:240,left=small?8:55,right=small?8:15,top=12,bottom=small?8:30;
  chartRegistry.set(id,{rows,previous,keys,small,left,right,w});
  const maxima=Object.fromEntries(keys.map(k=>[k,Math.max(...rows.map(r=>r[k]),...previous.map(r=>r[k]),k==='ctr'?.01:1)*1.13]));
  const x=i=>left+i/Math.max(rows.length-1,1)*(w-left-right),y=(v,k)=>top+(1-v/maxima[k])*(h-top-bottom);
  const path=(items,k)=>items.map((r,i)=>`${i?'L':'M'}${x(i).toFixed(1)},${y(r[k],k).toFixed(1)}`).join(' ');let grid='';
  if(!small){for(let i=0;i<5;i++){let yy=top+(1-i/4)*(h-top-bottom);grid+=`<line x1="${left}" x2="${w-right}" y1="${yy}" y2="${yy}" stroke="#eef2f5"/><text x="${left-10}" y="${yy+4}" text-anchor="end">${keys.length>1?Math.round(i*25)+'%':value(maxima[keys[0]]*i/4,keys[0])}</text>`}for(let i=0;i<5;i++){const idx=Math.round((rows.length-1)*i/4);grid+=`<text x="${x(idx)}" y="${h-6}" text-anchor="${i===0?'start':i===4?'end':'middle'}">${new Date(rows[idx].keys[0]).toLocaleDateString('en-US',{day:'numeric',month:'short',timeZone:'UTC'})}</text>`}}
  return `<svg data-interactive-chart="${id}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" tabindex="0" aria-label="Performance: ${keys.map(k=>labels[k]).join(', ')}. Hover over a date or use the arrow keys.">${grid}${keys.map(k=>`<path data-series="${k}" d="${path(previous,k)}" fill="none" stroke="${chartColors[k]}" stroke-opacity=".4" stroke-width="1.5" stroke-dasharray="5 5"/><path data-series="${k}" d="${path(rows,k)}" fill="none" stroke="${chartColors[k]}" stroke-width="${small?2:2.5}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}<line class="hover-line" x1="0" x2="0" y1="${top}" y2="${h-bottom}" stroke="#8899aa" stroke-dasharray="3 3" opacity="0"/></svg>`;
}
function tooltipContent(chart,index){const a=chart.rows[index],b=chart.previous[index];return `<div class="tooltip-dates"><strong>${esc(a.keys[0])}</strong><span>${esc(b?.keys[0]||'')}</span></div><table><thead><tr><th>Metric</th><th>Current</th><th>Change</th><th>Previous</th></tr></thead><tbody>${Object.keys(labels).map(k=>{const delta=b?.[k]?(a[k]-b[k])/b[k]*100:null,good=delta!==null&&(k==='position'?delta<=0:delta>=0);return `<tr><td><i style="background:${chartColors[k]}"></i>${labels[k]}</td><td>${a.missing?'—':value(a[k],k)}</td><td class="${good?'gain':'loss'}">${delta===null||a.missing||b?.missing?'—':(delta>=0?'+':'−')+fmt(Math.abs(delta),1)+'%'}</td><td>${!b||b.missing?'—':value(b[k],k)}</td></tr>`}).join('')}</tbody></table>`}
function showChartPoint(svg,index,event){const chart=chartRegistry.get(svg.dataset.interactiveChart);if(!chart)return;index=Math.max(0,Math.min(chart.rows.length-1,index));svg.dataset.pointIndex=index;const x=chart.left+index/Math.max(chart.rows.length-1,1)*(chart.w-chart.left-chart.right),line=svg.querySelector('.hover-line');line.setAttribute('x1',x);line.setAttribute('x2',x);line.setAttribute('opacity','1');const tip=$('#chart-tooltip');tip.innerHTML=tooltipContent(chart,index);tip.hidden=false;const rect=svg.getBoundingClientRect(),px=event?.clientX??rect.left+rect.width*x/chart.w,py=event?.clientY??rect.top+25;tip.style.left=Math.max(8,Math.min(window.innerWidth-tip.offsetWidth-8,px+15))+'px';tip.style.top=Math.max(8,Math.min(window.innerHeight-tip.offsetHeight-8,py-tip.offsetHeight-15))+'px'}
function hideChartTooltip(){const tip=$('#chart-tooltip');if(tip)tip.hidden=true;document.querySelectorAll('.hover-line').forEach(el=>el.setAttribute('opacity','0'))}
function wireCharts(container){container.addEventListener('pointermove',event=>{const svg=event.target.closest('[data-interactive-chart]');if(!svg){hideChartTooltip();return}const chart=chartRegistry.get(svg.dataset.interactiveChart),rect=svg.getBoundingClientRect();if(!chart)return;const x=(event.clientX-rect.left)/rect.width*chart.w;showChartPoint(svg,Math.round((x-chart.left)/(chart.w-chart.left-chart.right)*(chart.rows.length-1)),event)});container.addEventListener('pointerdown',event=>{const svg=event.target.closest('[data-interactive-chart]');if(svg){const chart=chartRegistry.get(svg.dataset.interactiveChart),rect=svg.getBoundingClientRect();showChartPoint(svg,Math.round(((event.clientX-rect.left)/rect.width*chart.w-chart.left)/(chart.w-chart.left-chart.right)*(chart.rows.length-1)),event)}});container.addEventListener('pointerleave',hideChartTooltip);container.addEventListener('focusout',hideChartTooltip);container.addEventListener('keydown',event=>{const svg=event.target.closest('[data-interactive-chart]');if(!svg)return;if(event.key==='Escape'){hideChartTooltip();return}if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();showChartPoint(svg,Number(svg.dataset.pointIndex||0)+(event.key==='ArrowRight'?1:-1))}})}
function render(){hideChartTooltip();chartRegistry.clear();const list=visible(),current=aggregate(list),previous=aggregate(list,true),a=totals(current),b=totals(previous),title=active==='all'?'Sites overview':groups.find(g=>g.id===active)?.name||'Group';$('#edit-dates').hidden=$('#period').value!=='custom';$('#group-sites').hidden=active==='all'||catalogActive();$('#new-group').hidden=catalogActive();$('#add-group').hidden=catalogActive();$('#title').textContent=title;$('#crumb').textContent=title;$('#subtitle').textContent=active==='all'?'Your entire SEO portfolio in one place.':'Combined group performance and individual site metrics.';$('#overview').classList.toggle('active',active==='all');$('#groups').innerHTML=groups.map(g=>`<div class="group-nav"><button class="nav ${g.id===active?'active':''}" data-group="${esc(g.id)}">▱ <span>${esc(g.name)}</span><b class="count">${sites.filter(s=>groupFor(s)===g.id).length}</b></button><button class="group-edit" data-edit-group="${esc(g.id)}" ${catalogActive()?'disabled':''} title="Add sites to ${esc(g.name)}" aria-label="Add sites to ${esc(g.name)}">+</button></div>`).join('');$('#metrics').innerHTML=Object.keys(labels).map((k,i)=>`<button class="metric ${selectedMetrics.has(k)?'selected':''}" data-metric="${k}" aria-pressed="${selectedMetrics.has(k)}" style="--series:${chartColors[k]}"><div class="metric-top"><span>${labels[k]}</span><span>${['↗','◉','%','≋'][i]}</span></div><div class="metric-value">${value(a[k],k)}</div>${change(a[k],b[k],k)}</button>`).join('');$('#chart').innerHTML=lineChart(current,previous,false,[...selectedMetrics]);$('#metric-label').textContent=[...selectedMetrics].map(k=>labels[k]).join(' · ');$('#chart-subtitle').textContent=`Combined metrics · ${list.length} sites${selectedMetrics.size>1?' · each line uses its own scale':''}${loadingState?` · loaded ${loadingState.done}/${loadingState.total}, partial totals`:''}`;const d=loadedRange||dates();$('#comparison-details').textContent=`Dashed line: ${d.ps} — ${d.pe} · view sites`;$('#range').textContent=`${new Date(d.start).toLocaleDateString('en-US')} — ${new Date(d.end).toLocaleDateString('en-US')}`;$('#site-count').textContent=list.length;$('#connection-label').textContent=demo?'Not connected':token?'Connected':'Sign in again';$('#banner').style.display=demo?'flex':'none';$('#connect').innerHTML=currentAccount&&(!currentAccount.token||currentAccount.expires<=Date.now())?'Sign in again':currentAccount?'<span class="google">G</span> Add account':'<span class="google">G</span> Connect Google';renderAccounts();const failures=list.filter(s=>data[s.siteUrl]?.error);$('#data-warning').hidden=!failures.length&&!accountError&&!sheetError;$('#data-warning').textContent=sheetError||accountError|| (failures.length?`Could not load ${failures.length} of ${list.length} sites. ${data[failures[0]?.siteUrl]?.error||''} The combined chart includes successfully loaded sites only.`:'');renderSites()}
function renderSites(){let list=visible().filter(s=>s.name.toLowerCase().includes($('#search').value.toLowerCase()));const sort=$('#sort').value;list.sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):totals(data[b.siteUrl]?.current||[])[sort]-totals(data[a.siteUrl]?.current||[])[sort]);$('#sites').innerHTML=list.length?list.map(s=>{let entry=data[s.siteUrl],rows=entry?.current||[],prev=entry?.previous||[],a=totals(rows),b=totals(prev);return `<article class="site"><div class="site-header"><div class="favicon">${esc(s.name[0].toUpperCase())}</div><div><button class="site-name" data-report="${esc(s.siteUrl)}">${esc(s.name)}</button><small>${demo?'Demo data':!entry?'Loading data…':entry?.error?'Loading failed':'Google Search Console'}</small></div><select data-assignment="${esc(s.siteUrl)}" ${(catalogActive()||!demo&&sheetAssignments[s.siteUrl])?'disabled title="Managed by Google Sheets"':''} aria-label="Group for ${esc(s.name)}"><option value="">Ungrouped</option>${groups.map(g=>`<option value="${esc(g.id)}" ${groupFor(s)===g.id?'selected':''}>${esc(g.name)}</option>`).join('')}</select></div><div class="site-stats">${Object.keys(labels).map(k=>`<div><small>${labels[k]}</small><strong>${value(a[k],k)}</strong>${change(a[k],b[k],k).replace('<span>vs. previous period</span>','')}</div>`).join('')}</div>${metricToggles(s)}<div class="spark">${lineChart(rows,prev,true,siteMetrics[s.siteUrl]||['clicks'])}</div><div class="site-bottom"><span>${entry?.error?esc(entry.error):entry?.comparisonError?'No comparison: '+esc(entry.comparisonError):!demo&&entry&&!rows.length?'Google returned no data for the selected period':demo?'Demo · last '+dates().n+' days':'Last '+dates().n+' days'}</span><button data-report="${esc(s.siteUrl)}">Open report</button></div></article>`}).join(''):'<div class="empty">No sites yet. '+(sites.length?'Choose another group or change your search.':'Connect Google Search Console to load your sites.')+'</div>'}
function toast(message){$('#toast').textContent=message;$('#toast').style.display='block';setTimeout(()=>$('#toast').style.display='none',4500)}
function modal(title,html){$('#modal-title').textContent=title;$('#modal-content').innerHTML=html;if(html.includes('id="group-catalog-file"')){$('#group-catalog-file').onchange=()=>{$('#group-catalog-filename').textContent=$('#group-catalog-file').files?.[0]?.name||'No file selected'}}if(!$('#modal').open)$('#modal').showModal()}
function renderAccounts(){
  const select=$('#account-switch');select.hidden=!sessions.size;
  select.innerHTML=(!currentAccount?'<option value="demo">'+(demo?'Demo mode':'Choose an account')+'</option>':'')+[...sessions.values()].map(a=>`<option value="${esc(a.id)}" ${currentAccount?.id===a.id?'selected':''}>${esc(a.email)}${!a.token||a.expires<=Date.now()?' · sign in again':''}</option>`).join('');
  $('#logout').hidden=!currentAccount;
  $('#profile-name').textContent=currentAccount?.name||'MomentalConsole';
  $('#profile-email').textContent=currentAccount?.email||'Your SEO portfolio';
  $('#profile-avatar').textContent=(currentAccount?.name||'MC').slice(0,2).toUpperCase();
  $('#connection-label').textContent=demo?'Demo mode':currentAccount?(currentAccount.token&&currentAccount.expires>Date.now()?'Connected':'Sign in again'):'Not connected';
}
function connectionSettings(){modal('Google accounts',`
  <p>Each account has its own sites and groups. Switch accounts in the top bar. You can connect multiple accounts in this tab.</p>
  ${[...sessions.values()].map(a=>`<div class="account-row"><div><strong>${esc(a.email)}</strong><small>${a.token&&a.expires>Date.now()?'Google Search Console connected':'Sign-in required'}</small></div><button class="button" data-switch-account="${esc(a.id)}">${a.token&&a.expires>Date.now()?'Open':'Sign in again'}</button><button class="button" data-remove-account="${esc(a.id)}">Sign out</button></div>`).join('')}
  <div class="settings-actions"><button class="button primary" id="add-account">Connect a Google account</button><button class="button" id="demo-mode">Open demo mode</button></div>
  <p>Groups are saved separately for each Google account in this browser. Your session survives a tab reload until Google access expires. Statistics reload automatically; groups remain saved in this browser.</p>
  ${currentAccount?catalogImportMarkup():''}
  ${currentAccount&&!catalogActive()?`<h3>Google Sheets groups</h3><label for="sheet-source">Domains spreadsheet link</label><input id="sheet-source" value="${esc(sheetSource()?'https://docs.google.com/spreadsheets/d/'+sheetSource()+'/edit':'')}" placeholder="https://docs.google.com/spreadsheets/d/…"><button id="save-sheet-source" class="button primary">Save and authorize</button><p>First tab: group name. Second tab: PBN + group name. The first successful sync replaces all old groups and saves the full catalog. Future refreshes no longer read the sheet. Only column A is read.</p>${sheetError?`<p>${esc(sheetError)}</p>`:''}`:''}
  <details><summary>OAuth settings and help</summary><label for="client-id">Google OAuth Client ID</label><input id="client-id" value="${esc(clientId())}"><button id="save-client" class="button">Save Client ID</button>
  <p>Enable the Google Search Console API and Google Sheets API for group sync. In Google Auth Platform → Audience, add each account to Test users while the app is in Testing mode. Public access requires switching to Production and verification if requested by Google.</p>
  <p>In your Web application OAuth client, add this origin to Authorized JavaScript origins. This site does not require a redirect URI.</p><code>${esc(location.origin)}</code>
  <p>The app requests your email and profile to keep accounts separate, plus read-only Search Console and Google Sheets access. A Client Secret is not used.</p></details>`)}
function clientId(){return read('mc-client-id',window.MOMENTAL_CONFIG?.googleClientId||'')}
function activateAccount(account){
  cancelPending();currentAccount=account;demo=false;token=account.token;expires=account.expires;sites=account.sites||[];data={};restoreWorkspace();persistSessions();render();
  if(!token||expires<=Date.now()){account.token=null;token=null;persistSessions();render();toast('Please sign in to this account again.');return}
  refreshAccount(account);
}
async function refreshAccount(account){
  const generation=loadGeneration;busy=true;setLoading(true);
  try{const result=await api('/sites',undefined,account);if(currentAccount!==account||generation!==loadGeneration)return;
    sites=(result.siteEntry||[]).filter(s=>s.permissionLevel!=='siteUnverifiedUser').map(s=>({...s,name:s.siteUrl.replace(/^sc-domain:|^https?:\/\//,'').replace(/\/$/,'')}));account.sites=sites;await syncSheetGroups(account,generation);if(currentAccount!==account||generation!==loadGeneration)return;busy=false;await load();
    if(currentAccount===account&&!sites.length)toast('This Google account has no verified sites.');
  }catch(e){if(currentAccount===account&&generation===loadGeneration){busy=false;setLoading(false);accountError=explainError(e.message);render();toast(accountError)}}
}
function removeAccount(id){
  const account=sessions.get(id);if(!account)return;authGeneration++;account.token=null;account.sites=[];sessions.delete(id);clearAccountCache(id);if(read('last-account',null)?.id===id)save('last-account',null);
  if(currentAccount?.id===id){cancelPending();currentAccount=null;token=null;expires=0;demo=false;sites=[];data={};restoreWorkspace();render()}
  else render();
  persistSessions();
  if($('#modal').open)connectionSettings();
  toast('Account disconnected. Your groups are saved for your next sign-in.');
}
function connect(hint){
  const id=clientId();if(!id){connectionSettings();return}
  if(!window.google?.accounts?.oauth2){toast('Google is still loading. Try again in a few seconds.');return}
  const generation=++authGeneration;
  google.accounts.oauth2.initTokenClient({client_id:id,scope:'openid email profile https://www.googleapis.com/auth/webmasters.readonly'+(savedCatalog()?'':' '+SHEETS_SCOPE),include_granted_scopes:false,
    callback:async r=>{
      if(generation!==authGeneration)return;
      if(r.error){toast('Could not connect to Google. '+(r.error==='access_denied'?'Access was denied. Allow the requested permissions and try again.':'Please try signing in again.'));return}
      if(!google.accounts.oauth2.hasGrantedAllScopes(r,'openid','https://www.googleapis.com/auth/webmasters.readonly')){toast('Profile and Search Console access are required. Sign in again and allow read access.');return}
      try{
        const response=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+r.access_token,'Accept-Language':'en-US'}});
        if(!response.ok)throw new Error('Could not identify your Google account. Sign in again.');
        const profile=await response.json();if(!profile.sub||!profile.email)throw new Error('Google did not return an account ID.');
        if(generation!==authGeneration)return;
        const account={id:profile.sub,email:profile.email,name:profile.name||profile.email,token:r.access_token,expires:Date.now()+Number(r.expires_in)*1000,sites:[]};
        sessions.set(account.id,account);activateAccount(account);
      }catch(e){if(generation===authGeneration)toast(e.message)}
    },error_callback:e=>{if(generation===authGeneration)toast(e.type==='popup_closed'?'Sign-in window closed.':'Could not open the Google sign-in window. Allow pop-ups.')}
  }).requestAccessToken(hint?{login_hint:hint,prompt:''}:{prompt:'select_account'});
}
let nextGoogleRequestAt=0;
async function api(path,body,account=currentAccount,signal){
  if(type==='all'&&body){const now=Date.now(),scheduled=Math.max(now,nextGoogleRequestAt);nextGoogleRequestAt=scheduled+55;if(scheduled>now)await new Promise(resolve=>setTimeout(resolve,scheduled-now));if(signal?.aborted)throw new DOMException('Request cancelled','AbortError')}

  if(!account?.token||Date.now()>=account.expires){if(account){account.token=null;persistSessions();if(currentAccount===account){token=null;render()}}throw new Error('Your Google session has expired. Sign in again using the account selector.')}
  const response=await fetch('https://www.googleapis.com/webmasters/v3'+path,{signal,method:body?'POST':'GET',headers:{Authorization:'Bearer '+account.token,'Accept-Language':'en-US',...body?{'Content-Type':'application/json'}:{}},body:body?JSON.stringify(body):undefined});
  const json=await response.json();if(!response.ok){if(response.status===401){account.token=null;persistSessions();if(currentAccount===account){token=null;render()}}throw new Error(googleApiError(response.status,json.error))}return json;
}
function googleApiError(status,error){const details=JSON.stringify(error||{});if(/SERVICE_DISABLED|accessNotConfigured|has not been used|is disabled/i.test(details))return 'The Google Search Console API is disabled for this project. Enable it in Google Cloud, then click Refresh.';if(status===401)return 'Your Google session has expired. Sign in again.';if(status===403)return 'Google Search Console denied access. Check property permissions and API settings.';if(status===429)return 'Google Search Console request limit reached. Try again later.';if(status===400)return 'Google Search Console rejected the request. Check the selected dates and filters.';if(status===404)return 'Google Search Console could not find the requested property.';return 'Google Search Console request failed (HTTP '+status+'). Try again.'}
function explainError(message){if(/has not been used|is disabled|accessNotConfigured|SERVICE_DISABLED/i.test(message))return 'The Google Search Console API is disabled for this project. Open Google Cloud → APIs & Services → Library, enable the Google Search Console API, then click Refresh. '+message;return message}
function requestBody(start,end,dimensions){let filters=[];if($('#device').value)filters.push({dimension:'device',operator:'equals',expression:$('#device').value});return{startDate:start,endDate:end,dimensions,type,dataState:'final',rowLimit:25000,...filters.length?{dimensionFilterGroups:[{filters}]}:{}}}
const searchTypes=['web','image','video','news','discover','googleNews'];
function mergeSearchRows(batches){const map=new Map();for(const batch of batches)for(const row of batch){const key=JSON.stringify(row.keys),r=map.get(key)||{keys:row.keys,clicks:0,impressions:0,weightedPosition:0,positionImpressions:0};r.clicks+=row.clicks;r.impressions+=row.impressions;if(Number.isFinite(row.position)){r.weightedPosition+=row.position*row.impressions;r.positionImpressions+=row.impressions}map.set(key,r)}return [...map.values()].map(r=>({...r,ctr:r.impressions?r.clicks/r.impressions:0,position:r.positionImpressions?r.weightedPosition/r.positionImpressions:null})).sort((a,b)=>b.clicks-a.clicks)}
const analyticsCache=new Map();
function clearAccountCache(id){for(const [key,entry] of analyticsCache)if(!id||entry.accountId===id)analyticsCache.delete(key)}
async function queryKind(site,start,end,dimensions,account,signal,kind,baseBody){
 const path='/sites/'+encodeURIComponent(site.siteUrl)+'/searchAnalytics/query',body={...baseBody,type:kind},base=JSON.stringify([account?.id,path,dimensions,kind,body.dimensionFilterGroups||[]]);
 if(!account?.token||account.expires<=Date.now())throw new Error('Your Google session has expired. Sign in again.');
 if(signal?.aborted)throw new DOMException('Request cancelled','AbortError');
 if(dimensions.length===1&&dimensions[0]==='date'){for(const entry of analyticsCache.values())if(entry.base===base&&entry.start<=start&&entry.end>=end&&Date.now()-entry.savedAt<300000)return entry.rows.filter(r=>r.keys[0]>=start&&r.keys[0]<=end)}
 let rows=[];for(let startRow=0;startRow<50000;startRow+=25000){const response=await api(path,{...body,startRow},account,signal);rows.push(...response.rows||[]);if((response.rows||[]).length<25000)break}
 if(signal?.aborted)throw new DOMException('Request cancelled','AbortError');
 if(dimensions.length===1&&dimensions[0]==='date'){
   if(rows.some(r=>r.keys[0]<start||r.keys[0]>end))throw new Error('Google returned a date outside the requested range. The response was rejected.');
   const key=JSON.stringify([base,start,end]);analyticsCache.set(key,{base,start,end,rows,savedAt:Date.now(),accountId:account.id});if(analyticsCache.size>1600)analyticsCache.delete(analyticsCache.keys().next().value);
 }
 return rows;
}
async function query(site,start,end,dimensions=['date'],account=currentAccount,signal){
 const mode=type,body=requestBody(start,end,dimensions),kinds=mode==='all'?(dimensions.includes('query')?searchTypes.slice(0,4):searchTypes):[mode];
 const batches=await Promise.all(kinds.map(kind=>queryKind(site,start,end,dimensions,account,signal,kind,body)));return mode==='all'?mergeSearchRows(batches):batches[0];
}
async function load(){
 if(busy)return;busy=true;const gen=++loadGeneration,account=currentAccount,isDemo=demo,controller=new AbortController();loadController=controller;setLoading(true);const d=dates(),list=[...sites];
 let next={};data=next;loadedRange=d;loadingState={done:0,total:list.length};render();
 try{
  if(isDemo){for(const site of list)next[site.siteUrl]={current:demoRows(site.seed,d.start,d.end),previous:demoRows(site.seed,d.ps,d.pe,true)}}
  else{const queue=[...list];let completed=0;await Promise.all(Array.from({length:Math.min(4,queue.length)},async()=>{
   while(queue.length&&!controller.signal.aborted){const site=queue.shift();try{
     const rows=await query(site,d.ps,d.end,['date'],account,controller.signal);
     const current=rows.filter(r=>r.keys[0]>=d.start&&r.keys[0]<=d.end),previous=rows.filter(r=>r.keys[0]>=d.ps&&r.keys[0]<=d.pe);
     next[site.siteUrl]={current,previous,range:d};
   }catch(e){if(e.name==='AbortError')return;next[site.siteUrl]={current:[],previous:[],error:e.message,range:d}}
   finally{completed++;if(gen===loadGeneration){loadingState={done:completed,total:list.length};$('#refresh').textContent=`Loading ${completed}/${list.length}…`;if(completed===1||completed%12===0){data={...next};render()}}}
   }
  }))}
  if(gen===loadGeneration&&account===currentAccount&&isDemo===demo){data=next;loadedRange=d}
 }finally{if(gen===loadGeneration){busy=false;loadingState=null;loadController=null;setLoading(false);render()}}
}
function comparisonDetails(){const d=loadedRange||dates(),list=visible().map(s=>({site:s,entry:data[s.siteUrl],past:totals(data[s.siteUrl]?.previous||[]),now:totals(data[s.siteUrl]?.current||[])})).sort((a,b)=>b.past.clicks-a.past.clicks);const positive=list.filter(r=>r.past.clicks>0),total=totals(aggregate(visible(),true));modal('Previous-period click sources',`<p>Current period: <b>${d.start} — ${d.end}</b><br>Previous period: <b>${d.ps} — ${d.pe}</b></p><p>The dashed line is aligned with the current chart by day within each period. It represents different calendar dates; hover to see both dates.</p><p>${demo?'Demo data':'Google Search Console response'}: <b>${fmt(total.clicks)} clicks</b> in the previous period · ${positive.length} sites with clicks.</p><div class="table-wrap"><table><thead><tr><th>Site / GSC property</th><th>Current clicks</th><th>Previous clicks</th><th>Previous dates with clicks</th></tr></thead><tbody>${positive.map(({site:s,entry,now,past})=>{const rows=(entry?.previous||[]).filter(r=>r.clicks>0).map(r=>r.keys[0]).sort();return `<tr><td>${esc(s.name)}<small>${esc(s.siteUrl)}</small></td><td>${fmt(now.clicks)}</td><td>${fmt(past.clicks)}</td><td>${esc(rows.join(', '))}</td></tr>`}).join('')}</tbody></table></div>${!positive.length?'<p>There are no previous-period clicks in the loaded data.</p>':''}<p>The summary includes all sites in the selected group or overview. Check the exact Search Console property and previous date range shown here.</p>`)}
function editGroupSites(groupId=active){if(catalogActive()){toast('Groups are managed by the imported catalog.');return}if(typeof groupId!=='string')groupId=active;const group=groups.find(g=>g.id===groupId);if(group){active=groupId;render()}if(!group)return;modal('Sites in group “'+group.name+'”',`<p>Select sites for this group. A site belongs to one group; selecting it moves it from its previous group.</p><div class="site-picker">${sites.map(s=>`<label><input type="checkbox" data-group-site="${esc(s.siteUrl)}" ${!demo&&sheetAssignments[s.siteUrl]?'disabled':''} ${groupFor(s)===active?'checked':''}><span>${esc(s.name)}<small>${esc(groups.find(g=>g.id===groupFor(s))?.name||'Ungrouped')}</small></span></label>`).join('')||'<p>Connect Google first to load your site list.</p>'}</div><button class="button primary" id="save-group-sites">Save sites</button>`)}
function applyGroupSites(){const selected=new Set([...document.querySelectorAll('[data-group-site]:checked')].map(el=>el.dataset.groupSite));for(const s of sites){if(!demo&&sheetAssignments[s.siteUrl])continue;const key=(demo?'demo:':'live:')+s.siteUrl;if(selected.has(s.siteUrl))assignments[key]=active;else if(groupFor(s)===active)assignments[key]=''}persistWorkspace();$('#modal').close();render();toast('Group membership saved.')}
function newGroup(){if(catalogActive()){manage();return}modal('Create group',`<p>Organize sites by client, project, or category.</p><label for="group-name">Group name</label><input id="group-name" placeholder="For example, client projects" maxlength="60"><button id="create-group" class="button primary">Create group</button>`);$('#group-name').focus()}
function manage(){if(currentAccount&&!demo&&catalogActive()){modal('Manage groups',catalogImportMarkup()+groups.map(g=>`<div class="group-row"><span>${esc(g.name)}</span><b>${sites.filter(s=>groupFor(s)===g.id).length}</b></div>`).join(''));return}modal('Manage groups',`<p>Assign groups using the site cards. Deleting a group keeps its sites in the overview.</p>${currentAccount&&!demo?catalogImportMarkup():''}${groups.map(g=>`<div class="group-row"><span>${esc(g.name)}</span><button class="button primary" data-edit-group="${esc(g.id)}">Add sites</button><button class="button" data-rename="${esc(g.id)}" ${sheetControlled(g.id)?'disabled':''}>Rename</button><button class="button" data-delete="${esc(g.id)}" ${sheetControlled(g.id)?'disabled':''}>Delete</button></div>`).join('')}<div style="margin-top:20px"><button class="button primary" id="another-group">+ Create group</button></div>`)}
async function report(siteUrl,dimension='query'){const s=sites.find(s=>s.siteUrl===siteUrl);if(!s)return;const gen=++reportGeneration,reportAccount=currentAccount;const tabs={query:'Queries',page:'Pages',country:'Countries',device:'Devices'};modal(s.name,`<p>${demo?'Demo data':'Google Search Console'} · ${dates().n} days${type==='all'&&dimension==='query'?' · Queries are available for web search, images, videos, and the news tab. Discover and Google News do not provide queries.':''}</p><div class="report-tabs">${Object.entries(tabs).map(([k,v])=>`<button class="button ${k===dimension?'primary':''}" data-dimension="${k}" data-site="${esc(siteUrl)}">${v}</button>`).join('')}</div><div id="report-table">Loading report…</div>`);try{let rows;if(demo){const examples={query:['brand '+s.name,'buy online','best solutions','design and ideas','reviews and recommendations','services and prices','how to choose','official website'],page:['/','/blog/','/services/','/about/','/contacts/','/catalog/'],country:['rus','usa','dnk','deu','gbr'],device:['MOBILE','DESKTOP','TABLET']};rows=examples[dimension].map((v,i)=>({keys:[dimension==='page'?'https://'+s.name+v:v],clicks:Math.round(s.seed*dates().n/(i+2)),impressions:Math.round(s.seed*dates().n*19/(i+2)),ctr:1/19,position:4.2+i*1.8}))}else{const d=dates();rows=await query(s,d.start,d.end,[dimension],reportAccount)}if(gen!==reportGeneration||!$('#modal').open)return;$('#report-table').innerHTML=`<div class="table-wrap"><table><thead><tr><th>${tabs[dimension]}</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>Position</th></tr></thead><tbody>${rows.slice(0,500).map(r=>`<tr><td>${esc(r.keys.join(' · '))}</td>${Object.keys(labels).map(k=>`<td>${value(r[k],k)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p>${rows.length?`Loaded ${fmt(rows.length)} rows. ${rows.length>500?'Showing the first 500.':''}`:'No data for the selected period.'}</p><button id="export-report" class="button">↓ Export report CSV</button>`;$('#export-report').onclick=()=>csv(['Value','Clicks','Impressions','CTR','Position'],rows.map(r=>[r.keys.join(' | '),r.clicks,r.impressions,r.ctr,r.position]),s.name+'-'+dimension)}catch(e){if(gen===reportGeneration&&$('#report-table'))$('#report-table').textContent=e.message}}
function csv(headers,rows,name){const safe=v=>{let s=String(v??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};const blob=new Blob(['\ufeff'+[headers,...rows].map(r=>r.map(safe).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='MomentalConsole-'+name+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('#comparison-details').onclick=comparisonDetails;$('#overview').onclick=()=>{active='all';render()};$('#groups').onclick=e=>{const edit=e.target.closest('[data-edit-group]');if(edit){editGroupSites(edit.dataset.editGroup);return}const el=e.target.closest('[data-group]');if(el){active=el.dataset.group;render()}};$('#metrics').onclick=e=>{const el=e.target.closest('[data-metric]');if(el){const k=el.dataset.metric;if(selectedMetrics.has(k)){if(selectedMetrics.size===1)return;selectedMetrics.delete(k)}else selectedMetrics.add(k);metric=[...selectedMetrics][0];save(workspaceKey('chart-metrics'),{main:[...selectedMetrics],sites:siteMetrics});render()}};$('#edit-dates').onclick=chooseDates;$('#group-sites').onclick=editGroupSites;$('#new-group').onclick=$('#add-group').onclick=newGroup;$('#manage').onclick=manage;$('#settings').onclick=connectionSettings;$('#connect').onclick=$('#banner-connect').onclick=()=>connect(currentAccount&&(!currentAccount.token||currentAccount.expires<=Date.now())?currentAccount.email:undefined);$('#close-modal').onclick=()=>{$('#modal').close();reportGeneration++};$('#modal').addEventListener('click',e=>{if(e.target===$('#modal'))$('#modal').close()});$('#search').oninput=renderSites;$('#sort').onchange=renderSites;$('#refresh').onclick=()=>{if(currentAccount)clearAccountCache(currentAccount.id);if(currentAccount)refreshAccount(currentAccount);else load()};$('#device').onchange=()=>load();$('#period').onchange=()=>{if($('#period').value==='custom'){$('#period').value=previousPeriod;chooseDates()}else{previousPeriod=$('#period').value;load()}};document.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>{if(busy)return;type=b.dataset.type;document.querySelectorAll('[data-type]').forEach(b=>b.classList.toggle('selected',b.dataset.type===type));load()});$('#sites').onchange=e=>{const url=e.target.dataset.assignment;if(url&&!catalogActive()&&!(!demo&&sheetAssignments[url])){assignments[(demo?'demo:':'live:')+url]=e.target.value;persistWorkspace();render()}};$('#sites').onclick=e=>{const toggle=e.target.closest('[data-site-metric]');if(toggle){const url=toggle.dataset.chartSite,k=toggle.dataset.siteMetric,chosen=new Set(siteMetrics[url]||['clicks']);if(chosen.has(k)){if(chosen.size===1)return;chosen.delete(k)}else chosen.add(k);siteMetrics[url]=[...chosen];save(workspaceKey('chart-metrics'),{main:[...selectedMetrics],sites:siteMetrics});render();return}const el=e.target.closest('[data-report]');if(el)report(el.dataset.report)};$('#export').onclick=()=>csv(['Site','Group','Clicks','Impressions','CTR','Position'],visible().map(s=>{const t=totals(data[s.siteUrl]?.current||[]);return[s.name,groups.find(g=>g.id===groupFor(s))?.name||'',t.clicks,t.impressions,t.ctr,t.position]}),'portfolio');$('#modal-content').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.editGroup)editGroupSites(b.dataset.editGroup);if(b.id==='apply-dates')applyDates();if(b.id==='save-group-sites')applyGroupSites();if(b.id==='choose-group-catalog')$('#group-catalog-file').click();if(b.id==='import-group-catalog')importGroupCatalog();if(b.id==='save-sheet-source')saveSheetSource();if(b.id==='save-client'){const id=$('#client-id').value.trim();if(!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id)){toast('Enter a valid Google Client ID.');return}save('mc-client-id',id);toast('Client ID saved.');connectionSettings()}if(b.id==='create-group'){const name=$('#group-name').value.trim();if(!name){toast('Enter a group name.');return}const id=crypto.randomUUID();groups.push({id,name});persistWorkspace();active=id;$('#modal').close();render();editGroupSites()}if(b.id==='another-group')newGroup();if(b.dataset.rename&&!sheetControlled(b.dataset.rename)){const g=groups.find(g=>g.id===b.dataset.rename);modal('Rename group',`<label for="rename-name">Name</label><input id="rename-name" maxlength="60" value="${esc(g.name)}"><button id="save-rename" class="button primary">Save</button>`);$('#save-rename').onclick=()=>{const name=$('#rename-name').value.trim();if(!name)return;g.name=name;persistWorkspace();render();manage()}}if(b.dataset.delete&&!sheetControlled(b.dataset.delete)){const id=b.dataset.delete;groups=groups.filter(g=>g.id!==id);for(const s of sites)if(groupFor(s)===id)assignments[(demo?'demo:':'live:')+s.siteUrl]='';for(const k of Object.keys(assignments))if(assignments[k]===id)assignments[k]='';persistWorkspace();if(active===id)active='all';render();manage()}if(b.dataset.dimension)report(b.dataset.site,b.dataset.dimension);if(b.id==='demo-mode'){setupDemo()}if(b.id==='add-account')connect();if(b.dataset.switchAccount){const account=sessions.get(b.dataset.switchAccount);if(account){if(account.token&&account.expires>Date.now())activateAccount(account);else connect(account.email)}}if(b.dataset.removeAccount)removeAccount(b.dataset.removeAccount)};
$('#account-switch').onchange=e=>{const account=sessions.get(e.target.value);if(account){if(account.token&&account.expires>Date.now())activateAccount(account);else connect(account.email)}};
$('#logout').onclick=()=>{if(currentAccount)removeAccount(currentAccount.id)};
wireCharts($('#chart'));wireCharts($('#sites'));
bootstrap();

