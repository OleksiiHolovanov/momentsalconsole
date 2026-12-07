const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
function harness(fetcher=async()=>({ok:true,json:async()=>({siteEntry:[]})}),storage=new Map(),tabStorage=new Map()){
  const elements=new Map();const timers=[];let oauth;
  function element(selector){if(!elements.has(selector))elements.set(selector,{value:selector==='#period'?'28':selector==='#sort'?'clicks':'',hidden:false,disabled:false,style:{},classList:{toggle(){}},addEventListener(){},focus(){},textContent:'',innerHTML:'',showModal(){this.open=true},close(){this.open=false}});return elements.get(selector)}
  const ctx={document:{querySelector:element,querySelectorAll:()=>[]},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},sessionStorage:{getItem:k=>tabStorage.get(k)||null,setItem:(k,v)=>tabStorage.set(k,v)},window:{MOMENTAL_CONFIG:{googleClientId:'public.apps.googleusercontent.com'}},location:{origin:'https://oleksiiholovanov.github.io'},crypto:{randomUUID:()=> 'new-group'},setTimeout:f=>{timers.push(f)},Date,Math,Map,Number,String,JSON,Blob,URL,AbortController,fetch:fetcher};
  ctx.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient(config){oauth={config};return{requestAccessToken(options){oauth.options=options}}}}}};ctx.window.google=ctx.google;
  vm.createContext(ctx);vm.runInContext(app,ctx);
  return{ctx,element,storage,tabStorage,run:code=>vm.runInContext(code,ctx),oauth:()=>oauth};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const account=(id,email=id+'@example.com')=>({id,email,name:id,token:'token-'+id,expires:Date.now()+3600000,sites:[]});
test('demo renders charts and keeps weighted totals accurate',()=>{
  const h=harness();assert.match(h.element('#sites').innerHTML,/momental.agency/);assert.match(h.element('#chart').innerHTML,/<svg/);
  const t=h.run('totals([{clicks:10,impressions:100,position:2},{clicks:20,impressions:300,position:6}])');assert.equal(t.ctr,.075);assert.equal(t.position,5);
});
test('groups and assignments are isolated between users and survive relogin',()=>{
  const h=harness();h.ctx.a=account('alice');h.ctx.b=account('bob');
  h.run("sessions.set(a.id,a);sessions.set(b.id,b);activateAccount(a);groups=[{id:'alice-group',name:'Private Alice'}];assignments={'live:https://shared.example/':'alice-group'};persistWorkspace();activateAccount(b)");
  assert.equal(h.run('groups.length'),0);assert.equal(h.run('Object.keys(assignments).length'),0);
  h.run("groups=[{id:'bob-group',name:'Private Bob'}];persistWorkspace();activateAccount(a)");assert.equal(h.run('groups[0].name'),'Private Alice');assert.equal(h.run("assignments['live:https://shared.example/']"),'alice-group');
  h.run("removeAccount('alice');sessions.set(a.id,{...a,token:'fresh',expires:Date.now()+10000});activateAccount(sessions.get('alice'))");assert.equal(h.run('groups[0].name'),'Private Alice');
  assert(![...h.storage.values()].some(value=>/token-|fresh/.test(value)));
});
test('demo groups never enter a real user workspace',()=>{
  const h=harness();h.ctx.a=account('alice');h.run("groups=[{id:'demo-custom',name:'Demo only'}];persistWorkspace();sessions.set(a.id,a);activateAccount(a)");assert.equal(h.run('groups.length'),0);h.run('setupDemo()');assert.equal(h.run('groups[0].name'),'Demo only');
});
test('OAuth uses configured client ID, account picker and correct renewal hint',()=>{
  const h=harness();h.run('connect()');assert.equal(h.oauth().config.client_id,'public.apps.googleusercontent.com');assert.equal(h.oauth().options.prompt,'select_account');assert.match(h.oauth().config.scope,/webmasters.readonly/);h.run("connect('alice@example.com')");assert.equal(h.oauth().options.login_hint,'alice@example.com');assert.equal(h.oauth().options.prompt,'');
});
test('Google userinfo controls workspace identity and different tokens load distinct properties',async()=>{
  const calls=[];const h=harness(async(url,options)=>{const auth=options.headers.Authorization;calls.push([url,auth]);if(url.includes('/userinfo'))return{ok:true,json:async()=>({sub:auth.endsWith('token-A')?'A':'B',email:auth.endsWith('token-A')?'a@example.com':'b@example.com',name:auth.endsWith('token-A')?'Alice':'Bob'})};if(url.endsWith('/sites'))return{ok:true,json:async()=>({siteEntry:[{siteUrl:auth.endsWith('token-A')?'https://alice.example/':'https://bob.example/',permissionLevel:'siteOwner'}]})};return{ok:true,json:async()=>({rows:[]})}});
  h.run('connect()');await h.oauth().config.callback({access_token:'token-A',expires_in:3600});await flush();assert.equal(h.run('currentAccount.id'),'A');assert.equal(h.run('sites[0].name'),'alice.example');
  h.run('connect()');await h.oauth().config.callback({access_token:'token-B',expires_in:3600});await flush();assert.equal(h.run('currentAccount.id'),'B');assert.equal(h.run('sites[0].name'),'bob.example');assert.equal(h.run('sessions.size'),2);
  h.run("activateAccount(sessions.get('A'))");await flush();assert.equal(h.run('sites[0].name'),'alice.example');assert(!calls.some(([url,auth])=>url.includes('alice.example')&&auth==='Bearer token-B'));
});
test('late sites response cannot overwrite the newly selected account',async()=>{
  let release;const h=harness(async(url,options)=>options.headers.Authorization==='Bearer token-alice'?await new Promise(resolve=>release=resolve):({ok:true,json:async()=>({siteEntry:[]})}));
  h.ctx.a=account('alice');h.ctx.b=account('bob');h.run('sessions.set(a.id,a);sessions.set(b.id,b);activateAccount(a);activateAccount(b)');await flush();release({ok:true,json:async()=>({siteEntry:[{siteUrl:'https://private-alice.example/',permissionLevel:'siteOwner'}]})});await flush();assert.equal(h.run('currentAccount.id'),'bob');assert.equal(h.run('sites.length'),0);assert(!h.element('#sites').innerHTML.includes('private-alice'));
});
test('switch cancels in-flight analytics and prevents stale chart data',async()=>{
  let release;let oldSignal;const h=harness(async(url,options)=>{if(url.endsWith('/sites'))return{ok:true,json:async()=>({siteEntry:options.headers.Authorization==='Bearer token-alice'?[{siteUrl:'https://private-alice.example/',permissionLevel:'siteOwner'}]:[]})};oldSignal=options.signal;return await new Promise(resolve=>release=resolve)});
  h.ctx.a=account('alice');h.ctx.b=account('bob');h.run('sessions.set(a.id,a);sessions.set(b.id,b);activateAccount(a)');await flush();assert(oldSignal);h.run('activateAccount(b)');assert(oldSignal.aborted);await flush();release({ok:true,json:async()=>({rows:[{keys:['2026-01-01'],clicks:999,impressions:1000,ctr:.999,position:1}]})});await flush();assert.equal(h.run('currentAccount.id'),'bob');assert.equal(h.run('Object.keys(data).length'),0);assert.equal(h.run('busy'),false);
});
test('expired account prevents API requests and offers renewal',async()=>{
  let calls=0;const h=harness(async()=>{calls++;throw Error('must not fetch')});h.ctx.a={...account('alice'),expires:Date.now()-100};h.run('sessions.set(a.id,a);activateAccount(a)');await assert.rejects(h.run("api('/sites')"),/Your Google session has expired/);assert.equal(calls,0);assert.equal(h.run('token'),null);assert.equal(h.element('#connect').innerHTML,'Sign in again');
});
test('logout clears current data and late OAuth callback cannot restore the session',async()=>{
  const h=harness();h.ctx.a=account('alice');h.run("sessions.set(a.id,a);activateAccount(a);groups=[{id:'private',name:'Keep groups'}];persistWorkspace();data={'https://private/':{current:[]}};connect()");const callback=h.oauth().config.callback;h.run("removeAccount('alice')");await callback({access_token:'late-token',expires_in:3600});assert.equal(h.run('currentAccount'),null);assert.equal(h.run('sessions.size'),0);assert.equal(h.run('sites.length'),0);assert.equal(h.run('Object.keys(data).length'),0);assert.equal(h.run('groups.length'),0);assert([...h.storage.values()].some(v=>v.includes('Keep groups')));
});
test('reload restores selected Google account and logout clears tab credentials',async()=>{
  const storage=new Map(),tab=new Map();const h=harness(undefined,storage,tab);h.ctx.a=account('alice');h.run('sessions.set(a.id,a);activateAccount(a)');await flush();
  const reloaded=harness(undefined,storage,tab);assert.equal(reloaded.run('currentAccount.id'),'alice');assert.equal(reloaded.run('demo'),false);assert.equal(reloaded.run('token'),'token-alice');await flush();
  reloaded.run("removeAccount('alice')");const afterLogout=harness(undefined,storage,tab);assert.equal(afterLogout.run('currentAccount'),null);assert.equal(afterLogout.run('sessions.size'),0);assert(![...tab.values()].some(v=>v.includes('token-alice')));
});
test('expired saved credentials retain account label without sending an expired token',()=>{
  const tab=new Map([['momentalconsole:v2:sessions',JSON.stringify({activeId:'alice',demo:false,accounts:[{...account('alice'),expires:Date.now()-1000}]})]]);let calls=0;const h=harness(async()=>{calls++},new Map(),tab);assert.equal(h.run('currentAccount.id'),'alice');assert.equal(h.run('token'),null);assert.equal(calls,0);assert.equal(h.element('#connect').innerHTML,'Sign in again');
});
test('custom dates create an inclusive range and equal-length preceding comparison',()=>{
  const h=harness();h.run("customRange={start:'2026-08-10',end:'2026-08-12'}");h.element('#period').value='custom';const d=h.run('dates()');assert.equal(d.n,3);assert.equal(d.start,'2026-08-10');assert.equal(d.end,'2026-08-12');assert.equal(d.ps,'2026-08-07');assert.equal(d.pe,'2026-08-09');
  const body=h.run("requestBody('2026-08-10','2026-08-12',['date'])");assert.equal(body.dimensionFilterGroups,undefined);
});
test('group picker moves selected sites and removes deselected members',()=>{
  const h=harness();h.run("active='clients'");h.ctx.document.querySelectorAll=selector=>selector==='[data-group-site]:checked'?[{dataset:{groupSite:'https://momental.agency/'}}]:[];h.run('applyGroupSites()');assert.equal(h.run("groupFor(sites.find(s=>s.name==='momental.agency'))"),'clients');assert.equal(h.run("groupFor(sites.find(s=>s.name==='urbanliving.ru'))"),'');assert.equal(h.run('visible().length'),1);
});
test('one response splits current and preceding period strictly by Google row dates',async()=>{
 const calls=[];const h=harness(async(url,options)=>{if(url.endsWith('/sites'))return{ok:true,json:async()=>({siteEntry:[{siteUrl:'https://alice.example/',permissionLevel:'siteOwner'}]})};const body=JSON.parse(options.body);calls.push(body);return{ok:true,json:async()=>({rows:[{keys:[body.startDate],clicks:7,impressions:70,position:4,ctr:.1},{keys:[body.endDate],clicks:42,impressions:420,position:4,ctr:.1}]})}});h.ctx.a=account('alice');h.run('sessions.set(a.id,a);activateAccount(a)');await flush();assert.equal(calls.length,1);assert.equal(h.run("totals(data['https://alice.example/'].current).clicks"),42);assert.equal(h.run("totals(data['https://alice.example/'].previous).clicks"),7);assert.equal(calls[0].startDate,h.run('dates().ps'));assert.equal(calls[0].endDate,h.run('dates().end'));
});
test('remembered workspace remains selected when tab credentials are unavailable',()=>{
  const storage=new Map([['momentalconsole:v2:last-account',JSON.stringify({id:'alice',email:'alice@example.com',name:'Alice'})]]);const h=harness(undefined,storage,new Map());assert.equal(h.run('currentAccount.id'),'alice');assert.equal(h.run('demo'),false);assert.equal(h.run('token'),null);assert.equal(h.element('#profile-email').textContent,'alice@example.com');
});
test('asset URLs are versioned by content so cached legacy code cannot mix with current HTML',()=>{
  const crypto=require('node:crypto'),html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  for(const file of ['app.js','style.css','config.js']){const hash=crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,'../'+file))).digest('hex').slice(0,12);assert(html.includes(file+'?v='+hash));}
});
test('chart aligns sparse dates and comparison values in hover tooltip',()=>{
 const h=harness();h.run("customRange={start:'2026-08-10',end:'2026-08-12'}");h.element('#period').value='custom';h.run('loadedRange=null');
 const rows=h.run("chartRows([{keys:['2026-08-11'],clicks:10,impressions:100,ctr:.1,position:3}])");assert.equal(rows.length,3);assert.equal(rows[1].clicks,10);assert.equal(rows[0].missing,true);
 const tip=h.run("tooltipContent({rows:[{keys:['2026-08-11'],clicks:10,impressions:100,ctr:.1,position:3}],previous:[{keys:['2026-08-08'],clicks:5,impressions:50,ctr:.1,position:6}]},0)");assert.match(tip,/2026-08-11/);assert.match(tip,/2026-08-08/);assert.match(tip,/Average CTR/);assert.match(tip,/100%/);assert.match(tip,/class=\"gain\">−50%/);
 const svg=h.run("lineChart([],[],false,['clicks','impressions','ctr','position'])");assert.equal((svg.match(/data-series=/g)||[]).length,8);
});
test('all search types merge counts and weight position only for eligible impressions',()=>{
 const h=harness();const result=h.run("mergeSearchRows([[{keys:['2026-08-10'],clicks:10,impressions:100,position:2}],[{keys:['2026-08-10'],clicks:20,impressions:300,position:6}],[{keys:['2026-08-10'],clicks:50,impressions:600}]])");assert.equal(result[0].clicks,80);assert.equal(result[0].impressions,1000);assert.equal(result[0].ctr,.08);assert.equal(result[0].position,5);h.ctx.rows=result;assert.equal(h.run('totals(rows).position'),5);
});
test('all search tab queries six sources but query detail uses supported sources',async()=>{
 const requested=[];const h=harness(async(url,options)=>{requested.push(JSON.parse(options.body).type);return{ok:true,json:async()=>({rows:[]})}});h.ctx.a=account('alice');h.run("type='all';nextGoogleRequestAt=0");h.ctx.setTimeout=resolve=>resolve();await h.run("query({siteUrl:'https://example/'},'2026-08-10','2026-08-12',['date'],a)");assert.deepEqual(requested,['web','image','video','news','discover','googleNews']);requested.length=0;await h.run("query({siteUrl:'https://example/'},'2026-08-10','2026-08-12',['query'],a)");assert.deepEqual(requested,['web','image','video','news']);
});

test('repeat all-tab request is cached and single-type tab reuses its source',async()=>{const requested=[];const h=harness(async(url,options)=>{const body=JSON.parse(options.body);requested.push(body.type);return{ok:true,json:async()=>({rows:[{keys:[body.endDate],clicks:1,impressions:10,ctr:.1,position:3}]})}});h.ctx.a=account('alice');h.ctx.setTimeout=f=>f();h.run("type='all'");await h.run("query({siteUrl:'https://example/'},'2026-08-01','2026-08-31',['date'],a)");assert.equal(requested.length,6);await h.run("query({siteUrl:'https://example/'},'2026-08-01','2026-08-31',['date'],a)");h.run("type='web'");await h.run("query({siteUrl:'https://example/'},'2026-08-10','2026-08-31',['date'],a)");assert.equal(requested.length,6);h.run("clearAccountCache('alice')");assert.equal(h.run('analyticsCache.size'),0)});
test('zero previous-period rows remain zero and out-of-range Google dates are rejected',async()=>{const h=harness(async()=>({ok:true,json:async()=>({rows:[{keys:['2026-09-15'],clicks:3,impressions:30,position:2,ctr:.1}]})}));h.ctx.a=account('alice');await assert.rejects(h.run("query({siteUrl:'https://example/'},'2026-04-04','2026-07-02',['date'],a)"),/outside the requested range/);h.run("sites=[{siteUrl:'https://example/'}];data={'https://example/':{previous:[],current:[]}};");assert.equal(h.run('totals(aggregate(sites,true)).clicks'),0)});
test('142 sites use one request per source for both periods and cache repeat tabs',async()=>{
 let count=0;const h=harness(async(url,options)=>{if(url.endsWith('/sites'))return{ok:true,json:async()=>({siteEntry:Array.from({length:142},(_,i)=>({siteUrl:'https://site'+i+'.example/',permissionLevel:'siteOwner'}))})};count++;const body=JSON.parse(options.body);return{ok:true,json:async()=>({rows:[{keys:[body.endDate],clicks:1,impressions:10,position:3,ctr:.1}]})}});h.ctx.setTimeout=f=>f();h.ctx.a=account('alice');h.run('sessions.set(a.id,a);activateAccount(a)');await flush();assert.equal(count,142);assert.equal(h.run('Object.keys(data).length'),142);h.run("type='all'");await h.run('load()');assert.equal(count,142*6);assert.equal(h.run('totals(aggregate(sites)).clicks'),142*6);assert.equal(h.run('totals(aggregate(sites,true)).clicks'),0);h.run("type='web'");await h.run('load()');h.run("type='all'");await h.run('load()');assert.equal(count,142*6);
});


test('one-time import replaces old groups and normalizes domains, headings and PBN prefix',()=>{
 const h=harness();h.ctx.a=account('alice');h.run("sessions.set(a.id,a);activateAccount(a);groups=[{id:'old',name:'Old group'}];assignments={'live:https://unlisted.example.com/':'old'};sites=[{siteUrl:'sc-domain:example.com'},{siteUrl:'https://www.example.org/path/'},{siteUrl:'https://pbn.example.net/'},{siteUrl:'https://unlisted.example.com/'},{siteUrl:'https://footer.example.com/'}]");
 h.run("applySheetGroups([['Domain'],['France'],['https://WWW.Example.com/abc'],['Brazil'],['example.org'],['Inbox E-mail'],['footer.example.com']],[['Domain'],['World'],['example.com'],['pbn.example.net']])");
 assert.equal(h.run("groups.map(g=>g.name).join('|')"),'France|Brazil|PBN World');
 assert.equal(h.run("groups.find(g=>g.id===groupFor(sites[0])).name"),'France');
 assert.equal(h.run("groups.find(g=>g.id===groupFor(sites[1])).name"),'Brazil');
 assert.equal(h.run("groups.find(g=>g.id===groupFor(sites[2])).name"),'PBN World');
 assert.equal(h.run("groupFor(sites[3])"),'');assert.equal(h.run("groupFor(sites[4])"),'');
 assert.equal(h.run('Object.keys(assignments).length'),0);
 h.run("installCatalog({version:1,groups:{GULF:['example.com']}})");
 assert.equal(h.run("groups.map(g=>g.name).join('|')"),'GULF');assert.equal(h.run("groupFor(sites[2])"),'');
 assert.throws(()=>h.run("installCatalog({version:1,groups:{Empty:[]}})"),/No domains/);
 assert.equal(h.run("groups[0].name"),'GULF');
});
test('successful one-time Sheets import reads only first two columns A and never reads Sheets again',async()=>{
 const requests=[];let fail=true;
 const h=harness(async(url,options)=>{requests.push([url,options.headers.Authorization]);if(url.includes('sheets.googleapis.com')){if(fail)return{ok:false,status:403};if(url.includes('batchGet'))return{ok:true,json:async()=>({valueRanges:[{values:[['Domain'],['France'],['example.com']]},{values:[['Domain'],['World'],['later.example.net']]}]})};return{ok:true,json:async()=>({sheets:[{properties:{title:'PBN',index:1}},{properties:{title:'Sheet2',index:0}},{properties:{title:'Other',index:2}}]})}}if(url.endsWith('/sites'))return{ok:true,json:async()=>({siteEntry:[{siteUrl:'sc-domain:example.com',permissionLevel:'siteOwner'}]})};return{ok:true,json:async()=>({rows:[]})}});
 h.ctx.a=account('alice');h.run("sessions.set(a.id,a);activateAccount(a)");await flush();
 h.run("groups=[{id:'old',name:'Old'}];persistWorkspace();save(workspaceKey('sheet-source'),'testSpreadsheetId123456789');refreshAccount(a)");await flush();
 assert.match(h.run('sheetError'),/403/);assert.equal(h.run("groups[0].name"),'Old');
 fail=false;await h.run('refreshAccount(a)');
 assert.equal(h.run("groups.find(g=>g.id===groupFor(sites[0])).name"),'France');
 assert.equal(h.run("groups.some(g=>g.name==='Old')"),false);
 const request=requests.find(([url])=>url.includes('batchGet'));assert.match(decodeURIComponent(request[0]),/ranges='Sheet2'!A:A&ranges='PBN'!A:A/);assert(!request[0].includes('Other'));assert.equal(request[1],'Bearer token-alice');
 const count=requests.filter(([url])=>url.includes('sheets.googleapis.com')).length;
 fail=true;await h.run('refreshAccount(a)');assert.equal(requests.filter(([url])=>url.includes('sheets.googleapis.com')).length,count);
 assert.equal(h.run('sheetError'),'');assert.equal(h.run("groups.find(g=>g.id===groupFor(sites[0])).name"),'France');
});
test('catalog applies to all Google workspaces but not demo and retains domains for future properties',async()=>{
 const h=harness(async(url,options)=>url.endsWith('/sites')?{ok:true,json:async()=>({siteEntry:[{siteUrl:options.headers.Authorization.endsWith('alice')?'sc-domain:example.com':'sc-domain:other.net',permissionLevel:'siteOwner'}]})}:{ok:true,json:async()=>({rows:[]})});
 h.ctx.a=account('alice');h.ctx.b=account('bob');
 h.run("sessions.set(a.id,a);sessions.set(b.id,b);activateAccount(a)");await flush();
 h.run("installCatalog({version:1,groups:{France:['example.com'],'PBN World':['other.net']}})");
 assert.equal(h.run('groupFor(sites[0])'),'sheet:France');
 h.run('activateAccount(b)');await flush();assert.equal(h.run('groupFor(sites[0])'),'sheet:PBN World');
 h.run('setupDemo()');assert.equal(h.run('groups[0].name'),'My projects');
 h.run('activateAccount(a)');await flush();assert.equal(h.run('groupFor(sites[0])'),'sheet:France');
 h.run('connect()');assert(!h.oauth().config.scope.includes('spreadsheets.readonly'));
});
test('one-time JSON file import replaces groups through the UI and persists on reload',async()=>{
 const h=harness(async(url)=>url.endsWith('/sites')?{ok:true,json:async()=>({siteEntry:[{siteUrl:'sc-domain:example.com',permissionLevel:'siteOwner'}]})}:{ok:true,json:async()=>({rows:[]})});
 h.ctx.a=account('alice');h.run("sessions.set(a.id,a);activateAccount(a)");await flush();
 h.run("groups=[{id:'old',name:'Old'}];persistWorkspace();manage()");
 assert.match(h.element('#modal-content').innerHTML,/Replace groups/);
 h.element('#group-catalog-file').files=[{size:100,text:async()=>JSON.stringify({version:1,groups:{France:['example.com']}})}];
 await h.run('importGroupCatalog()');assert.equal(h.run("groups[0].name"),'France');assert.equal(h.run('groupFor(sites[0])'),'sheet:France');
 const reloaded=harness(undefined,h.storage,h.tabStorage);assert.equal(reloaded.run("groups[0].name"),'France');assert.equal(reloaded.run('catalogActive()'),true);
});

test('English file selector labels replace native localized input text',()=>{
 const h=harness();h.ctx.a=account('alice');h.run("sessions.set(a.id,a);activateAccount(a);manage()");
 const markup=h.element('#modal-content').innerHTML;assert.match(markup,/Choose file/);assert.match(markup,/No file selected/);assert.match(markup,/type="file"[^>]+hidden/);
 h.element('#group-catalog-file').files=[{name:'groups.json'}];h.element('#group-catalog-file').onchange();assert.equal(h.element('#group-catalog-filename').textContent,'groups.json');
 h.element('#group-catalog-file').files=[];h.element('#group-catalog-file').onchange();assert.equal(h.element('#group-catalog-filename').textContent,'No file selected');
});
test('date entry uses explicit English ISO format and rejects invalid calendar dates',()=>{
 const h=harness();h.run('chooseDates()');assert.match(h.element('#modal-content').innerHTML,/Start date \(YYYY-MM-DD\)/);
 h.element('#date-start').value='2026-02-30';h.element('#date-end').value='2026-03-05';h.run('applyDates()');assert.match(h.element('#toast').textContent,/Choose a valid range/);
 h.element('#date-start').value='2026-02-28';h.run('applyDates()');assert.equal(h.run('customRange.start'),'2026-02-28');
});
test('Google API errors use English summaries rather than localized external text',()=>{
 const h=harness();assert.match(h.run("googleApiError(403,{message:'Zugriff verweigert'})"),/denied access/);assert.match(h.run("googleApiError(429,{})"),/request limit/);assert.match(h.run("googleApiError(403,{status:'SERVICE_DISABLED'})"),/API is disabled/);
});

