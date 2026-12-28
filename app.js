/* Money Tracker. Signs in with Google and keeps entries in Cloud Firestore.
   users/<your id>/months/2026-12 holds {e: {id: entry}}. A removed entry is stored as null.
   users/<your id>/app/settings holds accounts, budgets, shared plans and people.
   Firestore keeps a copy on the device, so logging works offline and syncs later.
   The config below is meant to be public. Your Firestore security rules protect the data. */
import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, setDoc, writeBatch, FieldPath, waitForPendingWrites, terminate, clearIndexedDbPersistence} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

const app = initializeApp({
  apiKey: 'AIzaSyD7aPcQHyKM2nHbCZ0nkpm97KOttDaEhDA',
  authDomain: 'money-tracker-adff9.firebaseapp.com',
  projectId: 'money-tracker-adff9',
  storageBucket: 'money-tracker-adff9.firebasestorage.app',
  messagingSenderId: '704181948629',
  appId: '1:704181948629:web:c43356484f94f40bd1525c'
});
const auth = getAuth(app);
const fs = initializeFirestore(app, {localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()})});
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const peso=n=>(n<-.004?'-':'')+'₱'+Math.abs(n).toLocaleString('en-PH',{maximumFractionDigits:2,minimumFractionDigits:Math.round(Math.abs(n)*100)%100?2:0});
const tiny=n=>n>=1000?(n/1000).toFixed(n<9950?1:0).replace('.0','')+'k':String(Math.round(n));
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const date=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)};
const plus=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
const fmt=(s,o={weekday:'short',month:'short',day:'numeric'})=>date(s).toLocaleDateString('en-US',o);
const today=()=>iso(new Date()),sum=(a,f)=>a.reduce((t,x)=>t+f(x),0),low=s=>(s||'').trim().toLowerCase();
const monday=d=>plus(d,-((d.getDay()+6)%7));

/* ---- colours and icons ---- */
const P={lime:'#cde08f',butter:'#f6dc74',pink:'#f7bfde',sky:'#b9cdf0',lilac:'#dedaf8',over:'#ffa3a0',wayover:'#f0625f'};
// Category and account colours follow the Money Tracker sheet; the rest use the same palette. [light, strong, icon]
const CATS={out:{"Transpo":["#F9CB9C","#F6B26B","bus"],"Food":["#D9EAD3","#93C47D","hamburger"],"Groceries":["#B6D7A8","#6AA84F","shopping-cart"],"Subscription":["#D9D2E9","#B4A7D6","television"],"Mobile Load":["#C9DAF8","#6D9EEB","mobile-phone-with-arrow"],"Accessories":["#FFF2CC","#F1C232","sunglasses"],"School Supplies":["#EA9999","#E06666","backpack"],"Study Hub":["#D0E0E3","#76A5AF","books"],"Apparel":["#B4A7D6","#8E7CC3","t-shirt"],"Health & Beauty":["#EAD1DC","#E29AB9","lotion-bottle"],"Medications":["#F7D0C8","#EE9C8C","pill"],"Doctor":["#CDE8DC","#74B79A","stethoscope"],"Tech Accessories":["#D5A6BD","#C27BA0","headphone"],"Leisure":["#FFE599","#FFD966","popcorn"],"Credit Payment":["#E6B8AF","#DD7E6B","credit-card"],"Moneylending":["#DD7E6B","#CC4125","handshake"],"Bank Fees":["#DDE3EA","#93A4B8","bank"],"Gifts":["#F4CCCC","#F08A9B","wrapped-gift"],"Household Items":["#A2C4C9","#45818E","couch-and-lamp"],"Laundry":["#C9E4EE","#7FB8CF","washer"],"Paid Toilet":["#CFE2F3","#9FC5E8","toilet"],"Other":["#EFEFEF","#B7B7B7","sparkles"]},in:{"Salary":["#D9EAD3","#93C47D","briefcase"],"Allowance":["#FFF2CC","#FFD966","purse"],"Remittance":["#C9DAF8","#6D9EEB","incoming-envelope"],"Monthly Juice":["#FCE5CD","#F6B26B","beverage-box"],"Loan":["#F4CCCC","#E06666","money-with-wings"],"Debt Collection":["#D9D2E9","#8E7CC3","coin"],"Interest & Cashback":["#E3EDC8","#B9D77B","percent"],"Other income":["#EFEFEF","#B7B7B7","money-bag"]}};
CATS.out['Passing Through']=['#D0E0E3','#A2C4C9','counterclockwise-arrows-button'];CATS.in['Money Back']=['#D0E0E3','#A2C4C9','counterclockwise-arrows-button'];
const LENT=['Moneylending','Passing Through'],REPAID=['Debt Collection','Money Back'];
const ACC={Cash:['#D9EAD3','#274E13'],Gcash:['#C9DAF8','#1C4587'],Maribank:['#FCE5CD','#783F04'],BPI:['#F4CCCC','#660000']};
const LOGO={Cash:['#38761D','C'],Gcash:['#0067D9','G'],Maribank:['#C94F00','M'],BPI:['#A61C1C','B']};
const meta=(cat,t='out')=>(CATS[t]||CATS.out)[cat]||CATS.out.Other;
const use=n=>`<svg class="ic" aria-hidden="true"><use href="#l-${n}"/></svg>`;
const PICK=[[/jeep/i,'minibus'],[/tri(c|k)|tricab|bao|sikad|rela/i,'auto-rickshaw'],[/move ?it|angkas|grab|joyride/i,'motor-scooter'],[/tea/i,'bubble-tea'],[/coffee/i,'hot-beverage'],[/water/i,'droplet'],[/print/i,'printer'],[/lunch|dinner|rice/i,'curry-rice'],[/donut/i,'doughnut'],[/canton|pasta|lasagna|noodle/i,'spaghetti'],[/movie|netflix/i,'clapper-board'],[/game/i,'video-game']];
const glyph=r=>r.t==='xfer'?'counterclockwise-arrows-button':r.t==='credit'?'receipt':(PICK.find(p=>r.t==='out'&&p[0].test(r.name||''))||[0,meta(r.cat,r.t)[2]])[1];
const badge=r=>`<span class="badge" style="background:${r.t==='xfer'?'#CFE2F3':r.t==='credit'?'#E6B8AF':meta(r.cat,r.t)[0]}">${use(glyph(r))}</span>`;
const accStyle=a=>{const c=ACC[a]||['#D9D2E9','#20124D'];return `background:${c[0]};color:${c[1]}`};
const tag=a=>`<em class="tag" style="${accStyle(a)}">${esc(a)}</em>`;
const logo=a=>{const l=LOGO[a]||['#674EA7',esc([...a][0]||'').toUpperCase()];return `<i class="logo" style="background:${l[0]}" aria-hidden="true">${l[1]}</i>`};
const EYES='<path d="M8.500 9.500h.01M15.500 9.500h.01" stroke-width="2.600"/>';
const RATE={aff:[['Super cheap','#93C47D','<path d="M7 9.500q1.500-2 3 0M14 9.500q1.500-2 3 0M7 13.500h10q-1 5-5 5t-5-5z"/>'],['Cheap','#B9D77B',EYES+'<path d="M8 14q4 4 8 0"/>'],['Fair','#FFD966',EYES+'<path d="M8.500 15.500h7"/>'],['Pricey','#F6B26B',EYES+'<path d="M8 16.500q4-3.500 8 0"/>'],['Ouch!','#E06666','<path d="M7 8l3 1.800L7 11.500M17 8l-3 1.800 3 1.700"/><ellipse cx="12" cy="16" rx="2.500" ry="2.800"/>']],
ess:[['Just a want','#F08AB4','<use href="#l-popcorn"/>'],['Nice to have','#F7B6A3','<use href="#l-wrapped-gift"/>'],['In between','#FFD966','<path d="M12 4v16M8 20h8M5 7h14M5 7l-2.500 6h5zM19 7l-2.500 6h5z"/>'],['Useful','#A9D08E','<path d="M7 11v9H4v-9zM7 11l4-7a2 2 0 0 1 2.500 2.500L13 10h5a2 2 0 0 1 2 2.500l-1.500 6a2 2 0 0 1-2 1.500H7"/>'],['Must have','#6AA84F','<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM8.500 12l2.500 2.500 4.500-5"/>']]};
const TITLE={aff:'Affordability',ess:'Essentiality'};

/* ---- saving ---- */
let hide=false,last='',rows=[],settings=[],view='home',tab='week',ptab='budget',week=monday(new Date()),month=new Date(),sel=today(),stab='juice',fare=null,cu=null,qk=[],cat=null,todayCat=null,q='',ft='',form=null,keys=true;
let jtab='pay',jopen='',bcat='',bank='',mt=null,ringBy=null,user=null,months={},pending={},waitingIds=new Set(),stops=[],state='loading',setReady=false,fromCache=true,base=new Map(),setBase='[]',later=false;
const KIND={out:'Expense',in:'Income',xfer:'Transfer',credit:'Credit'};
const copy=x=>JSON.parse(JSON.stringify(x)),newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const print=r=>{const{u,...x}=r;return JSON.stringify(Object.entries(x).filter(e=>e[1]!==undefined).sort((a,b)=>a[0]<b[0]?-1:1))};
const monthRef=m=>doc(fs,'users',user.uid,'months',m),settingsRef=()=>doc(fs,'users',user.uid,'app','settings');
function failed(e){if(e.code==='permission-denied'){state='denied';draw()}else toast(e.code==='resource-exhausted'?'Today’s free limit is used up. Try again tomorrow.':'Something didn’t save. Check your connection and try again.')}
function rebuild(){
 const m=new Map();Object.values(months).forEach(e=>Object.entries(e).forEach(([id,r])=>{if(r&&(!m.has(id)||(m.get(id).u||0)<(r.u||0)))m.set(id,{...r,id})}));
 rows=[...m.values()].filter(r=>KIND[r.t]&&r.date).map(r=>{const x=copy(r);if(x.t==='xfer')x.fee=+x.fee||0;return x}).sort((a,b)=>a.ts-b.ts);base=new Map(rows.map(r=>[r.id,print(r)]))}
function listen(){
 state='loading';draw();
 stops=[onSnapshot(collection(fs,'users',user.uid,'months'),{includeMetadataChanges:true},s=>{
  const next={},waiting=new Set();s.docs.forEach(d=>{next[d.id]=d.data().e||{}});
  // Entries in a month that the server hasn't confirmed, and that changed on this device
  s.docs.forEach(d=>{if(d.metadata.hasPendingWrites)Object.keys(next[d.id]).forEach(id=>{if(pending[id])waiting.add(id)})});
  if(!s.metadata.hasPendingWrites)pending={};
  const sig=()=>[...base].map(x=>x.join()).sort().join()+[...waitingIds].join()+state,was=sig();
  months=next;waitingIds=waiting;fromCache=s.metadata.fromCache;if(!(s.metadata.fromCache&&s.empty&&navigator.onLine))state='ready';
  rebuild();was===sig()?showStatus():arrive()},failed),
 onSnapshot(settingsRef(),{includeMetadataChanges:true},s=>{
  if(s.metadata.fromCache&&!s.exists())return;const l=(s.data()||{}).list||[],j=JSON.stringify(l),same=setReady&&j===JSON.stringify(copy(settings));
  settings=copy(l);setBase=JSON.stringify(settings);setReady=true;if(!same)arrive()},failed)]}
// Another device changed something. Redraw without closing what's open; wait if a field is being typed in.
let soon;
function arrive(){if(state==='loading'||!$('.st'))return arriveNow();clearTimeout(soon);soon=setTimeout(arriveNow,60)}
function arriveNow(){if($('#app').contains(document.activeElement)&&document.activeElement.matches('input:not([type=checkbox]):not([type=range])')){later=true;return showStatus()}
 later=false;const open=[...document.querySelectorAll('#app details')].map(d=>d.open),y=scrollY;draw();document.querySelectorAll('#app details').forEach((d,i)=>{if(open[i])d.open=true});scrollTo(0,y)}
document.addEventListener('focusout',()=>setTimeout(()=>{if(later)arrive()},400));
// Writes aren't awaited: offline, Firestore keeps them and sends them later.
// Changes go out in groups, so restoring a big backup is a few saves and not hundreds.
let ops=[];
function queue(id,r){const old=Object.keys(months).filter(m=>months[m][id]&&(!r||m!==r.date.slice(0,7))),put=(m,v)=>{ops.push([m,id,v]);(months[m]=months[m]||{})[id]=v};
 if(r)put(r.date.slice(0,7),r);old.forEach(m=>put(m,null));pending[id]=true;waitingIds.add(id)}
function flush(){const all=ops;ops=[];for(let i=0;i<all.length;i+=400){const batch=writeBatch(fs);all.slice(i,i+400).forEach(([m,id,v])=>batch.set(monthRef(m),{e:{[id]:v}},{mergeFields:[new FieldPath('e',id)]}));batch.commit().catch(failed)}}
// Sends only what changed since the last save or sync
function persist(){
 if(state!=='ready')return;const now=new Set();
 rows.forEach(r=>{now.add(r.id);const k=print(r);if(base.get(r.id)!==k){r.u=Date.now();base.set(r.id,k);queue(r.id,copy(r))}});
 [...base.keys()].forEach(id=>{if(!now.has(id)){base.delete(id);queue(id,null)}});flush();
 const j=JSON.stringify(copy(settings));if(j!==setBase){if(!setReady&&fromCache){settings=JSON.parse(setBase);return toast('Connect to the internet once first, so your saved plan can load.')}setBase=j;setReady=true;setDoc(settingsRef(),{list:JSON.parse(j)}).catch(failed)}}
const status=()=>!navigator.onLine?'Offline':waitingIds.size?'Syncing…':fromCache?'Checking…':'Synced',showStatus=()=>{const e=$('#st');if(e){e.textContent=status();e.className='st '+(status()==='Synced'?'ok':'')}};
const enter=()=>signInWithPopup(auth,new GoogleAuthProvider()).catch(e=>{if(!/popup-closed|cancelled-popup/.test(e.code))toast(e.code==='auth/unauthorized-domain'?'Add this website to Authorized domains in Firebase.':e.code==='auth/popup-blocked'?'Allow pop-ups for this site, then try again.':e.code==='auth/operation-not-allowed'?'Turn on Google sign-in in Firebase.':'Couldn’t sign in: '+e.code)});
async function leave() {
  let timer;
  const sent = await Promise.race([waitForPendingWrites(fs).then(() => true), new Promise(r => { timer = setTimeout(() => r(false), 4000); })]);
  clearTimeout(timer);
  if (!sent && !confirm('Some changes haven’t synced and will be lost. Sign out anyway?')) return;
  stops.forEach(f => f()); stops = [];
  try { await signOut(auth); await terminate(fs); await clearIndexedDbPersistence(fs); } catch (e) {}
  location.reload();   // also drops the copy held in this tab
}

/* ---- backups ---- */
function save_(filename, data) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], {type: filename.endsWith('.csv') ? 'text/csv' : 'application/json'})); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function csv() {
  const q = v => { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v) && isNaN(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const cols = [['Type', r => KIND[r.t]], ['Date', r => r.date], ['Name', r => r.name], ['Category', r => r.cat], ['Amount', r => r.amt], ['Account', r => r.acc], ['To', r => r.to], ['Fee', r => r.fee], ['Platform', r => r.platform], ['Affordability', r => r.aff], ['Essentiality', r => r.ess], ['Notes', r => r.note]];
  return '\ufeff' + [cols.map(c => c[0])].concat(rows.slice().sort((a, b) => a.date < b.date ? -1 : 1).map(r => cols.map(c => c[1](r)))).map(l => l.map(q).join(',')).join('\r\n');
}

async function bringBack(file){
 let d;try{d=JSON.parse(await file.text())}catch(e){}
 const good=d&&Array.isArray(d.rows)&&Array.isArray(d.settings)&&d.settings.every(x=>x&&x.kind)&&d.rows.every(r=>r&&KIND[r.t]&&/^\d{4}-\d\d-\d\d$/.test(r.date)&&typeof r.amt==='number'&&typeof r.ts==='number');
 if(!good)return toast('That isn’t a Money Tracker backup file.');if(state!=='ready'||!setReady&&fromCache||(fromCache&&navigator.onLine))return toast('Still loading. Try again in a moment.');
 const extra=d.rows.filter(r=>!rows.some(x=>r.id?x.id===r.id:x.ts===r.ts&&x.t===r.t)).map((r,i)=>({...r,id:r.id||r.ts.toString(36)+'b'+i})),plan=d.settings.filter(n=>!settings.some(o=>o.kind===n.kind&&low(o.name)===low(n.name)));
 rows=[...rows,...extra];settings=[...settings,...plan];persist();draw();toast(extra.length||plan.length?`Added ${extra.length} entries and ${plan.length} plan items`:'You already have everything in that backup')}

/* ---- numbers ---- */
const accounts=()=>{const own=settings.filter(s=>s.kind==='account').map(s=>s.name),m=new Map();(own.length?own:Object.keys(ACC)).concat(rows.flatMap(r=>r.t==='credit'?[]:[r.acc,r.to])).forEach(x=>{if(x&&!m.has(low(x)))m.set(low(x),x)});return[...m.values()]};
const num=s=>+String(s).replace(/[₱,\s]/g,'')||0,commas=n=>n.toLocaleString('en-PH',{maximumFractionDigits:2});
const set=(k,n)=>settings.find(s=>s.kind===k&&(!n||s.name===n));
const effect=(r,a)=>r.t==='in'?(r.acc===a?r.amt:0):r.t==='out'?(r.acc===a?-r.amt:0):r.t==='xfer'?(r.acc===a?-r.amt-r.fee:0)+(r.to===a?r.amt:0):0;
const balance=(a,until='9')=>(set('account',a)?.amt||0)+sum(rows.filter(r=>r.date<=until),r=>effect(r,a));
const worth=until=>sum(accounts(),a=>balance(a,until));
// Lending, passing money along and friends' plan shares move your balance but aren't your spending, unless the switch in Plan is off.
const apart=()=>set('apart')?.amt!==0;
const cost=r=>r.t==='xfer'?r.fee||0:r.t!=='out'?0:!apart()?r.amt:LENT.includes(r.cat)?0:r.own??r.amt;
const income=r=>r.t!=='in'||(apart()&&(REPAID.includes(r.cat)||r.cat==='Monthly Juice'))?0:r.amt;
const spentOn=d=>sum(rows.filter(r=>r.date===d),cost);
// Spending as a list. A transfer's fee counts as a Bank Fees expense.
const spends=()=>rows.filter(cost).map(r=>r.t==='xfer'?{id:r.id,ts:r.ts,t:'out',date:r.date,name:'Transfer fee',cat:'Bank Fees',amt:r.fee,acc:r.acc}:r);
const outs=(a,b)=>spends().filter(r=>r.date>=a&&r.date<=b);
const earned=(a,b)=>rows.filter(r=>income(r)&&r.date>=a&&r.date<=b),notMine=(a,b)=>sum(rows.filter(r=>r.t==='in'&&!income(r)&&r.date>=a&&r.date<=b),r=>r.amt);
const limit=()=>set('daily')?.amt||300;
const weekly=()=>set('weekly')?.amt||0;
const level=v=>!v?null:v<=limit()*.5?'lime':v<=limit()?'butter':v<=limit()*1.5?'over':'wayover';
const byCat=list=>Object.entries(list.reduce((m,r)=>(m[r.cat]=(m[r.cat]||0)+cost(r),m),{})).sort((a,b)=>b[1]-a[1]);
const newest=list=>list.slice().sort((a,b)=>b.date.localeCompare(a.date)||b.ts-a.ts);
const label=r=>r.t==='xfer'?r.acc+' to '+r.to:r.name;
function quick(){const m=new Map();rows.filter(r=>r.t==='out'&&!LENT.includes(r.cat)&&!r.plan&&!r.loan).slice(-250).forEach(r=>{const k=low(r.name),g=m.get(k)||{n:0,p:{}};g.n++;g.r=r;g.p[r.amt]=(g.p[r.amt]||0)+1;m.set(k,g)});
 const a=[...m.values()].sort((x,y)=>y.n-x.n).map(g=>({...g.r,prices:Object.entries(g.p).sort((x,y)=>y[1]-x[1]).slice(0,4).map(x=>+x[0]).sort((x,y)=>x-y)}));
 return a.length?a:[['Jeep',[10,12,25,30]],['Tricab',[10,15,20]],['Bus',[20,22]],['Bao-Bao',[20,50]]].map(([name,prices])=>({name,prices,amt:prices[0],cat:'Transpo',acc:'Cash',t:'out',aff:0,ess:0}))}

/* ---- Monthly Juice, lending and installments ---- */
// A plan that moves a week later each month: next renewal is a month and a week after the last logged payment, or the date typed in
function shiftDue(p){const l=rows.filter(r=>r.t==='out'&&low(r.name)===low(p.name)).reduce((m,r)=>r.date>m?r.date:m,'');let c='';if(l){const d=date(l),e=new Date(d.getFullYear(),d.getMonth()+2,0).getDate();c=iso(plus(new Date(d.getFullYear(),d.getMonth()+1,Math.min(d.getDate(),e)),7))}return p.next&&p.next>l?p.next:c||null}
const thisMonth=()=>today().slice(0,7),addM=(m,n)=>{const[a,b]=m.split('-').map(Number);return iso(new Date(a,b-1+n,1)).slice(0,7)},monthName=(m,o={month:'short'})=>date(m+'-01').toLocaleDateString('en-US',o);
const and=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a.at(-1);
const plans=()=>settings.filter(s=>s.kind==='plan'),members=()=>settings.filter(s=>s.kind==='member');
const groupOf=p=>p.group||p.name,svcs=()=>[...new Set(plans().map(groupOf))].map(name=>{const ps=plans().filter(p=>groupOf(p)===name);return{name,ps,each:+ps[0].each||0,cost:sum(ps,p=>p.amt)}});
const slots=(m,s)=>+m.slots?.[s.name]||0,rateOf=m=>sum(svcs(),s=>slots(m,s)*s.each),taken=s=>sum(members(),m=>slots(m,s));
const ownShare=(p,amt=p.amt)=>{const s=svcs().find(s=>s.name===groupOf(p));return Math.max(0,Math.round((amt-taken(s)*s.each/s.ps.length)*100)/100)};
const onIt=m=>svcs().filter(s=>slots(m,s)).map(s=>s.name+(slots(m,s)>1?' x'+slots(m,s):'')+' '+peso(slots(m,s)*s.each));
const covered=n=>new Set(rows.filter(r=>r.t==='in'&&r.cat==='Monthly Juice'&&low(r.who||r.name)===low(n)).flatMap(r=>r.months||[r.date.slice(0,7)]));
const unpaid=m=>{const c=covered(m.name),o=[];if(rateOf(m))for(let x=m.from||thisMonth();x<=thisMonth();x=addM(x,1))if(!c.has(x))o.push(x);return o};
const toCollect=()=>sum(members(),m=>unpaid(m).length*rateOf(m));
function owed(){const m=new Map();rows.forEach(r=>{const l=r.t==='out'&&LENT.includes(r.cat),b=r.t==='in'&&REPAID.includes(r.cat);if(!l&&!b)return;const n=(r.who||r.name).trim(),k=low(n),g=m.get(k)||{name:n,lent:0,back:0,last:''};l?g.lent+=r.amt:g.back+=r.amt;if(r.date>g.last)g.last=r.date;m.set(k,g)});return[...m.values()].map(g=>({...g,left:Math.round((g.lent-g.back)*100)/100})).sort((a,b)=>b.left-a.left)}
const people=()=>[...new Set([...owed().map(o=>o.name),...members().map(m=>m.name)])];
const step=(r,i)=>{const s=date(r.date);return r.ptype==='Monthly'?iso(new Date(s.getFullYear(),s.getMonth()+i+1,Math.min(r.day||s.getDate(),28))):iso(plus(s,(r.ptype==='Weekly'?7:14)*(i+1)))};
const loans=()=>rows.filter(r=>r.t==='credit').map(r=>{const paid=Math.min(r.num,(+r.done||0)+rows.filter(x=>x.loan===r.id).length);return{...r,paid,left:Math.round((r.num-paid)*r.inst*100)/100,next:paid<r.num?step(r,paid):null}});
function dues(){const t=new Date(),out=[],on=(m,d)=>iso(new Date(t.getFullYear(),m,Math.min(d,new Date(t.getFullYear(),m+1,0).getDate())));
 settings.filter(s=>s.kind==='plan'&&!(s.shift&&!shiftDue(s))).forEach(s=>{const paid=rows.some(r=>r.t==='out'&&low(r.name)===low(s.name)&&r.date.startsWith(today().slice(0,7)));out.push({name:s.name,amt:s.amt,acc:s.acc,cat:'Subscription',due:s.shift?shiftDue(s):on(t.getMonth()+(paid||(s.kind==='plan'&&on(t.getMonth(),s.day)<today())?1:0),s.day),plan:s.kind==='plan',paid})});
 loans().filter(l=>l.next).forEach(l=>out.push({name:l.name,amt:l.inst,cat:'Credit Payment',due:l.next,acc:'Maribank',loan:l.id}));
 return out.sort((a,b)=>a.due.localeCompare(b.due))}
function streaks(){if(!rows.length)return[0,0];let d=date(rows.reduce((m,r)=>r.date<m?r.date:m,today())),run=0,best=0;for(;iso(d)<=today();d=plus(d,1)){run=spentOn(iso(d))<=limit()?run+1:0;best=Math.max(best,run)}return[run,best]}

/* ---- hover details ---- */
// data-tip holds "title|line|line". data-h links a chart piece with its row, so hovering one highlights both.
const tip=(...x)=>`data-tip="${esc(x.filter(Boolean).join('|'))}"`,pct=(v,t)=>{const p=v/(t||1)*100;return p>0&&p<.5?'<1%':Math.round(p)+'%'};
let tipT;
function placeTip(x,y){const e=$('#tip'),w=e.offsetWidth,g=14;e.style.left=Math.max(8,Math.min(innerWidth-w-8,x-w/2))+'px';e.style.top=(y-e.offsetHeight-g<8?y+g+8:y-e.offsetHeight-g)+'px'}
function showTip(t,x,y){const e=$('#tip'),[a,...r]=t.split('|');e.innerHTML=`<b>${esc(a)}</b>${r.map(l=>`<span>${esc(l)}</span>`).join('')}`;e.hidden=false;placeTip(x,y)}
function endHover(){clearTimeout(tipT);$('#tip').hidden=true;document.querySelectorAll('.hovering').forEach(b=>{b.classList.remove('hovering');b.querySelectorAll('.hov').forEach(x=>x.classList.remove('hov'))})}
function link(t){const b=t.closest('section');if(!b)return;b.classList.add('hovering');b.querySelectorAll('[data-h]').forEach(x=>x.classList.toggle('hov',x.dataset.h===t.dataset.h))}
document.addEventListener('pointerover',e=>{if(e.pointerType==='touch')return;const t=e.target.closest?.('[data-tip],[data-h]');endHover();if(!t)return;if(t.dataset.h)link(t);if(t.dataset.tip)showTip(t.dataset.tip,e.clientX,e.clientY)});
document.addEventListener('pointermove',e=>{if(e.pointerType!=='touch'&&!$('#tip').hidden)placeTip(e.clientX,e.clientY)});
document.documentElement.addEventListener('pointerleave',endHover);addEventListener('scroll',endHover,{passive:true});
// On a phone there's no hover: tapping a chart piece that does nothing else shows the same details for a moment
document.addEventListener('click',e=>{const t=e.target.closest?.('[data-tip]');if(e.pointerType!=='touch'||!t||t.closest('[data-a]'))return;endHover();if(t.dataset.h)link(t);showTip(t.dataset.tip,e.clientX,e.clientY);tipT=setTimeout(endHover,2500)});
document.addEventListener('focusin',e=>{const t=e.target.closest?.('g[data-tip]');if(!t||!t.matches(':focus-visible'))return;const b=t.getBoundingClientRect();endHover();link(t);showTip(t.dataset.tip,b.x+b.width/2,b.y)});

/* ---- the ring ---- */
// Each arc is a rounded block with its icon inside. Small ones get a minimum size so the icon fits; the legend has the exact figures.
function ring(parts,{act,on,mid}){
 const known=sum(parts.filter(p=>p.k),p=>p.v);
 const R=82,W=31,G=5,L=2*Math.PI*R,min=W+G+1,total=sum(parts,p=>p.v)||1;
 const small=parts.filter(p=>p.v/total*L<min),free=L-small.length*min,rest=sum(parts.filter(p=>!small.includes(p)),p=>p.v)||1;
 let at=-L/4;const pt=s=>[(110+R*Math.cos(s/R)).toFixed(2),(110+R*Math.sin(s/R)).toFixed(2)];
 const arcs=parts.map((p,i)=>{const len=small.includes(p)?min:p.v/rest*free,a=at+(W+G)/2,b=Math.max(a+.1,at+len-(W+G)/2),m=pt((a+b)/2);at+=len;
  const full=parts.length===1,d=full?`M110 ${110-R}A${R} ${R} 0 1 1 109.9 ${110-R}`:`M${pt(a)}A${R} ${R} 0 ${(b-a)>L/2?1:0} 1 ${pt(b)}`;
  const body=`<path class="arc" d="${d}" pathLength="1" style="stroke:${p.color};animation-delay:${i*60}ms" stroke-width="${p.k===on?W+7:W}"/>${p.icon?`<svg class="ic" x="${(full?110:m[0])-10}" y="${(full?110-R:m[1])-10}" width="20" height="20"><use href="#l-${p.icon}"/></svg>`:''}`;
  return p.k?`<g role="button" tabindex="0" data-a="${act}" data-c="${esc(p.k)}" data-h="${esc(p.k)}" ${tip(p.k,peso(p.v),pct(p.v,known)+' of spending')} aria-label="${esc(p.k)} ${peso(p.v)}">${body}</g>`:body}).join('');
 return `<div class="ring"><svg viewBox="0 0 220 220">${arcs}</svg><div class="mid">${mid}</div></div>`}
const parts=list=>{const c=list.slice(0,7).map(([k,v])=>({k,v,color:meta(k)[1],icon:meta(k)[2]})),r=sum(list.slice(7),x=>x[1]);if(r)c.push({k:'Everything else',v:r,color:'#c9c7be',icon:'sparkles'});return c};

/* ---- shared pieces ---- */
const item=r=>`<button class="item" data-a="edit" data-id="${esc(r.id)}">${badge(r)}<span><b>${esc(label(r))}</b><small>${r.t==='xfer'?'Transfer'+(r.fee?', fee '+peso(r.fee):''):r.t==='credit'?'Credit '+esc(r.platform):esc(r.cat)+tag(r.acc)}${waitingIds.has(r.id)?' Not synced yet':''}</small></span><strong class="${r.t==='in'?'plusamt':''}">${r.t==='in'?'+':r.t==='out'?'-':''}${peso(r.amt)}</strong></button>`;
const head=(t,x='')=>`<div class="head"><h2>${t}</h2>${x}</div>`;
const seg=(act,cur,o)=>`<div class="seg" style="--n:${o.length};--i:${o.findIndex(x=>x[0]===cur)}">${o.map(([v,l])=>`<button data-a="${act}" data-v="${v}" aria-pressed="${v===cur}">${l}</button>`).join('')}</div>`;
const tubes=o=>`<div class="tubes">${o.map((x,i)=>`<${x.a?'button data-a="'+x.a+'" data-d="'+x.d+'"':'div'} class="tube" data-h="${esc(x.label)}" data-tip="${esc(x.tip||x.label)}" aria-label="${esc(x.label)}"><span class="well"><i style="height:${Math.min(100,x.p)}%;background:${x.color};animation-delay:${i*50}ms"></i>${x.icon?use(x.icon):''}</span><b>${x.top}</b><small>${x.sub}</small></${x.a?'button':'div'}>`).join('')}</div>`;
const stepper=(act,t,next)=>`<div class="step"><button class="round" data-a="${act}" data-n="-1" aria-label="Previous">${CHEV.l}</button><b>${t}</b><button class="round" data-a="${act}" data-n="1" aria-label="Next" ${next?'':'disabled'}>${CHEV.r}</button></div>`;
const CHEV={l:'<svg class="ic" viewBox="0 0 24 24"><path d="M14 6l-6 6 6 6"/></svg>',r:'<svg class="ic" viewBox="0 0 24 24"><path d="M10 6l6 6-6 6"/></svg>'};
// One-colour abstract illustration: quarter circles on a grid
const ART=`<svg class="art" viewBox="0 0 160 160" aria-hidden="true"><path d="M80 0a40 40 0 0 1-40 40V0zM80 0h40v40A40 40 0 0 1 80 0zM160 40a40 40 0 0 1-40-40h40zM40 80a40 40 0 0 1 40-40v40zM120 40a40 40 0 0 1-40 40V40zM120 80a20 20 0 1 0 40 0 20 20 0 0 0-40 0zM80 120a40 40 0 0 1 40-40v40zM160 160h-40a40 40 0 0 1 40-40z"/></svg>`;

/* ---- home ---- */
function insight(){const w=monday(new Date()),n=Math.round((date(today())-w)/864e5),a=sum(outs(iso(w),today()),cost),b=sum(outs(iso(plus(w,-7)),iso(plus(w,-7+n))),cost);
 if(b&&!a)return 'Nothing spent yet this week.';
 if(!b)return a?`You’ve spent <b>${peso(a)}</b> so far this week.`:'Your week is wide open. Log your first expense to see how it goes.';const p=Math.round((a-b)/b*100);
 return p===0?'You’re spending the same as this point last week.':`You’ve spent <b>${Math.abs(p)}% ${p<0?'less':'more'}</b> than at this point last week.`}
function home(){
 const h=new Date().getHours(),wk=(ringBy||(weekly()?'week':'day'))==='week',w0=monday(new Date()),span=wk?iso(w0):today(),cap=wk?weekly():limit(),spent=sum(rows.filter(r=>r.date>=span&&r.date<=today()),cost),left=cap-spent,ps=parts(byCat(outs(span,today()))),pick=ps.find(p=>p.k===todayCat),dl=7-Math.round((date(today())-w0)/864e5);
 if(left>0)ps.push({v:left,color:'var(--well)'});else if(!ps.length)ps.push({v:1,color:'var(--well)'});
 const mid=pick?`<b>${peso(pick.v)}</b><span>${esc(pick.k)}</span>`:wk&&!cap?`<b>${peso(spent)}</b><span>spent this week</span>`:`<b class="${left<0?'bad':''}">${peso(Math.abs(left))}</b><span>${left<0?(wk?'over this week’s budget':'over today’s limit'):spent?(wk?'left this week':'left to spend today'):wk?'to spend this week':'to spend today'}</span>`,
 pace=!wk?'':!cap?'<button class="btn soft sm" data-a="setWeek">Set a weekly budget</button>':`<p class="mute">${left>0?(dl===1?'Last day of this week.':`About <b>${peso(Math.floor(left/dl))}</b> a day for the ${dl} days left, counting today.`):'A new week starts Monday.'}</p>`;
 const pre=today().slice(0,7),bud=settings.filter(s=>s.kind==='budget'),mo=spends().filter(r=>r.date.startsWith(pre)),due=dues().slice(0,3);
 const hero=`<section class="hero">${seg('ringBy',wk?'week':'day',[['day','Today'],['week','This week']])}${ring(ps,{act:'todayCat',on:todayCat,mid})}${pace?`<div class="pace">${pace}</div>`:''}</section>
`,tip=`<section class="block pink"><p>${insight()}</p><button class="link" data-a="go" data-v="stats">See week</button></section>`,
 quickAdd=`<section>${head('Quick add')}<div class="tiles three">${[['add','out','Add expense','purse',P.pink],['addType','in','Income','coin',P.lime],['addType','xfer','Transfer','counterclockwise-arrows-button',P.sky]].map(([a,v,l,ic,c])=>`<button class="tile" data-a="${a}" data-v="${v}" style="--c:${c}"><span class="badge">${use(ic)}</span><b>${l}</b></button>`).join('')}</div></section>`;
 return `<h1>Good ${h<12?'morning':h<18?'afternoon':'evening'}, Elle!</h1>
 ${setReady&&!settings.some(x=>x.kind==='account')?`<section class="block butter start"><p><b>Start with what you have now.</b> Enter the money in each account so your balance is right.</p><button class="btn sm" data-a="toBal">Set balances</button></section>`:''}<div class="cols"><div class="stack"><section class="block money">${ART}<div class="row"><p>Money on hand</p><button class="round" data-a="eye" aria-pressed="${hide}" aria-label="${hide?'Show':'Hide'} balances"><svg class="ic" viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>${hide?'<path d="M4 4l16 16"/>':''}</svg></button></div><p class="big">${hide?'₱ ••••':peso(worth())}</p>
 <div class="accs">${accounts().map(a=>`<button class="acc" data-a="bank" data-n="${esc(a)}" style="${accStyle(a)}">${logo(a)}<span>${esc(a)}<b>${hide?'••••':peso(balance(a))}</b></span></button>`).join('')}</div></section>
 ${quickAdd}${hero}${tip}${sharedTiles()}</div>
 <div class="stack">${bud.length?`<section class="card">${head('Budgets this month','<button class="link" data-a="go" data-v="plan">Edit</button>')}${tubes(bud.slice(0,6).map(b=>{const v=sum(mo.filter(r=>r.cat===b.name),cost),p=Math.round(v/b.amt*100);return{p,color:p>100?P.wayover:meta(b.name)[1],icon:meta(b.name)[2],top:p+'%',sub:p>100?peso(v-b.amt)+' over':peso(b.amt-v)+' left',label:b.name+' '+p+'% used',tip:[b.name,peso(v)+' of '+peso(b.amt),p+'% used'].join('|')}}))}</section>`:''}
 ${due.length?`<section>${head('Coming up')}<div class="dues">${due.map((d,i)=>`<div class="due" style="background:${[P.butter,P.sky,P.lime][i]}"><span><b>${esc(d.name)}</b><small>${peso(d.amt)}, ${d.due===today()?'due today':(d.due<today()?'overdue since ':'due ')+fmt(d.due,{month:'short',day:'numeric'})}</small></span><button class="btn sm" data-a="pay" data-i="${i}">Pay</button></div>`).join('')}</div></section>`:''}
 <section class="card">${head('Latest','<button class="link" data-a="go" data-v="history">See all</button>')}${newest(rows).slice(0,5).map(item).join('')||'<p class="mute">Nothing yet. Tap + to add your first.</p>'}</section></div></div>`}

function sharedTiles(){const l=sum(loans(),x=>x.left),o=sum(owed().filter(x=>x.left>0),x=>x.left);
 return `<section>${head('Shared and owed')}<div class="links">${[['juice','Monthly Juice','to collect',toCollect(),P.lime,'beverage-box'],['owed','Owed to you','lent out',o,P.sky,'handshake'],['loans','Installments','left to pay',l,P.lilac,'credit-card']].map(([v,t,s,n,c,ic])=>`<button data-a="goShared" data-v="${v}" style="background:${c}">${use(ic)}<span>${t}</span><b>${peso(n)}</b><small>${s}</small></button>`).join('')}</div></section>`}

/* ---- Monthly Juice screen ---- */
const until=d=>{if(!d)return 'next date not set';const n=Math.round((date(d)-date(today()))/864e5);return n<0?'was due '+fmt(d,{month:'short',day:'numeric'}):n===0?'renews today':n===1?'renews tomorrow':'renews in '+n+' days'};
// Each plan gets a colour and an icon from its name
const LOOK=[[/netflix/i,'#F4B5AE','television'],[/spotify|music/i,'#B6D7A8','music'],[/you ?tube/i,'#F7BFDE','play'],[/disney|hbo|max|prime/i,'#B9CDF0','clapper-board'],[/canva|gpt|claude|office/i,'#DEDAF8','sparkles']];
const look=n=>LOOK.find(x=>x[0].test(n))||[0,'#F6DC74','credit-card'];
const plogo=(n,x='')=>`<span class="plogo ${x}" style="background:${look(n)[1]}">${use(look(n)[2])}</span>`;
const AV=['#F7BFDE','#CDE08F','#F6DC74','#B9CDF0','#DEDAF8','#F9CB9C','#A2C4C9'];
const avatar=n=>`<span class="avatar" style="background:${AV[[...low(n)].reduce((t,x)=>t*31+x.charCodeAt(0)>>>0,7)%AV.length]}" aria-hidden="true">${esc([...n].slice(0,2).join(''))}</span>`;
const pill=(m,s)=>`<span class="ppill" style="background:${look(s.name)[1]}">${use(look(s.name)[2])}${esc(s.name)}${slots(m,s)>1?' x'+slots(m,s):''}</span>`;
const mmyy=m=>m.slice(5)+'/'+m.slice(2,4),nth=d=>d+(d>3&&d<21?'th':['th','st','nd','rd'][d%10]||'th');
// The last month in a row that's paid, counting both the starting month and logged payments
const paidTo=m=>{const c=covered(m.name);let x=addM(m.from||thisMonth(),-1);while(c.has(addM(x,1)))x=addM(x,1);return x};
const bin=(k,n)=>`<button class="ibtn bad" data-a="drop" data-k="${k}" data-n="${esc(n)}" aria-label="Remove ${esc(n)}">${use('trash')}</button>`;
function juice(){
 const pl=plans(),tab=pl.length?jtab:'plans';
 return `<div class="sub four" role="group" aria-label="Monthly Juice">${[['pay','Payments','coin'],['people','People','people'],['plans','Plans','television'],['invoices','Invoices','receipt']].map(([v,l,ic])=>`<button data-a="jtab" data-v="${v}" aria-pressed="${tab===v}">${use(ic)}${l}</button>`).join('')}</div>${{pay:juicePays,people:juicePeople,plans:juicePlans,invoices:juiceInvoices}[tab]()}`}
const renewals=()=>[...dues().filter(d=>d.plan),...plans().filter(p=>p.shift&&!shiftDue(p)).map(p=>({name:p.name,amt:p.amt,due:null,paid:false}))];
function juicePays(){
 const pl=plans(),mb=members(),on=mb.filter(rateOf),off=mb.filter(m=>!rateOf(m)),price=sum(pl,p=>p.amt),pay=sum(mb,rateOf),col=toCollect(),soon=renewals().filter(d=>d.due&&(date(d.due)-date(today()))/864e5<=5),ms=[-3,-2,-1,0,1,2].map(n=>addM(thisMonth(),n)),done=on.filter(m=>!unpaid(m).length).length;
 return `<div class="cols"><div class="stack"><section class="block lime"><p>Still to collect</p><p class="big">${peso(col)}</p>${on.length?`<div class="track"><i style="width:${done/on.length*100}%;background:#111"></i></div><p class="per">${done} of ${on.length} people are all paid</p>`:''}<div class="sums"><div><small>Plans cost</small><b>${peso(price)}</b></div><div><small>People pay</small><b>${peso(pay)}</b></div><div><small>${pay>price?'You keep':'Your share'}</small><b>${peso(Math.abs(price-pay))}</b></div></div><small class="per">Every month</small></section>
 ${soon.length&&col?`<section class="block pink warn"><p><b>${esc(and(soon.map(d=>d.name)))}</b> ${soon.length>1?'renew within 5 days':until(soon[0].due)}, and ${peso(col)} is still uncollected.</p></section>`:''}</div>
 <div class="stack">${on.slice().sort((a,b)=>unpaid(b).length*rateOf(b)-unpaid(a).length*rateOf(a)).map(m=>{const u=unpaid(m),c=covered(m.name),rate=rateOf(m);return `<section class="card habit"><div class="row plain who">${avatar(m.name)}<span><b>${esc(m.name)}</b><small>${peso(rate)} a month</small></span><span class="chipst ${u.length?'due':'ok'}">${u.length?'Owes '+peso(u.length*rate):'All paid'}</span></div><div class="ppills">${svcs().filter(x=>slots(m,x)).map(x=>pill(m,x)).join('')}</div><div class="dots six">${ms.map(x=>{const before=!c.has(x)&&x===addM(m.from||thisMonth(),-1),ok=c.has(x)||before,due=x<=thisMonth()&&x>=(m.from||thisMonth());return `<button data-a="${ok?'juicePaid':'juicePay'}" data-n="${esc(m.name)}" data-m="${x}" aria-label="${esc(m.name)}, ${monthName(x)}: ${ok?'paid':due?'not paid':'not due'}"><small>${monthName(x)}</small><i class="${ok?'ok':due?'due':''}">${ok?use('check'):''}</i></button>`}).join('')}</div><div class="acts2 ${u.length?'trio':''}"><button class="btn sm" data-a="juicePay" data-n="${esc(m.name)}">${use('coin')}Record payment</button>${u.length?`<button class="btn soft sm" data-a="invoice" data-n="${esc(m.name)}">${use('receipt')}Invoice</button><button class="btn soft sm" data-a="remind" data-n="${esc(m.name)}">${use('message')}Remind</button>`:''}</div></section>`}).join('')||'<section class="card"><p class="mute">Nobody is on a plan yet. Add them under People.</p></section>'}${off.length?`<p class="mute">Not subscribed right now: ${esc(and(off.map(m=>m.name)))}.</p>`:''}</div></div>`}
function juicePeople(){
 const sv=svcs(),mb=members();
 return `<div class="stack tight">${mb.map(m=>{const o=jopen==='m'+m.name,p=paidTo(m),own=addM(m.from||thisMonth(),-1);return `<section class="card fold ${o?'open':''}"><div class="row plain who"><button class="foldbtn" data-a="fold" data-n="m${esc(m.name)}" aria-expanded="${o}">${avatar(m.name)}<span><b>${esc(m.name)}</b><small>${rateOf(m)?peso(rateOf(m))+' a month, paid to '+mmyy(p):'Not subscribed'}</small></span><span class="mini">${sv.filter(x=>slots(m,x)).map(x=>plogo(x.name,'s')).join('')}</span>${use('down')}</button></div>
 ${o?`<div class="edit"><p class="lab">Plans</p><div class="picks">${sv.map(x=>{const n=slots(m,x);return n?`<div class="pick on" style="background:${look(x.name)[1]}">${use(look(x.name)[2])}<span><b>${esc(x.name)}</b><small>${n>1?n+' slots, ':''}${peso(n*x.each)}</small></span><button data-a="slot" data-n="${esc(m.name)}" data-s="${esc(x.name)}" data-d="-1" aria-label="One less ${esc(x.name)} slot">${use('minus')}</button><button data-a="slot" data-n="${esc(m.name)}" data-s="${esc(x.name)}" data-d="1" aria-label="One more ${esc(x.name)} slot">${use('plus')}</button></div>`:`<button class="pick" data-a="slot" data-n="${esc(m.name)}" data-s="${esc(x.name)}" data-d="1">${use(look(x.name)[2])}<span><b>${esc(x.name)}</b><small>${peso(x.each)} a slot</small></span>${use('plus')}</button>`}).join('')}</div>
 <div class="row plain foot2"><div><p class="lab">Paid up to</p><div class="mstep"><button class="round" data-a="paidTo" data-n="${esc(m.name)}" data-d="-1" aria-label="One month earlier" ${p>own?'disabled':''}>${CHEV.l}</button><b>${mmyy(p)}</b><button class="round" data-a="paidTo" data-n="${esc(m.name)}" data-d="1" aria-label="One month later">${CHEV.r}</button></div></div>${bin('member',m.name)}</div>${p>own?'<p class="mute">Counted from logged payments. Edit those to go back.</p>':''}</div>`:''}</section>`}).join('')}
 ${jopen==='+m'?`<form id="addMember" class="card"><label>Name<input name="name" required maxlength="30"></label><button class="btn wide">Add person</button></form>`:`<button class="addrow" data-a="fold" data-n="+m">${use('plus')}Add a person</button>`}</div>`}
function juicePlans(){
 const pl=plans(),ds=renewals(),mon=monthName(thisMonth());
 return `${pl.length?'':'<section class="block lime intro"><p class="big">Start with your plans</p><p>Add each family plan, then the people on it. You’ll see who has paid and what it really costs you.</p></section>'}<div class="stack tight">${pl.map(p=>{const o=jopen==='p'+p.name,d=ds.find(x=>x.name===p.name)||{},s=svcs().find(x=>x.name===groupOf(p)),on=members().filter(m=>slots(m,s)),k=esc(p.name);return `<section class="card fold ${o?'open':''}"><div class="row plain who"><button class="foldbtn" data-a="fold" data-n="p${k}" aria-expanded="${o}">${plogo(p.name)}<span><b>${k}</b><small>${peso(p.amt)} a month, ${until(d.due)}</small></span>${use('down')}</button></div>
 <div class="row plain planfoot"><span class="avs" role="img" aria-label="${on.length?'On it: '+esc(and(on.map(m=>m.name))):'Nobody yet'}">${on.map(m=>avatar(m.name)).join('')||'<small>Nobody on it yet</small>'}</span>${d.paid?`<span class="chipst ok">${mon} paid</span>`:`<button class="btn soft sm" data-a="payPlan" data-n="${k}">Log ${mon} payment</button>`}</div>
 ${o?`<div class="edit"><div class="two"><label>Plan price<span class="peso"><input inputmode="decimal" data-pl="${k}" data-key="amt" value="${p.amt}"></span></label><label>Each slot pays<span class="peso"><input inputmode="decimal" data-pl="${k}" data-key="each" value="${s.each}"></span></label></div>${p.shift?`<label>Next renewal<input type="date" data-pl="${k}" data-key="next" value="${shiftDue(p)||''}"></label>`:`<label>Renews on day<input inputmode="numeric" data-pl="${k}" data-key="day" value="${p.day}"></label>`}<label class="switch"><span>Moves a week later each month</span><input type="checkbox" data-pl="${k}" data-key="shift" ${p.shift?'checked':''}></label><div class="row plain foot2"><p class="mute">Your share is <b>${peso(ownShare(p))}</b> a month.</p>${bin('plan',p.name)}</div></div>`:''}</section>`}).join('')}
 ${jopen==='+p'||!pl.length?`<form id="addPlan" class="card"><div class="two"><label>Name<input name="name" required maxlength="30" placeholder="Netflix"></label><label>Plan price<span class="peso"><input name="amt" type="number" min="1" step="any" required></span></label><label>Each slot pays<span class="peso"><input name="each" type="number" min="0" step="any" required></span></label><label>Renews on day<input name="day" type="number" min="1" max="31" required></label></div><button class="btn wide">Add plan</button></form>`:`<button class="addrow" data-a="fold" data-n="+p">${use('plus')}Add a plan</button>`}</div>`}
const shared=()=>`<button class="back" data-a="go" data-v="home">${CHEV.l} Home</button><h1>${{juice:'Monthly Juice',owed:'Owed to me',loans:'Installments'}[stab]}</h1>${{juice,owed:owedView,loans:loanView}[stab]()}`;
function owedView(){const o=owed(),t=sum(o.filter(x=>x.left>0),x=>x.left);
 return `<div class="cols"><section class="block sky"><p>Owed to you</p><p class="big">${peso(t)}</p><button class="btn sm" data-a="lend">Lend money</button></section><section class="card">${o.map(x=>`<div class="bud"><div class="row"><span><b>${esc(x.name)}</b><small>${x.left>0?'Lent '+peso(x.lent)+', paid back '+peso(x.back):x.left<0?'Paid you '+peso(-x.left)+' more than you lent':'All settled'}</small></span><strong>${x.left>0?peso(x.left):''}</strong></div>${x.left>0?`<div class="track"><i style="width:${x.back/x.lent*100}%;background:#6D9EEB"></i></div><div class="acts2"><button class="btn sm" data-a="repaid" data-n="${esc(x.name)}">They paid me</button><button class="btn soft sm" data-a="remindDebt" data-n="${esc(x.name)}">Write reminder</button></div>`:''}</div>`).join('')||'<p class="mute">Nobody owes you anything. Money you lend will show up here.</p>'}</section></div>`}
function loanView(){const l=loans(),t=sum(l,x=>x.left);
 return `<div class="cols"><section class="block lilac"><p>Left to pay</p><p class="big">${peso(t)}</p><button class="btn sm" data-a="addType" data-v="credit">Add an installment plan</button></section><div class="stack">${l.sort((a,b)=>(a.next||'9').localeCompare(b.next||'9')).map(x=>`<section class="card habit"><div class="row"><b>${esc(x.name)}</b><span class="mute">${esc(x.platform)}</span></div><div class="steps" role="img" aria-label="${x.paid} of ${x.num} paid">${x.num<=24?Array.from({length:x.num},(_,i)=>`<i class="${i<x.paid?'on':''}"></i>`).join(''):`<i class="on" style="flex:${x.paid||.01}"></i><i style="flex:${x.num-x.paid||.01}"></i>`}</div><div class="row plain"><span><b>${x.paid} of ${x.num} paid</b><small>${x.next?peso(x.left)+' left. Next '+peso(x.inst)+' on '+fmt(x.next,{month:'short',day:'numeric'}):'Finished'}</small></span>${x.next?`<button class="btn sm" data-a="payLoan" data-id="${esc(x.id)}">Pay</button>`:''}</div><button class="link small" data-a="edit" data-id="${esc(x.id)}">Edit</button></section>`).join('')||'<section class="card"><p class="mute">No installments yet. Add Billease, SPayLater or anything you pay in parts.</p></section>'}</div></div>`}

/* ---- statistics ---- */
const DAYS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const say=t=>`<p class="say">${use('sparkles')}<span>${t}</span></p>`;
const money3=(i,o)=>`<div class="facts three3">${[['Income',i,P.lime],['Spent',o,P.pink],[i<o?'Short by':'Left over',Math.abs(i-o),P.sky]].map(([l,v,c])=>`<div ${tip(l,peso(v))} style="background:${c}"><small>${l}</small><b>${peso(Math.round(v))}</b></div>`).join('')}</div>`;
function statWeek(){
 const ds=DAYS.map((_,i)=>iso(plus(week,i))),v=ds.map(spentOn),max=Math.max(limit(),...v),list=outs(ds[0],ds[6]),total=sum(v,x=>x),prev=sum(DAYS.map((_,i)=>spentOn(iso(plus(week,i-7)))),x=>x),cats=byCat(list),inc=ds.map(d=>sum(earned(d,d),income)),ti=sum(inc,x=>x),top=v.indexOf(Math.max(...v));
 const cap=weekly();return stepper('week',ds[0]===iso(monday(new Date()))?'This week':fmt(ds[0],{month:'short',day:'numeric'})+' to '+fmt(ds[6],{month:'short',day:'numeric'}),ds[6]<today())+money3(ti,total)+(total?say(`<b>${fmt(ds[top],{weekday:'long'})}</b> was your biggest day at ${peso(v[top])}, and <b>${esc(cats[0]?.[0])}</b> took ${pct(cats[0]?.[1],total)} of the week.`):'')+
 `<div class="cols"><section class="card"><div class="row end"><div><p class="mute">Spent</p><p class="big">${peso(total)}</p></div><p class="mute right">${peso(prev)}<br>the week before</p></div>${cap?`<div class="track"><i style="width:${Math.min(100,total/cap*100)}%;background:${total>cap?P.wayover:P.lime}"></i></div><p class="mute wk">${total>cap?peso(total-cap)+' over':peso(cap-total)+' left'} of your ${peso(cap)} weekly budget</p>`:''}${tubes(ds.map((d,i)=>({a:'jump',d,p:v[i]/max*100,color:P[level(v[i])]||'transparent',top:v[i]?tiny(v[i]):'0',sub:DAYS[i],label:fmt(d)+' '+peso(v[i]),tip:[fmt(d),v[i]?peso(v[i])+' spent':'Nothing spent',inc[i]?peso(inc[i])+' income':'',v[i]?pct(v[i],total)+' of the week':''].filter(Boolean).join('|')})))}</section>
 <div class="stack">${cats.map(([k,t])=>`<section class="card habit"><div class="row">${use(meta(k)[2])}<b>${esc(k)}</b><span class="mute">${peso(t)}</span></div><div class="dots">${ds.map((d,i)=>{const x=sum(list.filter(r=>r.cat===k&&r.date===d),cost);return `<button data-a="jump" data-d="${d}" ${d>today()?'disabled':''} ${tip(k,fmt(d),x?peso(x):'Nothing spent')} aria-label="${fmt(d)} ${peso(x)}"><small>${DAYS[i]}</small><i style="${x?'background:'+meta(k)[1]+';color:#111':''}">${x?tiny(x):''}</i></button>`}).join('')}</div></section>`).join('')||'<section class="card"><p class="mute">No spending this week.</p></section>'}</div></div>`}
// One line that sums up a rating
function gist(k,list){const g=(x,lo,hi)=>sum(list.filter(r=>+r[x]>=lo&&+r[x]<=hi),cost),t=g(k,1,5);if(!t)return '';
 if(k==='ess'){const n=g(k,4,5),q=g(k,1,2);return n>=t/2?`Mostly needs: <b>${pct(n,t)}</b> was useful or a must-have.`:q>=t/2?`Mostly wants: <b>${pct(q,t)}</b> was nice to have or just a want.`:`A mix: <b>${pct(n,t)}</b> needs, <b>${pct(q,t)}</b> wants and the rest in between.`}
 const e=g(k,4,5),l=g(k,1,2),need=sum(list.filter(r=>+r.aff>=4&&+r.ess>=4),cost);
 return e>=t/2?`<b>${pct(e,t)}</b> felt pricey or worse${need?`, but <b>${pct(need,e)}</b> of that was on things you needed`:''}.`:l>=t/2?`Easy on your wallet: <b>${pct(l,t)}</b> felt cheap.`:`Mostly fair, with <b>${pct(e,t)}</b> feeling pricey or worse.`}
const leg=(k,color,v,t,x='')=>`<div class="leg" data-h="${esc(k)}" ${tip(k,peso(v),pct(v,t)+(x?' '+x:''))}><i style="background:${color}"></i><span>${esc(k)}</span><small class="mute">${pct(v,t)}</small><b>${peso(v)}</b></div>`;
const bar=(v,t,x)=>`<div class="stackbar">${v.map(p=>`<i data-h="${esc(p[0])}" ${tip(p[0],peso(p[2]),pct(p[2],t)+' '+x)} style="flex:${p[2]};background:${p[1]}"></i>`).join('')}</div>`;
function split(k,all){const list=all.filter(r=>r.cat!=='Bank Fees');
 const v=RATE[k].map((x,i)=>[x[0],x[1],sum(list.filter(r=>+r[k]===i+1),cost)]).filter(x=>x[2]),t=sum(v,x=>x[2]),un=sum(list,cost)-t;
 return t?`<p class="gist">${gist(k,list)}</p>${bar(v,t,'of what you rated')}${v.map(x=>leg(x[0],x[1],x[2],t,'of what you rated')).join('')}${un>.5?`<p class="mute un">${peso(un)} isn’t rated yet.</p>`:''}`:'<p class="mute">Rate a few expenses to see this.</p>'}
function incomeCard(a,b){const l=earned(a,b),t=sum(l,income),m={};l.forEach(r=>m[r.cat]=(m[r.cat]||0)+income(r));const v=Object.entries(m).sort((x,y)=>y[1]-x[1]).map(([k,x])=>[k,meta(k,'in')[1],x]),o=notMine(a,b);
 return `<section class="card">${head('Income',`<b>${peso(t)}</b>`)}${t?bar(v,t,'of income')+v.map(x=>leg(x[0],x[1],x[2],t,'of income')).join(''):'<p class="mute">No income logged.</p>'}${o?`<p class="mute un">${peso(o)} more came in from repayments and Monthly Juice. It’s not counted as income.</p>`:''}</section>`}
function statMonth(){
 const pre=iso(month).slice(0,7),now=pre===today().slice(0,7),a=pre+'-01',b=pre+'-31',list=outs(a,b),cats=byCat(list),total=sum(list,cost),ps=parts(cats),pick=cats.find(c=>c[0]===cat)||ps.filter(p=>p.k===cat).map(p=>[p.k,p.v])[0],inc=sum(earned(a,b),income);
 const q=addM(pre,-1),prev=sum(outs(q+'-01',q+'-'+(now?today().slice(8):'31')),cost),d=total-prev;
 const line=total?`<b>${esc(cats[0][0])}</b> was your biggest expense at ${pct(cats[0][1],total)}.${prev?` You spent <b>${peso(Math.abs(Math.round(d)))} ${d<0?'less':'more'}</b> than ${now?'by this day in ':'in '}${monthName(q,{month:'long'})}.`:inc?(inc>=total?` You kept <b>${pct(inc-total,inc)}</b> of your income.`:' You spent more than you earned.'):''}`:'';
 return stepper('month',month.toLocaleDateString('en-US',{month:'long',year:'numeric'}),!now)+money3(inc,total)+(line?say(line):'')+
 `<div class="cols"><section class="card">${total?ring(ps,{act:'slice',on:cat,mid:`<b>${peso(pick?pick[1]:total)}</b><span>${pick?esc(pick[0])+', '+pct(pick[1],total):'spent this month'}</span>`})+cats.map(([k,v],i)=>`<button class="leg ${k===cat?'sel':''}" data-a="slice" data-c="${esc(k)}" data-h="${esc(cats.length>7&&i>6?'Everything else':k)}" ${tip(k,peso(v),pct(v,total)+' of spending',(n=>n+(n>1?' entries':' entry'))(list.filter(r=>r.cat===k).length))}><i style="background:${meta(k)[1]}"></i><span>${esc(k)}</span><small class="mute">${pct(v,total)}</small><b>${peso(v)}</b></button>`).join(''):'<p class="mute">No spending this month.</p>'}</section>
 <div class="stack">${incomeCard(a,b)}<section class="card">${head('Needs and wants')}${split('ess',list)}</section><section class="card">${head('How affordable it was')}${split('aff',list)}</section></div></div>`}
// Income beside spending for the last six months
function sixMonths(){const ms=[-5,-4,-3,-2,-1,0].map(n=>addM(thisMonth(),n)),v=ms.map(m=>[sum(earned(m+'-01',m+'-31'),income),sum(outs(m+'-01',m+'-31'),cost)]),mx=Math.max(1,...v.flat()),i=sum(v,x=>x[0]),o=sum(v,x=>x[1]);
 return `<section class="card">${head('Income and spending')}<p class="gist">${i?(i>=o?`You kept <b>${peso(Math.round(i-o))}</b> of what you earned in the last 6 months.`:`You spent <b>${peso(Math.round(o-i))}</b> more than you earned in the last 6 months.`):'Log your income to see what you keep each month.'}</p><div class="pairs">${ms.map((m,k)=>`<div data-h="${m}" ${tip(monthName(m,{month:'long',year:'numeric'}),peso(v[k][0])+' income',peso(v[k][1])+' spent',(v[k][0]<v[k][1]?'Short by ':'Left over ')+peso(Math.abs(v[k][0]-v[k][1])))}><span><i style="height:${v[k][0]/mx*100}%;background:#93C47D"></i><i style="height:${v[k][1]/mx*100}%;background:#ee8fc0"></i></span><small>${monthName(m)}</small></div>`).join('')}</div><div class="key"><span><i style="background:#93C47D"></i>Income</span><span><i style="background:#ee8fc0"></i>Spent</span></div></section>`}
function heat(name,val,color,icon,right){const N=16,start=plus(monday(new Date()),-7*(N-1));let s='';
 for(let r=0;r<7;r++){s+=`<small>${DAYS[r][0]}</small>`;for(let c=0;c<N;c++){const d=iso(plus(start,c*7+r)),v=d>today()?0:val(d);s+=`<i ${d>today()?'':tip(fmt(d),v?peso(v):'Nothing spent')} style="${d>today()?'visibility:hidden':v?color(v):''}"></i>`}}
 return `<section class="card habit"><div class="row">${icon?use(icon):''}<b>${esc(name)}</b><span class="mute">${right}</span></div><div class="heat" role="img" aria-label="${esc(name)}, last 16 weeks">${s}</div></section>`}
function statAll(){
 const[run,best]=streaks(),all=spends(),first=rows.length?rows.reduce((m,r)=>r.date<m?r.date:m,today()):today(),n=Math.round((date(today())-date(first))/864e5)+1,avg=sum(all,cost)/n;
 const days=Array.from({length:30},(_,i)=>iso(plus(new Date(),i-29))),w=days.map(d=>worth(d)),lo=Math.min(...w),hi=Math.max(...w,lo+1),pts=w.map((v,i)=>`${(i/29*300).toFixed(1)},${(130-(v-lo)/(hi-lo)*115).toFixed(1)}`);
 const sums={};all.forEach(r=>{const k=r.cat+r.date;sums[k]=(sums[k]||0)+cost(r)});
 return `<div class="facts">${[['Under your limit',run+(run===1?' day':' days')+' in a row'],['Best streak',best+(best===1?' day':' days')],['Daily average',peso(Math.round(avg))],['Expenses logged',all.length]].map(([a,b])=>`<div><small>${a}</small><b>${b}</b></div>`).join('')}</div>
 ${all.length?say(`You spend about <b>${peso(Math.round(avg))}</b> a day, and <b>${esc(byCat(all)[0][0])}</b> takes the most at ${pct(byCat(all)[0][1],sum(all,cost))}.`):''}<div class="cols"><div class="stack">${sixMonths()}<section class="block sky"><div class="row end"><div><p>Your money, last 30 days</p><p class="big" id="tv">${hide?'₱ ••••':peso(w[29])}</p></div><p class="right" id="td">Today</p></div><svg class="line" id="line" viewBox="0 0 300 140" preserveAspectRatio="none" data-v="${w.join()}" data-d="${days.join()}"><polygon points="0,140 ${pts.join(' ')} 300,140" fill="#11111114"/><polyline points="${pts.join(' ')}" fill="none" stroke="#111" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/><line id="cur" x1="300" x2="300" y1="0" y2="140" stroke="#111" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/></svg><small>Move along the line to see each day.</small></section>
 ${heat('All spending',spentOn,v=>'background:'+P[level(v)],'','16 weeks')}<div class="key">${[['lime','Light'],['butter','Okay'],['over','Over limit'],['wayover','Way over']].map(([c,l])=>`<span><i style="background:${P[c]}"></i>${l}</span>`).join('')}</div></div>
 <div class="stack">${byCat(all).slice(0,4).map(([k,t])=>{const vs=Object.entries(sums).filter(([x])=>x.startsWith(k)).map(x=>x[1]),mx=Math.max(1,...vs);return heat(k,d=>sums[k+d]||0,v=>`background:${meta(k)[1]};opacity:${(.4+.6*v/mx).toFixed(2)}`,meta(k)[2],peso(t))}).join('')}</div></div>`}
const stats=()=>`<h1>Statistics</h1>${seg('tab',tab,[['week','Week'],['month','Month'],['all','Overall']])}${{week:statWeek,month:statMonth,all:statAll}[tab]()}`;

/* ---- calendar, history, plan ---- */
function calendar(){
 const y=month.getFullYear(),m=month.getMonth(),n=new Date(y,m+1,0).getDate(),lead=(new Date(y,m,1).getDay()+6)%7,pre=iso(month).slice(0,7),mr=rows.filter(r=>r.date.startsWith(pre)),inc=sum(mr,income),out=sum(mr,cost),list=newest(rows.filter(r=>r.date===sel));
 const cells=Array.from({length:n},(_,i)=>{const d=pre+'-'+String(i+1).padStart(2,'0'),v=spentOn(d),lv=level(v);return `<button ${tip(fmt(d),v?peso(v)+' spent':'Nothing spent',sum(earned(d,d),income)?peso(sum(earned(d,d),income))+' income':'')} class="day ${lv?'has':''} ${d===sel?'sel':''}" data-a="day" data-d="${d}" ${d>today()?'disabled':''} style="${lv?'background:'+P[lv]:''}" aria-label="${fmt(d)}, ${peso(v)}"><b>${i+1}</b><small>${v?tiny(v):''}</small></button>`}).join('');
 return `<h1>Calendar</h1>${stepper('month',month.toLocaleDateString('en-US',{month:'long',year:'numeric'}),pre<today().slice(0,7))}
 <div class="cols"><div class="stack"><section class="card"><div class="cal">${DAYS.map(d=>`<span>${d}</span>`).join('')}${'<div></div>'.repeat(lead)}${cells}</div><div class="key">${[['lime','Light'],['butter','Okay'],['over','Over limit'],['wayover','Way over']].map(([c,l])=>`<span><i style="background:${P[c]}"></i>${l}</span>`).join('')}</div></section>
 <div class="facts two"><div><small>Income</small><b>${peso(inc)}</b></div><div><small>Spent</small><b>${peso(out)}</b></div></div></div>
 <section class="card">${head(fmt(sel),`<b>${peso(spentOn(sel))} out</b>`)}${list.map(item).join('')||'<p class="mute">No entries on this day.</p>'}<button class="btn wide" data-a="addOn">Add to this day</button></section></div>`}
function historyList(){const x=newest(rows.filter(r=>(!ft||r.t===ft)&&low([r.name,r.cat,r.acc,r.to,r.note].join(' ')).includes(low(q))));let d='';
 return x.slice(0,100).map(r=>(r.date!==d?`<p class="date">${fmt(d=r.date)}</p>`:'')+item(r)).join('')||'<p class="mute">No entries match.</p>'}
const history_=()=>`<h1>History</h1><input type="search" id="q" placeholder="Search a name, category or account" aria-label="Search" value="${esc(q)}">${seg('ft',ft,[['','All'],['out','Out'],['in','In'],['xfer','Transfer'],['credit','Credit']])}<section class="card" id="hist">${historyList()}</section>`;
// Everything that touched one account, with the balance after each entry so it can be checked against the bank's own list
const r2=n=>Math.round(n*100)/100;
function bankView(){
 const as=accounts();if(!as.includes(bank))bank=as[0];const pre=iso(month).slice(0,7),all=rows.map(r=>({r,e:effect(r,bank)})).filter(x=>x.e||(x.r.t==='xfer'&&(x.r.acc===bank||x.r.to===bank))).sort((a,b)=>a.r.date.localeCompare(b.r.date)||a.r.ts-b.r.ts);
 let run=set('account',bank)?.amt||0;all.forEach(x=>{run=r2(run+x.e);x.after=run});
 const list=all.filter(x=>x.r.date.startsWith(pre)).reverse(),i=sum(list,x=>Math.max(0,x.e)),o=sum(list,x=>Math.max(0,-x.e));let d='';
 return `<button class="back" data-a="go" data-v="home">${CHEV.l} Home</button><h1>${esc(bank)}</h1><div class="scroll tabs">${as.map(a=>`<button class="chip acol ${a===bank?'':'quiet'}" data-a="bank" data-n="${esc(a)}" style="${accStyle(a)}" aria-pressed="${a===bank}">${logo(a)}${esc(a)}</button>`).join('')}</div>
 <div class="cols"><div class="stack"><section class="block" style="${accStyle(bank)}"><p>Balance now</p><p class="big">${hide?'₱ ••••':peso(balance(bank))}</p><button class="btn sm" data-a="match">Match my balance</button></section></div>
 <div class="stack">${stepper('month',month.toLocaleDateString('en-US',{month:'long',year:'numeric'}),pre<today().slice(0,7))}<div class="facts two"><div><small>Came in</small><b>${peso(i)}</b></div><div><small>Went out</small><b>${peso(o)}</b></div></div>
 <section class="card">${list.map(x=>(x.r.date!==d?`<p class="date">${fmt(d=x.r.date)}</p>`:'')+`<button class="item" data-a="edit" data-id="${esc(x.r.id)}">${badge(x.r)}<span><b>${esc(x.r.t==='xfer'?(x.r.acc===bank?'To '+x.r.to:'From '+x.r.acc):x.r.name)}</b><small>${x.r.t==='xfer'?'Transfer'+(x.r.fee&&x.r.acc===bank?', includes '+peso(x.r.fee)+' fee':''):esc(x.r.cat)}</small></span><strong class="bal2 ${x.e>0?'plusamt':''}">${x.e>0?'+':x.e<0?'-':''}${peso(Math.abs(x.e))}<small>${hide?'••••':peso(x.after)}</small></strong></button>`).join('')||'<p class="mute">Nothing in this account for this month.</p>'}</section>${list.length?'<p class="mute">The small number is your balance after each entry.</p>':''}</div></div>`}
function matchSheet(){
 cu=null;$('#dlg').innerHTML=`<div class="top"><div class="row"><h2>Match ${esc(mt)}</h2><button class="round" data-a="close" aria-label="Close"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></div><div class="body"><p>The tracker says <b>${peso(balance(mt))}</b>.</p><label>${mt==='Cash'?'How much cash do you have?':'What does '+esc(mt)+' say?'}<span class="peso"><input id="real" inputmode="decimal" autocomplete="off" placeholder="0"></span></label><div id="mres"></div></div>`;
 if(!$('#dlg').open)$('#dlg').showModal();$('#real').focus()}
const gap=()=>{const t=$('#real').value.trim();return t===''||!/\d/.test(t)?null:r2(num(t)-balance(mt))};
function matchResult(){const d=gap(),n=d===null?'':d===0?'<section class="block lime"><p><b>They match.</b> Nothing to add.</p></section>':d>0?`<section class="block lime"><p>${mt==='Cash'?'You have':esc(mt)+' has'} <b>${peso(d)} more</b> than the tracker.</p>${d>100?'<p>That’s a lot for interest or cashback. Check for income or a transfer you haven’t logged.</p>':''}</section>${mt==='Cash'?'':`<button class="btn ${d>100?'soft':''}" data-a="matchLog" data-k="interest">Log it as interest and cashback</button>`}<button class="btn ${d>100||mt==='Cash'?'':'soft'}" data-a="matchLog" data-k="income">It’s other income</button>`:`<section class="block pink"><p>The tracker shows <b>${peso(-d)} more</b> than ${mt==='Cash'?'you have':esc(mt)}. An expense or transfer is probably missing.</p></section><button class="btn" data-a="matchLog" data-k="expense">Add the missing expense</button><button class="btn soft" data-a="matchLog" data-k="fix">I don’t know what it was</button>`;$('#mres').innerHTML=n}
const amtRow=(id,act,step,v,label)=>`<div class="row"><button class="round" data-a="${act}" data-n="-${step}" aria-label="Lower by ₱${step}">${use('minus')}</button><input id="${id}" class="big" inputmode="decimal" value="${v?'₱'+commas(v):''}" placeholder="Not set" aria-label="${label} in pesos"><button class="round" data-a="${act}" data-n="${step}" aria-label="Raise by ₱${step}">${use('plus')}</button></div>`;
function budgetTab(){
 const pre=today().slice(0,7),mine=spends().filter(r=>r.date.startsWith(pre)),q=addM(pre,-1),was=k=>sum(outs(q+'-01',q+'-31').filter(r=>r.cat===k),cost),spentIn=k=>sum(mine.filter(r=>r.cat===k),cost),buds=settings.filter(s=>s.kind==='budget').map(b=>({...b,v:spentIn(b.name)})).sort((x,y)=>y.v/y.amt-x.v/x.amt),tb=sum(buds,b=>b.amt),ts=sum(buds,b=>b.v),t=new Date(),days=new Date(t.getFullYear(),t.getMonth()+1,0).getDate()-t.getDate(),over=buds.filter(b=>b.v>b.amt);
 const line=!tb?'':(over.length?`<b>${esc(and(over.map(b=>b.name)))}</b> ${over.length>1?'are':'is'} over budget. `:'')+`You’ve used <b>${pct(ts,tb)}</b> of your budgets${days?`, with ${days} ${days>1?'days':'day'} left this month`:' on the last day of the month'}.`;
 return `${line?say(line):''}<div class="cols"><div class="stack tight one"><section class="block butter limit"><p>Daily limit</p>${amtRow('daily','lim',10,limit(),'Daily limit')}<small>Your streak and calendar colours follow this.</small></section>
 <section class="block sky limit"><p>Weekly budget</p>${amtRow('weekly','wkl',50,weekly(),'Weekly budget')}<small>Monday to Sunday. Clear it to turn it off.</small></section>
 <section class="card"><label class="switch"><span><b>Leave out money that isn’t mine</b><small>Lending, passing money along and friends’ Monthly Juice shares change your balances but not your spending.</small></span><input type="checkbox" id="apart" ${apart()?'checked':''}></label></section></div>
 <div class="stack tight one">${tb?`<section class="block lime"><p>${ts>tb?'Over your monthly budgets by':'Left in your monthly budgets'}</p><p class="big">${peso(Math.abs(tb-ts))}</p><div class="track"><i style="width:${Math.min(100,ts/tb*100)}%;background:#111"></i></div><p class="per">${peso(ts)} spent of ${peso(tb)}</p></section>`:''}
 ${buds.map(b=>{const o=jopen==='b'+b.name,k=esc(b.name),ov=b.v>b.amt;return `<section class="card fold ${o?'open':''}" ${tip(b.name,peso(b.v)+' of '+peso(b.amt),pct(b.v,b.amt)+' used')}><div class="row plain who"><button class="foldbtn" data-a="fold" data-n="b${k}" aria-expanded="${o}">${badge({t:'out',cat:b.name})}<span><b>${k}</b><small>${peso(b.v)} of ${peso(b.amt)}</small></span><span class="chipst mini ${ov?'due':'ok'}">${ov?peso(b.v-b.amt)+' over':peso(b.amt-b.v)+' left'}</span>${use('down')}</button></div><div class="track"><i style="width:${Math.min(100,b.v/b.amt*100)}%;background:${ov?P.wayover:meta(b.name)[1]}"></i></div>${o?`<div class="edit"><div class="row plain foot2 nm"><label>Budget a month<span class="peso"><input inputmode="decimal" data-b="${k}" value="${commas(b.amt)}"></span></label>${bin('budget',b.name)}</div></div>`:''}</section>`}).join('')}
 ${jopen==='+b'?`<form id="addBud" class="card">${bcat?`<div class="row plain who">${badge({t:'out',cat:bcat})}<span><b>${esc(bcat)}</b><small>${was(bcat)?'You spent '+peso(was(bcat))+' last month':peso(spentIn(bcat))+' spent this month'}</small></span><button type="button" class="link small" data-a="bcat" data-n="">Change</button></div><label>Budget a month<span class="peso"><input name="amt" inputmode="decimal" required></span></label><button class="btn wide">Add budget</button>`:`<p class="lab">Pick a category</p><div class="wrap">${Object.keys(CATS.out).filter(k=>!LENT.includes(k)&&!set('budget',k)).sort((x,y)=>spentIn(y)-spentIn(x)).map(k=>`<button type="button" class="pickme" data-a="bcat" data-n="${esc(k)}" style="background:${meta(k)[0]}">${use(meta(k)[2])}${esc(k)}</button>`).join('')}</div>`}</form>`:`<button class="addrow" data-a="fold" data-n="+b">${use('plus')}Add a monthly budget</button>`}</div></div>`}
function accountsTab(){
 const used=a=>rows.some(r=>r.t!=='credit'&&(r.acc===a||r.to===a));
 return `<div class="cols"><div class="stack tight one"><section class="block money">${ART}<p>Money on hand now</p><p class="big">${hide?'₱ ••••':peso(worth())}</p></section>
 ${accounts().map(a=>{const o=jopen==='a'+a,k=esc(a);return `<section class="card fold ${o?'open':''}"><div class="row plain who"><button class="foldbtn" data-a="fold" data-n="a${k}" aria-expanded="${o}">${logo(a)}<span><b>${k}</b><small>Started at ${hide?'••••':peso(set('account',a)?.amt||0)}</small></span><b class="now mini">${hide?'••••':peso(balance(a))}</b>${use('down')}</button></div>
 ${o?`<div class="edit"><div class="acts2"><button class="btn sm" data-a="match" data-n="${k}">${use('check')}Match balance</button><button class="btn soft sm" data-a="bank" data-n="${k}">${use('receipt')}Transactions</button></div><div class="row plain foot2 nm"><label>Starting balance<span class="peso"><input inputmode="decimal" data-acc="${k}" value="${commas(set('account',a)?.amt||0)}"></span></label>${used(a)?'':bin('account',a)}</div><p class="mute">What it held before your first entry. If the balance is off now, use Match balance.</p></div>`:''}</section>`}).join('')}
 ${jopen==='+a'?`<form id="addAcc" class="card"><label>Name<input name="name" required maxlength="30" placeholder="Maya"></label><button class="btn wide">Add account</button></form>`:`<button class="addrow" data-a="fold" data-n="+a">${use('plus')}Add an account</button>`}</div>
 <div class="stack tight one"><section class="card"><div class="row plain who">${avatar(user.displayName||user.email||'?')}<span><b>Signed in</b><small class="mail">${esc(user.email)}</small></span></div><p class="mute sp">Your entries sync to every device where you sign in with this account.</p><button class="btn soft ico" data-a="leave">${use('exit')}Sign out</button></section>
 <section class="card opts"><button data-a="backup"><span class="badge" style="background:${P.lime}">${use('save')}</span><span><b>Download backup</b><small>A copy of everything, in case you need it</small></span></button><button data-a="restore"><span class="badge" style="background:${P.butter}">${use('restore')}</span><span><b>Restore backup</b><small>Adds what’s missing and never deletes</small></span></button><button data-a="csv"><span class="badge" style="background:${P.sky}">${use('table')}</span><span><b>Download CSV</b><small>Opens in Google Sheets or Excel</small></span></button></section></div></div>`}
function plan(){return `<h1>Plan</h1><div class="sub two2" role="group" aria-label="Plan">${[['budget','Budgets','target'],['accounts','Accounts','wallet']].map(([v,l,ic])=>`<button data-a="ptab" data-v="${v}" aria-pressed="${ptab===v}">${use(ic)}${l}</button>`).join('')}</div>${ptab==='accounts'?accountsTab():budgetTab()}`}

/* ---- frame ---- */
const NAV={home:'<rect x="4" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.500"/>',stats:'<rect x="3.500" y="3.500" width="17" height="17" rx="4"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',calendar:'<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',plan:'<circle cx="12" cy="12" r="8.500"/><path d="M15.500 8.500l-2 5-5 2 2-5z"/>'};
const VIEWS={home,bank:bankView,shared,stats,calendar,history:history_,plan};
const isDark=()=>{const t=document.documentElement.dataset.theme;return t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches};
try{const t=localStorage.getItem('money-theme');if(t)document.documentElement.dataset.theme=t}catch(e){}
const fsIcon=()=>document.fullscreenElement?'<svg class="ic" viewBox="0 0 24 24" role="img" aria-label="Exit full screen"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>':'<svg class="ic" viewBox="0 0 24 24" role="img" aria-label="Full screen"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
document.addEventListener('fullscreenchange',()=>{if($('#fs'))$('#fs').innerHTML=fsIcon()});
function draw(){
 endHover();
 const gate=h=>{$('#app').innerHTML=`<div class="gate"><h1>Money Tracker</h1>${h}</div>`;$('#nav').hidden=true;last=''};
 if(state==='out')return gate('<p>Sign in to see your entries on any device.</p><button class="btn" data-a="enter">Sign in with Google</button>');
 if(state==='denied')return gate(`<p>${esc(user?.email)} isn’t allowed to open this database.</p><p class="mute">Check that your Firestore rules are published and use this email address.</p><button class="btn" data-a="reload">Try again</button><button class="btn soft" data-a="leave">Use another account</button>`);
 if(state==='loading')return gate('<p class="mute">Loading your entries…</p>');$('#nav').hidden=false;
 if(location.hash.slice(1)!==view&&!(view==='home'&&!location.hash))location.hash=view;
 const d=isDark(),app=$('#app'),key=view+tab+ptab+stab+bank+jtab;app.classList.toggle('enter',key!==last);last=key;
 app.innerHTML=`<header><div><b>Money Tracker</b><small>Elle’s personal money tracker</small></div><span class="st ${status()==='Synced'?'ok':''}" id="st" role="status">${status()}</span>${document.fullscreenEnabled&&!matchMedia('(display-mode: standalone)').matches?`<button class="round" id="fs" data-a="full">${fsIcon()}</button>`:''}<button class="round" data-a="theme" aria-label="Switch to ${d?'light':'dark'} mode"><svg class="ic" viewBox="0 0 24 24">${d?'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19"/>':'<path d="M20 15A9 9 0 0 1 9 4a8.500 8.500 0 1 0 11 11z"/>'}</svg></button></header>`+VIEWS[view]();
 const b=(v,l)=>`<button data-a="go" data-v="${v}" aria-label="${l}" ${view===v||(v==='home'&&(view==='shared'||view==='bank'))?'aria-current="page"':''}><svg class="ic" viewBox="0 0 24 24">${NAV[v]}</svg><small>${l}</small></button>`;
 $('#nav').innerHTML=`<svg class="hump" viewBox="0 0 120 30" aria-hidden="true"><path d="M0 30C26 30 27 0 60 0s34 30 60 30z"/></svg>`+b('home','Home')+b('stats','Stats')+'<button class="plus" data-a="add" aria-label="Add entry"><svg class="ic" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>'+b('calendar','Calendar')+b('plan','Plan')}

/* ---- add and edit sheet ---- */
const meter=k=>{const v=+form[k]||0,r=RATE[k][v-1];return `<div class="rt"><b>${TITLE[k]}</b><span>${r?r[0]:'Slide or tap'}</span></div><div class="meter" role="slider" tabindex="0" data-m="${k}" style="--v:${Math.max(0,v-1)/4};--k:${r?r[1]:'transparent'}" aria-label="${TITLE[k]}" aria-valuemin="0" aria-valuemax="5" aria-valuenow="${v}" aria-valuetext="${r?r[0]:'Not rated'}">${RATE[k].map((x,i)=>`<i class="${i===v-1?'on':''}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${x[2]}</svg></i>`).join('')}</div>`};
function rate(k,v){v=Math.max(0,Math.min(5,v));if(+form[k]===v)return;form[k]=v;const w=$('#w-'+k),foc=document.activeElement?.dataset?.m===k;w.innerHTML=meter(k);if(foc)w.querySelector('.meter').focus();try{navigator.vibrate?.(8)}catch(e){}}
function open(o){form={t:'out',amt:'',name:'',cat:'Food',acc:'Cash',to:'Gcash',date:today(),fee:'',ess:0,aff:0,platform:'',num:3,done:0,who:'',months:null,loan:null,plan:null,ptype:'Monthly',note:'',...o};form.amt=String(form.amt);form.was=form.amt;keys=true;cu=null;fare=null;$('#dlg').innerHTML='';sheet();if(!$('#dlg').open)$('#dlg').showModal()}
function sheet(){qk=quick().slice(0,8);const f=form,y=iso(plus(new Date(),-1)),sc=$('.body')?.scrollTop||0,cx=$('.cats')?.scrollLeft||0;
 const chips=(k,a)=>`<div class="scroll">${a.map(v=>{const c=k==='acc'||k==='to';return `<button class="chip ${c?'acol':''} ${c&&form.t==='xfer'?'quiet':''}" data-a="f" data-k="${k}" data-x="${esc(v)}" ${c?`style="${accStyle(v)}"`:''} aria-pressed="${String(f[k])===String(v)}">${c?logo(v):''}${esc(v)}</button>`}).join('')}</div>`;
 const inp=(k,l,x='')=>`<label>${l}<input data-f="${k}" value="${esc(f[k])}" ${x}></label>`;
 $('#dlg').innerHTML=`<div class="top"><div class="row"><h2>${f.id?'Edit entry':'New entry'}</h2><button class="round" data-a="close" aria-label="Close"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>${f.id?'':seg('type',f.t,[['out','Expense'],['in','Income'],['xfer','Transfer'],['credit','Credit']])}<button class="amt" data-a="keys" aria-label="Amount, tap to edit">${shown(f.amt)}</button></div>
 <div class="body">${f.t==='out'&&!f.id&&!f.name&&f.date===today()?`<div><div class="row plain"><p class="lab">Log again in one tap</p><button class="link small" data-a="catch">Catch up on a past day</button></div><div class="scroll">${qk.map((r,i)=>`<button class="chip" data-a="quick" data-i="${i}" ${r.prices.length>1?`aria-expanded="${fare===i}"`:''} aria-pressed="${fare===i}">${use(glyph(r))}${esc(r.name)} <b>${r.prices.length>1?'':peso(r.amt)}</b>${r.prices.length>1?'<svg class="ic dn" viewBox="0 0 24 24"><path d="M6 10l6 6 6-6"/></svg>':''}</button>`).join('')}</div>${fare!==null&&qk[fare]?`<div class="fare" style="background:${meta(qk[fare].cat)[0]}"><p>How much was <b>${esc(qk[fare].name)}</b>?</p><div>${qk[fare].prices.map(p=>`<button data-a="price" data-p="${p}">${peso(p)}</button>`).join('')}<button data-a="price" data-p="">Other</button></div></div>`:''}</div>`:''}${f.t==='out'||f.t==='in'?`<div class="cats">${Object.keys(CATS[f.t]).map(k=>`<button data-a="f" data-k="cat" data-x="${esc(k)}" aria-pressed="${f.cat===k}" style="--c:${CATS[f.t][k][0]};--s:${CATS[f.t][k][1]}"><span>${use(CATS[f.t][k][2])}</span>${esc(k)}</button>`).join('')}</div>`:''}
 ${f.t==='xfer'?`<div><p class="lab">From</p>${chips('acc',accounts())}</div><div><p class="lab">To</p>${chips('to',accounts())}</div>${inp('fee','Fee','inputmode="decimal" placeholder="0"')}`:f.t==='credit'?`${inp('name','What did you buy?')}${inp('platform','Platform')}${chips('ptype',['Monthly','Bi-weekly','Weekly'])}<div class="two">${inp('num','Number of payments','inputmode="numeric"')}${inp('done','Already paid','inputmode="numeric"')}</div><p class="mute">Enter the full amount above. The date is when you bought it.</p>`:`<div><p class="lab">${f.t==='in'?'Received in':'Paid with'}</p>${chips('acc',accounts())}</div>`}
 ${whoFor()?`<div><p class="lab">${f.t==='out'?'Who is it for?':'Who paid?'}</p><div class="scroll">${people().map(v=>`<button class="chip" data-a="f" data-k="who" data-x="${esc(v)}" aria-pressed="${low(f.who)===low(v)}">${esc(v)}</button>`).join('')}</div>${inp('who','Name','maxlength="30"')}</div>`:''}
 ${f.t==='in'&&f.cat==='Monthly Juice'?`<div><p class="lab">Which months does it cover?</p><div class="scroll">${[-3,-2,-1,0,1,2,3].map(n=>addM(thisMonth(),n)).map(m=>`<button class="chip" data-a="mon" data-m="${m}" aria-pressed="${(f.months||[]).includes(m)}">${monthName(m)}</button>`).join('')}</div></div>`:''}
 ${f.t==='out'&&!LENT.includes(f.cat)&&f.cat!=='Bank Fees'?`<div class="rates"><div id="w-aff">${meter('aff')}</div><div id="w-ess">${meter('ess')}</div></div>`:''}
 ${f.t==='out'||f.t==='in'?inp('name',f.t==='in'?'From (optional)':'Note what it was (optional)','maxlength="60"'):''}
 <div class="scroll"><button class="chip" data-a="f" data-k="date" data-x="${today()}" aria-pressed="${f.date===today()}">Today</button><button class="chip" data-a="f" data-k="date" data-x="${y}" aria-pressed="${f.date===y}">Yesterday</button><input type="date" data-f="date" value="${f.date}" max="${today()}" aria-label="Date"></div></div>
 <div class="dock"><p class="err" id="err" role="alert"></p><div class="pad" ${keys?'':'hidden'}>${['1','2','3','4','5','6','7','8','9','.','0','⌫'].map(k=>`<button data-a="key" data-k="${k}" ${k==='⌫'?'aria-label="Delete digit"':''}>${k}</button>`).join('')}</div><div class="row">${f.id?'<button class="btn soft" data-a="del">Delete</button>':''}<button class="btn soft" id="kp" data-a="keys" aria-label="${keys?'Hide':'Show'} keypad">${kpIcon()}</button><button class="btn wide" data-a="save">Save</button></div></div>`;
 document.querySelectorAll('.acol[aria-pressed=true]').forEach(b=>{const p=b.parentElement;p.scrollLeft=Math.max(0,b.offsetLeft+b.offsetWidth+20-p.offsetLeft-p.clientWidth)});
 $('.body').scrollTop=sc;if($('.cats'))$('.cats').scrollLeft=cx}
const whoFor=()=>(form.t==='out'&&LENT.includes(form.cat))||(form.t==='in'&&(REPAID.includes(form.cat)||form.cat==='Monthly Juice'));
const kpIcon=()=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h.01M12 4h.01M18 4h.01M6 9h.01M12 9h.01M18 9h.01M6 14h.01M12 14h.01M18 14h.01" stroke-width="2.800"/><path d="${keys?'M9 18.500l3 3 3-3':'M9 21.500l3-3 3 3'}"/></svg>`;
const shown=a=>{const[i,d]=String(a||'0').split('.');return '₱'+i.replace(/\B(?=(\d{3})+$)/g,',')+(d===undefined?'':'.'+d)};
function press(k){let a=form.amt;if(k==='⌫')a=a.slice(0,-1);else if(k==='.'){if(!a.includes('.'))a=(a||'0')+'.'}else if(!/\.\d\d$/.test(a)&&a.replace('.','').length<8)a=a==='0'?k:a+k;form.amt=a;$('.amt').textContent=shown(a);$('#err').textContent=''}
function save(){const f=form,amt=+f.amt,err=m=>$('#err').textContent=m;
 if(!(amt>0))return err('Enter an amount first.');if(!f.date)return err('Choose a date.');
 if(f.id&&!rows.some(x=>x.id===f.id))return err('This entry was removed on another device.');
 const r={id:f.id||newId(),ts:f.ts||Date.now(),t:f.t,date:f.date,amt,note:f.note};
 if(f.t==='xfer'){if(f.acc===f.to)return err('Choose two different accounts.');Object.assign(r,{acc:f.acc,to:f.to,fee:Math.max(0,+f.fee||0)})}
 else if(f.t==='credit'){const n=Math.floor(+f.num);if(!f.name.trim()||!(n>0))return err('Enter what you bought and the number of payments.');Object.assign(r,{name:f.name.trim(),platform:f.platform,ptype:f.ptype,num:n,done:Math.max(0,Math.min(n,Math.floor(+f.done)||0)),inst:Math.round(amt/n*100)/100,day:date(f.date).getDate()})}
 else{const c=f.cat in CATS[f.t]?f.cat:Object.keys(CATS[f.t])[0];Object.assign(r,{cat:c,name:f.name.trim()||(whoFor()&&f.who.trim())||c,acc:f.acc,ess:+f.ess||0,aff:+f.aff||0});
  if(whoFor()){if(!f.who.trim())return err('Choose or type a name.');r.who=f.who.trim();if(c==='Monthly Juice'){if(!f.months?.length)return err('Choose the months it covers.');r.months=f.months}}
  if(f.loan)r.loan=f.loan;const p=f.t==='out'&&plans().find(p=>low(p.name)===low(r.name));if(p){r.plan=p.name;r.own=f.id&&f.own!=null&&f.amt==f.was?f.own:ownShare(p,amt)}}
 const before=rows.slice();rows=f.id?rows.map(x=>x.id===f.id?r:x):[...rows,r];persist();$('#dlg').close();draw();pop();toast(f.id?'Changes saved':'Saved '+label(r)+', '+peso(amt),before)}
// Log several entries for one day
function catchUp(){const x=$('.body')?.scrollTop||0,ds=Array.from({length:7},(_,i)=>iso(plus(new Date(),-i))),opts=quick().slice(0,10).flatMap(r=>r.prices.map(p=>({...r,amt:p}))),t=sum(cu.list,r=>r.amt);
 $('#dlg').innerHTML=`<div class="top"><div class="row"><h2>Catch up</h2><button class="round" data-a="close" aria-label="Close"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><p class="lab">Which day?</p><div class="week">${ds.map(d=>{const n=rows.filter(r=>r.date===d).length;return `<button data-a="cuDay" data-d="${d}" aria-pressed="${cu.date===d}"><small>${fmt(d,{weekday:'short'})}</small><b>${date(d).getDate()}</b><small>${n||'none'}</small></button>`}).join('')}</div></div>
 <div class="body"><p class="lab">Tap everything you paid for. Tap twice if it happened twice.</p><div class="wrap">${opts.map((r,i)=>{const n=cu.list.filter(z=>z.name===r.name&&z.amt===r.amt).length;return `<button class="pickme" data-a="cuAdd" data-i="${i}" style="background:${meta(r.cat)[n?1:0]}">${use(glyph(r))}<span>${esc(r.name)} <b>${peso(r.amt)}</b></span>${n?`<em>${n}</em>`:''}</button>`}).join('')}</div>
 <form id="cuForm"><p class="lab">Something else</p><div class="three"><input name="name" placeholder="Name" aria-label="Name" required maxlength="60"><input name="amt" type="number" min="1" step="any" placeholder="Amount" aria-label="Amount" required><select name="cat" aria-label="Category">${Object.keys(CATS.out).filter(k=>!LENT.includes(k)).map(k=>`<option ${k==='Food'?'selected':''}>${esc(k)}</option>`).join('')}</select></div><button class="btn soft wide">Add to list</button></form>
 ${cu.list.length?`<div class="card">${cu.list.map((r,i)=>`<div class="row plain"><span>${esc(r.name)} ${tag(r.acc)}</span><strong>${peso(r.amt)}</strong><button class="link" data-a="cuDrop" data-i="${i}">Remove</button></div>`).join('')}</div>`:''}</div>
 <div class="dock"><button class="btn wide" data-a="cuSave" ${cu.list.length?'':'disabled'}>${cu.list.length?`Save ${cu.list.length} ${cu.list.length>1?'entries':'entry'}, ${peso(t)}`:'Nothing picked yet'}</button></div>`;
 cu.opts=opts;$('.body').scrollTop=x;if(!$('#dlg').open)$('#dlg').showModal()}
/* ---- Monthly Juice invoice maker: a 3:4 picture drawn on this device, never uploaded anywhere ---- */
// Payment details, the QR code and the colour live in the private database with the other settings
const INVC={lime:P.lime,pink:P.pink,sky:P.sky,butter:P.butter,lilac:P.lilac};
const payTo=()=>set('payto');
const period=u=>{const o={month:'short',year:'numeric'},a=u[0],z=u.at(-1);return u.length===1?monthName(a,o):addM(a,u.length-1)===z?monthName(a,a.slice(0,4)===z.slice(0,4)?{month:'short'}:o)+' – '+monthName(z,o):u.map(m=>monthName(m)).join(', ')+' '+z.slice(0,4)};
const charge=m=>{const u=unpaid(m),lines=svcs().filter(x=>slots(m,x)).map(x=>({name:x.name,n:slots(m,x),each:x.each,qty:u.length,total:slots(m,x)*x.each*u.length}));return{u,lines,total:sum(lines,l=>l.total)}};
const picture=src=>new Promise((ok,no)=>{const i=new Image;i.onload=()=>ok(i);i.onerror=no;i.src=src});
const iconImg=n=>picture('data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${$('#l-'+n).innerHTML}</svg>`));
async function drawInvoice(m){
 const b=charge(m),pay=payTo(),W=540,H=720,M=20,cv=document.createElement('canvas'),g=cv.getContext('2d');
 const[qr,icons]=await Promise.all([pay.qr?picture(pay.qr):null,Promise.all(b.lines.map(l=>iconImg(look(l.name)[2]))),document.fonts.load('600 60px "Montserrat Alternates"','A₱1'),...[500,700].map(n=>document.fonts.load(n+' 14px Montserrat','A₱1'))]);
 cv.width=W*2;cv.height=H*2;g.scale(2,2);
 const font=(n,z,f='Montserrat')=>g.font=`${n} ${z}px "${f}", sans-serif`;
 const fitText=(t,w)=>{t=String(t);if(g.measureText(t).width<=w)return t;while(t.length>1&&g.measureText(t+'…').width>w)t=t.slice(0,-1).trimEnd();return t+'…'};
 const wrap=(t,w,n)=>{const o=[];let l='';for(const k of t.split(/\s+/)){const x=l?l+' '+k:k;if(l&&g.measureText(x).width>w){o.push(l);l=k}else l=x}if(l)o.push(l);if(o.length>n){o[n-1]=o.slice(n-1).join(' ');o.length=n}return o.map(x=>fitText(x,w))};
 const put=(t,x,y,al='left',col='#111')=>{g.textAlign=al;g.fillStyle=col;g.fillText(t,x,y)},box=(x,y,w,h,r,f)=>{g.beginPath();g.roundRect(x,y,w,h,r);g.fillStyle=f;g.fill()};
 g.fillStyle='#fffef8';g.fillRect(0,0,W,H);
 // total
 const n=b.lines.length,ph=qr?236:158,py=H-M-ph,ex=Math.max(0,Math.min(130,py-M-218-24-n*70-10)),hh=218+ex,as=Math.min(hh-62,250);
 box(M,M,W-2*M,hh,28,INVC[pay.color]||P.lime);
 g.save();g.beginPath();g.roundRect(M,M,W-2*M,hh,28);g.clip();g.translate(W-M-as,M+hh-as);g.scale(as/160,as/160);g.fillStyle='#ffffff66';g.fill(new Path2D(ART.match(/ d="([^"]+)"/)[1]));g.restore();
 font(600,17,'Montserrat Alternates');put('Monthly Juice invoice',M+26,M+42);font(500,14);put(new Date().toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}),W-M-26,M+42,'right');
 font(700,19);put(fitText(m.name,400),M+26,M+hh-124-ex*.22);
 const t=peso(b.total);let z=66+ex*.24;do font(600,z,'Montserrat Alternates');while(g.measureText(t).width>W-2*M-52&&(z-=2)>30);put(t,M+24,M+hh-58);
 font(500,15);put(fitText('For '+period(b.u),420),M+26,M+hh-26);
 // what it's for
 const y0=M+hh+12,room=py-12-y0,r=Math.min(66,room/n),pad=(room-r*n)/2,k=Math.min(44,r-10);
 b.lines.forEach((l,i)=>{const y=y0+pad+i*r,mid=y+r/2,x=M+8,tx=x+k+16;
  if(i){g.fillStyle='#e9e7df';g.fillRect(tx,y-.5,W-M-8-tx,1)}
  box(x,mid-k/2,k,k,k*.3,look(l.name)[1]);const s=k*.56;g.drawImage(icons[i],x+(k-s)/2,mid-s/2,s,s);
  const small=r<46;font(700,small?14:17);put(fitText(l.name,small?130:270),tx,small?mid+5:mid-3);font(500,small?12:13.5);put(`${l.n>1?l.n+' slots × ':''}${l.qty} ${l.qty>1?'months':'month'} × ${peso(l.each)}`,small?W-M-120:tx,small?mid+5:mid+17,small?'right':'left','#66645d');font(700,small?15:18);put(peso(l.total),W-M-8,mid+6,'right')});
 // how to pay
 box(M,py,W-2*M,ph,28,'#111');const L=M+26,q=ph-36,tw=qr?W-2*M-52-q-6:W-2*M-52;
 if(qr){const x=W-M-18-q,y=py+18;box(x,y,q,q,16,'#fff');g.imageSmoothingQuality='high';g.drawImage(qr,x+9,y+9,q-18,q-18)}
 font(500,13);put(qr?'Scan to pay, or send to':'Send your payment to',L,py+38,'left','#c9c6bb');font(600,23,'Montserrat Alternates');put(fitText(pay.acc,tw),L,py+68,'left','#fffef8');
 font(500,14.5);put(fitText(pay.owner,qr?tw:230),L,py+94,'left','#fffef8');font(700,16.5);put(fitText(pay.number,qr?tw:230),L,py+118,'left','#fffef8');
 font(500,12.5);if(qr)wrap(pay.note||'',tw,4).forEach((x,i)=>put(x,L,py+150+i*18,'left','#c9c6bb'));else wrap(pay.note||'',190,4).forEach((x,i)=>put(x,W-M-26-190,py+68+i*18,'left','#c9c6bb'));
 return new Promise((ok,no)=>cv.toBlob(x=>x?ok(x):no(Error('no picture')),'image/png'))}
let inv=null,invWho='';
const debtors=()=>members().filter(m=>unpaid(m).length).sort((a,b)=>unpaid(b).length*rateOf(b)-unpaid(a).length*rateOf(a));
function juiceInvoices(){
 const list=debtors(),m=list.find(x=>x.name===invWho)||list[0],p=payTo();if(m)queueMicrotask(()=>paintInvoice(m.name));
 const details=p?`<section class="card"><h2>How people pay you</h2><div class="payrow">${p.qr?`<button class="qrbox" data-a="qrPick" aria-label="Change your QR code"><img src="${p.qr}" alt="Your payment QR code"></button>`:`<button class="qrbox add" data-a="qrPick">${use('plus')}<b>Add your QR</b><small>Square, 1:1</small></button>`}<div><b>${esc(p.acc)}</b><span>${esc(p.owner)}</span><span>${esc(p.number)}</span></div></div>
 <div class="acts2"><button class="btn soft sm" data-a="payEdit">Edit details</button>${p.qr?`<button class="btn soft sm" data-a="qrPick">Change QR</button><button class="ibtn bad" data-a="qrDrop" aria-label="Remove QR code">${use('trash')}</button>`:''}</div></section>
 <section class="card"><h2>Colour</h2><div class="swatches" role="group" aria-label="Invoice colour">${Object.entries(INVC).map(([k,v])=>`<button data-a="invColor" data-n="${k}" style="background:${v}" aria-label="${k}" aria-pressed="${(p.color||'lime')===k}">${(p.color||'lime')===k?use('check'):''}</button>`).join('')}</div></section>`:'';
 if(!list.length)return `<div class="stack tight"><section class="block lime"><p class="big">All paid up</p><p>Nobody owes you anything right now, so there’s nothing to invoice.</p></section>${details}</div>`;
 return `<div class="cols"><div class="stack tight one"><div class="scroll whos" role="group" aria-label="Who is this invoice for?">${list.map(x=>`<button data-a="invoice" data-n="${esc(x.name)}" aria-pressed="${x===m}">${avatar(x.name)}<span><b>${esc(x.name)}</b><small>${peso(charge(x).total)}</small></span></button>`).join('')}</div>
 ${p?`<div class="invbox" id="invbox">${invImg(m)||'<p class="mute">Drawing the invoice…</p>'}</div><div class="acts2 invacts" id="invacts">${invActs(m)}</div>`:`<section class="block lime"><p class="big">One thing first</p><p>Add where people should send their payment. You only do this once.</p><button class="btn" data-a="payEdit">Add payment details</button></section>`}</div>
 <div class="stack tight one">${details}</div></div>`}
const invKey=m=>JSON.stringify([m.name,charge(m),payTo(),today()]),invReady=m=>inv?.url&&inv.key===invKey(m);
const invImg=m=>{if(!invReady(m))return '';const b=charge(m);return `<img src="${inv.url}" width="1080" height="1440" alt="Invoice for ${esc(m.name)}: ${esc(and(b.lines.map(l=>l.name+' '+peso(l.total))))}, total ${peso(b.total)}, for ${esc(period(b.u))}">`};
const invActs=m=>{if(!invReady(m))return '';const can=navigator.canShare?.({files:[inv.file]});return (can?`<button class="btn" data-a="invShare">${use('message')}Send</button>`:'')+`<button class="btn ${can?'soft':''}" data-a="invSave">${use('save')}Save image</button>`};
async function paintInvoice(name){
 const m=members().find(x=>x.name===name);if(!m||!payTo()||invReady(m))return;const key=invKey(m);if(inv?.key===key)return;
 if(inv?.url)URL.revokeObjectURL(inv.url);const me=inv={key};
 try{const blob=await drawInvoice(m);if(inv!==me)return;me.file=new File([blob],`Monthly Juice invoice ${monthName(charge(m).u.at(-1),{month:'short',year:'numeric'})} ${m.name.replace(/[^\p{L}\p{N} _-]/gu,'')}.png`,{type:'image/png'});me.url=URL.createObjectURL(blob);
  if($('#invbox')){$('#invbox').innerHTML=invImg(m);$('#invacts').innerHTML=invActs(m)}
 }catch(e){if(inv===me){inv=null;if($('#invbox'))$('#invbox').innerHTML='<p>Couldn’t draw the invoice. Pick the person again to retry.</p>'}}}
const putPay=x=>{const p={...payTo(),...x};if(!p.qr)delete p.qr;settings=[...settings.filter(s=>s.kind!=='payto'),{...p,kind:'payto'}];persist();draw()};
// Keeps the whole picture: a QR that isn't square gets white space instead of being cut
async function addQR(file){
 let i;const u=URL.createObjectURL(file);try{i=await picture(u)}catch(e){return toast('That file isn’t a picture this browser can open.')}finally{URL.revokeObjectURL(u)}
 const a=i.naturalWidth,b=i.naturalHeight,big=Math.max(a,b),n=Math.min(720,big),f=n/big,c=document.createElement('canvas'),g=c.getContext('2d');c.width=c.height=n;g.fillStyle='#fff';g.fillRect(0,0,n,n);g.imageSmoothingQuality='high';g.drawImage(i,(n-a*f)/2,(n-b*f)/2,a*f,b*f);
 let d=c.toDataURL('image/png');for(let q=.92;d.length>180000&&q>.4;q-=.1)d=c.toDataURL('image/jpeg',q);
 putPay({qr:d});toast(Math.abs(a-b)/big>.03?'QR added. It isn’t square, so crop it to 1:1 to make it bigger.':'QR added to your invoices')}
const top_=t=>`<div class="top"><div class="row"><h2>${t}</h2><button class="round" data-a="close" aria-label="Close"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></div>`;
function payForm(){const p=payTo()||{acc:'Gcash',owner:'',number:'',note:'Please send me your proof of payment after paying.'};cu=null;
 $('#dlg').innerHTML=top_('How people pay you')+`<form id="payTo" class="body"><p class="lab">This goes at the bottom of every invoice. It’s kept in your private database, not in the website’s code.</p><label>Paid through<input name="acc" required maxlength="24" value="${esc(p.acc)}"></label><label>Account name<input name="owner" required maxlength="40" autocomplete="off" value="${esc(p.owner)}"></label><label>Account number<input name="number" required maxlength="30" inputmode="tel" autocomplete="off" value="${esc(p.number)}"></label><label>Note<textarea name="note" rows="3" maxlength="110">${esc(p.note)}</textarea></label><button class="btn wide">Save details</button></form>`;
 if(!$('#dlg').open)$('#dlg').showModal()}
function message(text){cu=null;$('#dlg').innerHTML=`<div class="top"><div class="row"><h2>Reminder</h2><button class="round" data-a="close" aria-label="Close"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></div><div class="body"><p class="lab">Change anything you like, then copy it into your chat.</p><textarea id="msg" rows="7" aria-label="Reminder message">${esc(text)}</textarea></div><div class="dock"><button class="btn wide" data-a="copy">Copy message</button></div>`;if(!$('#dlg').open)$('#dlg').showModal()}
function revert(before,after){const b=new Map(before.map(r=>[r.id,r])),a=new Map(after.map(r=>[r.id,r])),ids=[...new Set([...b.keys(),...a.keys()])].filter(id=>!b.has(id)||!a.has(id)||print(b.get(id))!==print(a.get(id)));
 rows=[...rows.filter(r=>!ids.includes(r.id)),...ids.filter(id=>b.has(id)).map(id=>copy(b.get(id)))].sort((x,y)=>x.ts-y.ts)}
let timer;function toast(msg,before,undo){const t=$('#toast'),after=rows.slice();clearTimeout(timer);t.hidden=false;t.innerHTML=`<span>${esc(msg)}</span>${before||undo?'<button>Undo</button>':''}`;if(before||undo)t.querySelector('button').onclick=()=>{undo?undo():revert(before,after);persist();draw();t.hidden=true};timer=setTimeout(()=>t.hidden=true,5000)}
function pop(x=innerWidth/2,y=innerHeight-120){const c=[P.pink,P.lime,P.butter,P.sky,P.lilac],s=['50%','50% 50% 0 0','100% 0 0 0','4px'];for(let i=0;i<10;i++){const e=document.createElement('i');e.className='pop';e.style.cssText=`left:${x-7}px;top:${y-7}px;background:${c[i%5]};border-radius:${s[i%4]};--x:${Math.cos(i/10*6.28)*95}px;--y:${Math.sin(i/10*6.28)*95-30}px`;document.body.append(e);setTimeout(()=>e.remove(),800)}}
const putWeek=amt=>{settings=settings.filter(s=>s.kind!=='weekly');if(amt>0)settings.push({kind:'weekly',amt});persist()};
const fresh=(r,amt,day,ts)=>({id:newId()+Math.random().toString(36).slice(2,5),ts,t:'out',name:r.name,cat:r.cat,acc:r.acc,amt,date:day,note:'',aff:r.aff||0,ess:r.ess||0});
function logIt(r,amt,el){const b=el.getBoundingClientRect(),before=rows.slice();if($('#dlg').open)$('#dlg').close();rows=[...rows,fresh(r,amt,today(),Date.now())];persist();draw();pop(b.x+b.width/2,b.y+b.height/2);toast('Added '+r.name+', '+peso(amt),before)}
const A={
 full:()=>(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen({navigationUI:'hide'})).catch(()=>toast('Your browser didn’t allow full screen.')),
 bank:d=>{if(view!=='bank'){month=new Date();scrollTo(0,0)}bank=d.n;view='bank';draw()},match:d=>{mt=d.n||bank;matchSheet()},
 matchLog:d=>{const g=gap(),a=mt;if(!g)return;const amt=Math.abs(g);
  if(d.k==='income')return open({t:'in',cat:'Other income',acc:a,amt});if(d.k==='expense')return open({acc:a,amt});
  const before=rows.slice(),x={name:d.k==='fix'?'Balance correction':'Interest and cashback',cat:d.k==='fix'?'Other':'Interest & Cashback',acc:a};rows=[...rows,{...fresh(x,amt,today(),Date.now()),t:d.k==='fix'?'out':'in'}];persist();$('#dlg').close();draw();toast(a+' now matches, '+peso(balance(a)),before)},
 theme:()=>{const t=isDark()?'light':'dark';document.documentElement.dataset.theme=t;try{localStorage.setItem('money-theme',t)}catch(e){}draw()},eye:()=>{hide=!hide;draw()},
 go:d=>{view=d.v;ptab='budget';jopen='';draw();scrollTo(0,0)},add:()=>open(),addType:d=>open({t:d.v,cat:'Salary',...(d.v==='xfer'?{acc:'Maribank',to:'Cash'}:{})}),addOn:()=>open({date:sel}),close:()=>$('#dlg').close(),
 edit:d=>open({...rows.find(r=>r.id===d.id)}),keys:()=>{keys=!keys;sheet()},
 quick:(d,el)=>{const i=+d.i,r=qk[i];if(r.prices.length>1){fare=fare===i?null:i;return sheet()}logIt(r,r.amt,el)},
 price:(d,el)=>{const r=qk[fare];fare=null;if(!d.p){Object.assign(form,{name:r.name,cat:r.cat,acc:r.acc,ess:r.ess||0});return sheet()}logIt(r,+d.p,el)},
 catch:()=>{fare=null;cu={date:iso(plus(new Date(),-1)),list:[]};$('#dlg').innerHTML='';catchUp()},cuDay:d=>{cu.date=d.d;catchUp()},cuAdd:d=>{const{prices,...r}=cu.opts[d.i];cu.list.push(r);catchUp()},cuDrop:d=>{cu.list.splice(+d.i,1);catchUp()},
 cuSave:()=>{const before=rows.slice(),n=cu.list.length,t=Date.now();rows=[...rows,...cu.list.map((r,i)=>fresh(r,r.amt,cu.date,t+i))];persist();$('#dlg').close();draw();pop();toast(`Saved ${n} for ${fmt(cu.date)}`,before)},
 goShared:d=>{view='shared';stab=d.v;draw();scrollTo(0,0)},stab:d=>{stab=d.v;draw()},jtab:d=>{jtab=d.v;jopen='';draw()},fold:d=>{jopen=jopen===d.n?'':d.n;bcat='';draw();if(d.n[0]==='+')$('#addMember input,#addPlan input,#addAcc input')?.focus()},
 slot:d=>{const m=members().find(x=>x.name===d.n),n=Math.max(0,Math.min(6,(+m.slots?.[d.s]||0)+ +d.d));m.slots={...m.slots,[d.s]:n};persist();draw()},
 paidTo:d=>{const m=members().find(x=>x.name===d.n);m.from=addM(+d.d>0?paidTo(m):addM(m.from||thisMonth(),-1),1+(+d.d));persist();draw()},
 juicePay:d=>{const m=members().find(x=>x.name===d.n),u=unpaid(m);let ms=d.m?[d.m]:u.length?u:[1,2,3,4,5,6,7,8,9,10,11,12].map(n=>addM(thisMonth(),n)).filter(x=>!covered(m.name).has(x)).slice(0,1);open({t:'in',cat:'Monthly Juice',who:m.name,name:m.name,acc:'Gcash',months:ms,amt:ms.length*rateOf(m)})},
 juicePaid:d=>{const r=rows.find(r=>r.t==='in'&&r.cat==='Monthly Juice'&&low(r.who||r.name)===low(d.n)&&(r.months||[r.date.slice(0,7)]).includes(d.m));if(!r)return toast(d.n+' was already paid up to '+monthName(d.m,{month:'long'}));open({...r,months:r.months||[r.date.slice(0,7)],who:r.who||r.name})},
 mon:d=>{const a=form.months||[],m=members().find(x=>low(x.name)===low(form.who)),old=a.length,auto=m&&+form.amt===old*rateOf(m);form.months=(a.includes(d.m)?a.filter(x=>x!==d.m):[...a,d.m]).sort();if(m&&(auto||!+form.amt))form.amt=String(form.months.length*rateOf(m)||'');sheet()},
 payPlan:d=>{const p=plans().find(x=>x.name===d.n);open({name:p.name,amt:p.amt,cat:'Subscription',acc:p.acc||'Gcash'})},
 payLoan:d=>{const l=loans().find(x=>x.id===d.id);open({name:l.name,amt:l.inst,cat:'Credit Payment',acc:'Maribank',loan:l.id})},
 lend:()=>open({cat:'Moneylending'}),repaid:d=>{const o=owed().find(x=>x.name===d.n);open({t:'in',cat:'Debt Collection',who:o.name,name:o.name,acc:'Gcash',amt:o.left})},
 invoice:d=>{const jump=jtab!=='invoices';invWho=d.n;jtab='invoices';const x=$('.whos')?.scrollLeft||0;draw();if(jump){scrollTo(0,0);$('.whos [aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'center'})}else if($('.whos'))$('.whos').scrollLeft=x},invColor:d=>putPay({color:d.n}),qrPick:()=>$('#qrfile').click(),qrDrop:()=>{const old=payTo().qr;putPay({qr:''});toast('QR removed',null,()=>putPay({qr:old}))},payEdit:()=>payForm(),invShare:async()=>{try{await navigator.share({files:[inv.file]})}catch(e){if(e.name!=='AbortError')toast('Couldn’t open sharing. Use Save image instead.')}},invSave:()=>{const a=document.createElement('a');a.href=inv.url;a.download=inv.file.name;a.click();toast('Invoice saved')},
 remind:d=>{const m=members().find(x=>x.name===d.n),u=unpaid(m);message(`Hi ${m.name}! Monthly Juice reminder: ${peso(u.length*rateOf(m))} for ${and(u.map(x=>monthName(x,{month:'long'})))}.\n\n${onIt(m).join('\n')}\n\nYou can send it to my Gcash. Thank you!`)},
 remindDebt:d=>{const o=owed().find(x=>x.name===d.n);message(`Hi ${o.name}! Just a reminder about the ${peso(o.left)} from before. You can send it to my Gcash whenever you’re able. Thank you!`)},
 copy:async()=>{const t=$('#msg');let ok=false;try{await navigator.clipboard.writeText(t.value);ok=true}catch(e){t.select();try{ok=document.execCommand('copy')}catch(e){}}if(ok){$('#dlg').close();toast('Copied. Paste it into your chat.')}else{t.focus();t.select();document.querySelector('[data-a=copy]').textContent='Selected. Copy it from the menu.'}},
 drop:d=>{const before=settings.slice();if(d.k==='account')accounts().filter(a=>!set('account',a)).forEach(a=>settings.push({kind:'account',name:a,amt:0}));settings=settings.filter(s=>!(s.kind===d.k&&s.name===d.n));persist();draw();toast(d.n+' removed',null,()=>{settings=before})},
 pay:d=>{const x=dues()[d.i];open({name:x.name,amt:x.amt,cat:x.cat,acc:x.acc||'Cash',loan:x.loan||null})},
 tab:d=>{tab=d.v;draw()},ptab:d=>{ptab=d.v;jopen='';draw()},bcat:d=>{bcat=d.n;draw();$('#addBud input')?.focus()},
 ringBy:d=>{ringBy=d.v;todayCat=null;draw()},setWeek:()=>{view='plan';ptab='budget';draw();$('#weekly').scrollIntoView({block:'center'});$('#weekly').focus({preventScroll:true})},wkl:d=>{putWeek(weekly()?Math.max(50,weekly()+ +d.n):Math.round(limit()*7/50)*50);draw()},
 lim:d=>{const amt=Math.max(10,limit()+ +d.n),s=set('daily');if(s)s.amt=amt;else settings.push({kind:'daily',amt});persist();draw()},jump:d=>{sel=d.d;month=date(d.d);view='calendar';draw();scrollTo(0,0)},
 day:d=>{sel=d.d;draw()},slice:d=>{cat=cat===d.c?null:d.c;draw()},todayCat:d=>{todayCat=todayCat===d.c?null:d.c;draw()},ft:d=>{ft=d.v;draw()},
 week:d=>{const n=plus(week,7*d.n);if(iso(n)<=today())week=n;draw()},
 month:d=>{const n=new Date(month.getFullYear(),month.getMonth()+ +d.n,1);if(iso(n)>today())return;month=n;cat=null;sel=iso(n).slice(0,7)===today().slice(0,7)?today():iso(n);draw()},
 key:d=>press(d.k),f:d=>{form[d.k]=d.x;sheet()},type:d=>{form.t=d.v;form.cat=d.v==='in'?'Salary':'Food';sheet()},
 save,del:()=>{const before=rows.slice();rows=rows.filter(r=>r.id!==form.id);persist();$('#dlg').close();draw();toast('Entry deleted',before)},
 enter,leave:()=>leave(),reload:()=>location.reload(),toBal:()=>{view='plan';ptab='accounts';jopen='aCash';draw();scrollTo(0,0)},
 csv:()=>save_('money-tracker.csv',csv()),backup:()=>save_('money-tracker-backup.json',JSON.stringify({rows,settings})),restore:()=>$('#file').click()};
const act=e=>{const b=e.target.closest('[data-a]');if(b&&!b.disabled)A[b.dataset.a](b.dataset,b)};
document.addEventListener('click',act);
document.addEventListener('focusin',e=>{if(e.target.matches('#dlg input')&&keys&&$('.pad')){keys=false;$('.pad').hidden=true;$('#kp').innerHTML=kpIcon();$('#kp').setAttribute('aria-label','Show keypad')}});
document.addEventListener('input',e=>{const t=e.target;if(t.id==='real')return matchResult();if(t.dataset.f)form[t.dataset.f]=t.value;if(t.id==='q'){q=t.value;$('#hist').innerHTML=historyList()}});
// Redraw just after a field is saved, so a tap on the next field or tab still lands
function refresh(){const a=document.activeElement,k=['b','acc'].find(x=>a?.dataset?.[x]),v=a?.value,o=$('#more')?.open,sel=k&&`input[data-${k}="${CSS.escape(a.dataset[k])}"]`;draw();if($('#more'))$('#more').open=!!o;const n=sel&&$(sel);if(n){n.focus({preventScroll:true});n.value=v}}
document.addEventListener('change',e=>{const t=e.target,put=(kind,name,amt)=>{if(kind==='account')accounts().filter(a=>!set('account',a)).forEach(a=>settings.push({kind:'account',name:a,amt:0}));const s=set(kind,name);if(s)s.amt=amt;else settings.push({kind,name,amt});if(!amt&&kind==='budget')settings=settings.filter(x=>!(x.kind===kind&&x.name===name));persist();setTimeout(refresh,250)};
 if(t.id==='apart'){const x=set('apart');x?x.amt=+t.checked:settings.push({kind:'apart',amt:+t.checked});persist();return draw()}
 if(t.dataset.pl){const p=plans().find(x=>x.name===t.dataset.pl),v=num(t.value);if(t.dataset.key==='shift')p.shift=+t.checked;else if(t.dataset.key==='next')p.next=t.value||null;else if(t.dataset.key==='each'){if(v>=0)plans().filter(x=>groupOf(x)===groupOf(p)).forEach(x=>x.each=v)}else if(t.dataset.key==='day'?v>=1&&v<=31:v>0)p[t.dataset.key]=t.dataset.key==='day'?Math.floor(v):v;else toast(t.dataset.key==='day'?'Choose a day from 1 to 31':'Enter a price');persist();return redraw(()=>{const a=document.activeElement?.dataset;return a?.pl?`[data-pl="${CSS.escape(a.pl)}"][data-key="${a.key}"]`:null},250)}
 if(t.id==='weekly'){putWeek(Math.max(0,num(t.value.replace('₱',''))));return draw()}
 if(t.id==='daily'){const v=num(t.value);if(v>0)put('daily',undefined,v);else draw();return}
 if(t.dataset.b)put('budget',t.dataset.b,Math.max(0,num(t.value)));if(t.dataset.acc)put('account',t.dataset.acc,num(t.value))});
// Redraw but keep the plan editor open and the scroll and focus where they were
function redraw(q,wait=0){const y=scrollY,g=$('.grid')?.scrollLeft||0;setTimeout(()=>{if(typeof q==='function')q=q();const v=document.activeElement?.value;draw();scrollTo(0,y);if($('.grid'))$('.grid').scrollLeft=g;if(q&&$(q)){$(q).focus({preventScroll:true});if($(q).matches('input:not([type=checkbox])'))$(q).value=v}},wait)}
document.addEventListener('submit',e=>{e.preventDefault();const f=e.target.elements,id=e.target.id;
 if(id==='cuForm'){cu.list.push({name:f.name.value.trim(),amt:+f.amt.value,cat:f.cat.value,acc:'Cash'});return catchUp()}
 if(id==='payTo'){const v=k=>f[k].value.trim();if(!v('acc')||!v('owner')||!v('number'))return;$('#dlg').close();return putPay({acc:v('acc'),owner:v('owner'),number:v('number'),note:v('note')})}
 if(id==='addAcc'){const name=f.name.value.trim();if(!name)return;if(accounts().some(a=>low(a)===low(name)))return toast(name+' is already there');accounts().filter(a=>!set('account',a)).forEach(a=>settings.push({kind:'account',name:a,amt:0}));settings.push({kind:'account',name,amt:0});jopen='a'+name;persist();draw();return toast(name+' added')}
 if(id==='addPlan'||id==='addMember'){const kind=id==='addPlan'?'plan':'member',name=f.name.value.trim();if(!name)return;const same=settings.filter(s=>s.kind===kind&&low(s.group||s.name)===low(name));if(kind==='member'&&same.length)return toast(name+' is already there');settings.push(kind==='plan'?{kind,name:same.length?same[0].name+' '+(same.length+1):name,...(same.length?{group:same[0].name}:{}),amt:+f.amt.value,each:same.length?same[0].each:+f.each.value,day:+f.day.value,acc:'Gcash'}:{kind,name,slots:{},from:thisMonth()});jopen=(kind==='plan'?'p':'m')+settings.at(-1).name;persist();draw();return}
 if(id==='addBud'){const v=num(f.amt.value);if(!(v>0))return;const n=bcat;settings=[...settings.filter(x=>!(x.kind==='budget'&&x.name===n)),{kind:'budget',name:n,amt:v}];bcat='';jopen='';persist();draw();toast(n+' budget added')}});
document.addEventListener('keydown',e=>{const k=e.target.dataset?.m,n={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1}[e.key];if(k&&n){e.preventDefault();return rate(k,+form[k]+n)}
 if(e.target.matches?.('g[data-a]')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();return act(e)}
 if(!$('#dlg').open||cu||!$('.amt')||e.target.matches('input,textarea,select')||e.ctrlKey||e.metaKey)return;if(/^[\d.]$/.test(e.key))press(e.key);else if(e.key==='Backspace')press('⌫')});
let drag=null;const slide=e=>{const m=$('#w-'+drag+' .meter');if(!m)return;const b=m.getBoundingClientRect();rate(drag,Math.max(1,Math.ceil((e.clientX-b.x)/b.width*5)))};
document.addEventListener('pointerdown',e=>{const m=e.target.closest?.('.meter');if(m){drag=m.dataset.m;slide(e)}});
document.addEventListener('pointermove',e=>{if(drag)slide(e)});['pointerup','pointercancel'].forEach(n=>document.addEventListener(n,()=>drag=null));
const scrub=e=>{const s=e.target.closest?.('#line');if(!s||hide)return;const b=s.getBoundingClientRect(),i=Math.max(0,Math.min(29,Math.round((e.clientX-b.x)/b.width*29)));$('#tv').textContent=peso(+s.dataset.v.split(',')[i]);$('#td').textContent=fmt(s.dataset.d.split(',')[i]);$('#cur').setAttribute('x1',i/29*300);$('#cur').setAttribute('x2',i/29*300);if(e.pointerType!=='touch')showTip(fmt(s.dataset.d.split(',')[i])+'|'+peso(+s.dataset.v.split(',')[i])+' on hand',e.clientX,e.clientY)};
document.addEventListener('pointermove',scrub);document.addEventListener('pointerdown',scrub);
$('#qrfile').addEventListener('change',e=>{if(e.target.files[0])addQR(e.target.files[0]);e.target.value=''});
$('#file').addEventListener('change',e=>{if(e.target.files[0])bringBack(e.target.files[0]);e.target.value=''});
// Each screen has its own address, so Back and bookmarks work
addEventListener('hashchange',()=>{const v=location.hash.slice(1)||'home';if(VIEWS[v]&&v!==view){view=v;if(state==='ready')draw()}});
addEventListener('online',showStatus);addEventListener('offline',showStatus);
if(VIEWS[location.hash.slice(1)])view=location.hash.slice(1);
draw();
onAuthStateChanged(auth,u=>{stops.forEach(f=>f());stops=[];user=u;months={};rows=[];settings=[];base=new Map();setBase='[]';setReady=false;pending={};waitingIds=new Set();if(u)listen();else{state='out';if($('#dlg').open)$('#dlg').close();draw()}});
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js');
