"use strict";
// The name printed on receipts by default and used across the app. To change the spelling,
// also change it in index.html and manifest.webmanifest.
const APP_NAME='SARKAR JWELLERY WORKS';
const STAGES=['Pending','In Progress','Ready','Delivered'];

/* ============ RECORDS ON THIS DEVICE (localStorage) ============ */
const Store = {
  KEY:'jewelcraft_db_v2', // kept from the first version so existing records stay readable
  data:null,
  load(){
    try{
      const raw=localStorage.getItem(this.KEY);
      if(raw)this.data=JSON.parse(raw);
    }catch(e){console.warn('DB load failed',e);}
    if(!this.data)this.data={customers:[],orders:[],deletedIds:[],settings:{}};
    this.migrate();
  },
  migrate(){
    const d=this.data;
    for(const k of ['customers','orders','deletedIds'])if(!Array.isArray(d[k]))d[k]=[];
    if(!d.deletedAt)d.deletedAt={};
    const s=d.settings=Object.assign({
      shopAddress:'',shopPhone:'',currencySymbol:'₹',
      goldRate24k:7500,   // ₹ per gram, editable in Settings
      goldRate22k:6875,
      barWeight:10        // grams per bar
    },d.settings);
    s.shopName=brandName(s.shopName);
    d.orders.forEach(o=>{
      if(!o.payments){
        o.payments=[];
        if(+o.advanceAmount>0)o.payments.push({id:uid('PAY'),method:'cash',amount:+o.advanceAmount,label:'Advance (cash)',date:o.orderDate||todayStr()});
      }
      o.advanceAmount=paymentsTotal(o.payments);
      o.remainingAmount=Math.max(0,(+o.totalAmount||0)-o.advanceAmount);
    });
    this.saveLocal();
  },
  saveLocal(){
    try{localStorage.setItem(this.KEY,JSON.stringify(this.data));return true;}
    catch(e){toast('This phone\'s storage is full. Delete some old orders.','error');return false;}
  },
  save(){if(this.saveLocal())Sync.push();},
  get customers(){return this.data.customers;},
  get orders(){return this.data.orders;},
  get settings(){return this.data.settings;},
  // Every settings change is stamped, so sync knows which phone's version is newer.
  updateSettings(patch){Object.assign(this.data.settings,patch,{updatedAt:Date.now()});this.save();},
  addCustomer(c){c.updatedAt=Date.now();if(!c.createdAt)c.createdAt=Date.now();this.data.customers.push(c);this.save();},
  updateCustomer(id,patch){const c=this.findCustomer(id);if(c){Object.assign(c,patch,{updatedAt:Date.now()});this.save();}},
  deleteCustomer(id){this._bury(id);this.data.customers=this.customers.filter(c=>c.id!==id);this.save();},
  findCustomer(id){return this.customers.find(c=>c.id===id);},
  addOrder(o){o.updatedAt=Date.now();if(!o.createdAt)o.createdAt=Date.now();this.data.orders.unshift(o);this.save();},
  updateOrder(id,patch){const o=this.findOrder(id);if(o){Object.assign(o,patch,{updatedAt:Date.now()});this.save();}},
  deleteOrder(id){this._bury(id);this.data.orders=this.orders.filter(o=>o.id!==id);this.save();},
  findOrder(id){return this.orders.find(o=>o.id===id);},
  // remembers deletions so they reach the other phones instead of the record coming back
  _bury(id){this.data.deletedIds.push(id);this.data.deletedAt[id]=Date.now();}
};
function brandName(n){return !n||n==='JewelCraft'?APP_NAME:n;}

/* ============ UTILITIES ============ */
const $=id=>document.getElementById(id);
const icon=n=>`<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const pad2=n=>String(n).padStart(2,'0');
function uid(prefix){
  const t=Date.now().toString(36).slice(-4);
  const r=Math.random().toString(36).slice(2,6).toUpperCase();
  return `${prefix}-${t}${r}`;
}
function fmtMoney(n){
  if(typeof n!=='number'||isNaN(n))n=0;
  return (Store.settings.currencySymbol||'₹')+n.toLocaleString('en-IN',{maximumFractionDigits:2});
}
// 45K, 1.5L, 2.1Cr — for chart axes
function fmtShort(n){
  const f=(v,s)=>(+v.toFixed(1))+s;
  return n>=1e7?f(n/1e7,'Cr'):n>=1e5?f(n/1e5,'L'):n>=1e3?f(n/1e3,'K'):String(n);
}
// 'YYYY-MM-DD' as local midnight (plain new Date() would read it as UTC)
function parseDay(s){
  if(!s)return null;
  const d=new Date(/^\d{4}-\d\d-\d\d$/.test(s)?s+'T00:00':s);
  return isNaN(d)?null:d;
}
function dayStr(d){return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate());}
function todayStr(){return dayStr(new Date());}
function fmtDate(s){const d=parseDay(s);return d?d.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}):'—';}
function fmtDay(d){return d.toLocaleDateString('en-IN',{day:'numeric',month:'short'});}
function daysUntil(s){
  const d=parseDay(s);if(!d)return null;
  const today=new Date();today.setHours(0,0,0,0);d.setHours(0,0,0,0);
  return Math.round((d-today)/86400000);
}
function nowStr(){return new Date().toLocaleString('en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'});}
function escapeHtml(s){
  if(s==null)return '';
  return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function plural(n,word){return n+' '+word+(n===1?'':'s');}
function stageClass(s){return ({'In Progress':'progress','Ready':'ready','Delivered':'delivered'})[s]||'';}
function stageTag(s){return `<span class="stage ${stageClass(s)}">${escapeHtml(s)}</span>`;}
function isOpen(o){return o.status!=='Delivered';}
function isLate(o){const d=daysUntil(o.expectedDeliveryDate);return isOpen(o)&&d!==null&&d<0;}
function byDelivery(a,b){return (parseDay(a.expectedDeliveryDate)||Infinity)-(parseDay(b.expectedDeliveryDate)||Infinity)||0;}
function dueText(o){
  const d=daysUntil(o.expectedDeliveryDate);
  if(!isOpen(o))return 'Delivered';
  if(d===null)return 'No delivery date';
  if(d<0)return plural(-d,'day')+' late';
  return d===0?'Due today':d===1?'Due tomorrow':'Due in '+d+' days';
}
function initial(name){return escapeHtml((Array.from(String(name||'?').trim())[0]||'?').toUpperCase());}
function itemNames(o){return o.items.map((it,i)=>it.name||'Item '+(i+1)).join(', ');}
function thumb(o){
  const it=o.items.find(i=>i.photo);
  return `<span class="thumb">${it?`<img src="${escapeHtml(photoSrc(it.photo))}" alt="" loading="lazy">`:icon('image')}${o.items.length>1?`<i>${o.items.length}</i>`:''}</span>`;
}
const empty=(title,text,button='')=>`<div class="empty"><h4>${title}</h4>${text?`<p>${text}</p>`:''}${button}</div>`;

/* ============ TOAST + MODAL ============ */
function toast(msg,type='success'){
  const el=document.createElement('div');
  el.className='toast-msg '+type;
  el.innerHTML=icon(type==='success'?'check':'alert')+'<span>'+escapeHtml(msg)+'</span>';
  $('toast').appendChild(el);
  setTimeout(()=>{el.style.opacity='0';setTimeout(()=>el.remove(),250);},type==='error'?4500:2600);
}
let _modalReturn=null;
function openModal({title,body,footer,size=''}){
  closeModal();
  _modalReturn=document.activeElement;
  $('modalRoot').innerHTML=`<div class="modal-overlay" id="mOverlay">
    <div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="modal-head"><h3>${escapeHtml(title)}</h3><button class="icon-btn" onclick="closeModal()" aria-label="Close">${icon('close')}</button></div>
      <div class="modal-body">${body}</div>
      ${footer?`<div class="modal-foot">${footer}</div>`:''}
    </div>
  </div>`;
  const ov=$('mOverlay');
  ov.addEventListener('click',e=>{if(e.target===ov)closeModal();});
  ov.querySelector('.modal-head button').focus({preventScroll:true});
}
function modalOpen(){return !!$('modalRoot').firstChild;}
function closeModal(){
  if(!modalOpen())return;
  $('modalRoot').innerHTML='';
  if(_modalReturn&&_modalReturn.isConnected)_modalReturn.focus({preventScroll:true});
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});

/* ============ SYNC BETWEEN PHONES ============ */
// The phone's own copy stays the main one, so the app works without internet. This layer
// merges it with the server's copy (/api/state): after every save, every 20 seconds while
// the app is open, and when the internet comes back. Without a database the server answers
// 503 and sync stays off.
const Sync={
  status:'idle',          // idle | syncing | ok | error | unconfigured
  detail:'',
  lastSync:null,
  on:false,               // true once signed in
  locked:false,           // the server refused our password
  pushTimer:null,
  _busy:false,
  _dirty:false,

  password(){const a=Store.settings.admin;return (a&&a.password)||'';},
  _headers(){return {'Content-Type':'application/json','X-Admin-Password':encodeHeader(this.password())};},

  // Order-independent text of a value: Postgres returns object keys in its own order,
  // so a plain JSON comparison would see a "change" on every single poll.
  _text(v){
    return JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)
      ?Object.keys(x).sort().reduce((o,key)=>{o[key]=x[key];return o;},{}):x);
  },
  // what is shared: everything except this device's login
  _shared(d){const s=Object.assign({},d.settings);delete s.admin;return Object.assign({},d,{settings:s});},

  // Reads the server's copy. Returns {state} or null after setting the status.
  async _fetchState(){
    const r=await fetch('/api/state',{headers:this._headers()});
    if(!(await this._accept(r)))return null;
    return {state:(await r.json()).data};
  },
  async _accept(r){
    if(r.ok)return true;
    if(r.status===503){this._setStatus('unconfigured');return false;}
    if(r.status===401){this.locked=true;this._setStatus('error','the password was changed');Auth.expireIfIdle();return false;}
    let msg='HTTP '+r.status;
    try{const j=await r.json();msg=String(j.message||j.error||msg);}catch(_){}
    this._setStatus('error',msg.length>200?msg.slice(0,197)+'…':msg);
    return false;
  },

  // One round: fetch → merge → keep locally → send back if the server is missing something.
  // Stops at the first failure, so an unread server copy is never overwritten.
  async run(quiet){
    if(!this.on||this.locked)return;
    if(this._busy){this._dirty=true;return;}
    clearTimeout(this.pushTimer);
    this._busy=true;this._dirty=false;
    if(!quiet)this._setStatus('syncing');
    try{
      const got=await this._fetchState();
      if(!got)return;
      const merged=got.state?this.mergeStates(Store.data,got.state):Store.data;
      const changed=this._text(merged)!==this._text(Store.data);
      if(changed){Store.data=merged;Store.saveLocal();}
      const shared=this._shared(merged);
      if(!got.state||this._text(shared)!==this._text(this._shared(got.state))){
        const r=await fetch('/api/state',{method:'PUT',headers:this._headers(),body:JSON.stringify({data:shared})});
        if(!(await this._accept(r)))return;
      }
      this.lastSync=Date.now();this._setStatus('ok');
      if(changed)this._refreshView();
      this.migratePhotos();
    }catch(e){console.warn('sync failed:',e);this._setStatus('error','no connection');}
    finally{this._busy=false;if(this._dirty){this._dirty=false;this.run(true);}}
  },
  push(immediate){
    if(!this.on)return;
    if(this._busy){this._dirty=true;return;}
    clearTimeout(this.pushTimer);
    if(immediate)this.run(true);else this.pushTimer=setTimeout(()=>this.run(true),1200);
  },

  // Union by id. The newer record wins; on equal times the server's does, so all phones
  // settle on one version. A deleted record stays deleted unless it was changed (or
  // restored from a backup) after the deletion.
  mergeStates(L,S){
    const tomb=new Set([...(L.deletedIds||[]),...(S.deletedIds||[])]);
    const deletedAt=Object.assign({},S.deletedAt);
    for(const [id,t] of Object.entries(L.deletedAt||{}))deletedAt[id]=Math.max(t,deletedAt[id]||0);
    const ts=x=>x.updatedAt||x.createdAt||0;
    const mergeArr=(la,sa)=>{
      const map=new Map();
      for(const x of sa||[])if(x&&x.id)map.set(x.id,x);
      for(const x of la||[])if(x&&x.id&&(!map.has(x.id)||ts(x)>ts(map.get(x.id))))map.set(x.id,x);
      return Array.from(map.values())
        .filter(x=>!tomb.has(x.id)||ts(x)>(deletedAt[x.id]||Infinity))
        .sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)||(a.id<b.id?-1:1)); // newest first
    };
    const lS=L.settings||{},sS=S.settings||{};
    const settings=(lS.updatedAt||0)>(sS.updatedAt||0)?Object.assign({},sS,lS):Object.assign({},lS,sS);
    settings.shopName=brandName(settings.shopName);
    delete settings.admin;
    if(lS.admin)settings.admin=lS.admin; // the login belongs to this device
    return {customers:mergeArr(L.customers,S.customers),orders:mergeArr(L.orders,S.orders),deletedIds:Array.from(tomb).sort(),deletedAt,settings};
  },

  start(){
    this.on=true;
    this.run();
    setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine!==false)this.run(true);},20000);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')this.run(true);});
    window.addEventListener('online',()=>this.run(true));
  },

  // Photos taken without internet are held inside the order itself. Move them to the server
  // when it is reachable; stop at the first failure and try again after a later sync.
  async migratePhotos(){
    if(this._migrating)return;
    const isLocal=it=>it.photo&&it.photo.startsWith('data:');
    if(!Store.orders.some(o=>o.items.some(isLocal)))return;
    this._migrating=true;
    let n=0;
    try{
      outer:
      for(const o of Store.orders.slice()){
        for(const it of o.items.filter(isLocal)){
          const url=await uploadPhotoToServer(it.photo);
          if(url.startsWith('data:'))break outer;
          attachPhoto(it.id,url);n++;
        }
      }
    }finally{this._migrating=false;}
    if(n)toast(plural(n,'photo')+' uploaded');
  },

  // Show what came in from another phone, unless someone is in the middle of typing.
  _refreshView(){
    const el=document.activeElement;
    const typing=el&&el.closest('#viewRoot')&&/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
    if(currentView==='neworder'||currentView==='settings'||modalOpen()||typing){updateBadges();return;}
    const y=window.scrollY;
    renderView(currentView,currentArg);
    window.scrollTo(0,y);
  },
  _setStatus(st,detail){this.status=st;this.detail=detail||'';this.renderStatus();},
  renderStatus(){
    const el=$('syncStatus');if(!el)return;
    el.textContent={
      idle:'Not started',syncing:'Working…',
      ok:'Connected'+(this.lastSync?', last synced '+new Date(this.lastSync).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}):''),
      error:'Problem: '+this.detail,
      unconfigured:'Off. No database on the server, so records stay on this device.'
    }[this.status];
    el.className='money '+(this.status==='ok'?'is-paid':this.status==='error'?'is-due':'');
    el.style.whiteSpace='normal';
  }
};
// Header values can't carry Bengali or other non-Latin letters as they are.
function encodeHeader(s){return /^[\x20-\x7e]*$/.test(s)&&!s.startsWith('utf8:')?s:'utf8:'+encodeURIComponent(s);}

/* ============ SIGN-IN ============ */
const Auth={
  SESSION_KEY:'jewelcraft_session',
  SESSION_TTL:365*86400000, // stays signed in for a year of regular use
  // -> '' when signed in, else the message to show
  async login(user,pass){
    user=user.trim();
    if(!user||!pass)return 'Enter your username and password.';
    let r=null;
    try{r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:user,password:pass})});}catch(_){}
    if(r&&r.status===401)return 'Wrong username or password.';
    if(r&&r.status===429)return 'Too many wrong passwords. Try again in 15 minutes.';
    if(r&&r.ok){
      Store.settings.admin={username:user,password:pass};
      Store.saveLocal();
    }else{
      // server not reachable: accept the login this device last used
      const a=Store.settings.admin;
      if(!a)return 'Can\'t reach the server. The first sign-in on a device needs internet.';
      if(user.toLowerCase()!==a.username.toLowerCase()||pass!==a.password)return 'Can\'t reach the server, and this isn\'t the login last used on this device.';
    }
    this._stamp();
    return '';
  },
  _stamp(){localStorage.setItem(this.SESSION_KEY,JSON.stringify({t:Date.now()}));},
  isAuth(){
    try{
      const s=JSON.parse(localStorage.getItem(this.SESSION_KEY));
      if(!s||!Store.settings.admin||Date.now()-(s.t||0)>this.SESSION_TTL)return false;
      this._stamp();
      return true;
    }catch(e){return false;}
  },
  logout(reason){
    localStorage.removeItem(this.SESSION_KEY);
    if(reason)sessionStorage.setItem('login_note',reason);
    location.reload();
  },
  // The password was changed on another phone. Ask for the new one, but never in the
  // middle of an order: that waits until the form is saved or left.
  expireIfIdle(){
    if(Sync.locked&&currentView!=='neworder'&&!modalOpen())this.logout('The password was changed. Sign in with the new one.');
  }
};

/* ============ ROUTER ============ */
let currentView='dashboard', currentArg=null, viewStack=[];
const VIEWS={
  dashboard:{render:()=>renderDashboard(),wire:()=>wireDashboard()},
  customers:{render:()=>renderCustomers(),wire:()=>wireCustomers()},
  orders:{render:()=>renderOrders(),wire:()=>wireOrders()},
  neworder:{render:id=>renderOrderForm(id),wire:()=>wireOrderForm()},
  orderdetail:{render:id=>renderOrderDetail(id)},
  payments:{render:()=>renderPayments(),wire:()=>wirePayments()},
  deliveries:{render:()=>renderDeliveries()},
  reports:{render:()=>renderReports(),wire:()=>wireReports()},
  settings:{render:()=>renderSettings(),wire:()=>wireSettings()},
  help:{render:()=>renderHelp()}
};
function renderView(view,arg){
  if(!VIEWS[view])view='dashboard';
  currentView=view;currentArg=arg||null;
  const menu=view==='orderdetail'?'orders':view;
  let inTabs=false;
  document.querySelectorAll('[data-view]').forEach(n=>{
    const on=n.dataset.view===menu;
    n.classList.toggle('active',on);
    if(on)n.setAttribute('aria-current','page');else n.removeAttribute('aria-current');
    if(on&&n.closest('.tabbar'))inTabs=true;
  });
  $('moreBtn').classList.toggle('active',!inTabs);
  if(tray3d)tray3d.unmount();
  $('viewRoot').innerHTML=VIEWS[view].render(currentArg);
  if(VIEWS[view].wire)VIEWS[view].wire();
  updateBadges();
  closeMenu();
  window.scrollTo(0,0);
}
function rerender(){const y=window.scrollY;renderView(currentView,currentArg);window.scrollTo(0,y);}
// replace=true swaps the current page instead of adding one, so Back skips it
function navigate(view,arg,replace){
  if(!confirmLeaveDraft())return;
  if(Sync.locked){Auth.logout('The password was changed. Sign in with the new one.');return;}
  const entry={view,arg:arg||null};
  if(replace)viewStack[viewStack.length-1]=entry;else viewStack.push(entry);
  history[replace?'replaceState':'pushState']({view},'');
  renderView(view,arg);
}
function gotoInitial(){
  const go=new URLSearchParams(location.search).get('go');
  const view=VIEWS[go]?go:'dashboard';
  viewStack=[{view:'dashboard',arg:null}];
  history.replaceState({view:'dashboard'},'','/');
  if(view!=='dashboard'){viewStack.push({view,arg:null});history.pushState({view},'');}
  renderView(view);
}
// Leaving a changed order form would silently throw the changes away, so ask first.
let _draftBase='';
function draftText(){syncItemsToDraft();syncOrderInfoToDraft();return JSON.stringify(draft);}
function confirmLeaveDraft(){
  if(currentView!=='neworder'||!draft||draftText()===_draftBase)return true;
  return confirm('Leave without saving this order?');
}
// Back button: first closes an open window or menu, then goes to the previous page.
// On the first page it leaves the app; the sign-in is kept.
window.addEventListener('popstate',()=>{
  if($('app').hidden)return;
  const stay=()=>history.pushState({view:currentView},'');
  if(modalOpen()){closeModal();stay();return;}
  if($('sidebar').classList.contains('open')){closeMenu();stay();return;}
  if(viewStack.length<2)return;
  if(!confirmLeaveDraft()){stay();return;}
  viewStack.pop();
  const prev=viewStack[viewStack.length-1];
  renderView(prev.view,prev.arg);
});

function updateBadges(){
  $('badgeCustomers').textContent=Store.customers.length;
  $('badgeOrders').textContent=Store.orders.length;
  $('badgeDeliveries').textContent=Store.orders.filter(isOpen).length;
  $('notifDot').hidden=!Store.orders.some(o=>isLate(o)||(isOpen(o)&&daysUntil(o.expectedDeliveryDate)===0));
}

/* ============ SHELL ============ */
function closeMenu(){$('sidebar').classList.remove('open');}
function wireShell(){
  document.querySelectorAll('#app [data-view]').forEach(n=>n.addEventListener('click',()=>navigate(n.dataset.view)));
  $('logoutBtn').addEventListener('click',()=>{if(confirm('Sign out on this device?'))Auth.logout();});
  $('moreBtn').addEventListener('click',()=>$('sidebar').classList.toggle('open'));
  $('backdrop').addEventListener('click',closeMenu);
  $('notifBtn').addEventListener('click',()=>navigate('deliveries'));
  $('globalSearch').addEventListener('input',e=>{
    orderSearch=e.target.value.trim();
    if(currentView!=='orders'){if(orderSearch){orderFilter='All';navigate('orders');}}
    else{$('orderSearchInput').value=orderSearch;refreshOrderList();}
  });
}
function wireLogin(){
  const note=sessionStorage.getItem('login_note');
  if(note){$('loginError').textContent=note;sessionStorage.removeItem('login_note');}
  $('passToggle').addEventListener('click',e=>{
    const show=$('loginPass').type==='password';
    $('loginPass').type=show?'text':'password';
    e.currentTarget.textContent=show?'Hide':'Show';
    e.currentTarget.setAttribute('aria-pressed',show);
  });
  $('loginForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const btn=$('loginBtn');
    btn.disabled=true;btn.textContent='Signing in…';$('loginError').textContent='';
    const problem=await Auth.login($('loginUser').value,$('loginPass').value);
    btn.disabled=false;btn.textContent='Sign in';
    if(problem){$('loginError').textContent=problem;if(loginScene)loginScene.nudge();return;}
    $('loginPass').value='';
    showApp();
  });
}
/* 3D gold on the login page and dashboard. Movement can be switched off per device in Settings. */
const Motion={
  KEY:'sjw_3d',lost:0,why:'',
  get on(){return localStorage.getItem(this.KEY)!=='off';},
  set on(v){v?localStorage.removeItem(this.KEY):localStorage.setItem(this.KEY,'off');},
  // Phones may take the graphics card away while the app is in the background: start again, but not for ever.
  again(start){if(++this.lost<=5)setTimeout(start,400);},
  failed(where,e){this.why=e?String(e.message||e).slice(0,160):'This browser has no WebGL2';console.warn('3D '+where+':',this.why);}
};
/* the necklace behind the login form; a drawing stands in where 3D can't run */
let loginScene=null;
async function startLoginScene(){
  let canvas=$('loginScene');
  if(canvas.classList.contains('used')){const c=canvas.cloneNode();c.className='';canvas.replaceWith(c);canvas=c;}
  canvas.classList.add('used');
  let scene=null;
  try{
    const {startLogin}=await import('/login3d.js');
    await Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,1500))]); // the name's size decides where the gold hangs
    if($('loginScreen').hidden)return;
    scene=await startLogin(canvas,$('loginBox'),{still:!Motion.on,lost:()=>{loginScene=null;Motion.again(()=>{if(!$('loginScreen').hidden)startLoginScene();});}});
    if(!scene)Motion.failed('necklace');
  }catch(e){Motion.failed('necklace',e);}
  if(scene&&$('loginScreen').hidden){scene.stop();return;}
  loginScene=scene;
  if(scene)canvas.classList.add('on');
  $('loginScreen').classList.toggle('flat',!scene);
}
function showApp(){
  $('loginScreen').hidden=true;
  if(loginScene){loginScene.stop();loginScene=null;}
  $('app').hidden=false;
  wireShell();
  gotoInitial();
  Sync.start();
}

/* ============ INSTALL AS AN APP ============ */
let installPrompt=null;
function wireInstall(){
  const installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  const isIOS=/iphone|ipad|ipod/i.test(navigator.userAgent)||(/mac/i.test(navigator.platform)&&navigator.maxTouchPoints>1);
  const buttons=document.querySelectorAll('[data-install]');
  const show=on=>buttons.forEach(b=>{b.hidden=!on;});
  show(isIOS&&!installed); // iPhones never offer it by themselves
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;show(true);});
  window.addEventListener('appinstalled',()=>{installPrompt=null;show(false);});
  buttons.forEach(b=>b.addEventListener('click',async()=>{
    if(installPrompt){installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;show(false);return;}
    openModal({title:'Install on iPhone or iPad',body:`<div class="kv"><span>1</span><span style="flex:1;text-align:left">Open this page in Safari and tap the Share button.</span></div>
      <div class="kv"><span>2</span><span style="flex:1;text-align:left">Choose “Add to Home Screen”.</span></div>
      <div class="kv"><span>3</span><span style="flex:1;text-align:left">Tap Add. The app opens from its own icon after that.</span></div>`});
  }));
  if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(e=>console.warn('service worker:',e));
}

document.addEventListener('DOMContentLoaded',()=>{
  Store.load();
  wireLogin();
  wireInstall();
  wirePhotoInputs();
  if(Auth.isAuth())showApp();else startLoginScene();
});

/* ============ CHART (one series, columns) ============ */
// Days for the short ranges, whole weeks for three months.
function buckets(range,valueOf){
  const step=range==='3M'?7:1,n=range==='7D'?7:range==='1M'?30:13;
  const today=new Date();today.setHours(0,0,0,0);
  const at=i=>{const d=new Date(today);d.setDate(d.getDate()-i);return d;};
  const out=[];
  for(let i=n-1;i>=0;i--){
    const from=at(i*step+step-1),to=at(i*step-1);
    const value=Store.orders.reduce((s,o)=>{const d=parseDay(o.orderDate);return d&&d>=from&&d<to?s+valueOf(o):s;},0);
    const name=step===7?fmtDay(from)+' – '+fmtDay(at(i*step)):fmtDay(from);
    const k=n-1-i;
    const label=range==='7D'?from.toLocaleDateString('en-IN',{weekday:'short'}):(range==='1M'?k%7===3:k%3===1)?fmtDay(from):'';
    out.push({name,label,value});
  }
  return out;
}
function niceMax(v){
  if(v<=2)return 2;
  const m=Math.pow(10,Math.floor(Math.log10(v)));
  return [1,2,4,6,8,10].find(k=>k*m>=v)*m;
}
function columnChart(points,fmt,axis){
  const max=niceMax(Math.max(...points.map(p=>p.value)));
  return `<div class="chart" role="img" aria-label="${escapeHtml(points.filter(p=>p.value).map(p=>p.name+': '+fmt(p.value)).join('; ')||'No orders in this period')}">
    <div class="y"><span>${axis(max)}</span><span>${axis(max/2)}</span><span>0</span></div>
    <div class="plot">${points.map(p=>`<div class="col" data-tip="${escapeHtml(p.name+': '+fmt(p.value))}"><i style="height:${(p.value/max*100).toFixed(1)}%"></i></div>`).join('')}</div>
    <div class="x">${points.map(p=>`<span>${p.label}</span>`).join('')}</div>
  </div>`;
}
// Pointing at (or tapping) a column shows its value in the line above the chart.
function wireChart(){
  const plot=document.querySelector('.chart .plot'),read=$('chartRead');
  if(!plot||!read)return;
  const total=read.textContent;
  plot.addEventListener('pointerover',e=>{const c=e.target.closest('.col');if(c)read.textContent=c.dataset.tip;});
  plot.addEventListener('pointerleave',()=>{read.textContent=total;});
}
const rangeSeg=(id,cur)=>`<div class="seg" id="${id}">${[['7D','7 days'],['1M','30 days'],['3M','3 months']].map(([v,l])=>`<button class="${cur===v?'active':''}" data-v="${v}">${l}</button>`).join('')}</div>`;
function wireSeg(id,onPick){
  const seg=$(id);if(!seg)return;
  seg.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    seg.querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b));
    onPick(b.dataset.v);
  });
}

/* ============ DASHBOARD ============ */
let dashRange='1M';
function renderDashboard(){
  const orders=Store.orders,s=Store.settings;
  const sum=(list,f)=>list.reduce((a,o)=>a+(+o[f]||0),0);
  const total=sum(orders,'totalAmount'),got=sum(orders,'advanceAmount'),due=sum(orders,'remainingAmount');
  const late=orders.filter(isLate);
  const next=orders.filter(isOpen).sort(byDelivery).slice(0,5);
  const recent=orders.slice(0,5);
  const points=buckets(dashRange,()=>1);
  const made=points.reduce((a,p)=>a+p.value,0);
  return `<div class="stack">
  <section class="tray" id="tray" data-fill="${total?Math.min(1,Math.max(0,got/total)):1}"><div class="tray-in">
    <div class="tray-due">
      <div class="lbl">Balance to collect</div>
      <div class="big">${fmtMoney(due)}</div>
      <i class="strand" data-piece="strand"><span style="width:${total?Math.min(100,got/total*100).toFixed(1):100}%"></span></i>
      <div class="lbl">${total?`${fmtMoney(got)} received of ${fmtMoney(total)}`:'The strand turns gold as money comes in'}</div>
    </div>
    <div class="tray-rates">
      <div data-turn="coin22"><i data-piece="coin22"></i><span class="lbl">22K per gram</span><b>${fmtMoney(+s.goldRate22k)}</b></div>
      <div data-turn="coin24"><i data-piece="coin24"></i><span class="lbl">24K per gram</span><b>${fmtMoney(+s.goldRate24k)}</b></div>
      <button onclick="openRates()">Update rates</button>
    </div>
    <div class="tray-stages" role="group" aria-label="Orders by stage">
      ${STAGES.map((st,i)=>{const l=orders.filter(o=>o.status===st),p=['bar','making','ring','box'][i];return `<button data-turn="${p}" onclick="showStage('${st}')"><i data-piece="${p}"></i><span><b>${l.length}</b>${st}<small>${fmtMoney(sum(l,'totalAmount'))}</small></span></button>`;}).join('')}
    </div>
  </div></section>
  ${late.length?`<button class="late" onclick="navigate('deliveries')">${icon('alert')}<span>${plural(late.length,'order')} past the delivery date</span>${icon('next')}</button>`:''}
  <div class="cols">
    <div class="stack">
      <section class="card flush">
        <div class="card-head"><h2 class="card-title">Next deliveries</h2><button class="btn btn-plain btn-sm" onclick="navigate('deliveries')">See all</button></div>
        ${next.length?`<ul class="rows">${next.map(o=>smallRow(o,dayBox(o),escapeHtml(dueText(o)),isLate(o))).join('')}</ul>`:empty('Nothing waiting','Open orders appear here by delivery date.')}
      </section>
      <section class="card">
        <div class="card-head"><div><h2 class="card-title">Orders taken</h2><div class="note read" id="chartRead">${plural(made,'order')} in this period</div></div>${rangeSeg('dashSeg',dashRange)}</div>
        ${columnChart(points,v=>plural(v,'order'),v=>v)}
      </section>
    </div>
    <section class="card flush">
      <div class="card-head"><h2 class="card-title">Latest orders</h2><button class="btn btn-plain btn-sm" onclick="navigate('orders')">See all</button></div>
      ${recent.length?`<ul class="rows">${recent.map(o=>smallRow(o,thumb(o),stageTag(o.status))).join('')}</ul>`
        :empty('No orders yet','Take the first one and it will show here.',`<button class="btn btn-main" onclick="navigate('neworder')">${icon('plus')}New order</button>`)}
    </section>
  </div></div>`;
}
function dayBox(o){
  const d=parseDay(o.expectedDeliveryDate);
  return d?`<span class="day ${isLate(o)?'late-day':''}"><b>${d.getDate()}</b><span>${d.toLocaleDateString('en-IN',{month:'short'})}</span></span>`:'<span class="day none">No date</span>';
}
function smallRow(o,lead,under,late){
  return `<li class="row row-small" onclick="navigate('orderdetail','${o.id}')">${lead}
    <div><div class="who"><button>${escapeHtml(o.customerName)}</button></div><div class="sub">${escapeHtml(itemNames(o))}</div><div class="${late?'is-due':'note'}" style="font-size:14px;font-weight:500">${under}</div></div>
    <div class="r"><div class="money ${o.remainingAmount>0?'':'is-paid'}">${o.remainingAmount>0?fmtMoney(o.remainingAmount):'Paid'}</div>${o.remainingAmount>0?'<div class="note">balance</div>':''}</div></li>`;
}
function showStage(s){orderFilter=s;orderSearch='';navigate('orders');}
function wireDashboard(){
  wireSeg('dashSeg',v=>{dashRange=v;rerender();});
  wireChart();
  mountTray();
}
/* the gold pieces on the dashboard, home3d.js; plain text and a bar where 3D can't run */
let tray3d=null; // undefined after a failure
async function mountTray(){
  const el=$('tray');
  if(!el)return;
  if(tray3d===undefined){el.classList.add('flat');return;}
  try{
    if(!tray3d){
      const {createTray}=await import('/home3d.js');
      await Promise.race([document.fonts.load('20px "Rozha One"'),new Promise(r=>setTimeout(r,1500))]); // struck into the coins
      if(!tray3d){
        const made=createTray(!Motion.on);
        made.lost=()=>{made.stop();if(tray3d===made)tray3d=null;const now=$('tray');if(now)now.classList.replace('on','flat');Motion.again(mountTray);};
        tray3d=made;
      }
    }
    if(!el.isConnected)return; // the page has moved on
    const on=await tray3d.mount(el,+el.dataset.fill);
    if(on===undefined)return;
    el.classList.toggle('on',on);el.classList.toggle('flat',!on);
    if(!on){tray3d=undefined;Motion.failed('dashboard');}
  }catch(e){Motion.failed('dashboard',e);tray3d=undefined;el.classList.add('flat');}
}
function setMotion(v){
  Motion.on=v==='on';Motion.why='';
  if(tray3d)tray3d.stop();
  tray3d=null;rerender();
}
function motionNote(){
  if(Motion.why)return 'This device shows the plain version. '+escapeHtml(Motion.why);
  if(!Motion.on)return 'The gold on the login page and dashboard stays still on this device.';
  const i=tray3d&&tray3d.info();
  if(!i||!i.fps)return 'The gold on the login page and dashboard moves. Open the dashboard once to see the speed here.';
  return `${i.frozen?'Too slow to move on this device':`Runs at ${i.fps} frames a second`} (${i.pixels}${i.gentle?', less movement because this device asks for it':''}).`;
}
function openRates(){
  const s=Store.settings;
  openModal({title:'Gold rates',body:`${rateFields(s)}<p class="note" style="margin-top:14px">Gold already received on orders is valued again at the new rate.</p>`,
    footer:`<button class="btn btn-line" onclick="closeModal()">Cancel</button><button class="btn btn-main" onclick="saveGoldRates()">Save rates</button>`});
}
const rateFields=s=>`<div class="form-grid two">
  <div class="form-field"><label for="set_gold22">22K, per gram</label><input type="number" inputmode="decimal" min="0" step="0.01" id="set_gold22" value="${+s.goldRate22k||0}"></div>
  <div class="form-field"><label for="set_gold24">24K, per gram</label><input type="number" inputmode="decimal" min="0" step="0.01" id="set_gold24" value="${+s.goldRate24k||0}"></div>
  <div class="form-field"><label for="set_barWeight">Grams in one bar</label><input type="number" inputmode="decimal" min="0" step="0.001" id="set_barWeight" value="${+s.barWeight||10}"></div>
</div>`;

/* ============ CUSTOMERS ============ */
let customerSearch='';
const searchBox=(id,ph,val)=>`<label class="search">${icon('search')}<input type="search" id="${id}" placeholder="${ph}" aria-label="${ph}" value="${escapeHtml(val)}"></label>`;
function renderCustomers(){
  return `
  <div class="page-head">
    <div><h1 class="page-title">Customers</h1><div class="page-sub">Customers, dealers and shopkeepers</div></div>
    <div class="page-actions"><button class="btn btn-main" onclick="openCustomerForm()">${icon('plus')}Add customer</button></div>
  </div>
  <div class="filter-bar">${searchBox('custSearchInput','Search name, phone or address',customerSearch)}</div>
  <div class="card flush" id="custList">${customerList()}</div>`;
}
function customerList(){
  const q=customerSearch.trim().toLowerCase();
  const list=Store.customers.filter(c=>!q||(c.name+' '+c.phone+' '+c.address+' '+(c.type||'')).toLowerCase().includes(q))
    .sort((a,b)=>String(a.name).localeCompare(String(b.name)));
  if(!list.length)return q?empty('No match','Try part of the name or the phone number.'):empty('No customers yet','Add a customer before taking an order.');
  return `<div class="row row-cust row-head"><span></span><span>Name</span><span>Type</span><span>Phone</span><span>Address</span><span></span></div>
  <ul class="rows">${list.map(c=>{
    const n=Store.orders.filter(o=>o.customerId===c.id).length;
    return `<li class="row row-cust"><span class="avatar">${initial(c.name)}</span>
      <div><div class="who">${escapeHtml(c.name)}</div><div class="sub">${plural(n,'order')}</div></div>
      <div class="c-type"><span class="tag">${escapeHtml(c.type||'Customer')}</span></div>
      <div class="c-phone">${c.phone?`<a href="tel:${escapeHtml(c.phone.replace(/[^+\d]/g,''))}">${escapeHtml(c.phone)}</a>`:'<span class="note">No phone</span>'}</div>
      <div class="c-addr note">${escapeHtml(c.address||'')}</div>
      <div class="acts">
        <button class="btn btn-plain btn-sm" onclick="viewCustomerOrders('${c.id}')">Orders</button>
        <button class="btn btn-icon" aria-label="Edit ${escapeHtml(c.name)}" title="Edit" onclick="openCustomerForm('${c.id}')">${icon('edit')}</button>
        <button class="btn btn-icon" aria-label="Delete ${escapeHtml(c.name)}" title="Delete" onclick="deleteCustomer('${c.id}')">${icon('trash')}</button>
      </div></li>`;
  }).join('')}</ul>`;
}
function wireCustomers(){
  $('custSearchInput').addEventListener('input',e=>{customerSearch=e.target.value;$('custList').innerHTML=customerList();});
}
function openCustomerForm(id,forOrder=false){
  const c=(id&&Store.findCustomer(id))||{name:'',address:'',phone:'',type:'Customer'};
  openModal({
    title:id?'Edit customer':'Add customer',
    body:`<form id="custForm" onsubmit="saveCustomer(event,'${id||''}',${forOrder?1:0});return false">
      <div class="form-grid">
        <div class="form-field full"><label for="cf_name">Name <span class="req">*</span></label><input type="text" id="cf_name" name="name" required value="${escapeHtml(c.name)}"></div>
        <div class="form-field"><label for="cf_phone">Phone</label><input type="tel" id="cf_phone" name="phone" value="${escapeHtml(c.phone)}"></div>
        <div class="form-field"><label for="cf_type">Type</label>
          <select id="cf_type" name="type">${['Customer','Dealer','Shopkeeper'].map(t=>`<option ${c.type===t?'selected':''}>${t}</option>`).join('')}</select>
        </div>
        <div class="form-field full"><label for="cf_address">Address</label><textarea id="cf_address" name="address">${escapeHtml(c.address)}</textarea></div>
      </div>
    </form>`,
    footer:`<button type="button" class="btn btn-line" onclick="closeModal()">Cancel</button><button type="submit" form="custForm" class="btn btn-main">Save customer</button>`
  });
  $('cf_name').focus();
}
function saveCustomer(e,id,forOrder){
  const f=e.target;
  const data={name:f.elements.name.value.trim(),phone:f.elements.phone.value.trim(),type:f.elements.type.value,address:f.elements.address.value.trim()};
  if(!data.name){toast('Enter the customer\'s name','error');return;}
  if(id)Store.updateCustomer(id,data);
  else{data.id=uid('CUST');Store.addCustomer(data);}
  toast('Customer saved');
  closeModal();
  if(forOrder)selectCustomerInOrderForm(id||data.id);
  else rerender();
}
function deleteCustomer(id){
  const c=Store.findCustomer(id);if(!c)return;
  const n=Store.orders.filter(o=>o.customerId===id).length;
  if(!confirm(`Delete "${c.name}"?${n?` Their ${plural(n,'order')} will be kept.`:''}`))return;
  Store.deleteCustomer(id);toast('Customer deleted');rerender();
}
function viewCustomerOrders(id){
  const c=Store.findCustomer(id);if(!c)return;
  orderSearch=c.name;orderFilter='All';navigate('orders');
}

/* ============ ORDERS ============ */
let orderSearch='',orderFilter='All';
function renderOrders(){
  return `
  <div class="page-head">
    <div><h1 class="page-title">Orders</h1></div>
  </div>
  <div class="filter-bar order-filter">
    ${searchBox('orderSearchInput','Search order, customer, phone or item',orderSearch)}
    <div class="seg" id="orderSeg">${['All',...STAGES].map(s=>`<button class="${orderFilter===s?'active':''}" data-v="${s}">${s}</button>`).join('')}</div>
  </div>
  <div class="card flush" id="orderList">${orderList()}</div>`;
}
function orderList(){
  const q=orderSearch.trim().toLowerCase();
  const list=Store.orders.filter(o=>(orderFilter==='All'||o.status===orderFilter)
    &&(!q||(o.id+' '+o.customerName+' '+o.customerPhone+' '+itemNames(o)).toLowerCase().includes(q)));
  if(!list.length)return Store.orders.length
    ?empty('No matching orders','Try another word or stage.')
    :empty('No orders yet','',`<button class="btn btn-main" onclick="navigate('neworder')">${icon('plus')}New order</button>`);
  return `<div class="row row-order row-head"><span></span><span>Customer and items</span><span>Delivery</span><span>Stage</span><span class="r">Balance</span><span class="c-acts" style="width:120px"></span></div>
  <ul class="rows">${list.map(o=>`<li class="row row-order" onclick="navigate('orderdetail','${o.id}')">
    ${thumb(o)}
    <div class="c-who"><div class="who"><button>${escapeHtml(o.customerName)}</button></div><div class="sub">${escapeHtml(itemNames(o))}</div></div>
    <div class="c-when"><span class="${isLate(o)?'is-due':''}" style="font-weight:500">${isOpen(o)?dueText(o):fmtDate(o.expectedDeliveryDate)}</span><div class="sub">${o.id}</div></div>
    <div class="c-stage">${stageTag(o.status)}</div>
    <div class="c-bal r"><span class="money ${o.remainingAmount>0?'':'is-paid'}">${o.remainingAmount>0?fmtMoney(o.remainingAmount):'Paid'}</span></div>
    <div class="acts" onclick="event.stopPropagation()">
      <button class="btn btn-icon" title="Edit" aria-label="Edit order" onclick="navigate('neworder','${o.id}')">${icon('edit')}</button>
      <button class="btn btn-icon" title="Print receipt" aria-label="Print receipt" onclick="printReceipt('${o.id}')">${icon('print')}</button>
      <button class="btn btn-icon" title="Delete" aria-label="Delete order" onclick="deleteOrder('${o.id}')">${icon('trash')}</button>
    </div></li>`).join('')}</ul>`;
}
function refreshOrderList(){$('orderList').innerHTML=orderList();}
function wireOrders(){
  // wide screens search from the top bar, phones from the box above the list
  $('globalSearch').value=orderSearch;
  $('orderSearchInput').addEventListener('input',e=>{orderSearch=e.target.value;refreshOrderList();});
  wireSeg('orderSeg',v=>{orderFilter=v;refreshOrderList();});
}
function deleteOrder(id){
  const o=Store.findOrder(id);if(!o)return;
  if(!confirm(`Delete order ${o.id} for "${o.customerName}"? This can't be undone.`))return;
  Store.deleteOrder(id);toast('Order deleted');
  if(currentView==='orderdetail')navigate('orders',null,true);else rerender();
}

/* ============ MONEY AND GOLD ============ */
// Payment entries:
//   cash : {id,method:'cash',amount,date}
//   gold : {id,method:'gold',amount(=its value),goldUnit('gm'|'bar'),goldWeight,goldPurity('22k'|'24k'),date}
// order.advanceAmount = cash + value of the gold received
let PE_SRC=null;   // what the payment editor edits: the order form's draft, or payDraft
let payDraft=null; // working copy behind the Edit payment window, so Cancel changes nothing

function goldGrams(unit,qty){return (+qty||0)*(unit==='bar'?(+Store.settings.barWeight||10):1);}
function goldValueOf(unit,qty,purity){return goldGrams(unit,qty)*(+(purity==='24k'?Store.settings.goldRate24k:Store.settings.goldRate22k)||0);}
function paymentsTotal(payments){return (payments||[]).reduce((s,p)=>s+(+p.amount||0),0);}
function recomputeOrderPayment(o){
  (o.payments||[]).forEach(p=>{if(p.method==='gold')p.amount=goldValueOf(p.goldUnit,p.goldWeight,p.goldPurity);});
  o.advanceAmount=paymentsTotal(o.payments);
  o.remainingAmount=Math.max(0,(+o.totalAmount||0)-o.advanceAmount);
}
function orderCashTotal(o){return paymentsTotal((o.payments||[]).filter(p=>p.method==='cash'));}
function orderGoldEntries(o){return (o.payments||[]).filter(p=>p.method==='gold');}
function orderGoldValue(o){return paymentsTotal(orderGoldEntries(o));}
function goldGramsIn(orders,purity){
  return orders.reduce((s,o)=>s+orderGoldEntries(o).filter(p=>!purity||(p.goldPurity||'22k')===purity).reduce((a,p)=>a+goldGrams(p.goldUnit,p.goldWeight),0),0);
}
const fmtGrams=g=>(+g.toFixed(3)).toLocaleString('en-IN')+' g';
function fmtGoldSummary(o){
  return orderGoldEntries(o).map(p=>(p.goldUnit==='bar'?plural(+p.goldWeight||0,'bar'):fmtGrams(+p.goldWeight||0))+' '+(p.goldPurity||'22k').toUpperCase()).join(' + ');
}

function renderPaymentsEditor(){
  const pays=(PE_SRC&&PE_SRC.payments)||[];
  if(!pays.length)return `<p class="note" style="padding:4px 0 12px">Nothing received yet. Add cash or gold when the customer gives it.</p>`;
  const opt=(v,l,cur)=>`<option value="${v}" ${v===cur?'selected':''}>${l}</option>`;
  return pays.map((p,i)=>{
    const f=(name)=>`id="pay_${i}_${name}" data-pay-idx="${i}" data-pay-field="${name}"`;
    const head=(tag)=>`<div class="pay-head"><span class="tag ${p.method}">${tag}</span><span class="note">${fmtDate(p.date)}</span><button type="button" class="btn btn-icon" title="Remove" aria-label="Remove payment" onclick="removePayment(${i})">${icon('trash')}</button></div>`;
    if(p.method==='gold')return `<div class="pay-row gold">${head('Gold')}
      <div class="gold-grid">
        <div class="form-field"><label for="pay_${i}_goldWeight">Quantity</label><input type="number" inputmode="decimal" min="0" step="0.001" ${f('goldWeight')} value="${p.goldWeight||''}"></div>
        <div class="form-field"><label for="pay_${i}_goldUnit">Unit</label><select ${f('goldUnit')}>${opt('gm','Gram',p.goldUnit||'gm')}${opt('bar','Bar',p.goldUnit)}</select></div>
        <div class="form-field"><label for="pay_${i}_goldPurity">Purity</label><select ${f('goldPurity')}>${opt('22k','22K',p.goldPurity||'22k')}${opt('24k','24K',p.goldPurity)}</select></div>
        <div class="form-field"><label for="pay_${i}_val">Value</label><input type="text" id="pay_${i}_val" readonly data-pay-val="${i}" value="${fmtMoney(p.amount)}"></div>
      </div></div>`;
    return `<div class="pay-row">${head('Cash')}
      <div class="form-field"><label for="pay_${i}_amount">Amount</label><input type="number" inputmode="decimal" min="0" step="0.01" ${f('amount')} value="${p.amount||''}"></div></div>`;
  }).join('');
}
// The payment block used by both the order form and the Edit payment window.
const paymentSection=src=>`
  <div class="card-head" style="margin:20px 0 12px"><h3 class="card-title" style="font-size:16px">Received so far</h3>
    <div class="page-actions" style="width:auto"><button type="button" class="btn btn-line btn-sm" onclick="addPayment('cash')">${icon('plus')}Cash</button><button type="button" class="btn btn-gold btn-sm" onclick="addPayment('gold')">${icon('plus')}Gold</button></div></div>
  <div id="paymentsContainer">${renderPaymentsEditor()}</div>
  <div class="form-grid two">
    <div class="form-field"><label for="pe_advance">Received</label><output id="pe_advance" class="is-paid">${fmtMoney(src.advanceAmount)}</output></div>
    <div class="form-field"><label for="pe_remaining">Balance</label><output id="pe_remaining" class="is-due">${fmtMoney(src.remainingAmount)}</output></div>
  </div>`;
function readPaymentInputs(){
  if(!PE_SRC)return;
  document.querySelectorAll('#paymentsContainer [data-pay-idx]').forEach(el=>{
    const p=PE_SRC.payments&&PE_SRC.payments[+el.dataset.payIdx],f=el.dataset.payField;
    if(p)p[f]=f==='amount'||f==='goldWeight'?Math.max(0,parseFloat(el.value)||0):el.value;
  });
  recomputeOrderPayment(PE_SRC);
}
function wirePaymentsEditor(){
  const pc=$('paymentsContainer');
  const update=()=>{readPaymentInputs();updatePaymentsTotals();};
  pc.addEventListener('input',update);
  pc.addEventListener('change',update);
}
function updatePaymentsTotals(){
  recomputeOrderPayment(PE_SRC);
  $('pe_advance').textContent=fmtMoney(PE_SRC.advanceAmount);
  $('pe_remaining').textContent=fmtMoney(PE_SRC.remainingAmount);
  document.querySelectorAll('[data-pay-val]').forEach(el=>{const p=PE_SRC.payments[+el.dataset.payVal];if(p)el.value=fmtMoney(p.amount);});
}
function addPayment(method){
  readPaymentInputs();
  const p={id:uid('PAY'),method,amount:0,date:todayStr()};
  if(method==='gold')Object.assign(p,{goldUnit:'gm',goldWeight:0,goldPurity:'22k'});
  PE_SRC.payments.push(p);
  refreshPayments();
  const last=$(`pay_${PE_SRC.payments.length-1}_${method==='gold'?'goldWeight':'amount'}`);
  if(last)last.focus();
}
function removePayment(i){if(!confirm('Remove this payment?'))return;readPaymentInputs();PE_SRC.payments.splice(i,1);refreshPayments();}
function refreshPayments(){$('paymentsContainer').innerHTML=renderPaymentsEditor();updatePaymentsTotals();}

/* ============ ORDER FORM ============ */
let draft=null;
let _editOrderId=null;
const newItem=()=>({id:uid('ITEM'),name:'',photo:'',designDescription:'',weight:''});

function customerOptions(){
  return `<option value="">${Store.customers.length?'Choose a customer':'No customers yet'}</option>`+Store.customers.slice().sort((a,b)=>String(a.name).localeCompare(String(b.name)))
    .map(c=>`<option value="${c.id}" ${c.id===draft.customerId?'selected':''}>${escapeHtml(c.name)}${c.phone?' — '+escapeHtml(c.phone):''}</option>`).join('');
}
function customerBox(){
  if(!draft.customerId)return '';
  return `<div class="who-box"><span class="avatar" style="background:#fff">${initial(draft.customerName)}</span><div><b>${escapeHtml(draft.customerName)}</b><div class="note">${escapeHtml([draft.customerPhone,draft.customerAddress].filter(Boolean).join(' · ')||'No phone or address')}</div></div></div>`;
}
function setDraftCustomer(id){
  const c=Store.findCustomer(id);
  Object.assign(draft,{customerId:c?c.id:'',customerName:c?c.name:'',customerPhone:c?c.phone:'',customerAddress:c?c.address:''});
  $('custInfoBox').innerHTML=customerBox();
}
function selectCustomerInOrderForm(id){
  if(!draft||!$('of_customer'))return;
  setDraftCustomer(id);
  $('of_customer').innerHTML=customerOptions();
}
function renderOrderForm(id){
  const o=id&&Store.findOrder(id);
  if(id&&!o){draft=null;return missingOrder();}
  _editOrderId=id||null;
  draft=o?JSON.parse(JSON.stringify(o)):{
    customerId:'',customerName:'',customerPhone:'',customerAddress:'',items:[newItem()],
    orderDate:todayStr(),expectedDeliveryDate:'',totalAmount:0,advanceAmount:0,remainingAmount:0,payments:[],status:'Pending',notes:''
  };
  PE_SRC=draft;
  const back=id?`navigate('orderdetail','${id}',true)`:`navigate('orders',null,true)`;
  return `
  <div class="page-head"><div><h1 class="page-title">${id?'Edit order':'New order'}</h1>${id?`<div class="page-sub">${id}</div>`:''}</div></div>
  <div class="stack">
    <section class="card">
      <h2 class="card-title">Customer</h2>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">
        <div class="form-field" style="flex:1 1 240px"><label for="of_customer">Name <span class="req">*</span></label><select id="of_customer">${customerOptions()}</select></div>
        <button type="button" class="btn btn-line" style="min-height:46px" onclick="openCustomerForm(null,true)">${icon('plus')}Add new</button>
      </div>
      <div id="custInfoBox">${customerBox()}</div>
    </section>
    <section class="card">
      <h2 class="card-title">Items</h2>
      <div class="items-list" id="itemsContainer">${renderItems()}</div>
      <button type="button" class="btn btn-line btn-wide" style="margin-top:14px" onclick="addItem()">${icon('plus')}Add another item</button>
    </section>
    <section class="card">
      <h2 class="card-title">Dates and payment</h2>
      <div class="form-grid two">
        <div class="form-field"><label for="of_orderDate">Order date <span class="req">*</span></label><input type="date" id="of_orderDate" value="${draft.orderDate||todayStr()}"></div>
        <div class="form-field"><label for="of_deliveryDate">Delivery date</label><input type="date" id="of_deliveryDate" value="${draft.expectedDeliveryDate||''}"></div>
        <div class="form-field"><label for="of_status">Stage</label><select id="of_status">${STAGES.map(s=>`<option ${draft.status===s?'selected':''}>${s}</option>`).join('')}</select></div>
        <div class="form-field"><label for="of_total">Total price <span class="req">*</span></label><input type="number" inputmode="decimal" id="of_total" min="0" step="0.01" value="${draft.totalAmount||''}"></div>
      </div>
      ${paymentSection(draft)}
      <div class="form-field" style="margin-top:16px"><label for="of_notes">Notes</label><textarea id="of_notes">${escapeHtml(draft.notes||'')}</textarea></div>
    </section>
    <div class="savebar"><button class="btn btn-line" onclick="${back}">Cancel</button><button class="btn btn-main" onclick="saveOrder()">Save order</button></div>
  </div>`;
}
function renderItems(){
  return draft.items.map((it,i)=>{
    const f=name=>`id="it_${i}_${name}" data-item-idx="${i}" data-field="${name}"`;
    return `<div class="item-card">
      <div class="item-card-head"><h4>Item ${i+1}</h4>${draft.items.length>1?`<button type="button" class="btn btn-icon" title="Remove" aria-label="Remove item ${i+1}" onclick="removeItem(${i})">${icon('trash')}</button>`:''}</div>
      <div class="item-row">
        <div>
          <div class="item-photo">${it.photo?`<img src="${escapeHtml(photoSrc(it.photo))}" alt="Item ${i+1}">`:icon('image')+'No photo'}</div>
          <div class="photo-btns">
            <button type="button" class="btn btn-line btn-sm" onclick="capturePhoto(${i},'cameraInput')">${icon('camera')}Camera</button>
            <button type="button" class="btn btn-line btn-sm" onclick="capturePhoto(${i},'fileInput')">${icon('upload')}Gallery</button>
            ${it.photo?`<button type="button" class="btn btn-danger btn-sm" onclick="removePhoto(${i})">Remove</button>`:''}
          </div>
        </div>
        <div class="form-grid two" style="align-content:start">
          <div class="form-field"><label for="it_${i}_name">Item</label><input ${f('name')} value="${escapeHtml(it.name)}" placeholder="Gold necklace"></div>
          <div class="form-field"><label for="it_${i}_weight">Weight</label><input ${f('weight')} value="${escapeHtml(it.weight)}" placeholder="22.5 g"></div>
          <div class="form-field full"><label for="it_${i}_designDescription">Design</label><textarea ${f('designDescription')} placeholder="Pattern, size, stones, finish">${escapeHtml(it.designDescription||'')}</textarea></div>
        </div>
      </div>
    </div>`;
  }).join('');
}
function wireOrderForm(){
  if(!draft)return;
  $('of_customer').addEventListener('change',e=>setDraftCustomer(e.target.value));
  $('of_total').addEventListener('input',e=>{draft.totalAmount=parseFloat(e.target.value)||0;updatePaymentsTotals();});
  wirePaymentsEditor();
  _draftBase=draftText();
}
function addItem(){syncItemsToDraft();draft.items.push(newItem());refreshItems();$(`it_${draft.items.length-1}_name`).focus();}
function removeItem(i){
  if(!confirm('Remove this item?'))return;
  syncItemsToDraft();draft.items.splice(i,1);refreshItems();
}
function removePhoto(i){syncItemsToDraft();draft.items[i].photo='';refreshItems();}
function refreshItems(){$('itemsContainer').innerHTML=renderItems();}
function syncItemsToDraft(){
  document.querySelectorAll('#itemsContainer [data-item-idx]').forEach(el=>{
    const it=draft.items[+el.dataset.itemIdx];if(it)it[el.dataset.field]=el.value;
  });
}
function syncOrderInfoToDraft(){
  draft.orderDate=$('of_orderDate').value;
  draft.expectedDeliveryDate=$('of_deliveryDate').value;
  draft.status=$('of_status').value;
  draft.totalAmount=parseFloat($('of_total').value)||0;
  draft.notes=$('of_notes').value;
  readPaymentInputs();
}

/* ---------- photos ---------- */
let _photoTarget=null; // the draft item the next picked photo belongs to
const _photoUploads=new Set(); // saveOrder() waits for these
function capturePhoto(i,inputId){syncItemsToDraft();_photoTarget=draft.items[i];$(inputId).value='';$(inputId).click();}
function wirePhotoInputs(){
  const pick=e=>{
    const file=e.target.files[0],item=_photoTarget;
    if(!file||!item)return;
    if(!file.type.startsWith('image/')){toast('Choose a photo','error');return;}
    resizeImage(file,dataUrl=>{
      const p=uploadPhotoToServer(dataUrl).then(url=>{
        if(draft&&draft.items.includes(item)){
          item.photo=url;
          if($('itemsContainer')){syncItemsToDraft();refreshItems();}
        }else attachPhoto(item.id,url); // the order was saved while the photo was still uploading
        if(url.startsWith('data:'))toast('Photo kept on this phone. It uploads when the server is reachable.','info');
      });
      _photoUploads.add(p);
      p.finally(()=>_photoUploads.delete(p));
    });
  };
  $('fileInput').addEventListener('change',pick);
  $('cameraInput').addEventListener('change',pick);
}
// Puts a finished upload on an already saved order.
function attachPhoto(itemId,url){
  const o=Store.orders.find(x=>x.items.some(it=>it.id===itemId));if(!o)return;
  o.items.find(it=>it.id===itemId).photo=url;
  Store.updateOrder(o.id,{});
  if(currentView==='orderdetail'&&currentArg===o.id&&!modalOpen())rerender();
}
// Old records may hold a full http:// address of the former FTP host. The file name at its
// end is all /api/photo needs.
function photoSrc(p){
  if(/^https?:\/\//i.test(p)){
    try{
      const n=new URL(p).pathname.split('/').filter(Boolean).pop();
      if(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(n))return '/api/photo?n='+encodeURIComponent(n);
    }catch(_){}
  }
  return p;
}
// Returns the photo's address on the server, or the photo itself if it couldn't be sent
// (Sync.migratePhotos sends it later).
async function uploadPhotoToServer(dataUrl){
  try{
    const filename='jc_'+Date.now()+'_'+Math.random().toString(36).slice(2,8);
    const r=await fetch('/api/upload',{method:'POST',headers:Sync._headers(),body:JSON.stringify({filename,dataUrl})});
    const j=await r.json();
    if(r.ok&&j.url)return j.url;
    console.warn('photo upload refused:',r.status,j.error);
  }catch(e){console.warn('photo upload failed:',e);}
  return dataUrl;
}
function resizeImage(file,cb,maxDim=900,quality=0.72){
  const url=URL.createObjectURL(file);
  const img=new Image();
  img.onload=()=>{
    const k=Math.min(1,maxDim/Math.max(img.width,img.height));
    const c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(img.width*k));c.height=Math.max(1,Math.round(img.height*k));
    const g=c.getContext('2d');
    g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height); // see-through PNGs would turn black
    g.drawImage(img,0,0,c.width,c.height);
    URL.revokeObjectURL(url);
    cb(c.toDataURL('image/jpeg',quality));
  };
  img.onerror=()=>{URL.revokeObjectURL(url);toast('This photo can\'t be opened','error');};
  img.src=url;
}

let _savingOrder=false;
async function saveOrder(){
  if(_savingOrder)return;
  _savingOrder=true;
  try{
    if(_photoUploads.size){
      toast('Finishing photo upload…','info');
      await Promise.race([Promise.allSettled(Array.from(_photoUploads)),new Promise(r=>setTimeout(r,8000))]);
    }
    syncItemsToDraft();syncOrderInfoToDraft();
    const fail=(msg,id)=>{toast(msg,'error');const el=$(id);if(el){el.focus();el.scrollIntoView({block:'center'});}};
    if(!draft.customerId)return fail('Choose a customer','of_customer');
    const items=draft.items.filter(it=>it.name||it.weight||it.designDescription||it.photo);
    if(!items.length)return fail('Fill in at least one item','it_0_name');
    if(!draft.orderDate)return fail('Enter the order date','of_orderDate');
    if(!(draft.totalAmount>0))return fail('Enter the total price','of_total');
    draft.items=items;
    draft.payments=draft.payments.filter(p=>+p.amount>0||+p.goldWeight>0);
    recomputeOrderPayment(draft);
    const c=Store.findCustomer(draft.customerId);
    if(c)Object.assign(draft,{customerName:c.name,customerPhone:c.phone,customerAddress:c.address});
    const saved=draft,id=_editOrderId||uid('ORD');
    if(Store.findOrder(id))Store.updateOrder(id,saved);
    else{saved.id=id;Store.addOrder(saved);}
    draft=null;_editOrderId=null;PE_SRC=null;
    toast('Order saved');
    Sync.push(true); // straight away, so the other phones see it within their next check
    navigate('orderdetail',id,true);
  }finally{_savingOrder=false;}
}

/* ============ ORDER DETAIL ============ */
const missingOrder=()=>`<div class="card">${empty('Order not found','It may have been deleted on another phone.',`<button class="btn btn-main" onclick="navigate('orders',null,true)">See all orders</button>`)}</div>`;
const kv=(k,v,cls='')=>`<div class="kv ${cls}"><span>${k}</span><span>${v}</span></div>`;
function renderOrderDetail(id){
  const o=Store.findOrder(id);
  if(!o)return missingOrder();
  const paid=o.totalAmount?Math.min(100,o.advanceAmount/o.totalAmount*100):0;
  return `
  <div class="page-head">
    <div><h1 class="page-title">${escapeHtml(o.customerName)}</h1><div class="page-sub">${o.id}</div></div>
    <div class="page-actions">
      <button class="btn btn-line" onclick="navigate('neworder','${o.id}')">${icon('edit')}Edit</button>
      <button class="btn btn-main" onclick="printReceipt('${o.id}')">${icon('print')}Receipt</button>
    </div>
  </div>
  <div class="stepper" role="group" aria-label="Stage">${STAGES.map(s=>`<button class="${stageClass(s)} ${o.status===s?'on':''}" aria-pressed="${o.status===s}" onclick="updateOrderStatus('${o.id}','${s}')">${s}</button>`).join('')}</div>
  <div class="cols">
    <section class="card">
      <h2 class="card-title">${plural(o.items.length,'item')}</h2>
      ${o.items.map((it,i)=>`<div class="piece">
        <button class="photo-cell" aria-label="Open photo" onclick="openPhotoViewer('${o.id}',${i})">${it.photo?`<img src="${escapeHtml(photoSrc(it.photo))}" alt="${escapeHtml(it.name)}">`:icon('image')}</button>
        <div><h4>${escapeHtml(it.name||'Item '+(i+1))}</h4>${it.weight?`<span class="tag" style="margin-top:4px">${escapeHtml(it.weight)}</span>`:''}${it.designDescription?`<p>${escapeHtml(it.designDescription)}</p>`:''}</div>
      </div>`).join('')}
    </section>
    <div class="stack">
      <section class="card">
        <h2 class="card-title">Payment</h2>
        ${kv('Total price',fmtMoney(o.totalAmount))}
        ${orderCashTotal(o)>0?kv('Cash received',fmtMoney(orderCashTotal(o))):''}
        ${orderGoldEntries(o).length?kv('Gold received',`<span class="is-gold">${escapeHtml(fmtGoldSummary(o))}</span><br><span class="note">worth ${fmtMoney(orderGoldValue(o))}</span>`):''}
        ${kv('Balance',`<span class="${o.remainingAmount>0?'is-due':'is-paid'}">${o.remainingAmount>0?fmtMoney(o.remainingAmount):'Paid in full'}</span>`,'total')}
        <div class="paidbar"><span style="width:${paid}%"></span>${paid<100?'<span style="flex:1"></span>':''}</div>
        <button class="btn btn-line btn-wide" style="margin-top:10px" onclick="openPaymentModal('${o.id}')">Add or edit payment</button>
      </section>
      <section class="card">
        <h2 class="card-title">Details</h2>
        ${kv('Delivery',`<span class="${isLate(o)?'is-due':''}">${fmtDate(o.expectedDeliveryDate)}${isOpen(o)&&o.expectedDeliveryDate?'<br>'+dueText(o):''}</span>`)}
        ${kv('Ordered',fmtDate(o.orderDate))}
        ${kv('Phone',o.customerPhone?`<a href="tel:${escapeHtml(o.customerPhone.replace(/[^+\d]/g,''))}">${escapeHtml(o.customerPhone)}</a>`:'—')}
        ${o.customerAddress?kv('Address',escapeHtml(o.customerAddress)):''}
        ${o.notes?kv('Notes',escapeHtml(o.notes)):''}
      </section>
      <button class="btn btn-danger" onclick="deleteOrder('${o.id}')">${icon('trash')}Delete order</button>
    </div>
  </div>`;
}
function updateOrderStatus(id,status){
  const o=Store.findOrder(id);if(!o||o.status===status)return;
  Store.updateOrder(id,{status});
  toast('Moved to '+status);
  rerender();
}
function openPaymentModal(id){
  const o=Store.findOrder(id);if(!o)return;
  payDraft={totalAmount:+o.totalAmount||0,payments:JSON.parse(JSON.stringify(o.payments||[]))};
  PE_SRC=payDraft;
  recomputeOrderPayment(payDraft);
  openModal({
    title:'Payment for '+o.customerName,
    body:`<div class="form-field"><label for="pm_total">Total price</label><input type="number" inputmode="decimal" id="pm_total" min="0" step="0.01" value="${payDraft.totalAmount}"></div>${paymentSection(payDraft)}`,
    footer:`<button class="btn btn-line" onclick="closeModal()">Cancel</button><button class="btn btn-main" onclick="savePayment('${id}')">Save payment</button>`
  });
  $('pm_total').addEventListener('input',e=>{payDraft.totalAmount=parseFloat(e.target.value)||0;updatePaymentsTotals();});
  wirePaymentsEditor();
}
function savePayment(id){
  readPaymentInputs();
  payDraft.payments=payDraft.payments.filter(p=>+p.amount>0||+p.goldWeight>0);
  recomputeOrderPayment(payDraft);
  Store.updateOrder(id,payDraft);
  payDraft=null;PE_SRC=null;
  toast('Payment saved');closeModal();rerender();
}
function openPhotoViewer(orderId,i){
  const o=Store.findOrder(orderId),it=o&&o.items[i];if(!it||!it.photo)return;
  openModal({title:it.name||'Item '+(i+1),size:'lg',body:`<img src="${escapeHtml(photoSrc(it.photo))}" style="width:100%;border-radius:12px" alt="${escapeHtml(it.name)}">`});
}

/* ============ PAYMENTS ============ */
let payFilter='due';
function renderPayments(){
  const orders=Store.orders;
  const sum=f=>orders.reduce((a,o)=>a+(+o[f]||0),0);
  const g22=goldGramsIn(orders,'22k'),g24=goldGramsIn(orders,'24k');
  const list=orders.filter(o=>payFilter==='due'?o.remainingAmount>0:payFilter==='paid'?o.remainingAmount<=0:payFilter==='gold'?orderGoldEntries(o).length:true);
  const tabs=[['due','To collect'],['paid','Paid in full'],['gold','Gold received'],['all','All']];
  return `
  <div class="page-head"><div><h1 class="page-title">Payments</h1><div class="page-sub">Cash and gold received against each order</div></div></div>
  <div class="stack">
    <div class="cols">
      <section class="card">
        ${kv('Balance to collect',`<span class="is-due">${fmtMoney(sum('remainingAmount'))}</span>`,'total')}
        ${kv('Received',fmtMoney(sum('advanceAmount')))}
        ${kv('All orders',fmtMoney(sum('totalAmount')))}
      </section>
      <section class="card" style="background:var(--gold-soft);border-color:#EBD6A6">
        ${kv('Gold received',`<span class="is-gold">${fmtGrams(g22+g24)}</span>`,'total')}
        ${kv('22K',fmtGrams(g22))}
        ${kv('24K',fmtGrams(g24))}
      </section>
    </div>
    <div>
      <div class="filter-bar"><div class="seg" id="paySeg">${tabs.map(([v,l])=>`<button class="${payFilter===v?'active':''}" data-v="${v}">${l}</button>`).join('')}</div></div>
      <div class="card flush">
        ${list.length?`<div class="row row-pay row-head"><span>Customer</span><span class="r">Total</span><span class="r">Received</span><span>Gold</span><span class="r">Balance</span><span></span></div>
        <ul class="rows">${list.map(o=>`<li class="row row-pay">
          <div class="c-who"><div class="who"><button onclick="navigate('orderdetail','${o.id}')">${escapeHtml(o.customerName)}</button></div><div class="sub">${o.id}</div></div>
          <div class="r money" data-l="Total">${fmtMoney(o.totalAmount)}</div>
          <div class="r money is-paid" data-l="Received">${fmtMoney(o.advanceAmount)}</div>
          <div class="c-gold is-gold">${escapeHtml(fmtGoldSummary(o))}</div>
          <div class="r money ${o.remainingAmount>0?'is-due':'is-paid'}" data-l="Balance">${fmtMoney(o.remainingAmount)}</div>
          <div class="acts"><button class="btn btn-icon" title="Edit payment" aria-label="Edit payment for ${escapeHtml(o.customerName)}" onclick="openPaymentModal('${o.id}')">${icon('edit')}</button></div>
        </li>`).join('')}</ul>`:empty(payFilter==='due'?'Nothing to collect':'No orders here','')}
      </div>
    </div>
  </div>`;
}
function wirePayments(){wireSeg('paySeg',v=>{payFilter=v;rerender();});}

/* ============ DELIVERIES ============ */
function renderDeliveries(){
  const open=Store.orders.filter(isOpen).sort(byDelivery);
  const d=o=>daysUntil(o.expectedDeliveryDate);
  const row=o=>`<li class="row row-order row-deliver" onclick="navigate('orderdetail','${o.id}')">
    <span class="thumb">${dayBox(o)}</span>
    <div class="c-who"><div class="who"><button>${escapeHtml(o.customerName)}</button></div><div class="sub">${escapeHtml(itemNames(o))}</div></div>
    <div class="c-when"><span class="${isLate(o)?'is-due':''}" style="font-weight:500">${dueText(o)}</span><div class="sub">${o.status}</div></div>
    <div class="c-bal r"><span class="money ${o.remainingAmount>0?'':'is-paid'}">${o.remainingAmount>0?fmtMoney(o.remainingAmount):'Paid'}</span></div>
    <div class="c-stage" onclick="event.stopPropagation()"><button class="btn btn-sm ${o.status==='Ready'?'btn-main':'btn-line'}" onclick="updateOrderStatus('${o.id}','Delivered')">Mark delivered</button></div>
  </li>`;
  const block=(title,list)=>list.length?`<section class="card flush"><div class="card-head"><h2 class="card-title">${title}</h2><span class="note">${plural(list.length,'order')}</span></div><ul class="rows">${list.map(row).join('')}</ul></section>`:'';
  return `
  <div class="page-head"><div><h1 class="page-title">Deliveries</h1><div class="page-sub">Orders still to hand over</div></div></div>
  <div class="stack">${open.length?
    block('Late',open.filter(isLate))
    +block('Next 7 days',open.filter(o=>d(o)!==null&&d(o)>=0&&d(o)<=7))
    +block('Later',open.filter(o=>d(o)!==null&&d(o)>7))
    +block('No date set',open.filter(o=>d(o)===null))
    :`<div class="card">${empty('Everything is delivered','New orders appear here until you mark them delivered.')}</div>`}</div>`;
}

/* ============ REPORTS ============ */
let repRange='3M';
function renderReports(){
  const orders=Store.orders;
  const total=orders.reduce((s,o)=>s+(+o.totalAmount||0),0);
  const points=buckets(repRange,o=>+o.totalAmount||0);
  const inRange=points.reduce((a,p)=>a+p.value,0);
  const byCust=new Map();
  orders.forEach(o=>{
    const k=o.customerId||o.customerName,c=byCust.get(k)||{name:o.customerName,n:0,total:0};
    c.n++;c.total+=+o.totalAmount||0;byCust.set(k,c);
  });
  const top=Array.from(byCust.values()).sort((a,b)=>b.total-a.total).slice(0,5);
  const most=Math.max(1,...STAGES.map(s=>orders.filter(o=>o.status===s).length));
  return `
  <div class="page-head"><div><h1 class="page-title">Reports</h1></div></div>
  <div class="stack">
    <section class="card">
      <div class="card-head"><div><h2 class="card-title">Order value</h2><div class="note read" id="chartRead">${fmtMoney(inRange)} in this period</div></div>${rangeSeg('repSeg',repRange)}</div>
      ${columnChart(points,fmtMoney,fmtShort)}
    </section>
    <div class="cols">
      <section class="card flush">
        <div class="card-head"><h2 class="card-title">Biggest customers</h2></div>
        ${top.length?`<ul class="rows">${top.map(c=>`<li class="row" style="grid-template-columns:40px minmax(0,1fr) auto;cursor:default"><span class="avatar">${initial(c.name)}</span><div><div class="who">${escapeHtml(c.name)}</div><div class="sub">${plural(c.n,'order')}</div></div><span class="money">${fmtMoney(c.total)}</span></li>`).join('')}</ul>`:empty('No orders yet','')}
      </section>
      <div class="stack">
        <section class="card"><h2 class="card-title">Orders by stage</h2>
          ${STAGES.map(s=>{const l=orders.filter(o=>o.status===s);return `<div class="hbar ${stageClass(s)}" ${stageClass(s)?'':'style="--c:var(--pending)"'}><span>${s}</span><div class="track"><i style="width:${l.length/most*100}%"></i></div><b>${l.length}</b><small>${fmtMoney(l.reduce((a,o)=>a+(+o.totalAmount||0),0))}</small></div>`;}).join('')}
        </section>
        <section class="card"><h2 class="card-title">Totals</h2>
          ${kv('Orders',orders.length)}${kv('Items',orders.reduce((s,o)=>s+o.items.length,0))}${kv('Customers',Store.customers.length)}
          ${kv('Order value',fmtMoney(total))}${kv('Average order',fmtMoney(orders.length?Math.round(total/orders.length):0))}
        </section>
      </div>
    </div>
  </div>`;
}
function wireReports(){wireSeg('repSeg',v=>{repRange=v;rerender();});wireChart();}

/* ============ SETTINGS ============ */
function renderSettings(){
  const s=Store.settings,a=s.admin||{username:''};
  const field=(id,label,val,attrs='')=>`<div class="form-field"><label for="${id}">${label}</label><input id="${id}" value="${escapeHtml(val||'')}" ${attrs}></div>`;
  return `
  <div class="page-head"><div><h1 class="page-title">Settings</h1></div></div>
  <div class="cols">
    <div class="stack">
      <section class="card"><h2 class="card-title">Shop details on the receipt</h2>
        <div class="form-grid">
          <div class="full">${field('set_shopName','Shop name',s.shopName)}</div>
          ${field('set_shopPhone','Phone',s.shopPhone,'type="tel"')}
          ${field('set_currency','Currency symbol',s.currencySymbol,'maxlength="3"')}
          <div class="form-field full"><label for="set_shopAddress">Address</label><textarea id="set_shopAddress">${escapeHtml(s.shopAddress||'')}</textarea></div>
        </div>
        <div class="form-actions"><button class="btn btn-main" onclick="saveSettings()">Save shop details</button></div>
      </section>
      <section class="card"><h2 class="card-title">Gold rates</h2>
        ${rateFields(s)}
        <p class="note" style="margin-top:12px">Used for gold taken as payment. Gold already received is valued again at the new rate.</p>
        <div class="form-actions"><button class="btn btn-main" onclick="saveGoldRates()">Save rates</button></div>
      </section>
      <section class="card"><h2 class="card-title">Username and password</h2>
        <div class="form-grid">
          ${field('set_user','Username',a.username,'autocapitalize="none" autocomplete="username"')}
          ${field('set_pass','New password','','type="password" autocomplete="new-password" placeholder="Leave empty to keep it"')}
        </div>
        <p class="note" style="margin-top:12px">Your other phones will ask for the new password.</p>
        <div class="form-actions"><button class="btn btn-main" onclick="saveAdmin()">Save login</button></div>
      </section>
    </div>
    <div class="stack">
      <section class="card"><h2 class="card-title">Sync between phones</h2>
        <div id="syncStatus" role="status"></div>
        <button class="btn btn-line btn-wide" style="margin-top:14px" onclick="Sync.run()">${icon('sync')}Sync now</button>
        <h2 class="card-title" style="margin:20px 0 6px">Photos</h2>
        <div id="photoStorageStatus" class="note">Checking…</div>
      </section>
      <section class="card"><h2 class="card-title">3D movement</h2>
        <div class="seg" id="motionSeg"><button class="${Motion.on?'active':''}" data-v="on">On</button><button class="${Motion.on?'':'active'}" data-v="off">Off</button></div>
        <p class="note" style="margin-top:12px">${motionNote()}</p>
      </section>
      <section class="card"><h2 class="card-title">Backup</h2>
        <p class="note" style="margin-bottom:14px">${plural(Store.orders.length,'order')} and ${plural(Store.customers.length,'customer')} on this device. The backup file holds the records; photos stay on the server.</p>
        <div class="stack" style="gap:10px">
          <button class="btn btn-line" onclick="exportData()">Download backup</button>
          <button class="btn btn-line" onclick="$('importInput').click()">Restore from a backup</button>
          <button class="btn btn-danger" onclick="clearAllData()">Delete all records</button>
        </div>
        <input type="file" id="importInput" accept="application/json,.json" hidden>
      </section>
    </div>
  </div>`;
}
function wireSettings(){
  wireSeg('motionSeg',setMotion);
  $('importInput').addEventListener('change',e=>{if(e.target.files[0])importData(e.target.files[0]);});
  Sync.renderStatus();
  checkPhotoStorage();
}
async function checkPhotoStorage(){
  let txt='Can\'t reach the server. New photos stay on this phone until it is back.';
  try{
    const j=await (await fetch('/api/photo')).json();
    txt=!j.configured?'Kept on this device only. No database on the server.':j.connected?'Saved on the server.':'Problem: '+(j.error||'server storage is not answering');
  }catch(_){}
  const el=$('photoStorageStatus');if(el)el.textContent=txt;
}
function saveSettings(){
  Store.updateSettings({
    shopName:$('set_shopName').value.trim()||APP_NAME,
    shopPhone:$('set_shopPhone').value.trim(),
    shopAddress:$('set_shopAddress').value.trim(),
    currencySymbol:$('set_currency').value.trim()||'₹'
  });
  toast('Shop details saved');
}
function saveGoldRates(){
  const num=id=>Math.max(0,parseFloat($(id).value)||0);
  Object.assign(Store.settings,{goldRate22k:num('set_gold22'),goldRate24k:num('set_gold24'),barWeight:num('set_barWeight')||10});
  Store.orders.filter(o=>orderGoldEntries(o).length).forEach(o=>{recomputeOrderPayment(o);o.updatedAt=Date.now();});
  Store.updateSettings({});
  toast('Gold rates saved');
  if(modalOpen()){closeModal();rerender();}
}
async function saveAdmin(){
  const username=$('set_user').value.trim(),pass=$('set_pass').value;
  if(!username){toast('Enter a username','error');return;}
  if(pass&&pass.length<6){toast('The password needs at least 6 characters','error');return;}
  const password=pass||Sync.password();
  let r;
  try{r=await fetch('/api/login',{method:'PUT',headers:Sync._headers(),body:JSON.stringify({username,password})});}
  catch(_){toast('Can\'t reach the server. The login was not changed.','error');return;}
  if(!r.ok){
    const j=await r.json().catch(()=>({}));
    toast(r.status===503?'The login can only be changed when the server has a database.':'The login was not changed. '+(j.message||j.error||''),'error');
    return;
  }
  Store.settings.admin={username,password};
  Store.saveLocal();
  $('set_pass').value='';
  toast('Login changed');
}
function exportData(){
  const url=URL.createObjectURL(new Blob([JSON.stringify(Sync._shared(Store.data),null,2)],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url;a.download='sarkar-jwellery-backup-'+todayStr()+'.json';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast('Backup downloaded');
}
async function importData(file){
  let d;
  try{d=JSON.parse(await file.text());if(!Array.isArray(d.customers)||!Array.isArray(d.orders))throw 0;}
  catch(_){toast('This is not a backup file','error');return;}
  $('importInput').value='';
  if(!confirm(`Restore ${plural(d.orders.length,'order')} and ${plural(d.customers.length,'customer')}? The records on this device are replaced by the backup.`))return;
  const now=Date.now();
  [...d.customers,...d.orders].forEach(x=>{x.updatedAt=now;}); // newest, so the backup wins over the server's copy
  d.settings=Object.assign({},d.settings,{admin:Store.settings.admin,updatedAt:now}); // keep the current login
  Store.data=d;Store.migrate();Store.save();
  toast('Backup restored');navigate('dashboard');
}
function clearAllData(){
  if(!confirm('Delete ALL customers and orders?'))return;
  if(!confirm('This also deletes them from the server and every other phone. Download a backup first if you may need them. Delete everything?'))return;
  const d=Store.data;
  [...d.customers,...d.orders].forEach(x=>Store._bury(x.id));
  d.customers=[];d.orders=[];
  Store.save();
  toast('All records deleted');navigate('dashboard');
}

/* ============ HELP ============ */
function renderHelp(){
  const steps=[
    ['Add the customer','Customers → Add customer. You can also add one while writing an order.'],
    ['Take the order','Tap New. Choose the customer, add each item with its weight, design and photo.'],
    ['Record the advance','Add cash or gold. Gold is valued at the 22K or 24K rate, so keep the rates up to date from the dashboard.'],
    ['Give a receipt','Open the order and tap Receipt to print it or save it as PDF.'],
    ['Move it along','Open the order and tap its stage: Pending, In Progress, Ready, Delivered.'],
    ['Hand it over','Deliveries lists what is late and what is due next. Tap Delivered when it is collected.']
  ];
  return `
  <div class="page-head"><div><h1 class="page-title">Help</h1></div></div>
  <div class="cols">
    <section class="card"><h2 class="card-title">From order to delivery</h2>
      ${steps.map(([t,d])=>`<div class="piece" style="grid-template-columns:minmax(0,1fr)"><div><h4>${t}</h4><p>${d}</p></div></div>`).join('')}
    </section>
    <section class="card"><h2 class="card-title">Good to know</h2>
      <div class="piece" style="grid-template-columns:minmax(0,1fr)"><div><h4>No internet</h4><p>Keep working. Orders are saved on the phone and sent when the internet is back.</p></div></div>
      <div class="piece" style="grid-template-columns:minmax(0,1fr)"><div><h4>More than one phone</h4><p>Sign in with the same login. New orders reach the other phones in about 20 seconds.</p></div></div>
      <div class="piece" style="grid-template-columns:minmax(0,1fr)"><div><h4>Install the app</h4><p>Android: open the menu and tap Install app. iPhone: in Safari, tap Share, then Add to Home Screen.</p></div></div>
      <div class="piece" style="grid-template-columns:minmax(0,1fr)"><div><h4>Backup</h4><p>Settings → Download backup saves every order and customer in one file.</p></div></div>
    </section>
  </div>`;
}

/* ============ RECEIPT ============ */
async function printReceipt(id){
  const o=Store.findOrder(id);if(!o)return;
  const s=Store.settings,area=$('printArea');
  const sum=(k,v)=>`<tr><td>${k}</td><td>${v}</td></tr>`;
  area.innerHTML=`<div class="slip">
    <header>
      <div class="shop"><img src="/icons/icon.svg" alt=""><div><b>${escapeHtml(s.shopName||APP_NAME)}</b>${escapeHtml([s.shopAddress,s.shopPhone].filter(Boolean).join(' · '))}</div></div>
      <div class="no"><h5>Job card and receipt</h5><b>${o.id}</b></div>
    </header>
    <div class="two">
      <div><h5>Customer</h5><b>${escapeHtml(o.customerName)}</b><br>${escapeHtml(o.customerPhone||'')}<br>${escapeHtml(o.customerAddress||'')}</div>
      <div><h5>Order</h5>Ordered: <b>${fmtDate(o.orderDate)}</b><br>Delivery: <b>${fmtDate(o.expectedDeliveryDate)}</b><br>Stage: <b>${escapeHtml(o.status)}</b></div>
    </div>
    <table><thead><tr><th style="width:32px">#</th><th style="width:100px">Photo</th><th>Item</th><th>Design</th><th style="width:80px">Weight</th></tr></thead>
      <tbody>${o.items.map((it,i)=>`<tr><td>${i+1}</td><td>${it.photo?`<img src="${escapeHtml(photoSrc(it.photo))}" alt="">`:''}</td><td><b>${escapeHtml(it.name||'—')}</b></td><td>${escapeHtml(it.designDescription||'')}</td><td>${escapeHtml(it.weight||'—')}</td></tr>`).join('')}</tbody></table>
    <table class="sum">
      ${sum('Total price',fmtMoney(o.totalAmount))}
      ${orderCashTotal(o)>0?sum('Cash received',fmtMoney(orderCashTotal(o))):''}
      ${orderGoldEntries(o).length?sum('Gold received, '+escapeHtml(fmtGoldSummary(o)),fmtMoney(orderGoldValue(o))):''}
      ${sum('Balance',fmtMoney(o.remainingAmount))}
    </table>
    ${o.notes?`<p><b>Notes:</b> ${escapeHtml(o.notes)}</p>`:''}
    <div class="sign"><div>Customer</div><div>For ${escapeHtml(s.shopName||APP_NAME)}</div></div>
    <p style="margin-top:18px;color:#857578">Printed ${nowStr()}</p>
  </div>`;
  // photos must be loaded before the print window opens, but don't wait forever for one
  await Promise.race([Promise.allSettled([...area.querySelectorAll('img')].map(i=>i.decode())),new Promise(r=>setTimeout(r,4000))]);
  window.print();
}
