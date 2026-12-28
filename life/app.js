/* Life Tracker. Signs in with Google and keeps everything in one Cloud Firestore document:
   users/<your id>/life/main holds small maps (classes, events, tasks, goals...). A removed item is stored as null.
   It reads Money Tracker's months and settings to show what's left for today, and never changes them.
   The config below is meant to be public. Your Firestore security rules protect the data. */
import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, onSnapshot, setDoc, FieldPath} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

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

/* ---- helpers ---- */
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const ic=n=>`<svg class="ic" aria-hidden="true"><use href="#l-${n}"/></svg>`,art=n=>`<svg class="art2" viewBox="0 0 120 96" aria-hidden="true">${ART[n]||ART.medal}</svg>`;
const DAYS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],LONG=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const day=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)},plus=(s,n)=>{const d=day(s);return iso(new Date(d.getFullYear(),d.getMonth(),d.getDate()+n))};
const today=()=>iso(new Date()),nowM=()=>{const d=new Date();return d.getHours()*60+d.getMinutes()},dow=s=>(day(s).getDay()+6)%7,monday=s=>plus(s,-dow(s)),gap=(a,b)=>Math.round((day(b)-day(a))/864e5);
const tm=m=>{m=((m%1440)+1440)%1440;const h=Math.floor(m/60);return `${h%12||12}:${String(m%60).padStart(2,'0')} ${h<12?'AM':'PM'}`},t2m=s=>{if(!s)return null;const[a,b]=s.split(':').map(Number);return a*60+b},m2t=m=>m==null?'':String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const dur=m=>m<60?m+' min':Math.floor(m/60)+'h'+(m%60?' '+m%60+'m':''),nid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const near=s=>{if(!s)return '';const n=gap(today(),s);return n<0?'Late':n===0?'Today':n===1?'Tomorrow':n<7?DAYS[dow(s)]:day(s).toLocaleDateString('en-US',{month:'short',day:'numeric'})};
const inDays=n=>n===0?'Today':n===1?'1 day':n+' days',nice=s=>day(s).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});

/* ---- five spaces: one colour and one icon each. Us lives inside Personal and stays pink ---- */
const SP={school:['School','#7fb8d3','#cfe5ef','backpack'],work:['Work','#f6b26b','#fbdcb9','briefcase'],per:['Personal','#93c47d','#d3e8c9','leaf'],fun:['Fun','#b4a7d6','#dfdaf1','palette'],err:['Errands','#ffd966','#fcecb4','basket']};
const SUB={me:['Me','leaf'],us:['Us','heart']},PINK=['Us','#f7a8c9','#fad9e7','heart'];
const up=a=>SUB[a]?'per':SP[a]?a:'per',C=a=>a==='us'?PINK:SP[up(a)],icon=a=>SUB[a]?SUB[a][1]:C(a)[3],GREY='#cfcbbf';
const badge=(a,i)=>`<span class="badge" style="background:${C(a)[1]}">${ic(i||icon(a))}</span>`;
const PIC={medal:'Medal',beach:'Beach',plane:'Travel',house:'Home',fun:'Art',us:'Together',school:'Study',me:'Growing'};
const TINT=['#cfe5ef','#fad9e7','#fcecb4','#dfdaf1','#d3e8c9','#fbdcb9'];
const RI={Meals:'curry-rice',Journal:'pen',Tidy:'sparkles',Walk:'shoe'};
const NEW=['Try a new cafe','Learn one crochet stitch','Cook a new dish','Sketch a stranger’s outfit','Walk home a new way','Make a tiny zine','Paint with only two colours','Visit a park you’ve never been to'];
const MODE={f2f:['Face-to-face','backpack'],online:['Online','screen'],async:['Async','pen'],cancelled:['Cancelled','couch-and-lamp']};

/* ---- saving ---- */
let user=null,state='loading',D={},money={m:null,s:null},stops=[],cache=true,pend=false,later=false,moneyMonth='';
let S={tab:'today',sp:'',in:0,sub:'us',wk:'look',flt:'',off:0,sel:'',one:0,all:false};
const list=k=>Object.entries(D[k]||{}).filter(e=>e[1]).map(([id,v])=>({id,...v})),set=()=>D.set||{},ref=()=>doc(fs,'users',user.uid,'life','main');
// Inside an open dialog the message has to sit in the dialog, or it would be hidden and untappable behind it
const toast=$('#toast'),say=(m,undo)=>{const t=toast;($('#dlg').open?$('#dlg'):document.body).append(t);t.innerHTML='<span></span>'+(undo?'<button>Undo</button>':'');t.firstChild.textContent=m;if(undo)t.lastChild.addEventListener('click',()=>{t.hidden=true;undo()});t.hidden=false;clearTimeout(say.t);say.t=setTimeout(()=>t.hidden=true,undo?6000:2600)};
function failed(e){if(e.code==='permission-denied'){state='denied';draw()}else say('Something didn’t save. Check your connection.')}
// Each save sends only the item that changed, so two devices never overwrite each other's other items.
function put(...changes){if(state!=='ready')return;const o={},f=[];for(const[p,v]of changes){let a=D,b=o;p.slice(0,-1).forEach(k=>{a=a[k]=a[k]||{};b=b[k]=b[k]||{}});const k=p[p.length-1];a[k]=v;b[k]=v;f.push(new FieldPath(...p))}
 setDoc(ref(),o,{mergeFields:f}).catch(failed)}
const drop=(k,id,name)=>{const{id:_,...old}=list(k).find(x=>x.id===id)||{};put([[k,id],null]);draw();say(name+' removed',()=>{put([[k,id],old]);draw()})};
function listen(){state='loading';draw();
 stops=[onSnapshot(ref(),{includeMetadataChanges:true},s=>{cache=s.metadata.fromCache;pend=s.metadata.hasPendingWrites;if(cache&&!s.exists()&&navigator.onLine)return;
   const next=s.data()||{},same=state==='ready'&&JSON.stringify(sort(next))===JSON.stringify(sort(D));D=next;const first=state!=='ready';state='ready';if(first)begin();else if(!same)arrive();else status()},failed),
  onSnapshot(doc(fs,'users',user.uid,'app','settings'),s=>{money.s=(s.data()||{}).list||[];arrive()},()=>{})];readMonth()}
const sort=x=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sort(x[k])])):x;
function readMonth(){moneyMonth=today().slice(0,7);stops.push(onSnapshot(doc(fs,'users',user.uid,'months',moneyMonth),s=>{money.m=(s.data()||{}).e||{};arrive()},()=>{}))}
// The same sum Money Tracker uses for "left to spend today"
function left(){if(!money.s||!money.m)return null;const g=k=>money.s.find(x=>x.kind===k)?.amt,apart=g('apart')!==0,skip=['Moneylending','Passing Through'];
 return (g('daily')||300)-Object.values(money.m).filter(r=>r&&r.date===today()).reduce((t,r)=>t+(r.t==='xfer'?+r.fee||0:r.t!=='out'?0:!apart?r.amt:skip.includes(r.cat)?0:r.own??r.amt),0)}
function arrive(){if(state!=='ready'||busy)return;if($('#app').contains(document.activeElement)&&document.activeElement.matches('input')){later=true;return}const y=scrollY,x=$('.wk')?.scrollLeft;draw();scrollTo(0,y);if(x&&$('.wk'))$('.wk').scrollLeft=x}
document.addEventListener('focusout',()=>setTimeout(()=>{if(later){later=false;arrive()}},300));
const status=()=>{const e=$('#st');if(e)e.textContent=!navigator.onLine?'Offline, saved on this device':pend?'Saving…':set().mantra||'One thing at a time'};
addEventListener('online',status);addEventListener('offline',status);
const enter=()=>signInWithPopup(auth,new GoogleAuthProvider()).catch(e=>{if(!/popup-closed|cancelled-popup/.test(e.code))say(e.code==='auth/popup-blocked'?'Allow pop-ups for this site, then try again.':'Couldn’t sign in: '+e.code)});

/* ---- first open ---- */
// A private link can carry starter details after the #. That part never leaves the browser until you accept it.
function starter(){try{const h=location.hash.match(/^#start=([\w-]+)$/);if(!h)return null;const o=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(h[1].replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))));return o&&typeof o==='object'?o:null}catch{return null}}
function begin(){draw();const st=starter();
 if(!D.set){open('Welcome',`<div class="hero2" style="background:#d3e8c9">${art('me')}<p><b>${st?'Your details are ready to go in':'Let’s start small'}</b></p></div>${st?'<button class="btn wide" data-a="useStart">Add my details</button><button class="btn soft wide" data-a="blank">Start empty</button>':'<form class="frm" data-f="hello"><label>What should I call you?<input name="name" required maxlength="40" autocomplete="off"></label><button class="btn wide">Start</button></form>'}`,true);return}
 if(st)history.replaceState(null,'',location.pathname);
 const seen=set().seen,t=today();if(seen&&gap(seen,t)>=4)A.back();if(seen!==t)put([['set','seen'],t])}

/* ---- what happens on a day ---- */
const mode=(c,d)=>D.chg?.[c.id+'_'+d]||c.m||'f2f',semester=d=>(!set().from||d>=set().from)&&(!set().to||d<=set().to);
const spans=d=>list('ev').filter(e=>e.s==null&&!e.w&&d>=e.d&&d<=(e.d2||e.d)&&!(e.skip||[]).includes(d));
function events(d){const o=[],w=dow(d);
 const cl=semester(d)?list('cls').filter(c=>(c.d||[]).includes(w)):[],face=cl.filter(c=>mode(c,d)==='f2f').sort((a,b)=>a.s-b.s);
 for(const c of cl){const m=mode(c,d),off=m==='cancelled'||m==='async';
  // Travel time only before the first class of a stretch on campus
  if(m==='f2f'&&!face.some(x=>x!==c&&x.e<=c.s&&c.s-x.e<120)){const g=(set().ready??30)+(set().commute??30);if(g)o.push({id:'r'+c.id,a:'school',i:'bus',n:'Get ready and go',s:Math.max(0,c.s-g),e:c.s,ready:1,c})}
  o.push({id:c.id,a:'school',i:MODE[m][1],n:c.n,s:c.s,e:c.e,c,off,onl:m==='online',m})}
 for(const e of list('ev'))if(e.s!=null&&(e.w?e.w.includes(w)&&(!e.d||d>=e.d):e.d===d))o.push({id:e.id,a:e.a,i:e.i||(e.x?'books':icon(e.a)),n:e.n,s:e.s,e:Math.max(e.e||e.s+30,e.s+15),ev:1,w:e.w});
 return o.map(e=>({...e,d})).sort((a,b)=>a.s-b.s)}
const lowOn=()=>set().low===today();
const live=d=>events(d).filter(e=>!e.off&&!(d===today()&&lowOn()&&['work','fun'].includes(e.a)));
const col=e=>e.onl||e.ready?C(e.a)[2]:C(e.a)[1];
const soonest=()=>{const n=nowM(),t=today();for(let k=0;k<8;k++){const d=plus(t,k),x=live(d).find(e=>!e.ready&&(k||e.e>n));if(x)return{...x,k}}return null};

/* ---- the clock: an ordinary 12-hour face showing the next 12 hours ---- */
let clockEv=[];
const hand=m=>{const P=r=>{const a=(m%720)/2*Math.PI/180;return[(130+r*Math.sin(a)).toFixed(2),(130-r*Math.cos(a)).toFixed(2)]};return[P(93),P(111)]};
function clock(){
 const Q=130,R=106,now=nowM(),t=today(),P=(m,r)=>{const a=(m%720)/2*Math.PI/180;return[+(Q+r*Math.sin(a)).toFixed(2),+(Q-r*Math.cos(a)).toFixed(2)]};
 const ev=[...live(t).map(e=>({...e,f:e.s,g:e.e})),...live(plus(t,1)).map(e=>({...e,f:e.s+1440,g:e.e+1440}))].filter(e=>e.g>now&&e.f<now+690).map(e=>({...e,key:e.id+e.d,f0:Math.max(e.f,now),g0:Math.min(e.g,now+710)}));
 clockEv=ev;const segs=ev.map(e=>{let a=e.f0+5,b=e.g0-5;if(b<=a){a=(e.f0+e.g0)/2;b=a+.5}const p=P(a,R),q=P(b,R),m=P((e.f0+e.g0)/2,R),on=S.sel===e.key;
  return `<g class="${on?'sel':''}" data-a="arc" data-v="${esc(e.key)}" tabindex="0" role="button" aria-label="${esc(e.n)}, ${tm(e.s)} to ${tm(e.e)}"><path class="seg2" d="M${p}A${R} ${R} 0 ${b-a>360?1:0} 1 ${q}" style="stroke:${col(e)}"/><circle class="bd" cx="${m[0]}" cy="${m[1]}" r="15" style="fill:${col(e)}"/><svg class="ic" x="${m[0]-8.5}" y="${m[1]-8.5}" width="17" height="17"><use href="#l-${e.i}"/></svg></g>`}).join('');
 const nums=Array.from({length:12},(_,i)=>i+1).map(h=>{const p=P(h*60,R-26);return `<text class="num ${h%3?'':'q'}" x="${p[0]}" y="${p[1]}">${h}</text>`}).join('');
 const a=P(now,R-13),b=P(now,R+5),s=ev.find(e=>e.key===S.sel),nx=ev.find(e=>e.f>now);
 const mid=s?`<b style="font-size:1.05rem">${esc(s.n)}</b><span>${tm(s.s).replace(' ','')} to<br>${tm(s.e).replace(' ','')}</span>`:`<small>${tm(now)}</small>${nx?`<b>${dur(nx.f-now)}</b><span>${nx.ready?'to get ready':'to '+esc(nx.n)}</span>`:'<b style="font-size:1.25rem">Free time</b>'}`;
 return `<div class="clock"><svg viewBox="0 0 260 260"><circle class="rim" cx="${Q}" cy="${Q}" r="${R}"/>${nums}${segs}<line class="hand" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/><circle class="pin" cx="${b[0]}" cy="${b[1]}" r="7"/><circle class="grab" cx="${b[0]}" cy="${b[1]}" r="24" tabindex="0" role="slider" aria-label="Look ahead" aria-valuemin="0" aria-valuemax="11" aria-valuenow="0" aria-valuetext="Now"/></svg><div class="mid2">${mid}</div></div>${localStorage.getItem('life-drag')?'':'<p class="hint">Drag the dot to look ahead</p>'}`}

/* ---- pieces ---- */
const tasks=()=>list('tk').filter(t=>!t.done||t.done===today()).sort((a,b)=>(!!a.done-!!b.done)||(a.due||'9').localeCompare(b.due||'9')||(a.at||0)-(b.at||0));
// Personal holds Us, so its tile shows both colours
const tile=(k,n=1)=>'background:'+(k==='per'?`linear-gradient(135deg,${SP.per[n]} 0 62%,${PINK[n]} 62%)`:SP[k][n]);
const stale=()=>list('tk').filter(t=>!t.done&&t.due&&t.due<today());
const li=(a,i,t,u,r,act='',v='')=>`<${act?'button':'div'} class="li" ${act?`data-a="${act}" data-v="${esc(v)}"`:''}>${badge(a,i)}<span><b>${esc(t)}</b>${u?`<small>${esc(u)}</small>`:''}</span>${r?`<strong>${esc(r)}</strong>`:''}</${act?'button':'div'}>`;
const tline=t=>`<div class="li ${t.done?'done':''}" style="--k:${C(t.a)[1]}"><button class="hit" data-a="tick" data-v="${t.id}" aria-pressed="${!!t.done}" aria-label="Tick ${esc(t.t)}"><span class="box">${ic('check')}</span></button><button class="tx" data-a="eTask" data-v="${t.id}"><b>${esc(t.t)}</b></button><small>${near(t.due)}</small></div>`;
const addb=(l,a,v='')=>`<button class="addb" data-a="${a}" data-v="${v}">+ ${l}</button>`;
const todo=(a,l='Add a task')=>{const x=tasks().filter(t=>t.a===a),c=S.all?x:x.slice(0,4);return `<div class="lis">${c.map(tline).join('')}</div>${x.length>c.length?`<button class="link" style="margin-top:12px" data-a="all">${x.length-c.length} more</button>`:''}${addb(l,'nTask',a)}`};
const ahead=(f,n=3)=>{const t=today(),x=list('ev').filter(e=>!e.w&&(e.d2||e.d)>=t&&f(e)).sort((a,b)=>a.d.localeCompare(b.d)||(a.s||0)-(b.s||0));return x.slice(0,S.all?99:n)};
const evl=e=>li(e.a,e.x?'books':icon(e.a),e.n,nice(e.d)+(e.s!=null?', '+tm(e.s):e.d2&&e.d2!==e.d?' to '+nice(e.d2):''),inDays(Math.max(0,gap(today(),e.d))),'eEv',e.id);
const coming=(a,l='Add a plan')=>{const x=ahead(e=>e.a===a&&!e.x);return `<div class="sec"><h2>Coming up</h2></div><div class="lis">${x.map(evl).join('')}</div>${addb(l,'nEv',a)}`};
const hero=(a,d,n,t)=>`<div class="hero2" style="background:${C(a)[2]}">${art(d)}<span class="n">${n}</span><p>${esc(t)}</p></div>`;
const earned=()=>{const w=monday(today());let n=0,all=0;const c=d=>{if(d){all++;if(d>=w)n++}};list('tk').forEach(t=>c(t.done));list('goal').forEach(g=>(g.dn||[]).forEach(c));return{n,all:all-(set().spent||0)}};
const board=n=>`<div class="board">${Array.from({length:Math.max(n,10)},(_,i)=>i<n?`<span style="background:${Object.values(SP)[i%5][1]}">${ic(['star','heart','sun','sparkles','hot-beverage','books'][i%6])}</span>`:'<span class="no"></span>').join('')}</div>`;
const rk=n=>n+'_'+monday(today()),habit=n=>{const v=D.rt?.[rk(n)]||[];return `<div class="card habit"><div class="row">${badge('me',RI[n])}<b>${n}</b></div><div class="dots">${DAYS.map((d,i)=>`<button data-a="rt" data-v="${n}|${i}" aria-pressed="${v.includes(i)}" aria-label="${n}, ${LONG[i]}"><i class="${v.includes(i)?'ok':''}">${v.includes(i)?ic('check'):d[0]}</i></button>`).join('')}</div></div>`};
const bagList=()=>set().bag||['Keys','Wallet','Phone','ID','Water'],bagDone=()=>{try{const b=JSON.parse(localStorage.getItem('life-bag'));return b.d===today()?b.v:[]}catch{return[]}};
const bag=()=>{const v=bagDone();return `<div class="lis">${bagList().map((n,i)=>`<div class="li ${v.includes(i)?'done':''}" style="--k:${SP.err[1]}"><button class="hit" data-a="bagt" data-v="${i}" aria-pressed="${v.includes(i)}" aria-label="${esc(n)}"><span class="box">${ic('check')}</span></button><span><b>${esc(n)}</b></span></div>`).join('')}</div>`};
const dn=c=>(c.d||[]).map(d=>DAYS[d]).join(', ');
const PER={
 us:()=>`${todo('us')}${coming('us')}`,
 me:()=>`<div class="lis">${Object.keys(RI).map(habit).join('')}</div><div class="sec"><h2>To-do</h2></div>${todo('me')}`
};
const newOne=()=>`<div class="hero2" style="background:${SP.fun[2]}">${art('fun')}<p>Something new</p><p style="font:600 1.3rem/1.2 var(--h)">${NEW[(set().nw||0)%NEW.length]}</p><div class="acts2" style="justify-content:center"><button class="btn" style="background:#111;color:#fff" data-a="addnew">I’ll try it</button><button class="btn" style="background:#fff9;color:#111" data-a="swap">Another</button></div></div>`;
const IN={
 school:[['plan','To-do',()=>todo('school')],['backpack','Classes',()=>`<div class="lis">${list('cls').sort((a,b)=>Math.min(...a.d)-Math.min(...b.d)||a.s-b.s).map(c=>li('school',MODE[c.m||'f2f'][1],c.n,dn(c)+', '+tm(c.s),'','cls',c.id)).join('')}</div>${addb('Add a class','nCls')}`],
  ['books','Exams',()=>{const x=ahead(e=>e.x,4),f=x[0],n=f&&Math.max(0,gap(today(),f.d));return `${f?hero('school','school',inDays(n),(n?'until ':'')+f.n):''}<div class="lis" style="margin-top:10px">${x.map(evl).join('')}</div>${addb('Add an exam','nEx')}`}],
  ['star','Grades',()=>{const g=list('cls').filter(c=>+c.g),u=g.reduce((t,c)=>t+(+c.u||3),0);return `${hero('school','medal',u?(g.reduce((t,c)=>t+c.g*(+c.u||3),0)/u).toFixed(2):'–',u?'average so far':'Tap a class to add its grade')}<div class="lis" style="margin-top:10px">${list('cls').map(c=>li('school','books',c.n,'',c.g||'','eCls',c.id)).join('')}</div>`}]],
 work:[['plan','To-do',()=>todo('work')],['week','Coming up',()=>coming('work')]],
 per:Object.entries(SUB).map(([k,v])=>[v[1],v[0],PER[k]]),
 fun:[['sparkles','New',newOne],['plan','To-do',()=>todo('fun')+coming('fun')],['sun','For later',()=>list('lat').length?`<div class="lis">${list('lat').map(l=>li('fun','sparkles',l.t,'','','eLat',l.id)).join('')}</div>`:`<div class="hero2" style="background:${SP.fun[2]}">${art('fun')}<p>Sudden ideas wait here.</p></div>`]],
 err:[['plan','To-do',()=>todo('err')],['key','Where is it?',()=>`<div class="lis">${list('it').map(x=>li('err','key',x.n,x.w,'','eIt',x.id)).join('')}</div>${addb('Add a thing','nIt')}`],['backpack','Bag check',()=>bag()+addb('Change this list','eBag')]]};

/* ---- screens ---- */
// A space opened in place on Today: what's next and a few tasks to tick
function peek(k){const x=tasks().filter(t=>up(t.a)===k),T0=today(),n=nowM();let e=null;for(let i=0;i<8&&!e;i++)e=live(plus(T0,i)).find(e=>!e.ready&&up(e.a)===k&&(i||e.e>n));
 const it=t=>t.d===T0?tm(t.s):near(t.d)+', '+tm(t.s);return `<div class="peek" style="--k:${SP[k][2]}"><div class="lis">${e?li(e.a,e.i,e.n,it(e),'',e.c?'chg':'eEv',e.c?e.id+'_'+e.d:e.id):''}${x.slice(0,3).map(tline).join('')}${!e&&!x.length?'<p>Nothing here right now.</p>':''}</div><div class="acts2"><button class="btn soft" data-a="nTask" data-v="${k==='per'?'me':k}">Add</button><button class="btn" data-a="space" data-v="${k}">Open ${SP[k][0]}</button></div></div>`}
const V={
today(){
 const h=new Date().getHours(),hi=h<12?'Maayong buntag':h<18?'Maayong hapon':'Maayong gabii',n=soonest(),t0=today(),sp=spans(t0);
 const pool=tasks().filter(t=>!t.done&&!(t.due&&t.due<t0)&&(!lowOn()||(t.due&&t.due<=plus(t0,1)))).slice(0,3),k=Math.min(S.one,Math.max(0,pool.length-1)),t=pool[k],old=stale().length;
 const leave=n&&n.c&&n.m==='f2f'?', leave at '+tm(n.s-(set().commute??30)):n&&n.onl?', online':'',when=n?(n.k===0?'':n.k===1?'Tomorrow, ':nice(n.d)+', ')+tm(n.s)+(n.k===0?leave:''):'';
 return `<div class="hi"><h1>${hi}${set().name?', '+esc(set().name):''}</h1></div>${samples()}${lowOn()?`<div class="lowbar"><span><b>Lighter day.</b> The rest can wait.</span><button class="link" data-a="low">Undo</button></div>`:''}
 <div class="cols"><div>${clock()}</div><div class="stack" style="gap:24px">
 <section><div class="head"><h2>Next</h2></div>${n?`<button class="nx" style="width:100%;text-align:left;background:${col(n)}" data-a="${n.c?'chg':'eEv'}" data-v="${n.c?n.id+'_'+n.d:n.id}"><span class="badge">${ic(n.i)}</span><span><b>${esc(n.n)}</b><small>${when}</small></span></button>${n.c&&n.k===0?`<div class="duo">${n.onl&&n.c.l?`<button data-a="go" data-v="${esc(n.c.l)}">${ic('screen')}Join</button>`:`<button data-a="bag">${ic('backpack')}Bag check</button>`}<button data-a="chg" data-v="${n.id}_${n.d}">${ic('sparkles')}Changed?</button></div>`:''}`:`<button class="nx" style="width:100%;text-align:left;background:${SP.per[2]}" data-a="add"><span class="badge">${ic('couch-and-lamp')}</span><span><b>Nothing planned</b><small>Tap to add something</small></span></button>`}${sp.length?`<div class="lis" style="margin-top:8px">${sp.map(e=>li(e.a,e.x?'books':icon(e.a),e.n,'All day','','eEv',e.id)).join('')}</div>`:''}</section>
 <section><div class="head"><h2>Just one thing</h2></div>${t?`<div class="one" ${pool.length>1?'data-swipe="'+k+'|'+pool.length+'"':''} style="background:${C(t.a)[2]}"><button class="hit" data-a="tick" data-v="${t.id}" aria-label="Tick ${esc(t.t)}"><span class="box">${ic('check')}</span></button><button class="tx" style="flex:1;text-align:left" data-a="eTask" data-v="${t.id}"><b>${esc(t.t)}</b>${t.f?`<small>First: ${esc(t.f)}</small>`:near(t.due)?`<small>${near(t.due)}</small>`:''}</button></div>${pool.length>1?`<div class="pips">${pool.map((x,j)=>`<button data-a="one" data-v="${j}" aria-pressed="${j===k}" aria-label="Task ${j+1} of ${pool.length}"><i></i></button>`).join('')}</div>`:''}`:`<div class="one" style="background:${SP.per[2]}"><span><b>All clear</b><small>Rest is allowed.</small></span>${badge('me','sun')}</div>`}${old?`<button class="link small" style="margin-top:12px" data-a="sort">${old} left from before</button>`:''}</section>
 <section><div class="jump">${Object.entries(SP).map(([k,a])=>`<button data-a="peek" data-v="${k}" aria-expanded="${S.peek===k}" aria-label="${a[0]}"><span style="${tile(k)}">${ic(a[3])}</span>${a[0]}</button>`).join('')}</div>${S.peek?peek(S.peek):''}</section></div></div>`},
week(){
 const w0=plus(monday(today()),S.off*7),ds=DAYS.map((_,i)=>plus(w0,i)),T=today(),dim=e=>S.flt&&up(e.a)!==S.flt?'dim':'';
 const name=S.off===0?'This week':S.off===1?'Next week':day(w0).toLocaleDateString('en-US',{month:'short',day:'numeric'});
 const look=()=>`<div class="gls">${ds.map((d,i)=>{const got={},x=[...spans(d).map(e=>({...e,i:e.x?'books':icon(e.a)})),...events(d).filter(e=>!e.ready&&!e.off)].filter(e=>{const k=e.w?e.id:0;return !k||!got[k+e.n]&&(got[k+e.n]=1)});return `<button class="gr ${d===T?'on':''}" aria-expanded="${S.dayo===d}" data-a="dayv" data-v="${d}"><b>${DAYS[i]}</b><span>${x.slice(0,7).map(e=>`<i class="${dim(e)}" style="background:${col(e)}" title="${esc(e.n)}">${ic(e.i)}</i>`).join('')}</span></button>${S.dayo===d?dayBox(d):''}`}).join('')}</div>`;
 const T0=300,N=38,px=28/30;
 const lanes=d=>{const x=events(d).filter(e=>e.e>T0),out=[];let grp=[],end=0;const fl=()=>{const ends=[];grp.forEach(e=>{let l=ends.findIndex(z=>z<=e.s);if(l<0)l=ends.length;ends[l]=e.e;e.l=l});grp.forEach(e=>e.k=ends.length);out.push(...grp);grp=[]};x.forEach(e=>{if(grp.length&&e.s>=end)fl();if(!grp.length)end=0;grp.push(e);end=Math.max(end,e.e)});fl();return out};
 const grid=()=>`<div class="wk"><div class="wkin"><div class="tcol"></div>${ds.map((d,i)=>`<div class="hd ${d===T?'on':''}" title="${esc(spans(d).map(e=>e.n).join(', '))}">${DAYS[i]} ${day(d).getDate()}${spans(d).length?ic(spans(d)[0].x?'books':icon(spans(d)[0].a)):''}</div>`).join('')}<div class="tcol">${Array.from({length:N},(_,i)=>T0+i*30).map(m=>`<small class="${m%60?'':'h'}">${tm(m).replace(' ','').toLowerCase()}</small>`).join('')}</div>${ds.map(d=>`<div class="dcol" data-d="${d}" style="height:${N*28}px">${lanes(d).map(e=>{const s=Math.max(e.s,T0),z=Math.min(e.e,1440);return `<button class="ev ${e.off?'x':''} ${e.onl?'onl':''} ${dim(e)}" data-a="${e.c?'chg':'eEv'}" data-v="${e.c?e.c.id+'_'+d:e.id}" ${e.ev?`data-mv="${e.id}|${e.s}|${e.e}"`:''} style="top:${((s-T0)*px+1).toFixed(1)}px;height:${Math.max(16,(z-s)*px-2).toFixed(1)}px;left:calc(${e.l/e.k*100}% + 3px);right:calc(${(1-(e.l+1)/e.k)*100}% + 3px);background:${col(e)};${z-s<=30?'padding-top:2px;white-space:nowrap':''}"><b>${esc(e.n)}</b></button>`}).join('')}</div>`).join('')}</div></div><p class="mute" style="margin-top:12px">Tap an empty half hour to add. Drag a plan to move it.</p>`;
 return `<div class="wkn"><h1>${name}</h1><button class="round" data-a="off" data-v="-1" aria-label="Week before">${ic('left')}</button><button class="round" data-a="off" data-v="1" aria-label="Week after">${ic('right')}</button></div><div class="seg" style="--n:2;--i:${S.wk==='grid'?1:0}"><button data-a="wk" data-v="look" aria-pressed="${S.wk==='look'}">Quick look</button><button data-a="wk" data-v="grid" aria-pressed="${S.wk==='grid'}">Half hours</button></div>
 <div class="flt ${S.flt?'has':''}">${Object.entries(SP).map(([k,a])=>`<button data-a="flt" data-v="${k}" style="${tile(k)}" aria-pressed="${S.flt===k}" aria-label="Show only ${a[0]}" title="${a[0]}">${ic(a[3])}</button>`).join('')}</div>${S.wk==='grid'?grid():look()}${sem()}`},
spaces(){
 const n=stale().length;
 if(!S.sp)return `<h1>Spaces</h1>${n?`<button class="li" style="margin-bottom:12px" data-a="sort"><span class="badge" style="background:${GREY};color:#111">${ic('sparkles')}</span><span><b>${n} left from before</b></span><strong>Sort</strong></button>`:''}<div class="sps">${Object.entries(SP).map(([k,a])=>`<button class="sp" data-a="space" data-v="${k}" style="${tile(k,2)}" aria-label="${a[0]}">${art(k==='per'?'me':k)}<b>${a[0]}</b></button>`).join('')}</div>`;
 const a=SP[S.sp],T=IN[S.sp],pic=S.sp==='per'?Object.keys(SUB)[S.in]:S.sp,kk=C(pic)[1];return `<button class="back" data-a="space" data-v="">${ic('left')}Spaces</button><div class="sphead" style="background:${kk}"><h1>${a[0]}</h1>${art(pic)}</div><div class="itabs" style="--n:${T.length};--k:${kk}">${T.map(([i,l],j)=>`<button data-a="in" data-v="${j}" aria-pressed="${j===S.in}">${ic(i)}${l}</button>`).join('')}</div><div class="panel">${T[S.in][2]()}</div>`},
goals(){const e=earned();return `<h1>Goals</h1><div class="gts">${list('goal').sort((a,b)=>(a.o||0)-(b.o||0)).map((g,i)=>`<button class="gt" data-a="goal" data-v="${g.id}" style="background:${TINT[i%6]}">${art(g.p)}<b>${esc(g.n)}</b><small>${esc(g.when)}</small></button>`).join('')}</div>${addb('Add a goal','nGoal')}
 <section style="margin-top:28px"><div class="head"><h2>Stickers this week</h2><button class="link small" data-a="treats">My treats</button></div><div class="card">${board(e.n)}</div></section>`}
};
const dayBox=v=>{const x=[...spans(v),...events(v).filter(e=>!e.ready)];return `<div class="gopen"><div class="lis">${x.map(e=>li(e.a,e.i||(e.x?'books':icon(e.a)),e.n,e.s==null?'All day':e.off?MODE[e.m][0]:tm(e.s),'',e.c?'chg':'eEv',e.c?e.id+'_'+v:e.id)).join('')}</div>${addb('Add to this day','nDay',v)}</div>`};
function sem(){const f=set().from,t=set().to;if(!f||!t||today()>t)return '';const all=gap(f,t)||1,p=d=>Math.max(0,Math.min(100,gap(f,d)/all*100)),x=ahead(e=>e.x&&e.d>=f&&e.d<=t,9).filter((e,i,a)=>!i||p(e.d)-p(a[i-1].d)>15).slice(0,4);return `<section class="card" style="margin-top:24px"><h2>Semester</h2><div class="prog"><i style="width:${p(today())}%"></i>${x.map(e=>`<span style="left:${Math.min(90,Math.max(8,p(e.d)))}%">${esc(e.n.split(' ')[0])}</span>`).join('')}</div>${today()<f?`<p class="mute">Starts in ${inDays(gap(today(),f)).toLowerCase()}.</p>`:''}</section>`}
const hasSample=()=>['cls','ev','tk'].some(k=>list(k).some(x=>x.z)),samples=()=>hasSample()?`<div class="sams"><span>You’re trying a <b>sample week</b>.</span><button class="link" data-a="unsample">Clear it</button></div>`:'';
function nav(){const n=$('#nav');n.hidden=state!=='ready';if(n.hidden)return;const b=(k,l)=>`<button data-a="tab" data-v="${k}" ${S.tab===k?'aria-current="page"':''}>${ic(k)}<small>${l}</small></button>`;
 n.innerHTML=`<svg class="hump" viewBox="0 0 120 30" aria-hidden="true"><path d="M0 30C26 30 27 0 60 0s34 30 60 30z"/></svg>`+b('today','Today')+b('week','Week')+`<button class="plus" data-a="add" aria-label="Add something">${ic('plus')}</button>`+b('spaces','Spaces')+b('goals','Goals')}
const head=()=>{const l=left();return `<header><button data-a="me" style="text-align:left" aria-label="Settings"><b>Life Tracker</b><small id="st"></small></button><button class="round lowb" data-a="low" aria-pressed="${lowOn()}" aria-label="Lighter day" title="Lighter day">${ic('battery')}</button><a class="round" href="../" aria-label="${l==null?'':'₱'+Math.round(l)+' left today. '}Open Money Tracker" title="Left to spend today. Opens Money Tracker" style="color:inherit;text-decoration:none;width:auto;padding:0 14px;display:inline-flex;align-items:center;gap:7px;font-weight:700;font-size:.86rem;border-radius:99px">${ic('wallet')}${l==null?'':(l<0?'-':'')+'₱'+Math.abs(Math.round(l)).toLocaleString('en-PH')}</a></header>`};
const gate=h=>{$('#app').innerHTML=`<div class="gate">${art('me')}<h1>Life Tracker</h1>${h}</div>`;nav()};
function draw(enter){
 if(state==='loading')return gate('<p class="mute">Opening…</p>');
 if(state==='out')return gate('<p class="mute">Use the same Google account as your Money Tracker.</p><button class="btn" data-a="enter">Sign in with Google</button>');
 if(state==='denied')return gate('<p>This account can’t open the tracker.</p><p class="mute">Sign in with the one you use for Money Tracker.</p><button class="btn" data-a="leave">Use another account</button>');
 $('#app').innerHTML=head()+V[S.tab]();$('#app').classList.toggle('enter',!!enter);nav();status()}

/* ---- dialogs and forms ---- */
const G=$('#dlg'),open=(t,b,stay)=>{document.body.append(toast);G.innerHTML=`<div class="dh"><h2>${esc(t)}</h2>${stay?'':`<button class="round" data-a="close" aria-label="Close"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`}</div><div class="body">${b}</div>`;G.dataset.stay=stay?1:'';if(!G.open)G.showModal()};
G.addEventListener('close',()=>document.body.append(toast));G.addEventListener('cancel',e=>{if(G.dataset.stay)e.preventDefault()});
const opt=(a,v,i,c,t,u)=>`<button class="opt" data-a="${a}" data-v="${esc(v)}"><span class="badge" style="background:${c};color:#111">${ic(i)}</span><span><b>${esc(t)}</b>${u?`<small>${esc(u)}</small>`:''}</span></button>`;
const field=([k,l,t,v,o])=>t==='days'?`<div>${l}<div class="dys">${DAYS.map((d,i)=>`<label><input type="checkbox" name="${k}" value="${i}" ${(v||[]).includes(i)?'checked':''} aria-label="${LONG[i]}"><span>${d.slice(0,2)}</span></label>`).join('')}</div></div>`:t==='two'?`<div class="two">${l.map(field).join('')}</div>`:`<label>${l}${t==='select'?`<select name="${k}">${Object.entries(o).map(([x,y])=>`<option value="${esc(x)}" ${x===v?'selected':''}>${esc(y)}</option>`).join('')}</select>`:`<input name="${k}" type="${t}" value="${esc(v??'')}" ${o||''} autocomplete="off">`}</label>`;
let onSave=null,onDel=null;
const form=(title,fields,save,del)=>{onSave=save;onDel=del;open(title,`<form class="frm" data-f="form">${fields.map(field).join('')}<div class="acts2">${del?'<button type="button" class="btn soft" data-a="del">Delete</button>':''}<button class="btn">Save</button></div></form>`)};
const WHERE={school:'School',work:'Work',me:'Personal',us:'Personal: Us',fun:'Fun',err:'Errands'},MAX='required maxlength="80"';
const rec=(k,id)=>list(k).find(x=>x.id===id),clean=o=>Object.fromEntries(Object.entries(o).filter(([k,v])=>k!=='id'&&v!==undefined&&v!==''&&v!==null));
const fTask=(t,a)=>{const x=t||{a};form(t?'Task':'New task',[['t','What is it?','text',x.t,MAX],['f','Tiny first step','text',x.f,'maxlength="80" placeholder="Optional"'],['',[['due','Day','date',x.due],['a','Space','select',x.a,WHERE]],'two']],f=>{put([['tk',t?t.id:nid()],clean({...x,z:undefined,at:x.at||Date.now(),t:f.t,f:f.f,due:f.due,a:f.a})])},t&&(()=>drop('tk',t.id,t.t)))};
const fEv=(e,x={})=>{const v=e||x;form(e?'Plan':x.x?'New exam':'New plan',[['n','What is it?','text',v.n,MAX],['',[['d','Day','date',v.d||today(),'required'],['d2','Last day','date',v.d2]],'two'],['',[['s','Starts','time',m2t(v.s)],['e','Ends','time',m2t(v.e)]],'two'],['w','Repeats every','days',v.w],['a','Space','select',v.a||'me',WHERE]],(f,g)=>{const w=g.getAll('w').map(Number),s=t2m(f.s);let en=t2m(f.e);if(s!=null&&(en==null||en<=s))en=Math.min(1439,s+60);if(w.length&&s==null)return 'Add a start time for something that repeats.';put([['ev',e?e.id:nid()],clean({n:f.n,a:f.a,d:f.d,d2:s==null&&f.d2>f.d?f.d2:'',s,e:s==null?null:en,w:w.length?w:null,x:v.x,i:v.i})])},e&&(()=>drop('ev',e.id,e.n)))};
const fCls=c=>{const x=c||{m:'f2f',u:3};form(c?'Class':'New class',[['n','Subject','text',x.n,MAX],['d','Days','days',x.d],['',[['s','Starts','time',m2t(x.s),'required step="300"'],['e','Ends','time',m2t(x.e),'required step="300"']],'two'],['m','Usually','select',x.m,{f2f:'Face-to-face',online:'Online',async:'Async'}],['r','Room','text',x.r,'maxlength="60"'],['l','Class link','url',x.l,'placeholder="https://"'],['',[['g','Grade','number',x.g,'step="0.01" min="0" max="100" inputmode="decimal"'],['u','Units','number',x.u,'min="1" max="9" inputmode="numeric"']],'two']],(f,g)=>{const d=g.getAll('d').map(Number),s=t2m(f.s),e=t2m(f.e);if(!d.length)return 'Pick at least one day.';if(e<=s)return 'The end time should be after the start.';put([['cls',c?c.id:nid()],clean({n:f.n,d,s,e,m:f.m,r:f.r,l:/^https:\/\//i.test(f.l)?f.l:'',g:f.g?+f.g:'',u:+f.u||3})])},c&&(()=>drop('cls',c.id,c.n)))};
const fGoal=g=>{const x=g||{p:'medal'};form(g?'Goal':'New goal',[['n','Goal','text',x.n,'required maxlength="50"'],['when','By when?','text',x.when,'maxlength="30" placeholder="May, or in 5 years"'],['why','Why it matters','text',x.why,'maxlength="160"'],['step','Next small step','text',x.step,'maxlength="80"'],['p','Picture','select',x.p,PIC]],f=>{put([['goal',g?g.id:nid()],clean({...x,n:f.n,when:f.when,why:f.why,step:f.step,p:f.p,o:x.o||Date.now()})])},g&&(()=>drop('goal',g.id,g.n)))};
const small=(k,t,fs,o)=>form(t,fs,f=>{put([[k,o?o.id:nid()],clean(f)])},o&&(()=>drop(k,o.id,o.n||o.t)));

/* ---- typing something in ---- */
function parse(x){let s=' '+x+' ';const l=()=>s.toLowerCase(),cut=r=>{s=s.replace(r,' ')},o={},T=today();let m;
 const mt=(h,mi,ap)=>{h=+h;if(h>23||+(mi||0)>59)return null;if(ap){if(h>12)return null;h=h%12+(ap[0]==='p'?12:0)}return h*60+ +(mi||0)};
 if(m=l().match(/\b(\d{1,2})(?::(\d\d))?\s*(am|pm)?\s*(?:-|–|to)\s*(\d{1,2})(?::(\d\d))?\s*(am|pm)\b/)){const e=mt(m[4],m[5],m[6]);let b=mt(m[1],m[2],m[3]||m[6]);if(!m[3]&&b!=null&&b>=e)b-=720;if(b!=null&&e!=null&&b>=0&&b<e){o.s=b;o.e=e;cut(new RegExp('(\\b(at|from)\\s+)?'+m[0].trim().replace(/[-–]/,'[-–]'),'i'))}}
 if(o.s==null&&(m=l().match(/\b(\d{1,2})(?::(\d\d))?\s*(am|pm)\b|\b(\d{1,2}):(\d\d)\b/))){const v=m[3]?mt(m[1],m[2],m[3]):mt(m[4],m[5]);if(v!=null){o.s=v;cut(new RegExp('(\\b(at|by|from)\\s+)?'+m[0],'i'))}}
 if(o.s==null&&/\bnoon\b/.test(l())){o.s=720;cut(/(\bat\s+)?\bnoon\b/i)}
 const mon='jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec',M=mon.split('|'),wd='mon|tue|wed|thu|fri|sat|sun',W=wd.split('|');
 const md=l().match(new RegExp(`\\b(?:on |by )?(${mon})[a-z]*\\.?\\s+(\\d{1,2})\\b`)),dm=l().match(new RegExp(`\\b(?:on |by )?(\\d{1,2})\\s+(${mon})(?:[a-z]*)\\b`)),z=md?[md[0],md[1],md[2]]:dm?[dm[0],dm[2],dm[1]]:null;
 if(z&&+z[2]>0&&+z[2]<32){const y=+T.slice(0,4);let d=iso(new Date(y,M.indexOf(z[1]),+z[2]));if(d<T)d=iso(new Date(y+1,M.indexOf(z[1]),+z[2]));o.d=d;cut(new RegExp(z[0].trim().replace('.','\\.'),'i'))}
 else if(m=l().match(new RegExp(`\\bevery\\s+(${wd})[a-z]*\\b`))){o.w=[W.indexOf(m[1])];o.d=T;cut(new RegExp(m[0],'i'))}
 else if(m=l().match(/\b(today|tonight)\b/)){o.d=T;cut(new RegExp(m[0],'i'))}
 else if(m=l().match(/\b(tomorrow|tmrw)\b/)){o.d=plus(T,1);cut(new RegExp(m[0],'i'))}
 else if(m=l().match(new RegExp(`\\b(?:(?:on|by|this)\\s+)?(${wd})(?:day|sday|nesday|rsday|urday|s|r|rs)?\\b`))){o.d=plus(T,((W.indexOf(m[1])-dow(T)+7)%7)||7);cut(new RegExp(m[0].trim(),'i'))}
 if(o.w&&o.s==null)delete o.w;
 const q=x.toLowerCase();o.x=/\b(quiz|exam|exams|prelims?|midterms?|finals)\b/.test(q)&&o.d?1:0;
 o.a=/\b(quiz|exam|exams|prelims?|midterms?|finals|assignment|class|report|worksheet|homework|study|lab|enrol\w*)\b/.test(q)?'school':/\b(client|commission|office|invoice|meeting|deadline|shift)\b/.test(q)?'work':/\b(date night|anniversary|call (him|her|them|babe))\b/.test(q)?'us':/\b(dinner|party|movie|trip|coffee|paint|draw|craft|games?|hang ?out|concert)\b/.test(q)?'fun':/\b(doctor|dentist|walk|sleep|journal|gym|workout|rest)\b/.test(q)?'me':'err';
 o.n=s.replace(/\s+/g,' ').replace(/\s+(at|on|by|from)\s*$/i,'').trim();if(o.s!=null&&!o.d)o.d=o.s>nowM()?T:plus(T,1);return o}
let rd=null,pick='';
const when=r=>(r.w?'Every '+LONG[r.w[0]]:r.d?nice(r.d):'No day yet')+(r.s!=null?', '+tm(r.s)+(r.e?' to '+tm(r.e):''):'');
function showRead(){const v=$('#new').value;rd=v.trim()?parse(v):null;const ok=rd&&rd.n,a=ok?pick||rd.a:'';
 $('#rd').innerHTML=ok?`<div class="nx" style="background:${C(a)[2]}">${badge(a)}<span><b>${esc(rd.n)}</b><small>${when(rd)}</small></span></div><div class="picks" style="margin-top:14px">${Object.entries(SP).map(([k,x])=>`<button data-a="pk" data-v="${k}" aria-pressed="${k===up(a)}"><span style="${tile(k)}">${ic(x[3])}</span>${x[0]}</button>`).join('')}</div>${SUB[a]?`<div class="picks s2" style="margin-top:14px">${Object.entries(SUB).map(([k,x])=>`<button data-a="pk" data-v="${k}" aria-pressed="${k===a}"><span style="background:${C(k)[1]}">${ic(x[1])}</span>${x[0]}</button>`).join('')}</div>`:''}`:'<p class="mute">Try “Statistics quiz Friday 3pm”</p>';
 for(const b of G.querySelectorAll('.need'))b.disabled=!ok}
const top0=()=>scrollTo(0,0),bye=()=>{G.close();draw()};
const SAMPLE={cls:{z1:{n:'Programming 2',d:[0,3],s:600,e:690,m:'f2f',r:'Lab 6'},z2:{n:'Discrete Math',d:[0,3],s:960,e:1050,m:'online'},z3:{n:'Art Appreciation',d:[1,4],s:810,e:900,m:'f2f',r:'Room 103'},z4:{n:'Statistics',d:[2],s:780,e:960,m:'f2f',r:'Room 101'}},
 tk:{z5:{t:'Lab worksheet 3',f:'read question 1',a:'school',k:1},z6:{t:'Cover draft',f:'save 3 reference pictures',a:'work',k:3},z7:{t:'Buy detergent',a:'err',k:2},z8:{t:'Book dentist',f:'find the number',a:'me',k:5}}};

/* ---- touch: swipe a task, drag the clock, move a plan ---- */
const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches,buzz=()=>{try{navigator.vibrate?.(12)}catch{}};
let busy=false,hush=0;
const rise=q=>{const e=$(q);if(e&&!calm())e.animate([{opacity:0,transform:'translateY(-10px) scale(.98)'},{opacity:1,transform:'none'}],{duration:240,easing:'cubic-bezier(.2,.8,.2,1)'})};
function burst(b){buzz();if(!b||calm())return;const r=b.getBoundingClientRect(),c=Object.values(SP).map(x=>x[1]).concat(PINK[1]);
 for(let i=0;i<12;i++){const s=document.createElement('i'),a=i/12*6.28,d=46+Math.random()*44;s.className='bit';s.style.cssText=`left:${r.left+r.width/2}px;top:${r.top+r.height/2}px;background:${c[i%c.length]}`;s.innerHTML=i%2?'':ic(['star','heart','sparkles'][i/2%3]);document.body.append(s);
  s.animate([{transform:'translate(-50%,-50%) scale(.2)',opacity:1},{transform:`translate(${Math.cos(a)*d-10}px,${Math.sin(a)*d-10}px) scale(1) rotate(${d}deg)`,opacity:1,offset:.6},{transform:`translate(${Math.cos(a)*d*1.15-10}px,${Math.sin(a)*d+30}px) scale(.5) rotate(${d*2}deg)`,opacity:0}],{duration:760,easing:'ease-out'}).onfinish=()=>s.remove()}}
function look(m){const now=nowM(),[a,b]=hand(m),l=$('.hand');l.setAttribute('x1',a[0]);l.setAttribute('y1',a[1]);l.setAttribute('x2',b[0]);l.setAttribute('y2',b[1]);for(const q of['.pin','.grab']){$(q).setAttribute('cx',b[0]);$(q).setAttribute('cy',b[1])}
 const e=clockEv.find(e=>e.f<=m&&e.g>m),n=clockEv.find(e=>e.f>m);$('.mid2').innerHTML=`<small>${tm(m)}</small><b style="font-size:1.1rem">${e?esc(e.n):'Free'}</b><span>${e?'until '+tm(e.g):n?'for '+dur(n.f-m):''}</span>`;$('.grab').setAttribute('aria-valuenow',Math.floor((m-now)/60));$('.grab').setAttribute('aria-valuetext',tm(m)+', '+(e?e.n:'free'))}
let mv=null,backT=0,kb=0;
document.addEventListener('pointerdown',e=>{if(e.button||mv)return;const g=e.target.closest('.grab'),s=e.target.closest('[data-swipe]'),d=e.target.closest('[data-mv]'),at={x:e.clientX,y:e.clientY,pid:e.pointerId};
 if(g){clearTimeout(backT);mv={...at,k:'clock',on:1};busy=true;e.preventDefault()}
 else if(s)mv={...at,k:'swipe',el:s};
 else if(d){mv={...at,k:'plan',el:d,touch:e.pointerType!=='mouse'};if(mv.touch)mv.t=setTimeout(()=>{if(mv?.k==='plan')lift()},330)}});
function lift(){const r=mv.el.getBoundingClientRect(),c=mv.el.cloneNode(true);mv.on=1;busy=true;buzz();mv.dy=mv.y-r.top;c.className+=' ghost';c.style.cssText+=`;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;right:auto`;document.body.append(c);mv.el.style.opacity=.25;mv.g=c;const[id,a,b]=mv.el.dataset.mv.split('|');Object.assign(mv,{id,s:+a,len:b-a,ns:+a,nd:mv.el.closest('.dcol').dataset.d})}
document.addEventListener('pointermove',e=>{if(!mv||e.pointerId!==mv.pid)return;const dx=e.clientX-mv.x,dy=e.clientY-mv.y;
 if(mv.k==='clock'){const r=$('.clock svg').getBoundingClientRect(),a=Math.atan2(e.clientX-r.left-r.width/2,-(e.clientY-r.top-r.height/2))*180/Math.PI,now=nowM(),ahead=((a*2-now%720)%720+720)%720;
  // Stop at now instead of jumping twelve hours when it's pulled backwards
  const was=mv.a||0,v=was<120&&ahead>600?0:was>600&&ahead<120?715:ahead;mv.a=v;look(now+Math.round(v/5)*5)}
 else if(mv.k==='swipe'){if(!mv.on&&Math.abs(dx)>8&&Math.abs(dx)>Math.abs(dy)){mv.on=1;busy=true}if(mv.on){mv.dx=dx;mv.el.style.transform=`translateX(${dx}px) rotate(${dx/60}deg)`}}
 else{if(!mv.on){if(Math.hypot(dx,dy)>6){if(mv.touch){clearTimeout(mv.t);mv=null}else lift()}if(!mv?.on)return}
  mv.g.style.pointerEvents='none';const c=document.elementFromPoint(e.clientX,Math.min(innerHeight-1,Math.max(1,e.clientY)))?.closest('.dcol')||document.querySelector(`.dcol[data-d="${mv.nd}"]`);if(!c)return;const r=c.getBoundingClientRect(),w=rec('ev',mv.id)?.w,col=w?mv.el.closest('.dcol').getBoundingClientRect():r;
  mv.ns=Math.max(300,Math.min(1440-Math.min(mv.len,60),300+Math.round((e.clientY-mv.dy-r.top)/28)*30));if(!w)mv.nd=c.dataset.d;mv.g.style.left=col.left+3+'px';mv.g.style.width=col.width-6+'px';mv.g.style.top=r.top+(mv.ns-300)*28/30+1+'px';mv.g.querySelector('b').textContent=tm(mv.ns)}});
document.addEventListener('touchmove',e=>{if(mv?.on)e.preventDefault()},{passive:false});
function done(cancel){const m=mv;if(!m)return;mv=null;clearTimeout(m.t);busy=false;if(!m.on)return;hush=performance.now()+250;
 if(m.k==='clock'){busy=true;localStorage.setItem('life-drag','1');backT=setTimeout(()=>{busy=false;arrive()},1600)}
 else if(m.k==='swipe'){const[i,n]=m.el.dataset.swipe.split('|').map(Number),d=m.dx||0;if(cancel||Math.abs(d)<50){m.el.style.transition='transform .2s';m.el.style.transform='';return}S.one=(i+(d<0?1:n-1))%n;draw();buzz();const c=$('.one');if(c&&!calm())c.animate([{transform:`translateX(${d<0?60:-60}px)`,opacity:.2},{transform:'none',opacity:1}],{duration:230,easing:'cubic-bezier(.2,.8,.2,1)'})}
 else{m.g.remove();m.el.style.opacity='';if(cancel)return;const{id,...o}=rec('ev',m.id)||{};if(!o.n||(m.ns===m.s&&m.nd===m.el.closest('.dcol').dataset.d))return;put([['ev',m.id],{...o,s:m.ns,e:Math.min(1439,m.ns+m.len),...(o.w?{}:{d:m.nd})}]);buzz();arrive();say((o.w?'Moved every week to ':'Moved to '+nice(m.nd)+', ')+tm(m.ns),()=>{put([['ev',m.id],o]);arrive()})}}
document.addEventListener('pointerup',()=>done());document.addEventListener('pointercancel',()=>{if(!(mv?.on&&mv.k==='plan'))done(true)});document.addEventListener('touchend',()=>{if(mv?.on)done()});
document.addEventListener('contextmenu',e=>{if(mv||e.target.closest?.('[data-mv],.grab'))e.preventDefault()});
document.addEventListener('keydown',e=>{const s={ArrowRight:15,ArrowUp:15,ArrowLeft:-15,ArrowDown:-15}[e.key];if(!s||!e.target.matches?.('.grab'))return;e.preventDefault();clearTimeout(backT);busy=true;const ahead=(+e.target.dataset.h||0)+s;kb=Math.max(0,Math.min(715,ahead));e.target.dataset.h=kb;look(nowM()+kb);backT=setTimeout(()=>{busy=false;arrive()},4000)});

/* ---- buttons ---- */
const A={
 enter,async leave(){G.close();stops.forEach(f=>f());stops=[];await signOut(auth)},
 tab(v){S={...S,tab:v,peek:'',dayo:'',sp:'',sel:'',off:0,all:false};draw(1);top0()},peek(v){S.peek=S.peek===v?'':v;draw();if(S.peek){rise('.peek');$('.peek').scrollIntoView({block:'nearest',behavior:calm()?'auto':'smooth'})}},space(v){S={...S,tab:'spaces',sp:v,in:0,all:false};draw();top0()},in(v){S.in=+v;S.all=false;draw()},all(){S.all=true;draw()},
 wk(v){S.wk=v;draw();if(v==='grid'){const w=$('.wk'),on=$('.hd.on');if(on)w.scrollLeft=on.offsetLeft-70}},off(v){S.off+=+v;draw()},flt(v){S.flt=S.flt===v?'':v;arrive()},one(v){S.one=+v;draw()},
 arc(v){S.sel=S.sel===v?'':v;draw()},low(){put([['set','low'],lowOn()?'':today()]);S={...S,sel:'',one:0,tab:'today'};G.close();draw();top0();if(!lowOn())say('Your full day is back')},
 tick(v,b){const t=rec('tk',v),d=t.done?null:today(),{id,...x}=t;put([['tk',v],clean({...x,done:d})]);const go=()=>{if(d&&!S.sp&&!S.peek)S.one=0;draw()};if(d){b?.closest('.one,.li')?.classList.add('done','bye');burst(b);setTimeout(go,calm()?0:420)}else go();if(d)say('Nice! New sticker',()=>{put([['tk',v],clean(x)]);draw()})},
 rt(v){const[n,i]=v.split('|'),o=D.rt?.[rk(n)]||[];put([['rt',rk(n)],o.includes(+i)?o.filter(x=>x!==+i):[...o,+i]]);draw()},
 swap(){put([['set','nw'],((set().nw||0)+1)%NEW.length]);draw()},addnew(){const n=set().nw||0;put([['tk',nid()],{t:NEW[n%NEW.length],a:'fun',at:Date.now()}],[['set','nw'],(n+1)%NEW.length]);draw();say('Added to Fun')},
 go(v){if(/^https:\/\//i.test(v))window.open(v,'_blank','noopener')},close(){G.close()},
 bag(){open('Bag check',bag())},bagt(v){const b=bagDone(),i=+v;localStorage.setItem('life-bag',JSON.stringify({d:today(),v:b.includes(i)?b.filter(x=>x!==i):[...b,i]}));G.open?A.bag():draw()},
 eBag(){form('Bag list',[['b','Separate with commas','text',bagList().join(', '),'required maxlength="200"']],f=>{put([['set','bag'],f.b.split(',').map(x=>x.trim()).filter(Boolean).slice(0,10)])})},
 dayv(v){S.dayo=S.dayo===v?'':v;draw();rise('.gopen')},
 nDay(v){fEv(null,{d:v,s:540,e:600,a:'me'})},nTask(a){fTask(null,a)},eTask(v){fTask(rec('tk',v))},nEv(a){fEv(null,{a})},eEv(v){fEv(rec('ev',v))},nEx(){fEv(null,{a:'school',x:1})},nCls(){fCls()},eCls(v){fCls(rec('cls',v))},
 nIt(){small('it','Where is it?',[['n','Thing','text','',MAX],['w','Its place','text','',MAX]])},eIt(v){const o=rec('it',v);small('it','Where is it?',[['n','Thing','text',o.n,MAX],['w','Its place','text',o.w,MAX]],o)},
 eLat(v){const o=rec('lat',v);open(o.t,`<div class="opts2">${opt('latGo',v,'check',SP.per[1],'Add it now')}${opt('latNo',v,'minus',GREY,'Let it go')}</div>`)},latGo(v){const o=rec('lat',v);put([['lat',v],null],[['tk',nid()],{t:o.t,a:'fun',at:Date.now()}]);bye();say('Added to Fun')},latNo(v){const o=rec('lat',v);G.close();drop('lat',v,o.t)},
 cls(v){const c=rec('cls',v);open(c.n,`<p class="mute">${esc(dn(c)+', '+tm(c.s)+' to '+tm(c.e)+(c.r?', '+c.r:''))}</p><div class="opts2">${c.l?opt('go',c.l,'screen',SP.school[2],'Open class link'):''}${opt('eCls',v,'pen',SP.school[1],'Edit class')}</div>`)},
 chg(v){const k=v.lastIndexOf('_'),c=rec('cls',v.slice(0,k)),d=v.slice(k+1),m=mode(c,d);open(c.n,`<p class="mute">Only for ${nice(d)}</p><div class="opts2">${Object.entries(MODE).map(([x,[n,i]])=>opt('set',v+'|'+x,i,x==='f2f'?SP.school[1]:x==='online'?SP.school[2]:x==='async'?SP.err[1]:GREY,n,x===m?'Now':x==='async'?'Becomes a task':'')).join('')}</div>${addb('Edit the class itself','eCls',c.id)}`)},
 set(v){const[k,m]=v.split('|'),i=k.lastIndexOf('_'),c=rec('cls',k.slice(0,i)),d=k.slice(i+1),id='as_'+k,had=rec('tk',id);const ch=[[['chg',k],m===(c.m||'f2f')?null:m]];if(m==='async'&&!had)ch.push([['tk',id],{t:c.n+' async work',a:'school',due:d,at:Date.now()}]);if(m!=='async'&&had&&!had.done)ch.push([['tk',id],null]);put(...ch);S.sel='';bye();say('Updated')},
 goal(v){const g=rec('goal',v);open(g.n,`<div class="hero2" style="background:#dfdaf1">${art(g.p)}${g.why?`<p>${esc(g.why)}</p>`:''}</div>${g.step?`<div class="li" style="--k:#93c47d"><button class="hit" data-a="step" data-v="${v}" aria-label="Tick step"><span class="box">${ic('check')}</span></button><span><small>Next small step</small><b>${esc(g.step)}</b></span></div>`:''}${addb(g.step?'Edit goal':'Add the next small step','eGoal',v)}`)},
 step(v){const{id,...g}=rec('goal',v);put([['goal',v],clean({...g,step:'',dn:[...(g.dn||[]),today()]})]);draw();A.goal(v);say('Step done! New sticker',()=>{put([['goal',v],g]);bye()})},nGoal(){fGoal()},eGoal(v){fGoal(rec('goal',v))},
 treats(){const n=earned().all;open('My treats',`<p class="mute">You have ${n} sticker${n===1?'':'s'} to spend.</p><div class="lis">${list('treat').map(t=>`<div class="li">${badge('fun','wrapped-gift')}<button class="tx" data-a="eTreat" data-v="${t.id}"><b>${esc(t.n)}</b><small>${+t.c} sticker${+t.c===1?'':'s'}</small></button>${n>=t.c?`<button class="link" data-a="claim" data-v="${t.id}">Claim</button>`:''}</div>`).join('')}</div>${addb('Add a treat','nTreat')}`)},
 nTreat(){fTreat()},eTreat(v){fTreat(rec('treat',v))},claim(v){const t=rec('treat',v),was=set().spent||0;put([['set','spent'],was+ +t.c]);A.treats();say('Enjoy it!',()=>{put([['set','spent'],was]);A.treats()})},
 add(){pick='';open('Add something',`<input id="new" placeholder="What’s on your mind?" autocomplete="off" maxlength="120" aria-label="What to add"><div id="rd"></div><div class="acts2" style="margin:0"><button class="btn need" style="flex:1" data-a="save" disabled>Save</button><button class="btn soft need" style="flex:1" data-a="idea" disabled>Sudden idea</button></div>`);$('#new').addEventListener('input',showRead);$('#new').addEventListener('keydown',e=>{if(e.key==='Enter'&&rd&&rd.n)A.save()});showRead();$('#new').focus()},
 pk(v){pick=v==='per'?'me':v;showRead()},
 save(){const a=pick||rd.a,id=nid();if(rd.s!=null||rd.x)put([['ev',id],clean({n:rd.n,a,d:rd.d,s:rd.s,e:rd.s==null?null:rd.e||Math.min(1439,rd.s+60),w:rd.w,x:rd.x||null})]);else put([['tk',id],clean({t:rd.n,a,due:rd.d,at:Date.now()})]);bye();const k=rd.s!=null||rd.x?'ev':'tk';say('Saved in '+(SUB[a]?SUB[a][0]:SP[a][0])+(rd.d?', '+near(rd.d):''),()=>{put([[k,id],null]);draw()})},
 idea(){const l=left();open(rd.n,`<div class="lis">${li('me','battery','Do I have the energy?')}${li('work','week','What would I move?')}${li('err','wallet','Is it in my budget?',l==null?'':'₱'+Math.round(l).toLocaleString('en-PH')+' left today')}</div><div class="opts2">${opt('later','','sun',SP.fun[1],'Not now, keep it safe')}${opt('save','','check',SP.per[1],'Yes, add it')}</div>`)},
 later(){put([['lat',nid()],{t:rd.n}]);bye();say('Safe in Fun, For later')},
 sort(){const x=stale();if(!x.length){bye();say('All sorted');return}const t=x[0];open(x.length+' left',`<div class="nx" style="background:${C(t.a)[2]}">${badge(t.a)}<span><b>${esc(t.t)}</b></span></div><div class="opts2">${opt('sorted',t.id+'|keep','check',SP.per[1],'Do it today')}${opt('sorted',t.id+'|move','right',SP.school[1],'Later')}${opt('sorted',t.id+'|drop','minus',GREY,'Drop it')}</div>`)},
 sorted(v){const[id,w]=v.split('|'),{id:_,...t}=rec('tk',id);put([['tk',id],w==='drop'?null:clean({...t,due:w==='keep'?today():''})]);draw();A.sort()},
 back(){open('Welcome back'+(set().name?', '+set().name:''),`<div class="hero2" style="background:#d3e8c9">${art('me')}<p>No catching up needed.</p></div><button class="btn wide" data-a="fresh">Start fresh</button>`)},
 fresh(){const x=stale();if(x.length)put(...x.map(({id,...t})=>[['tk',id],clean({...t,due:''})]));bye()},
 useStart(){const s=starter(),ch=[];if(s)for(const k of['set','cls','ev','tk','goal','it','treat'])for(const[id,v]of Object.entries(s[k]||{}))if(/^\w+$/.test(id))ch.push([[k,id],v]);put(...ch,[['set','seen'],today()]);history.replaceState(null,'',location.pathname);bye();offer()},
 blank(){history.replaceState(null,'',location.pathname);begin()},
 sample(){const t=today(),ch=[];for(const[id,c]of Object.entries(SAMPLE.cls))ch.push([['cls',id],{...c,z:1}]);for(const[id,{k,...x}]of Object.entries(SAMPLE.tk))ch.push([['tk',id],{...x,due:plus(t,k),z:1,at:k}]);if(set().from>t)ch.push([['set','from0'],set().from],[['set','from'],monday(t)]);put(...ch);S.tab='today';bye();say('Sample week added')},
 unsample(){const ch=[];for(const k of['cls','tk','ev'])list(k).filter(x=>x.z||/^as_z\d/.test(x.id)).forEach(x=>ch.push([[k,x.id],null]));Object.keys(D.chg||{}).filter(k=>/^z\d_/.test(k)).forEach(k=>ch.push([['chg',k],null]));if(set().from0)ch.push([['set','from'],set().from0],[['set','from0'],'']);put(...ch);draw();say('Cleared. Your own things stayed.')},
 me(){const s=set();open('Settings',`<div class="opts2">${opt('eMe','','pen',SP.per[1],'About me','Name and travel time')}${opt('eSem','','week',SP.school[1],'Semester dates',s.from?nice(s.from)+' to '+nice(s.to||s.from):'')}${hasSample()?opt('unsample2','','minus',GREY,'Clear the sample week'):opt('sample','','sparkles',SP.err[1],'Try a sample week','Easy to clear after')}${opt('leave','','right',GREY,'Sign out','Signs out of Money Tracker here too')}</div><p class="mute">${esc(user?.email)}</p>`)},
 unsample2(){G.close();A.unsample()},
 eMe(){const s=set();form('About me',[['name','What should I call you?','text',s.name,'maxlength="40"'],['mantra','Words to see at the top','text',s.mantra,'maxlength="40"'],['',[['ready','Minutes to get ready','number',s.ready??30,'min="0" max="240" inputmode="numeric"'],['commute','Minutes to travel','number',s.commute??30,'min="0" max="240" inputmode="numeric"']],'two']],f=>{put([['set','name'],f.name],[['set','mantra'],f.mantra],[['set','ready'],+f.ready||0],[['set','commute'],+f.commute||0])})},
 eSem(){const s=set();form('Semester dates',[['',[['from','First day','date',s.from],['to','Last day','date',s.to]],'two']],f=>{if(f.from&&f.to&&f.to<f.from)return 'The last day should be after the first.';put([['set','from'],f.from],[['set','to'],f.to])})},
 del(){const f=onDel;G.close();f&&f()}
};
const fTreat=t=>form(t?'Treat':'New treat',[['n','Treat','text',t?.n,MAX],['c','Stickers needed','number',t?.c||10,'required min="1" max="500" inputmode="numeric"']],f=>{put([['treat',t?t.id:nid()],{n:f.n,c:+f.c}])},t&&(()=>drop('treat',t.id,t.n)));
const offer=()=>{if(!list('cls').length)open('Want to see it full?',`<div class="hero2" style="background:#cfe5ef">${art('school')}<p>A sample week lets you try everything.</p></div><button class="btn wide" data-a="sample">Add a sample week</button><button class="btn soft wide" data-a="close">Not now</button>`)};
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(performance.now()<hush)return;if(b)return A[b.dataset.a]?.(b.dataset.v,b);if(e.target===G&&!G.dataset.stay)return G.close();
 const c=e.target.closest('.dcol');if(c){const m=300+Math.floor((e.clientY-c.getBoundingClientRect().top)/28)*30;fEv(null,{d:c.dataset.d,s:Math.min(m,1410),e:Math.min(m+60,1439),a:S.flt&&S.flt!=='per'?S.flt:'me'})}});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('g[data-a]')){e.preventDefault();A.arc(e.target.dataset.v)}});
document.addEventListener('submit',e=>{e.preventDefault();const g=new FormData(e.target),f=Object.fromEntries([...g].map(([k,v])=>[k,v.trim()]));
 if(e.target.dataset.f==='hello'){put([['set','name'],f.name],[['set','seen'],today()]);bye();return offer()}
 const no=onSave&&onSave(f,g);if(typeof no==='string')return say(no);bye();say('Saved')});
// Keep the clock and the day right while the app stays open
let last='';setInterval(()=>{const k=today()+nowM();if(k===last||state!=='ready')return;last=k;if(moneyMonth&&today().slice(0,7)!==moneyMonth)readMonth();if(!G.open&&!document.hidden)arrive()},5000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!G.open)arrive()});
onAuthStateChanged(auth,u=>{stops.forEach(f=>f());stops=[];user=u;D={};money={m:null,s:null};if(G.open)G.close();if(u)listen();else{state='out';draw()}});
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js');
