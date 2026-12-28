/* Life Tracker. Signs in with Google and keeps everything in one Cloud Firestore document:
   users/<your id>/life/main holds small maps (classes, events, tasks, goals...). A removed item is stored as null.
   users/<your id>/journal/<date> holds that day's words and drawing. Only your own account can open them.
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
const TINT=['#7fb8d3','#f7a8c9','#ffd966','#b4a7d6','#93c47d','#f6b26b'];
const RI={Meals:'curry-rice',Journal:'pen',Tidy:'sparkles',Walk:'shoe'};
// Softer shades to tell subjects, routines and notes apart inside a space
const HUE=['#7fb8d3','#b4a7d6','#93c47d','#ffd966','#f6b26b','#f7a8c9','#ee9c8b','#7cc4b5'];
const CI=['backpack','books','pen','screen','table','target','palette','leaf','people','message','clapper-board','video-game','stethoscope','shoe','briefcase','star'],cic=(c,m)=>CI.includes(c.i)?c.i:MODE[m||c.m||'f2f'][1];
const ICONS=['curry-rice','pen','sparkles','shoe','leaf','moon','sun','hot-beverage','books','heart','stethoscope','palette','video-game','message','star','home'];
// What kind of day a plan is. The space keeps its colour, this gives it a picture.
const CAT={'':['Plan','week'],hol:['Holiday','bunting'],bday:['Birthday','cake'],ann:['Anniversary','heart'],spec:['Special day','star'],trip:['Trip','plane'],appt:['Appointment','stethoscope']};
const NEW=['Try a new cafe','Learn one crochet stitch','Cook a new dish','Sketch a stranger’s outfit','Walk home a new way','Make a tiny zine','Paint with only two colours','Visit a park you’ve never been to'];
const MODE={f2f:['Face-to-face','backpack'],online:['Online','screen'],async:['Async','pen'],cancelled:['Cancelled','couch-and-lamp']};

/* ---- saving ---- */
let user=null,state='loading',D={},money={m:null,s:null},stops=[],cache=true,pend=false,later=false,moneyMonth='';
let GV={t0:300,te:1440,h:28};
let S={mo:0,md:'',cp:localStorage.getItem('life-cp')==='1',tab:'today',sp:'',in:0,sub:'us',wk:'look',flt:'',off:0,sel:'',one:0,all:false};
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
function arrive(){if(state!=='ready'||busy)return;if($('#app').contains(document.activeElement)&&document.activeElement.matches('input,textarea')){later=true;return}const y=scrollY,x=$('.wk')?.scrollLeft;draw();scrollTo(0,y);if(x&&$('.wk'))$('.wk').scrollLeft=x}
document.addEventListener('focusout',()=>setTimeout(()=>{if(later){later=false;arrive()}},300));
const status=()=>{const e=$('#st');if(e)e.textContent=!navigator.onLine?'Offline, saved on this device':pend?'Saving…':set().mantra||'One thing at a time'};
addEventListener('online',status);addEventListener('offline',status);
const enter=()=>signInWithPopup(auth,new GoogleAuthProvider()).catch(e=>{if(!/popup-closed|cancelled-popup/.test(e.code))say(e.code==='auth/popup-blocked'?'Allow pop-ups for this site, then try again.':'Couldn’t sign in: '+e.code)});

/* ---- first open ---- */
// A private link can carry starter details after the #. That part never leaves the browser until you accept it.
function starter(){try{const h=location.hash.match(/^#start=([\w-]+)$/);if(!h)return null;const o=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(h[1].replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))));return o&&typeof o==='object'?o:null}catch{return null}}
const missing=s=>['set','cls','ev','tk','goal','it','treat'].flatMap(k=>Object.entries(s[k]||{}).filter(([id])=>/^\w+$/.test(id)&&(D[k]?.[id]==null||D[k][id]==='')).map(([id,v])=>[[k,id],v]));
function begin(){draw();const st=starter();
 if(!D.set){open('Welcome',`<div class="hero2" style="--k:#93c47d">${art('me')}<p><b>${st?'Your details are ready to go in':'Let’s start small'}</b></p></div>${st?'<button class="btn wide" data-a="useStart">Add my details</button><button class="btn soft wide" data-a="blank">Start empty</button>':'<form class="frm" data-f="hello"><label>What should I call you?<input name="name" required maxlength="40" autocomplete="off"></label><button class="btn wide">Start</button></form>'}`,true);return}
 if(st){if(missing(st).length){open('Add your details?',`<div class="hero2" style="--k:#93c47d">${art('me')}<p>Only fills in what’s missing.</p></div><button class="btn wide" data-a="useStart">Add my details</button><button class="btn soft wide" data-a="close">Not now</button>`);return}history.replaceState(null,'',location.pathname)}
 const seen=set().seen,t=today();if(seen&&gap(seen,t)>=4)A.back();if(seen!==t)put([['set','seen'],t])}

/* ---- what happens on a day ---- */
const mode=(c,d)=>D.chg?.[c.id+'_'+d]||c.m||'f2f',semester=d=>(!set().from||d>=set().from)&&(!set().to||d<=set().to);
const subj=e=>e.sj&&rec('cls',e.sj),nm=e=>{const c=subj(e);return c&&!e.n.toLowerCase().includes(c.n.toLowerCase())?c.n+' '+e.n:e.n};
const evi=e=>{const c=subj(e);return e.ct&&CAT[e.ct]?CAT[e.ct][1]:c?cic(c,'f2f'):e.x?'books':e.i||icon(e.a)};
// Plans can repeat on weekdays (w), or every month or year (rp). Short months use their last day.
const fitDay=(y,m,n)=>iso(new Date(y,m,Math.min(n,new Date(y,m+1,0).getDate()))),long=e=>e.d&&e.d2>e.d?gap(e.d,e.d2):0;
const starts=(e,d)=>e.w?(!e.d||d>=e.d)&&e.w.includes(dow(d)):e.rp?d>=e.d&&(e.rp==='m'||d.slice(5,7)===e.d.slice(5,7))&&d===fitDay(+d.slice(0,4),d.slice(5,7)-1,+e.d.slice(8)):e.d===d;
const covers=(e,d)=>{const n=long(e);if(!e.w&&!e.rp)return d>=e.d&&d<=(e.d2||e.d)?e:null;for(let k=0;k<=Math.min(n,366);k++){const x=plus(d,-k);if(starts(e,x))return{...e,d:x,d2:n?plus(x,n):''}}return null};
const nextTime=e=>{const T=today(),n=long(e);if(!e.rp)return(e.d2||e.d)>=T?e:null;const f=day(plus(T,-n)),q=+e.d.slice(8);for(let i=0;i<3;i++){const x=e.rp==='m'?new Date(f.getFullYear(),f.getMonth()+i,1):new Date(f.getFullYear()+i,e.d.slice(5,7)-1,1),d=fitDay(x.getFullYear(),x.getMonth(),q);if(d>=e.d&&plus(d,n)>=T)return{...e,d,d2:n?plus(d,n):''}}return e};
const spans=d=>list('ev').filter(e=>e.s==null&&!(e.skip||[]).includes(d)).map(e=>covers(e,d)).filter(Boolean).map(e=>({...e,n:nm(e)}));
function events(d){const o=[],w=dow(d);
 const cl=semester(d)?list('cls').filter(c=>(c.d||[]).includes(w)):[],face=cl.filter(c=>mode(c,d)==='f2f').sort((a,b)=>a.s-b.s);
 for(const c of cl){const m=mode(c,d),off=m==='cancelled'||m==='async';
  // Travel time only before the first class of a stretch on campus
  if(m==='f2f'&&!face.some(x=>x!==c&&x.e<=c.s&&c.s-x.e<120)){const g=(set().ready??30)+(set().commute??30);if(g)o.push({id:'r'+c.id,a:'school',i:'bus',n:'Get ready and go',s:Math.max(0,c.s-g),e:c.s,ready:1,c})}
  o.push({id:c.id,a:'school',i:off?MODE[m][1]:cic(c,m),n:c.n,s:c.s,e:c.e,c,off,onl:m==='online',m})}
 for(const e of list('ev'))if(e.s!=null&&starts(e,d))o.push({id:e.id,a:e.a,i:evi(e),n:nm(e),s:e.s,e:Math.max(e.e||e.s+30,e.s+15),ev:1,w:e.w});
 return o.map(e=>({...e,d})).sort((a,b)=>a.s-b.s)}
const lowOn=()=>set().low===today();
const live=d=>events(d).filter(e=>!e.off&&!(d===today()&&lowOn()&&['work','fun'].includes(e.a)));
// Online classes and travel time use a quieter shade of the same colour
const pale=e=>e.onl||e.ready,col=e=>pale(e)?`color-mix(in srgb,${C(e.a)[1]} var(--pale),var(--bg))`:C(e.a)[1];
const soonest=()=>{const n=nowM(),t=today();for(let k=0;k<8;k++){const d=plus(t,k),x=live(d).find(e=>!e.ready&&(k||e.e>n));if(x)return{...x,k}}return null};

/* ---- sleep ---- */
// Friday and Saturday nights can differ. A bedtime before noon means after midnight.
const NAP='light-dark(#b7b3c6,#8a86a0)',sleep=()=>({b:1380,w:360,...set().slp});
const night=d=>{const s=sleep(),k=dow(d),we=s.b2!=null&&(k===4||k===5);let b=we?s.b2:s.b;if(b<720)b+=1440;return{b,w:we?s.w2:s.w}};
const sleeps=d=>{const p=night(plus(d,-1)),n=night(d),o=[],from=Math.max(0,p.b-1440);if(p.w>from)o.push({id:'nap0',s:from,e:p.w,b:p.b,w:p.w});if(n.b<1440)o.push({id:'nap1',s:n.b,e:1440,b:n.b,w:n.w});return o.map(e=>({...e,n:'Sleep',nap:1,d}))};
const nap=n=>dur(((n.w-n.b)%1440+1440)%1440||1440);

/* ---- the ring: one whole day, midnight at the top and noon at the bottom ---- */
let clockEv=[];
const RING=106,spot=(m,r)=>{const a=m/1440*2*Math.PI;return[+(130+r*Math.sin(a)).toFixed(2),+(130-r*Math.cos(a)).toFixed(2)]};
// A curved block. Its outline is the same colour with round joins, which rounds the corners.
const block=(a,b)=>{const o=RING+6,i=RING-6,l=b-a>720?1:0;return `M${spot(a,o)}A${o} ${o} 0 ${l} 1 ${spot(b,o)}L${spot(b,i)}A${i} ${i} 0 ${l} 0 ${spot(a,i)}Z`};
const face=(i,c,top,big,low)=>`<small><i class="fc" style="background:${c}">${ic(i)}</i>${top}</small>${big}<span>${low}</span>`;
const units=m=>dur(m).replace(/ ?(min|h|m)\b/g,(x,u)=>(u==='min'?' ':'')+`<u>${u}</u>`);
const hueOf=e=>e.nap?NAP:C(e.a)[1],pict=e=>e.nap?'moon':e.i;
function clock(){
 const now=nowM(),t=today(),ev=[...sleeps(t),...live(t)].map(e=>({...e,key:e.id+e.d}));clockEv=ev;
 // Sleep before and after midnight is drawn as one piece
 const n0=ev.find(e=>e.id==='nap0'&&e.s===0),n1=ev.find(e=>e.id==='nap1'),arcs=n0&&n1?[{...n1,e:1440+n0.e,both:n0.key},...ev.filter(e=>e!==n0&&e!==n1)]:ev;
 const segs=arcs.map(e=>{let a=e.s+13,b=e.e-13;if(b-a<4){const m=(e.s+e.e)/2;a=m-2;b=m+2}
  return `<path class="seg2 ${S.sel&&(S.sel===e.key||S.sel===e.both)?'sel':''}" data-a="arc" data-v="${esc(e.key)}" tabindex="0" role="button" aria-label="${esc(e.n)}, ${tm(e.nap?e.b:e.s)} to ${tm(e.nap?e.w:e.e)}" d="${block(a,b)}" style="--c:${e.nap?NAP:e.ready?C(e.a)[2]:C(e.a)[1]}"/>`}).join('');
 const b=spot(now,RING),s=ev.find(e=>e.key===S.sel),cur=ev.filter(e=>e.s<=now&&e.e>now).pop(),nx=ev.filter(e=>e.s>now).sort((x,y)=>x.s-y.s)[0];
 const mid=s?face(pict(s),hueOf(s),tm(s.nap?s.b:s.s),`<b class="sm">${esc(s.n)}</b>`,'until '+tm(s.nap?s.w:s.e)):nx?face(pict(nx),hueOf(nx),tm(now),`<b>${units(nx.s-now)}</b>`,nx.ready?'to get ready':'to '+esc(nx.nap?'bedtime':nx.n)):face(cur?.nap?'moon':'sun',cur?.nap?NAP:SP.err[1],tm(now),`<b class="sm">${cur?.nap?'Time to rest':'Free time'}</b>`,'');
 const key=[...new Map(ev.map(e=>e.nap?['Sleep',[NAP,'moon']]:e.a==='us'?['Us',[PINK[1],'heart']]:[SP[up(e.a)][0],[C(e.a)[1],SP[up(e.a)][3]]])).entries()];
 return `<div class="clock"><svg viewBox="0 0 260 260"><circle class="rim" cx="130" cy="130" r="${RING}"/>${segs}${[0,3,6,9,12,15,18,21].map(h=>{const a=spot(h*60,91),z=spot(h*60,h%6?86:81);return `<line class="tick ${h%6?'':'q'}" x1="${a[0]}" y1="${a[1]}" x2="${z[0]}" y2="${z[1]}"/>`}).join('')}<circle class="pin" cx="${b[0]}" cy="${b[1]}" r="8"/><circle class="grab" cx="${b[0]}" cy="${b[1]}" r="22" tabindex="0" role="slider" aria-label="Look around the day" aria-valuemin="0" aria-valuemax="1439" aria-valuenow="${now}" aria-valuetext="Now"/></svg><div class="mid2">${mid}</div></div><p class="rkey">${key.map(([n,[c,i]])=>`<span><i style="background:${c}">${ic(i)}</i>${n}</span>`).join('')}</p>${localStorage.getItem('life-drag')?'':'<p class="hint">Drag the dot to look around your day</p>'}`}

/* ---- pieces ---- */
const tasks=()=>list('tk').filter(t=>!t.done||t.done===today()).sort((a,b)=>(!!a.done-!!b.done)||(a.due||'9').localeCompare(b.due||'9')||(a.s??1440)-(b.s??1440)||(a.at||0)-(b.at||0));
const dueT=t=>near(t.due)+(t.due&&t.s!=null?', '+tm(t.s):'');
// Personal holds Us, so its tile shows both colours
const tile=(k,n=1)=>'background:'+(k==='per'?`linear-gradient(135deg,${SP.per[n]} 0 62%,${PINK[n]} 62%)`:SP[k][n]);
const stale=()=>list('tk').filter(t=>!t.done&&t.due&&t.due<today());
const li=(a,i,t,u,r,act='',v='')=>`<${act?'button':'div'} class="li" ${act?`data-a="${act}" data-v="${esc(v)}"`:''}>${badge(a,i)}<span><b>${esc(t)}</b>${u?`<small>${esc(u)}</small>`:''}</span>${r?`<strong>${esc(r)}</strong>`:''}</${act?'button':'div'}>`;
const tline=(t,k)=>`<div class="li ${t.done?'done':''}" style="--k:${typeof k==='string'?k:C(t.a)[1]}"><button class="hit" data-a="tick" data-v="${t.id}" aria-pressed="${!!t.done}" aria-label="Tick ${esc(t.t)}"><span class="box">${ic('check')}</span></button><button class="tx" data-a="eTask" data-v="${t.id}"><b>${esc(t.t)}</b></button><small>${near(t.due)}${t.due&&t.s!=null?`<br>${tm(t.s)}`:''}</small></div>`;
const addb=(l,a,v='')=>`<button class="addb" data-a="${a}" data-v="${v}">+ ${l}</button>`;
const todo=(a,l='Add a task')=>{const x=tasks().filter(t=>t.a===a),c=S.all?x:x.slice(0,4);return `<div class="lis">${c.map(tline).join('')}</div>${x.length>c.length?`<button class="link" style="margin-top:12px" data-a="all">${x.length-c.length} more</button>`:''}${addb(l,'nTask',a)}`};
const ahead=(f,n=3)=>{const x=list('ev').filter(e=>!e.w&&f(e)).map(nextTime).filter(Boolean).map(e=>({...e,n:nm(e)})).sort((a,b)=>a.d.localeCompare(b.d)||(a.s||0)-(b.s||0));return x.slice(0,S.all?99:n)};
const evl=e=>li(e.a,evi(e),e.n,nice(e.d)+(e.s!=null?', '+tm(e.s):e.d2&&e.d2!==e.d?' to '+nice(e.d2):''),inDays(Math.max(0,gap(today(),e.d))),'eEv',e.id);
const coming=(a,l='Add a plan')=>{const x=ahead(e=>e.a===a&&!e.x);return `<div class="sec"><h2>Coming up</h2></div><div class="lis">${x.map(evl).join('')}</div>${addb(l,'nEv',a)}`};
const hero=(a,d,n,t)=>`<div class="hero2" style="--k:${C(a)[1]}">${art(d)}<span class="n">${n}</span><p>${esc(t)}</p></div>`;
const earned=()=>{const w=monday(today());let n=0,all=0;const c=d=>{if(d){all++;if(d>=w)n++}};list('tk').forEach(t=>c(t.done));list('goal').forEach(g=>(g.dn||[]).forEach(c));return{n,all:all-(set().spent||0)}};
const board=n=>`<div class="board">${Array.from({length:Math.max(n,10)},(_,i)=>i<n?`<span style="background:${Object.values(SP)[i%5][1]}">${ic(['star','heart','sun','sparkles','hot-beverage','books'][i%6])}</span>`:'<span class="no"></span>').join('')}</div>`;
const routines=()=>{const x=list('rtn');return x.length||set().rtn?x.sort((a,b)=>(a.o||0)-(b.o||0)):Object.keys(RI).map((n,i)=>({id:n,n,i:RI[n],c:HUE[[2,1,0,4][i]],o:i}))};
const rk=n=>n+'_'+monday(today()),habit=h=>{const v=D.rt?.[rk(h.id)]||[],due=h.d?.length?h.d:[0,1,2,3,4,5,6],n=v.filter(i=>due.includes(i)).length;return `<div class="rtn" style="--c:${HUE.includes(h.c)?h.c:HUE[2]}"><div class="row"><span class="badge" style="background:var(--c)">${ic(ICONS.includes(h.i)?h.i:'star')}</span><b>${esc(h.n)}</b><button class="round pen" data-a="eRtn" data-v="${h.id}" aria-label="Edit ${esc(h.n)}">${ic('pen')}</button></div><div class="dots">${DAYS.map((d,i)=>`<button data-a="rt" data-v="${h.id}|${i}" aria-pressed="${v.includes(i)}" class="${due.includes(i)?'':'rest'} ${i===dow(today())?'now':''}" aria-label="${esc(h.n)}, ${LONG[i]}"><i class="${v.includes(i)?'ok':''}">${v.includes(i)?ic('check'):d[0]}</i></button>`).join('')}</div><div class="bar"><i style="width:${n/due.length*100}%"></i></div></div>`};
const bagList=()=>set().bag||['Keys','Wallet','Phone','ID','Water'],bagDone=()=>{try{const b=JSON.parse(localStorage.getItem('life-bag'));return b.d===today()?b.v:[]}catch{return[]}};
const bag=()=>{const v=bagDone(),l=bagList(),n=l.filter((_,i)=>v.includes(i)).length;return `<div class="bar big" style="--c:${SP.err[1]}"><i style="width:${n/l.length*100}%"></i></div><div class="tiles">${l.map((x,i)=>`<button class="tl2 ${v.includes(i)?'on':''}" style="--c:${SP.err[1]}" data-a="bagt" data-v="${i}" aria-pressed="${v.includes(i)}">${ic(v.includes(i)?'check':({keys:'key',wallet:'wallet',phone:'screen',id:'receipt','school id':'receipt',water:'hot-beverage'})[x.toLowerCase()]||'backpack')}<b>${esc(x)}</b></button>`).join('')}</div>`};
const dn=c=>(c.d||[]).map(d=>DAYS[d]).join(', ');
// Type-and-enter boxes. The task one understands days and times.
const quick=(a,ph)=>`<form class="quick" data-f="quick" data-v="${a}"><input name="q" placeholder="${ph}" maxlength="120" autocomplete="off" aria-label="${ph}"><button class="round" aria-label="Add" style="background:${C(a)[1]};color:#111">${ic('plus')}</button></form>`;
function todos(a){const T=today(),x=tasks().filter(t=>t.a===a),g=[['Today',t=>t.due&&t.due<=T,'#ee8f7d','sun'],['Soon',t=>t.due&&t.due>T&&t.due<=plus(T,7),'#f3c74f','week'],['Later',t=>!t.due||t.due>plus(T,7),'#86b6e8','moon']];
 return quick(a,'Try “print notes Friday”')+`<div class="cols3">${g.map(([n,f,c0,i0],i)=>{const l=x.filter(f),c=S.all?l:l.slice(0,4);return `<section class="lane" style="--c:${c0}"><h2><i>${ic(i0)}</i>${n}</h2><div class="lis">${c.map(t=>tline(t,c0)).join('')||`<p class="none">${i===0?'All clear':'Nothing yet'}</p>`}</div>${l.length>c.length?`<button class="link" data-a="all">${l.length-c.length} more</button>`:''}</section>`}).join('')}</div>`}
const count=(d,d2)=>{const n=gap(today(),d);return n<=0&&(d2||d)>=today()?'Now':inDays(Math.max(0,n))};
const range=e=>nice(e.d)+(e.s!=null?', '+tm(e.s):e.d2&&e.d2!==e.d?' to '+nice(e.d2):'');
const prog=x=>{const s=x.st||[],n=s.filter(y=>y.d).length;return s.length?`<div class="bar"><i style="width:${n/s.length*100}%"></i></div><small>${n} of ${s.length} done</small>`:''};
const big=(bg,pic,n,t,u,act,v,x='')=>`<button class="bigc" style="--k:${bg}" data-a="${act}" data-v="${esc(v)}"><span><span class="n">${esc(n)}</span><b>${esc(t)}</b>${u?`<small>${esc(u)}</small>`:''}${x}</span>${art(pic)}</button>`;
const plans=(a,pic,l='Add a plan')=>{const x=ahead(e=>e.a===a&&!e.x,6),f=x[0];return `${f?big(C(a)[1],pic,count(f.d,f.d2),f.n,range(f),'eEv',f.id):''}<div class="tiles w">${x.slice(1).map(e=>`<button class="card2" style="--k:${C(a)[1]}" data-a="eEv" data-v="${e.id}"><b>${esc(e.n)}</b><small>${esc(range(e))}</small><strong>${count(e.d,e.d2)}</strong></button>`).join('')}</div>${addb(l,'nEv',a)}`};
const hue=(c,i)=>HUE.includes(c.c)?c.c:HUE[i%HUE.length],classes=()=>list('cls').sort((a,b)=>Math.min(...a.d)-Math.min(...b.d)||a.s-b.s).map((c,i)=>({...c,c:hue(c,i)}));
const nextOf=c=>{const T=today(),n=nowM();for(let i=0;i<8;i++){const d=plus(T,i),e=events(d).find(e=>e.id===c.id&&!e.ready&&!e.off);if(e&&(i||e.e>n))return i?near(d):e.s<=n?'Now':'Today'}return ''};
const FEEL=[['Rested','sun','#93c47d'],['Okay','leaf','#f3c74f'],['Tired','moon','#ee8f7d']];

/* ---- stats: this week, or the last 30 days ---- */
const nb=s=>s.replace(' ','\u00a0'),span=()=>{const T=today();return S.rg==='m'?Array.from({length:30},(_,i)=>plus(T,i-29)):DAYS.map((_,i)=>plus(monday(T),i))};
const pickSpan=()=>`<div class="seg" style="--n:2;--i:${S.rg==='m'?1:0}"><button data-a="rg" data-v="" aria-pressed="${S.rg!=='m'}">This week</button><button data-a="rg" data-v="m" aria-pressed="${S.rg==='m'}">30 days</button></div>`;
const tiles3=x=>`<div class="stt">${x.map(([v,l])=>`<div><b>${esc(v)}</b><small>${esc(l)}</small></div>`).join('')}</div>`;
// One bar per day. f gives a height from 0 to 1, the words shown when it is tapped, and an optional icon.
const chart=(c,f,o={})=>{const d=span(),T=today(),m=S.rg==='m';return `<div class="cht ${m?'m':''}" style="--k:${c}">${d.map(x=>{const q=x<=T?f(x):null;return `<button data-a="${o.act||'tip'}" data-v="${o.act?x:esc(nice(x)+': '+(q?.t||'nothing noted'))}" ${x>T?'disabled':''} title="${esc(nice(x)+(q?.t?': '+q.t:''))}" aria-label="${esc(nice(x)+': '+(q?.t||'nothing noted'))}" class="${x===T?'now':''}"><span>${q?.h!=null?`<i class="${q.soft?'soft':''}" style="height:${Math.max(4,Math.min(100,q.h*100))}%">${!m&&q.i?ic(q.i):''}</i>`:''}</span>${m?'':DAYS[dow(x)][0]}</button>`}).join('')}${o.goal!=null?`<em style="--y:${Math.min(1,o.goal)}"></em>`:''}</div>${m?`<p class="ends"><span>${day(d[0]).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</span><span>Today</span></p>`:''}`};
const avg=x=>x.length?x.reduce((a,b)=>a+b,0)/x.length:null;

/* ---- sleep tab ---- */
// A night belongs to the morning you wake up on
const lenOf=n=>((n.w-n.b)%1440+1440)%1440||1440,slept=d=>D.slh?.[d]?lenOf(D.slh[d]):null,aim=d=>lenOf(night(plus(d,-1)));
const feelRow=(d)=>`<div class="feel">${FEEL.map(([l,i,c],k)=>`<button data-a="feel" data-v="${d}|${k+1}" style="--c:${c}" aria-pressed="${D.slg?.[d]===k+1}">${ic(i)}<b>${l}</b></button>`).join('')}</div>`;
const nightCard=(d,l='Last night')=>{const h=slept(d),n=D.slh?.[d];return `<button class="nx nightc" style="--k:${NAP}" data-a="eNight" data-v="${d}"><span class="badge">${ic('moon')}</span><span><b>${h?dur(h):'Add my sleep hours'}</b><small>${l}${h?', '+nb(tm(n.b))+' to '+nb(tm(n.w)):''}</small></span>${ic(h?'pen':'plus')}</button>`};
function sleepTab(){const T=today(),n=night(T),x=span().filter(d=>d<=T&&slept(d)),h=x.map(slept),bed=avg(x.map(d=>{const b=D.slh[d].b;return b<720?b+1440:b})),up=avg(x.map(d=>D.slh[d].w)),goal=avg(span().map(aim));
 return `${nightCard(T)}<div class="sec"><h2>How did you sleep?</h2></div>${feelRow(T)}
 <div class="sec"><h2>Your sleep</h2></div>${pickSpan()}<div class="card sts">${h.length?tiles3([[dur(Math.round(avg(h))),'Average'],[tm(Math.round(bed/5)*5),'Usual bedtime'],[tm(Math.round(up/5)*5),'Usual wake-up']]):'<p class="mute">Add your hours each morning to see your average here.</p>'}
 ${chart(NAP,d=>{const s=slept(d),f=FEEL[(D.slg?.[d]||0)-1];return{h:(s||0)/720,t:s?dur(s)+(f?', '+f[0].toLowerCase():''):f?f[0].toLowerCase():'',i:s&&f?f[1]:''}},{act:'feelN',goal:goal/720})}<p class="lgd"><i class="dash"></i>Your plan, ${dur(Math.round(goal))}</p></div>
 <div class="sec"><h2>Tonight</h2></div><button class="bigc napc" style="--k:${NAP}" data-a="eSleep"><span><span class="n">${nap(n)}</span><b>${nb(tm(n.b))} to ${nb(tm(n.w))}</b><small>Your sleep schedule. Tap to change.</small></span><svg viewBox="0 0 120 80" aria-hidden="true"><path d="M80 12a26 26 0 1 0 24 33 21 21 0 0 1-24-33z" fill="#fbe9ae"/><circle cx="26" cy="24" r="3" fill="#fff"/><circle cx="42" cy="52" r="2" fill="#fff"/><circle cx="16" cy="60" r="2.500" fill="#fff"/><circle cx="50" cy="14" r="2" fill="#fff"/></svg></button>`}

/* ---- routine stats ---- */
const dueOn=(h,d)=>!h.d?.length||h.d.includes(dow(d)),did=(h,d)=>(D.rt?.[h.id+'_'+monday(d)]||[]).includes(dow(d));
function rtnStats(){const T=today(),R=routines(),first=Object.entries(D.rt||{}).filter(([,v])=>v?.length).map(([k,v])=>plus(k.slice(k.lastIndexOf('_')+1),Math.min(...v))).sort()[0];
 // Counting starts on your first tick, and today only counts once something is ticked
 const ds=span().filter(d=>d<=T&&first&&d>=first),of=h=>{const x=ds.filter(d=>dueOn(h,d)&&(d<T||did(h,d)));return[x.filter(d=>did(h,d)).length,x.length]};
 const all=R.map(h=>({h,q:of(h)})),n=all.reduce((s,x)=>s+x.q[0],0),m=all.reduce((s,x)=>s+x.q[1],0),wk=DAYS.map((_,i)=>ds.filter(d=>dow(d)===i).reduce((s,d)=>s+R.filter(h=>dueOn(h,d)&&did(h,d)).length,0)),top=wk.indexOf(Math.max(...wk));
 return `<div class="sec"><h2>How it’s going</h2></div>${pickSpan()}<div class="card sts">${n?tiles3([[Math.round(n/m*100)+'%','Done'],[String(n),n===1?'Tick':'Ticks'],[DAYS[top],'Best day']]):'<p class="mute">Tick a routine to start your stats.</p>'}
 ${chart(SP.per[1],d=>{const x=R.filter(h=>dueOn(h,d)),k=x.filter(h=>did(h,d)).length;return x.length?{h:k?k/x.length:null,t:k+' of '+x.length+' done'}:{t:'no routines'}})}
 ${n?`<div class="rst">${all.map(({h,q})=>`<div style="--c:${HUE.includes(h.c)?h.c:HUE[2]}"><span class="badge" style="background:var(--c)">${ic(ICONS.includes(h.i)?h.i:'star')}</span><span><b>${esc(h.n)}</b><small>${q[1]?q[0]+' of '+q[1]+(q[1]===1?' day':' days'):'No days yet'}</small><span class="bar"><i style="width:${q[1]?q[0]/q[1]*100:0}%"></i></span></span></div>`).join('')}</div>`:''}</div>`}

/* ---- journal ---- */
const MOOD=[['Rough','#ee8f7d'],['Low','#f6b26b'],['Okay','#ffd966'],['Good','#93c47d'],['Great','#7fb8d3']];
const RATE={m:['Mood',MOOD.map(x=>x[0]),'#93c47d'],a:['Anxiety',['Calm','A little','Some','A lot','Very high'],'#b4a7d6'],e:['Energy',['Empty','Low','Okay','Good','Full'],'#ffd966']};
const jr=d=>D.jr?.[d]||{},jday=()=>S.jd||today();
const faces=d=>`<div class="faces">${MOOD.map(([l,c],k)=>`<button data-a="rate" data-v="${d}|m|${k+1}" style="--c:${c}" aria-pressed="${jr(d).m===k+1}">${ic('m'+(k+1))}<small>${l}</small></button>`).join('')}</div>`;
const scale=(d,k)=>{const[n,l,c]=RATE[k],v=jr(d)[k]||0;return `<div class="scl" style="--c:${c}"><p><b>${n}</b><small>${v?l[v-1]:'Tap to rate'}</small></p><div>${l.map((x,i)=>`<button data-a="rate" data-v="${d}|${k}|${i+1}" class="${i<v?'on':''}" aria-pressed="${v===i+1}" aria-label="${n}: ${x}"><i style="--h:${i+1}"></i></button>`).join('')}</div></div>`};
let J={d:'',x:'',o:[],ready:0},jOff=null,jT=0;
const jRef=d=>doc(fs,'users',user.uid,'journal',d);
function openDay(d){flushJ();jOff?.();J={d,x:'',o:[],ready:0};const mine=J;
 jOff=onSnapshot(jRef(d),{includeMetadataChanges:true},s=>{if(J!==mine||J.dirty||drawing())return;if(s.metadata.fromCache&&!s.exists()&&navigator.onLine)return;const v=s.data()||{},same=J.ready&&J.x===(v.x||'')&&JSON.stringify(J.o)===JSON.stringify(v.o||[]);if(same)return;J.x=v.x||'';J.o=v.o||[];J.ready=1;arrive()},()=>say('Couldn’t open this page of your journal.'))}
const saveJ=()=>{J.dirty=1;clearTimeout(jT);jT=setTimeout(flushJ,900)};
// Words and drawings go in that day's own page. The main document only notes that there is something to see.
function flushJ(){clearTimeout(jT);if(!J.dirty||!user)return;J.dirty=0;const{d,x,o}=J;setDoc(jRef(d),{x,o,at:Date.now()},{mergeFields:['x','o','at'].map(k=>new FieldPath(k))}).catch(failed);
 const q=jr(d),n=clean({...q,t:x.trim()?1:'',p:o.length?1:''});if(q.t!==n.t||q.p!==n.p)put([['jr',d],n]);const e=$('#jst');if(e)e.textContent='Saved'}
const ASK=['What made you smile?','What felt heavy today?','One small win','What do you want to remember?','What are you grateful for?','Who did you talk to?','What does tomorrow need?'];
function journalTab(){const T=today(),d=jday(),w=monday(d);if(J.d!==d)openDay(d);
 const x=span().filter(q=>q<=T),mean=k=>{const v=avg(x.map(q=>jr(q)[k]).filter(Boolean));return v?RATE[k][1][Math.round(v)-1]:'–'},some=x.some(q=>jr(q).m||jr(q).a||jr(q).e);
 return `<div class="jwk"><button class="round" data-a="jd" data-v="${plus(w,-7)}" aria-label="Week before">${ic('left')}</button><div>${DAYS.map((l,i)=>{const q=plus(w,i),m=jr(q).m;return `<button data-a="jd" data-v="${q}" ${q>T?'disabled':''} aria-pressed="${q===d}" aria-label="${nice(q)}${m?', '+MOOD[m-1][0]:''}"><small>${l[0]}</small><i style="${m?`background:${MOOD[m-1][1]};color:#111`:''}">${m?ic('m'+m):day(q).getDate()}</i></button>`}).join('')}</div><button class="round" data-a="jd" data-v="${plus(w,7)>T?T:plus(w,7)}" ${plus(w,7)>T?'disabled':''} aria-label="Week after">${ic('right')}</button></div>
 <div class="jcols"><div><section class="card"><h2>${d===T?'How are you today?':'How was '+(d===plus(T,-1)?'yesterday':nice(d))+'?'}</h2>${faces(d)}${scale(d,'a')}${scale(d,'e')}</section>${nightCard(d,d===T?'Last night':'The night before')}</div>
 <div><section class="card jt"><div class="row"><h2>In a few words</h2><small id="jst"></small></div><textarea id="jx" rows="5" maxlength="4000" ${J.ready?'':'disabled'} aria-label="Journal entry" placeholder="${J.ready?ASK[(gap('2026-01-01',d)%7+7)%7]:'Opening…'}">${esc(J.x)}</textarea></section>
 <button class="jpg" data-a="studio" ${J.ready?'':'disabled'} aria-label="Open my drawing page">${J.o.length?page(J.o):`<span>${ic('palette')}<b>Draw something</b><small>Doodle and add stickers</small></span>`}</button></div></div>
 <div class="sec"><h2>Your check-ins</h2></div>${pickSpan()}<div class="card sts">${some?'':'<p class="mute">Rate your day to see your patterns here.</p>'}${Object.entries(RATE).map(([k,[n,l,c]])=>`<div class="trend"><p><b>${n}</b><small>${mean(k)==='–'?'Nothing yet':'Usually '+mean(k).toLowerCase()}</small></p>${chart(c,q=>{const v=jr(q)[k];return v?{h:v/5,t:n+', '+l[v-1].toLowerCase()}:null})}</div>`).join('')}</div>`}

/* ---- drawing page: lines and stickers in one list, bottom to top, on a 640 by 800 sheet ---- */
const INKS=['#111111','#ee6f6f','#f6b26b','#ffd966','#93c47d','#7fb8d3','#b4a7d6','#f7a8c9'],NIB=[6,14,30];
let P={t:'pen',c:INKS[0],w:0,sel:-1,back:[]};const drawing=()=>G.open&&G.classList.contains('studio');
const pts=s=>s.split(' ').map(Number),line=a=>{if(a.length<4)return `M${a[0]} ${a[1]}h.1`;let d=`M${a[0]} ${a[1]}`;for(let i=2;i<a.length-2;i+=2)d+=`Q${a[i]} ${a[i+1]} ${(a[i]+a[i+2])/2} ${(a[i+1]+a[i+3])/2}`;return d+`L${a.at(-2)} ${a.at(-1)}`};
const stick=n=>{const s=STICK[n],a=s||ART[n]||'',b=s?'scale(2.4) translate(-30 -30)':'scale(1.7) translate(-60 -48)';return `<g transform="${b}"><g class="halo">${a}</g><g class="art3">${a}</g></g>`};
const item=(o,i,on)=>o.p?`<path class="ink" d="${line(pts(o.p))}" style="stroke:${INKS.includes(o.c)?o.c:INKS[0]};stroke-width:${+o.w||6}"/>`:`<g class="stk ${on?'on':''}" data-sk="${i}" transform="translate(${+o.x||0} ${+o.y||0}) rotate(${+o.r||0}) scale(${+o.z||1})">${on?'<circle class="halo2" r="92"/>':''}${stick(o.n)}</g>`;
const page=(o,id='')=>`<svg class="paper" ${id} viewBox="0 0 640 800" aria-hidden="${!id}">${o.map((x,i)=>item(x,i,id&&i===P.sel)).join('')}</svg>`;
const repaint=()=>{const e=$('#paper');if(e)e.innerHTML=J.o.map((x,i)=>item(x,i,i===P.sel)).join('')};
const keep=()=>{P.back.push(JSON.stringify(J.o));if(P.back.length>40)P.back.shift()};
const touched=()=>{repaint();tools();saveJ()};
function tools(){const e=$('#tools');if(!e)return;const x=$('.tray')?.scrollLeft||0,on=P.t==='stk'&&J.o[P.sel],b=(a,v,i,l,dis)=>`<button class="round" data-a="${a}" data-v="${v}" aria-label="${l}" title="${l}" ${dis?'disabled':''}>${ic(i)}</button>`;
 e.innerHTML=`<div class="tb"><div class="seg" style="--n:3;--i:${['pen','rub','stk'].indexOf(P.t)}">${[['pen','pen','Pen'],['rub','eraser','Eraser'],['stk','star','Stickers']].map(([k,i,l])=>`<button data-a="tool" data-v="${k}" aria-pressed="${P.t===k}" aria-label="${l}">${ic(i)}</button>`).join('')}</div>${b('undoP','','undo','Undo',!P.back.length)}${b('clearP','','trash','Clear the page',!J.o.length)}</div>
 ${P.t==='pen'?`<div class="inks">${INKS.map((c,i)=>`<button data-a="ink" data-v="${c}" style="background:${c}" aria-pressed="${P.c===c}" aria-label="Colour ${i+1}"></button>`).join('')}</div><div class="nibs">${NIB.map((w,i)=>`<button data-a="nib" data-v="${i}" aria-pressed="${P.w===i}" aria-label="${['Thin','Medium','Thick'][i]}"><i style="width:${[5,11,20][i]}px;height:${[5,11,20][i]}px"></i></button>`).join('')}</div>`:P.t==='rub'?'<p class="mute">Rub over a line to remove it.</p>':`${on?`<div class="tb sk">${b('sk','small','minus','Smaller')}${b('sk','big','plus','Bigger')}${b('sk','turn','turn','Turn')}${b('sk','top','up','Bring to front')}${b('sk','del','trash','Remove sticker')}</div>`:`<p class="mute">${J.o.some(o=>o.n)?'Tap a sticker on the page to change it.':'Tap one to add it, then drag it around.'}</p>`}<div class="tray">${[...Object.keys(STICK),...Object.keys(ART)].map(n=>`<button data-a="addS" data-v="${n}" aria-label="Sticker: ${n}"><svg viewBox="-90 -90 180 180">${stick(n)}</svg></button>`).join('')}</div>`}`;
 if($('.tray'))$('.tray').scrollLeft=x}
// Drawing with a finger, pen or mouse
let pd=null;const sheet=e=>{const r=$('#paper').getBoundingClientRect(),q=(v,m)=>Math.max(0,Math.min(m,Math.round(v)));return[q((e.clientX-r.left)/r.width*640,640),q((e.clientY-r.top)/r.height*800,800)]};
const hits=(o,x,y)=>{const a=pts(o.p),m=16+o.w/2;for(let i=0;i<a.length;i+=2){const n=i+2<a.length?i+2:i,dx=a[n]-a[i],dy=a[n+1]-a[i+1],k=dx||dy?Math.max(0,Math.min(1,((x-a[i])*dx+(y-a[i+1])*dy)/(dx*dx+dy*dy))):0;if(Math.hypot(x-a[i]-k*dx,y-a[i+1]-k*dy)<m)return true}return false};
const rub=(x,y)=>{const n=J.o.filter(o=>!(o.p&&hits(o,x,y)));if(n.length<J.o.length){if(!pd.kept){keep();pd.kept=1}J.o=n;repaint()}};
document.addEventListener('pointerdown',e=>{const s=e.target.closest?.('#paper');if(!s||pd||e.button)return;e.preventDefault();const[x,y]=sheet(e);pd={id:e.pointerId,x,y};
 if(P.t==='pen'){if(JSON.stringify(J.o).length>700000){pd=null;return say('This page is full. Tomorrow has a new one.')}pd.a=[x,y];const n=document.createElementNS('http://www.w3.org/2000/svg','path');n.setAttribute('class','ink');n.style.stroke=P.c;n.style.strokeWidth=NIB[P.w];n.setAttribute('d',line(pd.a));s.append(n);pd.el=n}
 else if(P.t==='rub')rub(x,y);
 else{const g=e.target.closest('[data-sk]');P.sel=g?+g.dataset.sk:-1;if(g){pd.o=J.o[P.sel];pd.ox=pd.o.x;pd.oy=pd.o.y}repaint();tools()}});
document.addEventListener('pointermove',e=>{if(!pd||e.pointerId!==pd.id||!$('#paper'))return;
 if(pd.a){for(const q of e.getCoalescedEvents?.().length?e.getCoalescedEvents():[e]){const[x,y]=sheet(q),a=pd.a;if(Math.hypot(x-a.at(-2),y-a.at(-1))>=4)a.push(x,y)}pd.el.setAttribute('d',line(pd.a))}
 else{const[x,y]=sheet(e);if(P.t==='rub')rub(x,y);else if(pd.o){if(!pd.kept){keep();pd.kept=1;J.o[P.sel]=pd.o={...pd.o}}pd.o.x=Math.max(0,Math.min(640,pd.ox+x-pd.x));pd.o.y=Math.max(0,Math.min(800,pd.oy+y-pd.y));repaint()}}});
const lifted=e=>{if(!pd||e.pointerId!==pd.id)return;const q=pd;pd=null;hush=performance.now()+120;if(q.a){keep();J.o=[...J.o,{p:q.a.join(' '),c:P.c,w:NIB[P.w]}];touched()}else if(q.kept)touched()};
document.addEventListener('pointerup',lifted);document.addEventListener('pointercancel',lifted);
document.addEventListener('input',e=>{if(e.target.id!=='jx')return;J.x=e.target.value;$('#jst').textContent='Saving…';saveJ()});
addEventListener('pagehide',()=>flushJ());

const IN={
 school:[['plan','To-do',()=>todos('school')],
  ['backpack','Classes',()=>`<div class="tiles w">${classes().map(c=>`<button class="card2 cl" style="--k:${c.c};--c:${c.c}" data-a="cls" data-v="${c.id}"><span class="row"><span class="badge" style="background:${c.c}">${ic(cic(c))}</span><em>${nextOf(c)}</em></span><b>${esc(c.n)}</b><small>${tm(c.s)} to ${tm(c.e)}${c.r?', '+esc(c.r):c.m==='online'?', online':''}</small><span class="wkd">${DAYS.map((d,i)=>`<i class="${c.d.includes(i)?'on':''}">${d[0]}</i>`).join('')}</span></button>`).join('')}</div>${addb('Add a class','nCls')}`],
  ['books','Exams',()=>{const x=ahead(e=>e.x,8),f=x[0];return `${f?big(SP.school[1],'school',count(f.d,f.d2),f.n,range(f),'ck','ev_'+f.id,prog(f)||'<small class="lnk">+ Add what to study</small>'):`<div class="hero2" style="--k:${SP.school[1]}">${art('school')}<p>No exams on your calendar yet.</p></div>`}<div class="tiles w">${x.slice(1).map((e,i)=>{const c=classes().find(c=>c.id===e.sj),h=c?c.c:HUE[(i+1)%HUE.length];return `<button class="card2" style="--k:${h};--c:${h}" data-a="ck" data-v="ev_${e.id}"><span class="badge" style="background:${h}">${ic(evi(e))}</span><b>${esc(e.n)}</b><small>${esc(range(e))}</small>${prog(e)||'<small class="lnk">+ Add what to study</small>'}</button>`}).join('')}</div>${addb('Add an exam','nEx')}`}],
  ['star','Grades',()=>{const g=list('cls').filter(c=>+c.g),u=g.reduce((t,c)=>t+(+c.u||3),0);return `<div class="bigc" style="--k:${SP.school[1]}"><span><span class="n">${u?(g.reduce((t,c)=>t+c.g*(+c.u||3),0)/u).toFixed(2):'–'}</span><b>${u?'Average so far':'No grades yet'}</b><small>${u?g.length+' of '+list('cls').length+' subjects':'Tap a subject to add one'}</small></span>${art('medal')}</div><div class="tiles w">${classes().map(c=>`<button class="card2 gr2" style="--k:${c.c}" data-a="eGr" data-v="${c.id}"><b>${esc(c.n)}</b><strong>${+c.g?(+c.g).toFixed(2):'+'}</strong></button>`).join('')}</div>`}]],
 work:[['plan','To-do',()=>todos('work')],
  ['briefcase','Projects',()=>{const x=list('pj').sort((a,b)=>(a.due||'9').localeCompare(b.due||'9'));return `${x.length?'':`<div class="hero2" style="--k:${SP.work[1]}">${art('work')}<p>Big things feel lighter in small steps.</p></div>`}<div class="tiles w">${x.map((p,i)=>`<button class="card2" style="--k:${HUE[(i+4)%HUE.length]};--c:${HUE[(i+4)%HUE.length]}" data-a="ck" data-v="pj_${p.id}"><b>${esc(p.n)}</b>${p.due?`<small>Due ${dueT(p)}</small>`:''}${prog(p)||'<small class="lnk">+ Add the first step</small>'}</button>`).join('')}</div>${addb('Add a project','nPj')}`}],
  ['week','Dates',()=>plans('work','work','Add a date')]],
 per:[['plan','To-do',()=>todos('me')],
  ['leaf','Routines',()=>`<div class="tiles w2">${routines().map(habit).join('')}</div>${addb('Add a routine','nRtn')}${rtnStats()}`],
  ['moon','Sleep',sleepTab],['journal','Journal',journalTab],
  ['heart','Us',()=>{const T=today(),n=nowM();let c=null;for(let i=0;i<8&&!c;i++)c=events(plus(T,i)).find(e=>e.a==='us'&&(i||e.e>n));return `${c?`<button class="nx" style="width:100%;text-align:left;--k:${PINK[1]};margin-bottom:10px" data-a="eEv" data-v="${c.id}"><span class="badge">${ic(c.i)}</span><span><b>${esc(c.n)}</b><small>${c.d===T?'':near(c.d)+', '}${tm(c.s)}</small></span></button>`:''}${plans('us','beach','Add a plan together')}<div class="sec"><h2>To-do</h2></div>${todos('us')}`}]],
 fun:[['sparkles','New',()=>`<div class="hero2 newc" style="--k:${SP.fun[1]}">${art('fun')}<p>Something new</p><p class="nt">${NEW[(set().nw||0)%NEW.length]}</p><div class="acts2"><button class="btn" data-a="addnew">I’ll try it</button><button class="btn soft" data-a="swap">Another</button></div></div>`],
  ['plan','To-do',()=>todos('fun')],['people','Plans',()=>plans('fun','fun')],
  ['sun','Ideas',()=>`${quick('fun','Drop an idea').replace('data-f="quick"','data-f="idea"')}<div class="notes">${list('lat').map((l,i)=>`<button style="--k:${HUE[(i*3+3)%HUE.length]};--t:${[-1.5,1.2,-.6,1.8][i%4]}deg" data-a="eLat" data-v="${l.id}">${esc(l.t)}</button>`).join('')||`<p class="mute">Ideas wait here until you want them.</p>`}</div>`]],
 err:[['plan','To-do',()=>todos('err')],
  ['basket','Shopping',()=>{const x=list('sh');return `${quick('err','Add something to buy').replace('data-f="quick"','data-f="shop"')}<div class="tiles">${x.sort((a,b)=>!!a.on-!!b.on).map((s,i)=>`<button class="tl2 ${s.on?'on':''}" style="--c:${SP.err[1]}" data-a="buy" data-v="${s.id}" aria-pressed="${!!s.on}">${ic(s.on?'check':'basket')}<b>${esc(s.t)}</b></button>`).join('')}</div>${x.some(s=>s.on)?addb('Clear what I bought','clrSh').replace('+ ',''):x.length?'':`<div class="hero2" style="--k:${SP.err[1]}">${art('err')}<p>Your list is empty.</p></div>`}`}],
  ['key','Where is it?',()=>`<div class="tiles w">${list('it').map((x,i)=>`<button class="card2" style="--k:${HUE[(i+3)%HUE.length]}" data-a="eIt" data-v="${x.id}"><span class="badge" style="background:var(--k)">${ic('key')}</span><b>${esc(x.n)}</b><small>${esc(x.w)}</small></button>`).join('')}</div>${addb('Add a thing','nIt')}`],
  ['backpack','Bag',()=>bag()+addb('Change this list','eBag').replace('+ ','')]]};
// Quiet shapes behind each space, in its own colour
const abs=x=>`<svg viewBox="0 0 200 120" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">${x}</svg>`;
const ABS={school:abs('<rect x="96" y="92" width="120" height="40" rx="8" opacity=".55"/><rect x="118" y="62" width="100" height="26" rx="8" opacity=".35"/><rect x="104" y="34" width="70" height="24" rx="8" opacity=".22"/><circle cx="184" cy="34" r="17" opacity=".7"/>'),
 work:abs('<rect x="122" y="54" width="90" height="80" rx="16" opacity=".3"/><rect x="152" y="26" width="66" height="66" rx="14" opacity=".45"/><path d="M100 120l44-46 26 24 40-42v64z" opacity=".55"/>'),
 per:abs('<path d="M140 124c-4-40 12-70 56-80 6 46-14 74-56 80z" opacity=".55"/><path d="M140 124c-30-6-46-26-44-60 32 4 48 26 44 60z" opacity=".32"/><circle cx="176" cy="26" r="15" style="fill:#f7a8c9" opacity=".85"/>'),
 fun:abs('<path d="M108 88c0-30 22-28 34-44s44-18 56 8 14 72-30 76-60-10-60-40z" opacity=".34"/><circle cx="158" cy="84" r="20" opacity=".6"/><circle cx="118" cy="38" r="8" opacity=".6"/><path d="M96 112q14-14 28 0t28 0 28 0 28 0" fill="none" style="stroke:var(--k);fill:none" stroke-width="6" stroke-linecap="round" opacity=".7"/>'),
 err:abs('<path d="M112 120a44 44 0 0 1 88 0z" opacity=".55"/><path d="M112 74a44 44 0 0 1 88 0z" opacity=".28"/><circle cx="108" cy="58" r="10" opacity=".6"/>')};
// One quiet line about each space
function fact(k){const is=a=>SUB[k]?a===k:up(a)===k,T=today(),n=nowM();let e=null;for(let i=0;i<7&&!e;i++)e=events(plus(T,i)).find(e=>!e.ready&&!e.off&&is(e.a)&&(i||e.s>n));const c=tasks().filter(t=>!t.done&&is(t.a)).length;
 return e?`${e.n}, ${e.d===T?'':near(e.d)+' '}${tm(e.s).replace(' ','\u00a0')}`:c?c+' to do':'All clear'}

/* ---- screens ---- */
// A space opened in place on Today: what's next and a few tasks to tick
function peek(k){const x=tasks().filter(t=>up(t.a)===k),T0=today(),n=nowM();let e=null;for(let i=0;i<8&&!e;i++)e=live(plus(T0,i)).find(e=>!e.ready&&up(e.a)===k&&(i||e.e>n));
 const it=t=>t.d===T0?tm(t.s):near(t.d)+', '+tm(t.s);return `<div class="peek" style="--k:${SP[k][1]}"><div class="lis">${e?li(e.a,e.i,e.n,it(e),'',e.c?'chg':'eEv',e.c?e.id+'_'+e.d:e.id):''}${x.slice(0,3).map(t=>tline(t)).join('')}${!e&&!x.length?'<p>Nothing here right now.</p>':''}</div><div class="acts2"><button class="btn soft" data-a="nTask" data-v="${k==='per'?'me':k}">Add</button><button class="btn" data-a="space" data-v="${k}">Open ${SP[k][0]}</button></div></div>`}
const V={
today(){
 const h=new Date().getHours(),hi=h<12?'Maayong buntag':h<18?'Maayong hapon':'Maayong gabii',n=soonest(),t0=today(),sp=spans(t0);
 const pool=tasks().filter(t=>!t.done&&!(t.due&&t.due<t0)&&(!lowOn()||(t.due&&t.due<=plus(t0,1)))).slice(0,3),k=Math.min(S.one,Math.max(0,pool.length-1)),t=pool[k],old=stale().length;
 const leave=n&&n.c&&n.m==='f2f'?', leave at '+tm(n.s-(set().commute??30)):n&&n.onl?', online':'',when=n?(n.k===0?'':n.k===1?'Tomorrow, ':nice(n.d)+', ')+tm(n.s)+(n.k===0?leave:''):'';
 return `<div class="hi"><h1>${hi}${set().name?', '+esc(set().name):''}</h1></div>${samples()}${lowOn()?`<div class="lowbar"><span><b>Lighter day.</b> The rest can wait.</span><button class="link" data-a="low">Undo</button></div>`:''}
 <div class="cols"><div>${clock()}</div><div class="stack" style="gap:24px">
 <section><div class="head"><h2>Next</h2></div>${n?`<button class="nx" style="width:100%;text-align:left;--k:${C(n.a)[1]}" data-a="${n.c?'chg':'eEv'}" data-v="${n.c?n.id+'_'+n.d:n.id}"><span class="badge">${ic(n.i)}</span><span><b>${esc(n.n)}</b><small>${when}</small></span></button>${n.c&&n.k===0?`<div class="duo">${n.onl&&n.c.l?`<button data-a="go" data-v="${esc(n.c.l)}">${ic('screen')}Join</button>`:`<button data-a="bag">${ic('backpack')}Bag check</button>`}<button data-a="chg" data-v="${n.id}_${n.d}">${ic('sparkles')}Changed?</button></div>`:''}`:`<button class="nx" style="width:100%;text-align:left;--k:${SP.per[1]}" data-a="add"><span class="badge">${ic('couch-and-lamp')}</span><span><b>Nothing planned</b><small>Tap to add something</small></span></button>`}${sp.length?`<div class="lis" style="margin-top:8px">${sp.map(e=>li(e.a,evi(e),e.n,'All day','','eEv',e.id)).join('')}</div>`:''}</section>
 <section><div class="head"><h2>Just one thing</h2></div>${t?`<div class="one" ${pool.length>1?'data-swipe="'+k+'|'+pool.length+'"':''} style="--k:${C(t.a)[1]}"><button class="hit" data-a="tick" data-v="${t.id}" aria-label="Tick ${esc(t.t)}"><span class="box">${ic('check')}</span></button><button class="tx" style="flex:1;text-align:left" data-a="eTask" data-v="${t.id}"><b>${esc(t.t)}</b>${t.f?`<small>First: ${esc(t.f)}</small>`:near(t.due)?`<small>${dueT(t)}</small>`:''}</button></div>${pool.length>1?`<div class="pips">${pool.map((x,j)=>`<button data-a="one" data-v="${j}" aria-pressed="${j===k}" aria-label="Task ${j+1} of ${pool.length}"><i></i></button>`).join('')}</div>`:''}`:`<div class="one" style="--k:${SP.per[1]}"><span><b>All clear</b><small>Rest is allowed.</small></span>${badge('me','sun')}</div>`}${old?`<button class="link small" style="margin-top:12px" data-a="sort">${old} left from before</button>`:''}</section>
 ${jr(t0).m?'':`<section><div class="head"><h2>How are you today?</h2></div>${faces(t0)}</section>`}
 <section><div class="jump">${Object.entries(SP).map(([k,a])=>`<button data-a="peek" data-v="${k}" aria-expanded="${S.peek===k}" aria-label="${a[0]}"><span style="${tile(k)}">${ic(a[3])}</span>${a[0]}</button>`).join('')}</div>${S.peek?peek(S.peek):''}</section></div></div>`},
week(){
 const w0=plus(monday(today()),S.off*7),ds=DAYS.map((_,i)=>plus(w0,i)),T=today(),dim=e=>S.flt&&up(e.a)!==S.flt?'dim':'';
 const name=S.off===0?'This week':S.off===1?'Next week':day(w0).toLocaleDateString('en-US',{month:'short',day:'numeric'});
 const look=()=>`<div class="gls">${ds.map((d,i)=>{const got={},x=[...spans(d).map(e=>({...e,i:evi(e)})),...events(d).filter(e=>!e.ready&&!e.off)].filter(e=>{const k=e.w?e.id:0;return !k||!got[k+e.n]&&(got[k+e.n]=1)});return `<button class="gr ${d===T?'on':''}" aria-expanded="${S.dayo===d}" data-a="dayv" data-v="${d}"><b>${DAYS[i]}</b><span>${x.slice(0,7).map(e=>`<i class="${dim(e)} ${pale(e)?'pale':''}" style="background:${col(e)}" title="${esc(e.n)}">${ic(e.i)}</i>`).join('')}</span></button>${S.dayo===d?dayBox(d):''}`}).join('')}</div>`;
 // Compact trims the quiet hours and shrinks each half hour so the whole day fits on the screen
 const cp=S.cp,sp0=ds.flatMap(d=>events(d)),T0=cp?Math.max(0,Math.min(420,...sp0.map(e=>Math.floor(e.s/60)*60))):300,TE=cp?Math.min(1440,Math.max(1260,...sp0.map(e=>Math.ceil(e.e/60)*60))):1440,N=(TE-T0)/30,H=cp?Math.max(9,Math.min(28,Math.floor((innerHeight-(innerWidth<700?192:210))/N))):28,px=H/30,tiny=cp&&innerWidth<700;GV={t0:T0,te:TE,h:H};
 const lanes=d=>{const x=events(d).filter(e=>e.e>T0),out=[];let grp=[],end=0;const fl=()=>{const ends=[];grp.forEach(e=>{let l=ends.findIndex(z=>z<=e.s);if(l<0)l=ends.length;ends[l]=e.e;e.l=l});grp.forEach(e=>e.k=ends.length);out.push(...grp);grp=[]};x.forEach(e=>{if(grp.length&&e.s>=end)fl();if(!grp.length)end=0;grp.push(e);end=Math.max(end,e.e)});fl();return out};
 const grid=()=>`<div class="wk ${cp?'cp':''}" style="--h1:${H}px"><div class="wkin"><div class="tcol"></div>${ds.map((d,i)=>`<div class="hd ${d===T?'on':''}" title="${esc(spans(d).map(e=>e.n).join(', '))}">${tiny?DAYS[i][0]:DAYS[i]} ${day(d).getDate()}${spans(d).length&&!tiny?ic(evi(spans(d)[0])):''}</div>`).join('')}<div class="tcol">${Array.from({length:N},(_,i)=>T0+i*30).map(m=>`<small class="${m%60?'':'h'}">${cp?m%60?'':tm(m).replace(/:00 (.)M/,(_,x)=>x.toLowerCase()+(tiny?'':'m')):tm(m).replace(' ','').toLowerCase()}</small>`).join('')}</div>${ds.map(d=>`<div class="dcol" data-d="${d}" style="height:${N*H}px">${sleeps(d).filter(e=>e.e>T0&&e.s<TE).map(e=>{const s=Math.max(e.s,T0),z=Math.min(e.e,TE);return `<button class="ev nap ${S.flt?'dim':''}" data-a="eSleep" aria-label="Sleep, ${tm(e.b)} to ${tm(e.w)}" title="Sleep" style="top:${((s-T0)*px+1).toFixed(1)}px;height:${Math.max(4,(z-s)*px-2).toFixed(1)}px">${tiny||(z-s)*px<14?'':'<b>Sleep</b>'}</button>`}).join('')}${lanes(d).map(e=>{const s=Math.max(e.s,T0),z=Math.min(e.e,TE),ht=(z-s)*px-2;return `<button title="${esc(e.n)}, ${tm(e.s)}" aria-label="${esc(e.n)}, ${tm(e.s)}" class="ev ${pale(e)?'pale':''} ${e.off?'x':''} ${e.onl?'onl':''} ${dim(e)}" data-a="${e.c?'chg':'eEv'}" data-v="${e.c?e.c.id+'_'+d:e.id}" ${e.ev?`data-mv="${e.id}|${e.s}|${e.e}"`:''} style="top:${((s-T0)*px+1).toFixed(1)}px;height:${Math.max(cp?7:16,ht).toFixed(1)}px;left:calc(${e.l/e.k*100}% + 3px);right:calc(${(1-(e.l+1)/e.k)*100}% + 3px);background:${col(e)};${z-s<=30?'padding-top:'+(cp?0:2)+'px;white-space:nowrap':''}">${tiny?ht>15?ic(e.i):'':`<b>${esc(e.n)}</b>`}</button>`}).join('')}</div>`).join('')}</div></div><p class="mute" style="margin-top:12px">Tap an empty half hour to add. Drag a plan to move it.</p>`;
 const M=S.wk==='month',mo=new Date(day(T).getFullYear(),day(T).getMonth()+S.mo,1);
 return `<div class="wkn"><h1>${M?mo.toLocaleDateString('en-US',{month:'long',...(mo.getFullYear()!==day(T).getFullYear()?{year:'numeric'}:{})}):name}</h1>${S.wk==='grid'?`<button class="chip2" data-a="cp" aria-pressed="${!!S.cp}">${S.cp?'Roomy':'Compact'}</button>`:''}<button class="round" data-a="off" data-v="-1" aria-label="Before">${ic('left')}</button><button class="round" data-a="off" data-v="1" aria-label="After">${ic('right')}</button></div><div class="seg" style="--n:3;--i:${['look','grid','month'].indexOf(S.wk)}"><button data-a="wk" data-v="look" aria-pressed="${S.wk==='look'}">Quick look</button><button data-a="wk" data-v="grid" aria-pressed="${S.wk==='grid'}">Half hours</button><button data-a="wk" data-v="month" aria-pressed="${M}">Month</button></div>
 <div class="flt ${S.flt?'has':''}">${Object.entries(SP).map(([k,a])=>`<button data-a="flt" data-v="${k}" style="${tile(k)}" aria-pressed="${S.flt===k}" aria-label="Show only ${a[0]}" title="${a[0]}">${ic(a[3])}</button>`).join('')}</div>${M?month(mo,dim):S.wk==='grid'?grid():look()}${sem()}`},
spaces(){
 const n=stale().length;
 if(!S.sp)return `<h1>Spaces</h1>${n?`<button class="li" style="margin-bottom:12px" data-a="sort"><span class="badge" style="background:${GREY};color:#111">${ic('sparkles')}</span><span><b>${n} left from before</b></span><strong>Sort</strong></button>`:''}<div class="sps">${Object.entries(SP).map(([k,a])=>`<button class="sp" data-a="space" data-v="${k}" style="--k:${a[1]}">${ABS[k]}<span><b>${a[0]}</b><small>${esc(fact(k))}</small></span></button>`).join('')}</div>`;
 const a=SP[S.sp],T=IN[S.sp],pic=S.sp==='per'?(T[S.in][1]==='Us'?'us':'me'):S.sp,kk=C(pic)[1];return `<div class="hop"><button class="back" data-a="space" data-v="">${ic('left')}Spaces</button><span>${Object.entries(SP).map(([k,x])=>`<button data-a="space" data-v="${k}" style="${tile(k)}" aria-pressed="${k===S.sp}" aria-label="${x[0]}" title="${x[0]}">${ic(x[3])}</button>`).join('')}</span></div><div class="sptop"><h1>${a[0]}</h1><p>${esc(fact(pic))}</p></div><div class="itabs" style="--n:${T.length};--k:${kk}">${T.map(([i,l],j)=>`<button data-a="in" data-v="${j}" aria-pressed="${j===S.in}">${ic(i)}${l}</button>`).join('')}</div><div class="panel full">${T[S.in][2]()}</div>`},
goals(){const e=earned();return `<h1>Goals</h1><div class="gts">${list('goal').sort((a,b)=>(a.o||0)-(b.o||0)).map((g,i)=>`<button class="gt" data-a="goal" data-v="${g.id}" style="--k:${TINT[i%6]}">${art(g.p)}<b>${esc(g.n)}</b><small>${esc(g.when)}</small></button>`).join('')}</div>${addb('Add a goal','nGoal')}
 <section style="margin-top:28px"><div class="head"><h2>Stickers this week</h2><button class="link small" data-a="treats">My treats</button></div><div class="card">${board(e.n)}</div></section>`}
};
// Only dates that matter here: exams, plans and deadlines. Classes and weekly things stay in the week views.
const kind=(e,u)=>e.ct&&CAT[e.ct]?CAT[e.ct][0]+(e.s!=null?', '+u:''):u;
const marks=d=>[...spans(d).filter(e=>!e.w).map(e=>({k:'eEv',id:e.id,a:e.a,n:e.n,x:e.x,from:e.d===d,to:(e.d2||e.d)===d,o:0,i:evi(e),ct:e.ct,u:kind(e,'All day')})),...list('ev').filter(e=>!e.w&&e.s!=null&&starts(e,d)).map(e=>({k:'eEv',id:e.id,a:e.a,n:nm(e),x:e.x,from:1,to:1,o:1,i:evi(e),ct:e.ct,u:kind(e,tm(e.s))})),...list('tk').filter(t=>t.due===d&&!t.done).map(t=>({k:'eTask',id:t.id,a:t.a,n:t.t,due:1,from:1,to:1,o:2,i:'plan',u:'Deadline'+(t.s!=null?', '+tm(t.s):'')}))].sort((a,b)=>a.o-b.o);
function month(m,dim){const f=iso(m),a=monday(f),T=today(),last=iso(new Date(m.getFullYear(),m.getMonth()+1,0)),n=Math.ceil((gap(a,last)+1)/7)*7,sel=S.md&&S.md.slice(0,7)===f.slice(0,7)?S.md:T.slice(0,7)===f.slice(0,7)?T:f,x=marks(sel);
 const next=[];for(let i=0;i<200&&next.length<4;i++){const d=plus(T,i);marks(d).filter(e=>e.from&&!dim(e)).forEach(e=>next.length<4&&next.push({...e,d}))}
 return `<div class="mcols"><div><div class="mon">${DAYS.map(d=>`<b>${d[0]}<span>${d.slice(1)}</span></b>`).join('')}${Array.from({length:n},(_,i)=>plus(a,i)).map(d=>{const q=marks(d);return `<button data-a="md" data-v="${d}" class="${d.slice(0,7)===f.slice(0,7)?'':'out'} ${d===T?'now':''}" aria-pressed="${d===sel}" aria-label="${nice(d)}${q.length?', '+esc(q.map(e=>e.n).join(', ')):''}"><em>${day(d).getDate()}</em>${q.slice(0,3).map(e=>`<i class="${dim(e)} ${e.ct?'pic':''} ${e.due?'due':''} ${e.from?'':'l'} ${e.to?'':'r'}" style="--c:${C(e.a)[1]}">${e.ct&&e.from?ic(e.i):''}${e.from||dow(d)===0?esc(e.n):'&nbsp;'}</i>`).join('')}${q.length>3?`<small>+${q.length-3}</small>`:''}</button>`}).join('')}</div></div>
 <div class="mside"><h2>${LONG[dow(sel)]}, ${day(sel).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</h2><div class="lis">${x.map(e=>li(e.a,e.i,e.n,e.u,'',e.k,e.id)).join('')||'<p class="mute">Nothing important here.</p>'}</div><div class="duo"><button data-a="mDate" data-v="${sel}">${ic('week')}Date</button><button data-a="mDue" data-v="${sel}">${ic('plan')}Deadline</button></div>${next.length?`<h2 style="margin-top:22px">Next up</h2><div class="lis">${next.map(e=>li(e.a,e.i,e.n,nice(e.d),inDays(gap(T,e.d)),e.k,e.id)).join('')}</div>`:''}</div></div>`}
const dayBox=v=>{const x=[...spans(v),...events(v).filter(e=>!e.ready)];return `<div class="gopen"><div class="lis">${x.map(e=>li(e.a,e.s==null?evi(e):e.i,e.n,e.s==null?'All day':e.off?MODE[e.m][0]:tm(e.s),'',e.c?'chg':'eEv',e.c?e.id+'_'+v:e.id)).join('')}</div>${addb('Add to this day','nDay',v)}</div>`};
function sem(){const f=set().from,t=set().to;if(!f||!t||today()>t)return '';const all=gap(f,t)||1,p=d=>Math.max(0,Math.min(100,gap(f,d)/all*100)),x=ahead(e=>e.x&&e.d>=f&&e.d<=t,9).filter((e,i,a)=>!i||p(e.d)-p(a[i-1].d)>15).slice(0,4);return `<section class="card" style="margin-top:24px"><h2>Semester</h2><div class="prog"><i style="width:${p(today())}%"></i>${x.map(e=>`<span style="left:${Math.min(90,Math.max(8,p(e.d)))}%">${esc(e.n.split(' ')[0])}</span>`).join('')}</div>${today()<f?`<p class="mute">Starts in ${inDays(gap(today(),f)).toLowerCase()}.</p>`:''}</section>`}
const hasSample=()=>['cls','ev','tk'].some(k=>list(k).some(x=>x.z)),samples=()=>hasSample()?`<div class="sams"><span>You’re trying a <b>sample week</b>.</span><button class="link" data-a="unsample">Clear it</button></div>`:'';
function nav(){const n=$('#nav');n.hidden=state!=='ready';if(n.hidden)return;const b=(k,l)=>`<button data-a="tab" data-v="${k}" ${S.tab===k?'aria-current="page"':''}>${ic(k)}<small>${l}</small></button>`;
 n.innerHTML=`<svg class="hump" viewBox="0 0 120 30" aria-hidden="true"><path d="M0 30C26 30 27 0 60 0s34 30 60 30z"/></svg>`+b('today','Today')+b('week','Calendar')+`<button class="plus" data-a="add" aria-label="Add something">${ic('plus')}</button>`+b('spaces','Spaces')+b('goals','Goals')}
const isDark=()=>{const t=document.documentElement.dataset.theme;return t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches};
const head=()=>`<header><button data-a="me" style="text-align:left" aria-label="Settings"><b>Life Tracker</b><small id="st"></small></button><button class="round lowb" data-a="low" aria-pressed="${lowOn()}" aria-label="Lighter day" title="Lighter day">${ic('battery')}</button><button class="round" data-a="theme" aria-label="${isDark()?'Light mode':'Dark mode'}" title="${isDark()?'Light mode':'Dark mode'}">${ic(isDark()?'sun':'moon')}</button>${document.fullscreenEnabled?`<button class="round" data-a="full" aria-label="${document.fullscreenElement?'Leave full screen':'Full screen'}" title="${document.fullscreenElement?'Leave full screen':'Full screen'}">${ic(document.fullscreenElement?'shrink':'expand')}</button>`:''}<a class="round" href="../" aria-label="Open Money Tracker" title="Money Tracker" style="color:inherit">${ic('wallet')}</a></header>`;
const gate=h=>{$('#app').innerHTML=`<div class="gate">${art('me')}<h1>Life Tracker</h1>${h}</div>`;nav()};
function draw(enter){
 if(state==='loading')return gate('<p class="mute">Opening…</p>');
 if(state==='out')return gate('<p class="mute">Use the same Google account as your Money Tracker.</p><button class="btn" data-a="enter">Sign in with Google</button>');
 if(state==='denied')return gate('<p>This account can’t open the tracker.</p><p class="mute">Sign in with the one you use for Money Tracker.</p><button class="btn" data-a="leave">Use another account</button>');
 $('#app').innerHTML=head()+V[S.tab]();$('#app').classList.toggle('enter',!!enter);nav();status()}

/* ---- dialogs and forms ---- */
const G=$('#dlg'),open=(t,b,stay)=>{document.body.append(toast);G.classList.remove('studio');G.innerHTML=`<div class="dh"><h2>${esc(t)}</h2>${stay?'':`<button class="round" data-a="close" aria-label="Close"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`}</div><div class="body">${b}</div>`;G.dataset.stay=stay?1:'';if(!G.open)G.showModal()};
G.addEventListener('close',()=>{document.body.append(toast);if(G.classList.contains('studio')){G.classList.remove('studio');pd=null;flushJ();draw()}});G.addEventListener('cancel',e=>{if(G.dataset.stay)e.preventDefault()});
const opt=(a,v,i,c,t,u)=>`<button class="opt" data-a="${a}" data-v="${esc(v)}"><span class="badge" style="background:${c};color:#111">${ic(i)}</span><span><b>${esc(t)}</b>${u?`<small>${esc(u)}</small>`:''}</span></button>`;
const field=([k,l,t,v,o])=>t==='pick'?`<div>${l}<div class="pk">${o.map(x=>`<label><input type="radio" name="${k}" value="${x}" ${x===v?'checked':''} aria-label="${x[0]==='#'?'Colour '+(o.indexOf(x)+1):x.replace(/-/g,' ')}"><span ${x[0]==='#'?`style="background:${x}"`:''}>${x[0]==='#'?'':ic(x)}</span></label>`).join('')}</div></div>`:t==='days'?`<div>${l}<div class="dys">${DAYS.map((d,i)=>`<label><input type="checkbox" name="${k}" value="${i}" ${(v||[]).includes(i)?'checked':''} aria-label="${LONG[i]}"><span>${d.slice(0,2)}</span></label>`).join('')}</div></div>`:t==='sw'?`<label class="sw"><b>${l}</b><input type="checkbox" name="${k}" value="1" ${v?'checked':''}><i></i></label>`:t==='cats'?`<div>${l}<div class="kinds">${Object.entries(CAT).map(([x,[n,i]])=>`<label><input type="radio" name="${k}" value="${x}" ${x===v?'checked':''}><span>${ic(i)}${n}</span></label>`).join('')}</div></div>`:t==='box'?`<div class="two ${k}">${l.map(field).join('')}</div>`:t==='two'?`<div class="two">${l.map(field).join('')}</div>`:`<label>${l}${t==='select'?`<select name="${k}">${Object.entries(o).map(([x,y])=>`<option value="${esc(x)}" ${x===v?'selected':''}>${esc(y)}</option>`).join('')}</select>`:`<input name="${k}" type="${t}" value="${esc(v??'')}" ${o||''} autocomplete="off">`}</label>`;
let onSave=null,onDel=null;
const form=(title,fields,save,del)=>{onSave=save;onDel=del;open(title,`<form class="frm" data-f="form">${fields.map(field).join('')}<div class="acts2">${del?'<button type="button" class="btn soft" data-a="del">Delete</button>':''}<button class="btn">Save</button></div></form>`)};
const WHERE={school:'School',work:'Work',me:'Personal',us:'Personal: Us',fun:'Fun',err:'Errands'},MAX='required maxlength="80"';
const rec=(k,id)=>list(k).find(x=>x.id===id),clean=o=>Object.fromEntries(Object.entries(o).filter(([k,v])=>k!=='id'&&v!==undefined&&v!==''&&v!==null));
const fTask=(t,a,due)=>{const x=t||{a,due};form(t?'Task':due?'New deadline':'New task',[['t','What is it?','text',x.t,MAX],['f','Tiny first step','text',x.f,'maxlength="80" placeholder="Optional"'],['',[['due','Due day','date',x.due],['s','Time (optional)','time',m2t(x.s)]],'two'],['a','Space','select',x.a,WHERE]],f=>{put([['tk',t?t.id:nid()],clean({...x,z:undefined,at:x.at||Date.now(),t:f.t,f:f.f,due:f.due||(f.s?today():''),s:t2m(f.s),a:f.a})])},t&&(()=>drop('tk',t.id,t.t)))};
const RP={'':'Doesn’t repeat',w:'Every week',m:'Every month',y:'Every year'};
const fEv=(e,x={})=>{const v=e||x,ex=v.x,cls=list('cls');form(ex?e?'Exam':'New exam':e?'Plan':'New plan',[
 ...ex?[['sj','Subject','select',v.sj,cls.length?{'':'No subject',...Object.fromEntries(cls.map(c=>[c.id,c.n]))}:{'':'Add your classes first'}]]:[['ct','What kind?','cats',v.ct||'']],
 ['n',ex?'Exam':'What is it?','text',v.n,MAX+(ex?' placeholder="Prelims, quiz 1"':'')],['ad','All day','sw',v.s==null],
 ['ends',[['d','Day','date',v.d||today(),'required'],['d2','Last day (optional)','date',v.d2]],'box'],['times',[['s','Starts','time',m2t(v.s)],['e','Ends','time',m2t(v.e)]],'box'],
 ...ex?[]:[['rp','Repeats','select',v.w?'w':v.rp||'',RP],['wdays',[['w','On these days','days',v.w]],'box'],['a','Space','select',v.a||'me',WHERE]]],(f,g)=>{
 const s=f.ad?null:t2m(f.s);let en=t2m(f.e),w=f.rp==='w'?g.getAll('w').map(Number):null;if(!f.ad&&s==null)return 'Add a start time, or turn on All day.';if(s!=null&&(en==null||en<=s))en=Math.min(1439,s+60);if(f.ad&&f.d2&&f.d2<f.d)return 'The last day should be after the first.';if(w&&!w.length)w=[dow(f.d)];
 put([['ev',e?e.id:nid()],clean({n:f.n,a:ex?v.a||'school':f.a,d:f.d,d2:f.ad&&!w&&f.d2>f.d?f.d2:'',s,e:s==null?null:en,w,rp:'my'.includes(f.rp||'-')?f.rp:'',ct:f.ct,sj:ex?f.sj:v.sj,x:v.x,i:v.i,st:v.st,skip:v.skip})])},e&&(()=>drop('ev',e.id,e.n)))};
// Picking a birthday fills in the usual choices, which can still be changed
document.addEventListener('change',e=>{const b=e.target;if(b.name!=='ct'||!G.contains(b))return;const f=b.form;if(['hol','bday','ann','spec'].includes(b.value))f.elements.ad.checked=true;f.elements.rp.value=['bday','ann'].includes(b.value)?'y':f.elements.rp.value==='y'?'':f.elements.rp.value});
const fCls=c=>{const x=c||{m:'f2f',u:3,c:HUE[list('cls').length%HUE.length]};form(c?'Class':'New class',[['n','Subject','text',x.n,MAX],['d','Days','days',x.d],['',[['s','Starts','time',m2t(x.s),'required step="300"'],['e','Ends','time',m2t(x.e),'required step="300"']],'two'],['i','Picture','pick',cic(x),CI],['c','Colour','pick',x.c,HUE],['m','Usually','select',x.m,{f2f:'Face-to-face',online:'Online',async:'Async'}],['r','Room','text',x.r,'maxlength="60"'],['l','Class link','url',x.l,'placeholder="https://"'],['',[['g','Grade','number',x.g,'step="0.01" min="0" max="100" inputmode="decimal"'],['u','Units','number',x.u,'min="1" max="9" inputmode="numeric"']],'two']],(f,g)=>{const d=g.getAll('d').map(Number),s=t2m(f.s),e=t2m(f.e);if(!d.length)return 'Pick at least one day.';if(e<=s)return 'The end time should be after the start.';put([['cls',c?c.id:nid()],clean({...x,z:undefined,c:f.c,i:f.i,n:f.n,d,s,e,m:f.m,r:f.r,l:/^https:\/\//i.test(f.l)?f.l:'',g:f.g?+f.g:'',u:+f.u||3})])},c&&(()=>drop('cls',c.id,c.n)))};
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
 o.n=s.replace(/\s+/g,' ').replace(/\s+(at|on|by|from)\s*$/i,'').trim();if(o.s!=null&&!o.d)o.d=o.s>nowM()?T:plus(T,1);
 if(/\b(due|deadline|submit)\b/.test(q)&&!o.x&&!o.w){o.tk=1;o.n=o.n.replace(/\s+(is\s+)?due$/i,'')}
 if(o.x)o.sj=list('cls').find(c=>q.includes(c.n.toLowerCase()))?.id||'';return o}
const isEv=o=>!o.tk&&(o.s!=null||!!o.x);
let rd=null,pick='';
const when=r=>(r.w?'Every '+LONG[r.w[0]]:r.d?nice(r.d):'No day yet')+(r.s!=null?', '+tm(r.s)+(r.e?' to '+tm(r.e):''):'');
function showRead(){const v=$('#new').value;rd=v.trim()?parse(v):null;const ok=rd&&rd.n,a=ok?pick||rd.a:'';
 $('#rd').innerHTML=ok?`<div class="nx" style="--k:${C(a)[1]}">${badge(a)}<span><b>${esc(rd.n)}</b><small>${when(rd)}</small></span></div><div class="picks" style="margin-top:14px">${Object.entries(SP).map(([k,x])=>`<button data-a="pk" data-v="${k}" aria-pressed="${k===up(a)}"><span style="${tile(k)}">${ic(x[3])}</span>${x[0]}</button>`).join('')}</div>${SUB[a]?`<div class="picks s2" style="margin-top:14px">${Object.entries(SUB).map(([k,x])=>`<button data-a="pk" data-v="${k}" aria-pressed="${k===a}"><span style="background:${C(k)[1]}">${ic(x[1])}</span>${x[0]}</button>`).join('')}</div>`:''}`:'<p class="mute">Try “Statistics quiz Friday 3pm”</p>';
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
function look(m){const b=spot(m,RING);for(const q of['.pin','.grab']){$(q).setAttribute('cx',b[0]);$(q).setAttribute('cy',b[1])}
 const e=clockEv.filter(e=>e.s<=m&&e.e>m).pop(),n=clockEv.filter(e=>e.s>m).sort((x,y)=>x.s-y.s)[0];$('.mid2').innerHTML=face(e?pict(e):'sun',e?hueOf(e):SP.err[1],tm(m),`<b class="sm">${e?esc(e.n):'Free'}</b>`,e?'until '+tm(e.nap?e.w:e.e):n?'for '+dur(n.s-m):'');$('.grab').setAttribute('aria-valuenow',m);$('.grab').setAttribute('aria-valuetext',tm(m)+', '+(e?e.n:'free'))}
let mv=null,backT=0,kb=0;
document.addEventListener('pointerdown',e=>{if(e.button||mv)return;const g=e.target.closest('.grab'),s=e.target.closest('[data-swipe]'),d=e.target.closest('[data-mv]'),at={x:e.clientX,y:e.clientY,pid:e.pointerId};
 if(g){clearTimeout(backT);mv={...at,k:'clock',on:1};busy=true;e.preventDefault()}
 else if(s)mv={...at,k:'swipe',el:s};
 else if(d){mv={...at,k:'plan',el:d,touch:e.pointerType!=='mouse'};if(mv.touch)mv.t=setTimeout(()=>{if(mv?.k==='plan')lift()},330)}});
function lift(){const r=mv.el.getBoundingClientRect(),c=mv.el.cloneNode(true);mv.on=1;busy=true;buzz();mv.dy=mv.y-r.top;c.className+=' ghost';c.style.cssText+=`;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;right:auto`;document.body.append(c);mv.el.style.opacity=.25;mv.g=c;const[id,a,b]=mv.el.dataset.mv.split('|');Object.assign(mv,{id,s:+a,len:b-a,ns:+a,nd:mv.el.closest('.dcol').dataset.d})}
document.addEventListener('pointermove',e=>{if(!mv||e.pointerId!==mv.pid)return;const dx=e.clientX-mv.x,dy=e.clientY-mv.y;
 if(mv.k==='clock'){const r=$('.clock svg').getBoundingClientRect(),a=Math.atan2(e.clientX-r.left-r.width/2,-(e.clientY-r.top-r.height/2))/2/Math.PI;look(Math.round(((a+1)%1)*288)%288*5)}
 else if(mv.k==='swipe'){if(!mv.on&&Math.abs(dx)>8&&Math.abs(dx)>Math.abs(dy)){mv.on=1;busy=true}if(mv.on){mv.dx=dx;mv.el.style.transform=`translateX(${dx}px) rotate(${dx/60}deg)`}}
 else{if(!mv.on){if(Math.hypot(dx,dy)>6){if(mv.touch){clearTimeout(mv.t);mv=null}else lift()}if(!mv?.on)return}
  mv.g.style.pointerEvents='none';const c=document.elementFromPoint(e.clientX,Math.min(innerHeight-1,Math.max(1,e.clientY)))?.closest('.dcol')||document.querySelector(`.dcol[data-d="${mv.nd}"]`);if(!c)return;const r=c.getBoundingClientRect(),q0=rec('ev',mv.id),w=q0?.w||q0?.rp,col=w?mv.el.closest('.dcol').getBoundingClientRect():r;
  mv.ns=Math.max(GV.t0,Math.min(GV.te-Math.min(mv.len,60),GV.t0+Math.round((e.clientY-mv.dy-r.top)/GV.h)*30));if(!w)mv.nd=c.dataset.d;mv.g.style.left=col.left+3+'px';mv.g.style.width=col.width-6+'px';mv.g.style.top=r.top+(mv.ns-GV.t0)*GV.h/30+1+'px';mv.g.innerHTML='<b>'+tm(mv.ns)+'</b>'}});
document.addEventListener('touchmove',e=>{if(mv?.on)e.preventDefault()},{passive:false});
function done(cancel){const m=mv;if(!m)return;mv=null;clearTimeout(m.t);busy=false;if(!m.on)return;hush=performance.now()+250;
 if(m.k==='clock'){busy=true;localStorage.setItem('life-drag','1');backT=setTimeout(()=>{busy=false;arrive()},1600)}
 else if(m.k==='swipe'){const[i,n]=m.el.dataset.swipe.split('|').map(Number),d=m.dx||0;if(cancel||Math.abs(d)<50){m.el.style.transition='transform .2s';m.el.style.transform='';return}S.one=(i+(d<0?1:n-1))%n;draw();buzz();const c=$('.one');if(c&&!calm())c.animate([{transform:`translateX(${d<0?60:-60}px)`,opacity:.2},{transform:'none',opacity:1}],{duration:230,easing:'cubic-bezier(.2,.8,.2,1)'})}
 else{m.g.remove();m.el.style.opacity='';if(cancel)return;const{id,...o}=rec('ev',m.id)||{};if(!o.n||(m.ns===m.s&&m.nd===m.el.closest('.dcol').dataset.d))return;put([['ev',m.id],{...o,s:m.ns,e:Math.min(1439,m.ns+m.len),...(o.w||o.rp?{}:{d:m.nd})}]);buzz();arrive();say((o.w||o.rp?'Moved every time to ':'Moved to '+nice(m.nd)+', ')+tm(m.ns),()=>{put([['ev',m.id],o]);arrive()})}}
document.addEventListener('pointerup',()=>done());document.addEventListener('pointercancel',()=>{if(!(mv?.on&&mv.k==='plan'))done(true)});document.addEventListener('touchend',()=>{if(mv?.on)done()});
document.addEventListener('contextmenu',e=>{if(mv||e.target.closest?.('[data-mv],.grab'))e.preventDefault()});
document.addEventListener('keydown',e=>{const s={ArrowRight:15,ArrowUp:15,ArrowLeft:-15,ArrowDown:-15}[e.key];if(!s||!e.target.matches?.('.grab'))return;e.preventDefault();clearTimeout(backT);busy=true;kb=(+e.target.getAttribute('aria-valuenow')+s+1440)%1440;look(kb);backT=setTimeout(()=>{busy=false;arrive()},4000)});

/* ---- buttons ---- */
const A={
 theme(){const m=isDark()?'light':'dark';localStorage.setItem('life-theme',m);paint(m);draw()},
 async full(){try{await(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen())}catch{say('Full screen isn’t available here.')}},
 enter,async leave(){flushJ();G.close();stops.forEach(f=>f());stops=[];await signOut(auth)},
 tab(v){S={...S,tab:v,peek:'',dayo:'',sp:'',sel:'',off:0,mo:0,md:'',all:false};draw(1);top0()},peek(v){S.peek=S.peek===v?'':v;draw();if(S.peek){rise('.peek');$('.peek').scrollIntoView({block:'nearest',behavior:calm()?'auto':'smooth'})}},space(v){S={...S,tab:'spaces',sp:v,in:0,all:false};draw();top0()},in(v){S.in=+v;S.all=false;draw()},all(){S.all=true;draw()},
 wk(v){S.wk=v;draw();if(v==='grid'){const w=$('.wk'),on=$('.hd.on');if(on&&!S.cp)w.scrollLeft=on.offsetLeft-70;if(S.cp)A.fit()}},off(v){if(S.wk==='month'){S.mo+=+v;S.md=''}else S.off+=+v;draw()},cp(){S.cp=!S.cp;localStorage.setItem('life-cp',S.cp?1:0);draw();if(S.cp)A.fit()},fit(){$('.wk')?.scrollIntoView({block:'start',behavior:calm()?'auto':'smooth'})},md(v){S.md=v;draw();if(innerWidth<700)$('.mside').scrollIntoView({block:'nearest',behavior:calm()?'auto':'smooth'})},mDate(v){fEv(null,{d:v,a:S.flt&&S.flt!=='per'?S.flt:'me'})},mDue(v){fTask(null,S.flt&&S.flt!=='per'?S.flt:'school',v)},flt(v){S.flt=S.flt===v?'':v;arrive()},one(v){S.one=+v;draw()},
 arc(v){S.sel=S.sel===v?'':v;draw()},low(){put([['set','low'],lowOn()?'':today()]);S={...S,sel:'',one:0,tab:'today'};G.close();draw();top0();if(!lowOn())say('Your full day is back')},
 tick(v,b){const t=rec('tk',v),d=t.done?null:today(),{id,...x}=t;put([['tk',v],clean({...x,done:d})]);const go=()=>{if(d&&!S.sp&&!S.peek)S.one=0;draw()};if(d){b?.closest('.one,.li')?.classList.add('done','bye');burst(b);setTimeout(go,calm()?0:420)}else go();if(d)say('Nice! New sticker',()=>{put([['tk',v],clean(x)]);draw()})},
 rt(v){const[n,i]=v.split('|'),o=D.rt?.[rk(n)]||[];put([['rt',rk(n)],o.includes(+i)?o.filter(x=>x!==+i):[...o,+i]]);draw()},
 swap(){put([['set','nw'],((set().nw||0)+1)%NEW.length]);draw()},addnew(){const n=set().nw||0;put([['tk',nid()],{t:NEW[n%NEW.length],a:'fun',at:Date.now()}],[['set','nw'],(n+1)%NEW.length]);draw();say('Added to Fun')},
 go(v){if(/^https:\/\//i.test(v))window.open(v,'_blank','noopener')},close(){G.close()},
 bag(){open('Bag check',bag())},bagt(v){const b=bagDone(),i=+v;localStorage.setItem('life-bag',JSON.stringify({d:today(),v:b.includes(i)?b.filter(x=>x!==i):[...b,i]}));G.open?A.bag():draw()},
 eBag(){form('Bag list',[['b','Separate with commas','text',bagList().join(', '),'required maxlength="200"']],f=>{put([['set','bag'],f.b.split(',').map(x=>x.trim()).filter(Boolean).slice(0,10)])})},
 dayv(v){S.dayo=S.dayo===v?'':v;draw();rise('.gopen')},
 nDay(v){fEv(null,{d:v,s:540,e:600,a:'me'})},nTask(a){fTask(null,a)},eTask(v){fTask(rec('tk',v))},nEv(a){fEv(null,{a})},eEv(v){fEv(rec('ev',v))},nEx(){fEv(null,{a:'school',x:1,d:today()})},nCls(){fCls()},eCls(v){fCls(classes().find(c=>c.id===v))},
 nIt(){small('it','Where is it?',[['n','Thing','text','',MAX],['w','Its place','text','',MAX]])},eIt(v){const o=rec('it',v);small('it','Where is it?',[['n','Thing','text',o.n,MAX],['w','Its place','text',o.w,MAX]],o)},
 eLat(v){const o=rec('lat',v);open(o.t,`<div class="opts2">${opt('latGo',v,'check',SP.per[1],'Add it now')}${opt('latNo',v,'minus',GREY,'Let it go')}</div>`)},latGo(v){const o=rec('lat',v);put([['lat',v],null],[['tk',nid()],{t:o.t,a:'fun',at:Date.now()}]);bye();say('Added to Fun')},latNo(v){const o=rec('lat',v);G.close();drop('lat',v,o.t)},
 cls(v){const c=classes().find(c=>c.id===v),n=+c.ab||0;open(c.n,`<div class="card2" style="--k:${c.c}"><b>${dn(c)}</b><small>${tm(c.s)} to ${tm(c.e)}${c.r?', '+esc(c.r):''}</small></div>${c.l?`<button class="btn wide" data-a="go" data-v="${esc(c.l)}">Open class link</button>`:''}<div class="li">${badge('school','couch-and-lamp')}<span><b>Absences</b></span><button class="round" data-a="abs" data-v="${v}|-1" aria-label="One less">${ic('minus')}</button><strong>${n}</strong><button class="round" data-a="abs" data-v="${v}|1" aria-label="One more">${ic('plus')}</button></div><form class="frm" data-f="note" data-v="${v}"><label>Notes<textarea name="no" rows="3" maxlength="600" placeholder="Teacher, rules, reminders">${esc(c.no)}</textarea></label><div class="acts2"><button type="button" class="btn soft" data-a="eCls" data-v="${v}">Edit class</button><button class="btn">Save notes</button></div></form>`)},
 eSleep(){const s=sleep(),h=m=>m2t(m%1440);form('Sleep schedule',[['',[['b','Bedtime','time',h(s.b),'required'],['w','Wake up','time',h(s.w),'required']],'two'],['',[['b2','Friday and Saturday','time',s.b2==null?'':h(s.b2)],['w2','Wake up after','time',s.w2==null?'':h(s.w2)]],'two']],f=>{if(!!f.b2!==!!f.w2)return 'Fill in both weekend times, or leave both empty.';if(f.b===f.w||(f.b2&&f.b2===f.w2))return 'Bedtime and wake-up can’t be the same.';put([['set','slp'],{b:t2m(f.b),w:t2m(f.w),b2:t2m(f.b2),w2:t2m(f.w2)}])})},
 feel(v){const[d,k]=v.split('|');put([['slg',d],D.slg?.[d]===+k?null:+k]);buzz();draw();if(G.open)A.feelN(d)},
 feelN(v){open(nice(v),nightCard(v,'The night before')+`<div class="sec"><h2>How did you sleep?</h2></div>${feelRow(v)}`)},
 eNight(v){const o=D.slh?.[v],p=night(plus(v,-1)),n=o||p,h=m=>m2t(m%1440);form('Sleep hours',[['',[['b','Fell asleep','time',h(n.b),'required'],['w','Woke up','time',h(n.w),'required']],'two']],f=>{if(f.b===f.w)return 'Those two times are the same.';put([['slh',v],{b:t2m(f.b),w:t2m(f.w)}])},o&&(()=>{put([['slh',v],null]);draw();say('Sleep hours removed',()=>{put([['slh',v],o]);draw()})}));$('#dlg .body').insertAdjacentHTML('afterbegin',`<p class="mute">The night before ${nice(v)}</p>`)},
 rg(v){S.rg=v;const y=scrollY;draw();scrollTo(0,y)},tip(v){say(v)},jd(v){S.jd=v===today()?'':v;draw()},
 rate(v){const[d,k,n]=v.split('|'),o=jr(d),go=S.tab==='today';put([['jr',d],clean({...o,[k]:o[k]===+n?'':+n})]);buzz();if(go){S={...S,tab:'spaces',sp:'per',in:3,jd:'',all:false};draw();top0();say('Saved. Add more if you like.')}else{const y=scrollY;draw();scrollTo(0,y)}},
 studio(){if(!J.ready)return;P={...P,sel:-1,back:[]};open(J.d===today()?'Today’s page':nice(J.d),page(J.o,'id="paper"')+'<div id="tools"></div>');G.classList.add('studio');tools()},
 tool(v){P.t=v;P.sel=-1;repaint();tools()},ink(v){P.c=v;tools()},nib(v){P.w=+v;tools()},
 undoP(){if(!P.back.length)return;J.o=JSON.parse(P.back.pop());P.sel=-1;touched()},clearP(){keep();J.o=[];P.sel=-1;touched();say('Page cleared',()=>A.undoP())},
 addS(v){keep();const n=J.o.filter(o=>o.n).length;J.o=[...J.o,{n:v,x:320+(n%5-2)*46,y:360+(n%4-1)*52,r:[-8,6,-3,10][n%4],z:1}];P.sel=J.o.length-1;buzz();touched()},
 sk(v){const o=J.o[P.sel];if(!o)return;keep();const n={...o};if(v==='small')n.z=Math.max(.4,+(o.z*.83).toFixed(2));if(v==='big')n.z=Math.min(3.500,+(o.z*1.2).toFixed(2));if(v==='turn')n.r=(o.r+15)%360;J.o=J.o.filter(x=>x!==o);if(v==='del')P.sel=-1;else if(v==='top'){J.o.push(n);P.sel=J.o.length-1}else J.o.splice(P.sel,0,n);touched()},
 abs(v){const[id,k]=v.split('|'),{id:_,...c}=rec('cls',id);const no=$('#dlg textarea')?.value;put([['cls',id],clean({...c,ab:Math.max(0,(+c.ab||0)+ +k),no})]);A.cls(id)},
 eGr(v){const{id,...c}=rec('cls',v);form(c.n,[['g','Grade','number',c.g,'step="0.01" min="0" max="100" inputmode="decimal"'],['u','Units','number',c.u||3,'min="1" max="9" inputmode="numeric"']],f=>{put([['cls',v],clean({...c,g:f.g?+f.g:'',u:+f.u||3})])})},
 // One checklist sheet for study topics and project steps
 ck(v){const i=v.indexOf('_'),k=v.slice(0,i),x=rec(k,v.slice(i+1)),s=x.st||[],ex=k==='ev';open(ex?nm(x):x.n,`${ex?`<p class="mute">${esc(range(x))}</p>`:x.due?`<p class="mute">Due ${nice(x.due)}${x.s!=null?', '+tm(x.s):''}</p>`:''}<div class="bar big" style="--c:${C(x.a)[1]}"><i style="width:${s.length?s.filter(y=>y.d).length/s.length*100:0}%"></i></div><div class="lis">${s.map((y,j)=>`<div class="li ${y.d?'done':''}" style="--k:${C(x.a)[1]}"><button class="hit" data-a="ckt" data-v="${v}|${j}" aria-pressed="${!!y.d}" aria-label="Tick ${esc(y.t)}"><span class="box">${ic('check')}</span></button><span><b>${esc(y.t)}</b></span><button class="round pen" data-a="ckx" data-v="${v}|${j}" aria-label="Remove ${esc(y.t)}">${ic('minus')}</button></div>`).join('')}</div><form class="quick" data-f="ckadd" data-v="${v}"><input name="q" placeholder="${ex?'What to study':'Next small step'}" maxlength="80" autocomplete="off" aria-label="${ex?'What to study':'Next small step'}"><button class="round" aria-label="Add" style="background:${C(x.a)[1]};color:#111">${ic('plus')}</button></form><button class="btn soft wide" data-a="${ex?'eEv':'ePj'}" data-v="${x.id}">Edit ${ex?'exam':'project'}</button>`)},
 ckt(v,b){const[w,j]=v.split('|');ckPut(w,s=>s.map((y,i)=>i===+j?{...y,d:y.d?0:1}:y));if(b.getAttribute('aria-pressed')==='false')burst(b);draw();A.ck(w)},ckx(v){const[w,j]=v.split('|');let old;ckPut(w,s=>{old=s;return s.filter((_,i)=>i!==+j)});draw();A.ck(w);say('Removed',()=>{ckPut(w,()=>old);draw();A.ck(w)})},
 nPj(){fPj()},ePj(v){fPj(rec('pj',v))},nRtn(){fRtn()},eRtn(v){fRtn(routines().find(h=>h.id===v))},
 buy(v){const{id,...s}=rec('sh',v);put([['sh',v],clean({...s,on:s.on?null:1})]);buzz();draw()},clrSh(){const x=list('sh').filter(s=>s.on);put(...x.map(s=>[['sh',s.id],null]));draw();say('Cleared',()=>{put(...x.map(({id,...s})=>[['sh',id],s]));draw()})},
 chg(v){const k=v.lastIndexOf('_'),c=rec('cls',v.slice(0,k)),d=v.slice(k+1),m=mode(c,d);open(c.n,`<p class="mute">Only for ${nice(d)}</p><div class="opts2">${Object.entries(MODE).map(([x,[n,i]])=>opt('set',v+'|'+x,i,x==='f2f'?SP.school[1]:x==='online'?SP.school[2]:x==='async'?SP.err[1]:GREY,n,x===m?'Now':x==='async'?'Becomes a task':'')).join('')}</div>${addb('Edit the class itself','eCls',c.id)}`)},
 set(v){const[k,m]=v.split('|'),i=k.lastIndexOf('_'),c=rec('cls',k.slice(0,i)),d=k.slice(i+1),id='as_'+k,had=rec('tk',id);const ch=[[['chg',k],m===(c.m||'f2f')?null:m]];if(m==='async'&&!had)ch.push([['tk',id],{t:c.n+' async work',a:'school',due:d,at:Date.now()}]);if(m!=='async'&&had&&!had.done)ch.push([['tk',id],null]);put(...ch);S.sel='';bye();say('Updated')},
 goal(v){const g=rec('goal',v);open(g.n,`<div class="hero2" style="--k:#b4a7d6">${art(g.p)}${g.why?`<p>${esc(g.why)}</p>`:''}</div>${g.step?`<div class="li" style="--k:#93c47d"><button class="hit" data-a="step" data-v="${v}" aria-label="Tick step"><span class="box">${ic('check')}</span></button><span><small>Next small step</small><b>${esc(g.step)}</b></span></div>`:''}${addb(g.step?'Edit goal':'Add the next small step','eGoal',v)}`)},
 step(v){const{id,...g}=rec('goal',v);put([['goal',v],clean({...g,step:'',dn:[...(g.dn||[]),today()]})]);draw();A.goal(v);say('Step done! New sticker',()=>{put([['goal',v],g]);bye()})},nGoal(){fGoal()},eGoal(v){fGoal(rec('goal',v))},
 treats(){const n=earned().all;open('My treats',`<p class="mute">You have ${n} sticker${n===1?'':'s'} to spend.</p><div class="lis">${list('treat').map(t=>`<div class="li">${badge('fun','wrapped-gift')}<button class="tx" data-a="eTreat" data-v="${t.id}"><b>${esc(t.n)}</b><small>${+t.c} sticker${+t.c===1?'':'s'}</small></button>${n>=t.c?`<button class="link" data-a="claim" data-v="${t.id}">Claim</button>`:''}</div>`).join('')}</div>${addb('Add a treat','nTreat')}`)},
 nTreat(){fTreat()},eTreat(v){fTreat(rec('treat',v))},claim(v){const t=rec('treat',v),was=set().spent||0;put([['set','spent'],was+ +t.c]);A.treats();say('Enjoy it!',()=>{put([['set','spent'],was]);A.treats()})},
 add(){pick='';open('Add something',`<input id="new" placeholder="What’s on your mind?" autocomplete="off" maxlength="120" aria-label="What to add"><div id="rd"></div><div class="acts2" style="margin:0"><button class="btn need" style="flex:1" data-a="save" disabled>Save</button><button class="btn soft need" style="flex:1" data-a="idea" disabled>Sudden idea</button></div>`);$('#new').addEventListener('input',showRead);$('#new').addEventListener('keydown',e=>{if(e.key==='Enter'&&rd&&rd.n)A.save()});showRead();$('#new').focus()},
 pk(v){pick=v==='per'?'me':v;showRead()},
 save(){const a=pick||rd.a,id=nid();if(isEv(rd))put([['ev',id],clean({n:rd.n,a,d:rd.d,s:rd.s,e:rd.s==null?null:rd.e||Math.min(1439,rd.s+60),w:rd.w,x:rd.x||null,sj:rd.sj})]);else put([['tk',id],clean({t:rd.n,a,due:rd.d,s:rd.s,at:Date.now()})]);bye();const k=isEv(rd)?'ev':'tk';say('Saved in '+(SUB[a]?SUB[a][0]:SP[a][0])+(rd.d?', '+near(rd.d):''),()=>{put([[k,id],null]);draw()})},
 idea(){const l=left();open(rd.n,`<div class="lis">${li('me','battery','Do I have the energy?')}${li('work','week','What would I move?')}${li('err','wallet','Is it in my budget?',l==null?'':'₱'+Math.round(l).toLocaleString('en-PH')+' left today')}</div><div class="opts2">${opt('later','','sun',SP.fun[1],'Not now, keep it safe')}${opt('save','','check',SP.per[1],'Yes, add it')}</div>`)},
 later(){put([['lat',nid()],{t:rd.n}]);bye();say('Safe in Fun, Ideas')},
 sort(){const x=stale();if(!x.length){bye();say('All sorted');return}const t=x[0];open(x.length+' left',`<div class="nx" style="--k:${C(t.a)[1]}">${badge(t.a)}<span><b>${esc(t.t)}</b></span></div><div class="opts2">${opt('sorted',t.id+'|keep','check',SP.per[1],'Do it today')}${opt('sorted',t.id+'|move','right',SP.school[1],'Later')}${opt('sorted',t.id+'|drop','minus',GREY,'Drop it')}</div>`)},
 sorted(v){const[id,w]=v.split('|'),{id:_,...t}=rec('tk',id);put([['tk',id],w==='drop'?null:clean({...t,s:'',due:w==='keep'?today():''})]);draw();A.sort()},
 back(){open('Welcome back'+(set().name?', '+set().name:''),`<div class="hero2" style="--k:#93c47d">${art('me')}<p>No catching up needed.</p></div><button class="btn wide" data-a="fresh">Start fresh</button>`)},
 fresh(){const x=stale();if(x.length)put(...x.map(({id,...t})=>[['tk',id],clean({...t,s:'',due:''})]));bye()},
 useStart(){const s=starter();let ch=s?missing(s):[];const f=ch.find(c=>c[0][1]==='from');if(f&&hasSample()){ch=ch.filter(c=>c!==f);ch.push([['set','from0'],f[1]],[['set','from'],monday(today())])}put(...ch,[['set','seen'],today()]);history.replaceState(null,'',location.pathname);bye();if(!hasSample())offer();say('Your details are in')},
 blank(){history.replaceState(null,'',location.pathname);begin()},
 sample(){const t=today(),ch=[];for(const[id,c]of Object.entries(SAMPLE.cls))ch.push([['cls',id],{...c,z:1}]);for(const[id,{k,...x}]of Object.entries(SAMPLE.tk))ch.push([['tk',id],{...x,due:plus(t,k),z:1,at:k}]);if(set().from>t)ch.push([['set','from0'],set().from],[['set','from'],monday(t)]);put(...ch);S.tab='today';bye();say('Sample week added')},
 unsample(){const ch=[];for(const k of['cls','tk','ev'])list(k).filter(x=>x.z||/^as_z\d/.test(x.id)).forEach(x=>ch.push([[k,x.id],null]));Object.keys(D.chg||{}).filter(k=>/^z\d_/.test(k)).forEach(k=>ch.push([['chg',k],null]));if(set().from0)ch.push([['set','from'],set().from0],[['set','from0'],'']);put(...ch);draw();say('Cleared. Your own things stayed.')},
 me(){const s=set();open('Settings',`<div class="opts2">${opt('eMe','','pen',SP.per[1],'About me','Name and travel time')}${opt('eSleep','','moon',NAP,'Sleep schedule',tm(sleep().b)+' to '+tm(sleep().w))}${opt('eSem','','week',SP.school[1],'Semester dates',s.from?nice(s.from)+' to '+nice(s.to||s.from):'')}${hasSample()?opt('unsample2','','minus',GREY,'Clear the sample week'):opt('sample','','sparkles',SP.err[1],'Try a sample week','Easy to clear after')}${opt('leave','','right',GREY,'Sign out','Signs out of Money Tracker here too')}</div><p class="mute">${esc(user?.email)}</p>`)},
 unsample2(){G.close();A.unsample()},
 eMe(){const s=set();form('About me',[['name','What should I call you?','text',s.name,'maxlength="40"'],['mantra','Words to see at the top','text',s.mantra,'maxlength="40"'],['',[['ready','Minutes to get ready','number',s.ready??30,'min="0" max="240" inputmode="numeric"'],['commute','Minutes to travel','number',s.commute??30,'min="0" max="240" inputmode="numeric"']],'two']],f=>{put([['set','name'],f.name],[['set','mantra'],f.mantra],[['set','ready'],+f.ready||0],[['set','commute'],+f.commute||0])})},
 eSem(){const s=set();form('Semester dates',[['',[['from','First day','date',s.from],['to','Last day','date',s.to]],'two']],f=>{if(f.from&&f.to&&f.to<f.from)return 'The last day should be after the first.';put([['set','from'],f.from],[['set','to'],f.to])})},
 del(){const f=onDel;G.close();f&&f()}
};
const ckPut=(w,f)=>{const i=w.indexOf('_'),k=w.slice(0,i),{id,...x}=rec(k,w.slice(i+1));put([[k,id],{...x,st:f(x.st||[])}])};
const fPj=p=>{const x=p||{};form(p?'Project':'New project',[['n','Project','text',x.n,MAX],['',[['due','Due day','date',x.due],['s','Time (optional)','time',m2t(x.s)]],'two']],f=>{put([['pj',p?p.id:nid()],clean({...x,n:f.n,due:f.due||(f.s?today():''),s:t2m(f.s),a:'work'})])},p&&(()=>drop('pj',p.id,p.n)))};
// The first edit turns the four starter routines into your own, so any of them can change or go. Past ticks stay with them.
const own=()=>list('rtn').length||set().rtn?[]:[...routines().map(({id,...h})=>[['rtn',id],h]),[['set','rtn'],1]];
const fRtn=h=>{const x=h||{i:'star',c:HUE[routines().length%HUE.length],d:[0,1,2,3,4,5,6]};form(h?'Routine':'New routine',[['n','Name','text',x.n,'required maxlength="30"'],['i','Picture','pick',x.i,ICONS],['c','Colour','pick',x.c,HUE],['d','Which days?','days',x.d?.length?x.d:[0,1,2,3,4,5,6]]],(f,g)=>{const d=g.getAll('d').map(Number);if(!d.length)return 'Pick at least one day.';put(...own(),[['rtn',h?h.id:nid()],clean({n:f.n,i:f.i,c:f.c,d,o:x.o??Date.now()})])},h&&(()=>{const{id,...o}=h;put(...own().filter(c=>c[0][1]!==id),[['rtn',id],null],[['set','rtn'],1]);draw();say(h.n+' removed',()=>{put([['rtn',id],o]);draw()})}))};
const fTreat=t=>form(t?'Treat':'New treat',[['n','Treat','text',t?.n,MAX],['c','Stickers needed','number',t?.c||10,'required min="1" max="500" inputmode="numeric"']],f=>{put([['treat',t?t.id:nid()],{n:f.n,c:+f.c}])},t&&(()=>drop('treat',t.id,t.n)));
const offer=()=>{if(!list('cls').length)open('Want to see it full?',`<div class="hero2" style="--k:#7fb8d3">${art('school')}<p>A sample week lets you try everything.</p></div><button class="btn wide" data-a="sample">Add a sample week</button><button class="btn soft wide" data-a="close">Not now</button>`)};
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(performance.now()<hush)return;if(b)return A[b.dataset.a]?.(b.dataset.v,b);if(e.target===G&&!G.dataset.stay)return G.close();
 const c=e.target.closest('.dcol');if(c){const m=GV.t0+Math.floor((e.clientY-c.getBoundingClientRect().top)/GV.h)*30;fEv(null,{d:c.dataset.d,s:Math.min(m,1410),e:Math.min(m+60,1439),a:S.flt&&S.flt!=='per'?S.flt:'me'})}});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('path[data-a]')){e.preventDefault();A.arc(e.target.dataset.v)}});
document.addEventListener('submit',e=>{e.preventDefault();const g=new FormData(e.target),f=Object.fromEntries([...g].map(([k,v])=>[k,v.trim()]));
 if(e.target.dataset.f==='hello'){put([['set','name'],f.name],[['set','seen'],today()]);bye();return offer()}
 const q=e.target.dataset.f,qv=e.target.dataset.v,again=()=>{draw();$(`.quick[data-v="${qv}"] input`)?.focus()};
 if(q==='quick'){if(!f.q)return;const o=parse(f.q),id=nid(),k=isEv(o)?'ev':'tk';if(!o.n)return;put([[k,id],k==='ev'?clean({n:o.n,a:qv,d:o.d,s:o.s,e:o.s==null?null:o.e||Math.min(1439,o.s+60),w:o.w,x:o.x||null,sj:o.sj}):clean({t:o.n,a:qv,due:o.d,s:o.s,at:Date.now()})]);again();return say(k==='ev'?'Added to your calendar, '+when(o):'Added',()=>{put([[k,id],null]);draw()})}
 if(q==='shop'||q==='idea'){if(!f.q)return;put(...(q==='shop'?f.q.split(','):[f.q]).map(x=>x.trim()).filter(Boolean).map(x=>[[q==='shop'?'sh':'lat',nid()],{t:x}]));return again()}
 if(q==='ckadd'){if(!f.q)return;ckPut(qv,s=>[...s,{t:f.q,d:0}]);draw();A.ck(qv);return $('#dlg .quick input').focus()}
 if(q==='note'){const{id,...c}=rec('cls',qv);put([['cls',qv],clean({...c,no:f.no})]);bye();return say('Notes saved')}
 const no=onSave&&onSave(f,g);if(typeof no==='string')return say(no);bye();say('Saved')});
// Keep the clock and the day right while the app stays open
let last='';setInterval(()=>{const k=today()+nowM();if(k===last||state!=='ready')return;last=k;if(moneyMonth&&today().slice(0,7)!==moneyMonth)readMonth();if(!G.open&&!document.hidden)arrive()},5000);
document.addEventListener('fullscreenchange',()=>arrive());
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushJ();if(!document.hidden&&!G.open)arrive()});
onAuthStateChanged(auth,u=>{jOff?.();jOff=null;clearTimeout(jT);J={d:'',x:'',o:[],ready:0};stops.forEach(f=>f());stops=[];user=u;D={};money={m:null,s:null};if(G.open)G.close();if(u)listen();else{state='out';draw()}});
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js');
