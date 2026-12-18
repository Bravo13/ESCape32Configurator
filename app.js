(() => {
  'use strict';
  const C=EscConfig, $=id=>document.getElementById(id);
  const icons=(root=document)=>root.querySelectorAll('i[data-i]').forEach(i=>i.innerHTML=Art.icon(i.dataset.i));
  const icon=k=>'<i>'+Art.icon(k)+'</i>';
  const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cacheKey='esc32.17.single';
  function loadDraft(){
    const read=key=>{
      try{return C.importProfile(JSON.parse(localStorage.getItem(key)))}catch{return null}
    };
    const saved=read(cacheKey);
    if(saved)return saved;
    // Only migrate an unambiguous draft. Keep all earlier storage entries intact.
    const old=['S1','S2','S4'].map(id=>read('esc32.17.'+id)).filter(Boolean);
    return old.length&&old.every(c=>!C.changed(c,old[0]).length)?old[0]:null;
  }
  const cached=loadDraft();
  let draft=cached||{...C.defaults},base={...draft};
  let origin=cached?'Local draft':'Factory defaults';
  let section='motor',link=null,info=null,mode='direct',uart=1,busy=false;
  let error='',timer,readyAt=0,uncertain=false;
  const changes=()=>C.changed(base,draft);
  const time=()=>new Date().toLocaleTimeString('en-GB',{hour12:false});
  const logs=[];
  const record=text=>{
    logs.push(time()+'  '+text);
    if(logs.length>150)logs.shift();
    $('foot').textContent=text.startsWith('RX ')?text.split(' · ').slice(0,2).join(' · '):text;
  };
  const toast=message=>{
    $('toast').textContent=message;$('toast').hidden=false;clearTimeout(timer);
    timer=setTimeout(()=>$('toast').hidden=true,3800);
  };
  function persist(){
    try{localStorage.setItem(cacheKey,JSON.stringify(C.profile(draft)))}catch{}
  }
  const modal=$('modal');
  function popup(title,content,actions=[]){
    $('modalTitle').textContent=title;
    $('content').innerHTML=content;$('buttons').replaceChildren();
    for(const [label,fn,primary] of actions){
      const b=document.createElement('button');
      b.textContent=label;if(primary)b.className='primary';
      b.onclick=()=>{modal.close();if(fn)fn()};$('buttons').append(b);
    }
    $('buttons').hidden=!actions.length;
    if(!modal.open)modal.showModal();
    modal.scrollTop=0;
  }
  $('x').onclick=()=>modal.close();
  const cancel=['Cancel'];
  function requireTick(){
    const b=$('buttons').lastElementChild;
    b.disabled=true;$('consent').onchange=e=>b.disabled=!e.target.checked;
  }
  function table(from,to){
    const rows=C.changed(from,to);
    if(!rows.length)return '<p>All values match.</p>';
    return '<table><thead><tr><th>Setting</th><th>Current</th><th>New</th></tr></thead><tbody>'+
      rows.map(k=>`<tr><td><code>${k}</code></td><td>${esc(C.display(k,from[k]))}</td><td>${esc(C.display(k,to[k]))}</td></tr>`).join('')+'</tbody></table>';
  }
  function head(){
    const n=changes().length,bad=Object.keys(C.validate(draft));
    $('meta').textContent='FLYCOLOR3 · rev17.3  /  '+(info?'Read from ESC':origin);
    $('state').textContent=link?(mode==='fc'?'FC · UART'+uart:'USB–UART'):'Offline';
    $('transport').textContent=$('state').textContent;
    $('temperature').textContent=info?.temp!=null?info.temp+' °C':'—';
    $('rpm').textContent=info?String(info.rpm):'—';
    $('sample').textContent=info?'Last read at '+info.readAt:'Read the ESC to see its last reported values.';
    $('state').className=link?'live':'';
    $('connect').innerHTML=icon('plug')+(link?'Disconnect':'Connect');
    $('connect').className=link?'':'primary';
    $('connect').disabled=busy;
    $('read').disabled=busy||!link;
    $('save').disabled=busy||!link||!info||!n||bad.length>0||uncertain;
    $('save').innerHTML=icon('save')+'Write ESC'+(n?' · '+n:'');
    $('undo').hidden=!n;$('undo').disabled=busy;
    $('review').textContent=n?'Review changes ('+n+')':'No changes';
    $('review').disabled=!n||busy;
    $('notice').className=error||bad.length||uncertain?'warn':'';
    let t=error;
    if(!t&&bad.length) t=bad.map(k=>k+' · '+C.validate(draft)[k]).join(' / ');
    if(!t&&!link)t='Editing a local draft. Connect an ESC to read its settings.';
    if(!t&&link&&!info)t='Power on the ESC, wait at least 2 seconds, then select Read ESC.';
    if(!t&&info)t='CLI active · '+(mode==='fc'?'ArduPilot / UART'+uart:'USB–UART')+' · Ready';
    if(uncertain)t+=' Flash state unknown. Power cycle the ESC, reconnect and read it again.';
    $('notice').innerHTML=icon('info')+'<span>'+esc(t)+'</span><button id="wire">Wiring '+icon('next')+'</button>';
    $('wire').onclick=()=>connection(true);
    $('files').querySelectorAll('button').forEach(b=>b.disabled=busy);
    $('guide').disabled=busy;$('log').disabled=busy;
    $('tabs').querySelectorAll('button').forEach(b=>{
      b.className=section===b.dataset.section?'active':'';
      b.querySelector('span').className=changes().some(k=>C.byKey[k].section===b.dataset.section)?'change':'';
    });
  }
  const groups={
    motor:[['Rotation','rotor',['revdir','damp','brushed']],['Commutation','pulse',['timing','freq_min','freq_max']],['Sine startup','bolt',['sine_range','sine_power']]],
    power:[['Duty cycle limits','dial',['duty_min','duty_max']],['Acceleration','bolt',['duty_spup','duty_ramp','duty_rate']]],
    throttle:[['Throttle control','sliders',['throt_mode','throt_rev','throt_ztc','throt_cal']],['Braking','dial',['duty_drag','duty_lock','throt_brk'],'Braking can raise the supply voltage. Check the power supply before running the motor.'],['PWM range','pulse',['throt_min','throt_mid','throt_max']]],
    limits:[['Motor protection','shield',['arm','prot_stall','prot_temp']],['Battery protection','bolt',['prot_volt','prot_cells','prot_curr']]],
    telemetry:[['Telemetry output','pulse',['telem_poles','telem_mode','telem_phid']],['Sensor calibration','sliders',['telem_volt','telem_curr'],'B-CUBE voltage readings can be inaccurate. Check them against an independent measurement.']],
    other:[['Volume','sliders',['volume','beacon']],['Read-only settings','chip',C.fields.filter(f=>f.fixed).map(f=>f.key),'These settings are locked for FLYCOLOR3. Input mode 0 supports DShot. The startup sound is left unchanged.']]
  };
  function row(k){
    const f=C.byKey[k],v=draft[k],hint=f.hint?`<button class="hint" data-hint="${k}" title="${esc(f.hint)}" aria-label="About ${k}">?</button>`:'';
    const label=`<div class="label"><strong>${f.label}</strong>${hint}<code>${k}</code></div>`;
    if(k==='revdir')return `<div class="motor" id="row-revdir">${Art.motor(v)}<div>${label}<div class="segments">${['Normal','Reverse'].map((x,i)=>`<button data-rev="${i}" aria-pressed="${v===i}" class="${v===i?'active':''}">${x}</button>`).join('')}</div><p>Depends on phase wiring</p><div class="explain" hidden>${f.hint}</div></div></div>`;
    let widget='',slider='';
    const attr=`data-key="${k}" aria-label="${f.label}"`;
    if(f.fixed)widget='<code>'+esc(v)+'</code>';
    else if(f.toggle)widget=`<label class="switch"><input type="checkbox" role="switch" ${attr} ${v?'checked':''}><b></b></label>`;
    else if(f.options)widget=`<select ${attr}>${f.options.map((o,i)=>`<option value="${i}" ${v===i?'selected':''}>${o}</option>`).join('')}</select>`;
    else{
      const [lo,hi]=C.limits(f,draft),min=f.off?0:lo;
      const units=['timing','prot_volt','duty_rate'].includes(k);
      const disabled=hi===lo?'disabled':'';
      widget=`<span class="num" id="v-${k}">${units?C.display(k,v):''}</span><input type="number" min="${min}" max="${hi}" step="${f.step}" value="${v??''}" ${attr} ${disabled}><small>${units?'CLI':f.unit}</small>`;
      if(!disabled)slider=`<input type="range" data-range="${k}" aria-label="${f.label} · slider" min="${min}" max="${hi}" step="${f.step}" value="${v}" style="--at:${100*(v-min)/(hi-min)}%">`;
    }
    return `<div class="row" id="row-${k}">${label}<div class="value">${widget}</div>${slider}<div class="explain" hidden>${f.hint}</div></div>`;
  }
  function mark(){
    const delta=changes();
    for(const f of C.fields)$('row-'+f.key)?.classList.toggle('dirty',delta.includes(f.key));
    head();
  }
  function edit(k,v){
    if(busy)return;
    draft[k]=v;error='';
    if(k==='telem_mode'){
      const [lo,hi]=C.limits(C.byKey.telem_phid,draft);
      draft.telem_phid=Math.min(hi,Math.max(lo,draft.telem_phid));
    }
    persist();
  }
  function render(){
    $('settings').innerHTML=groups[section].map(([title,ic,keys,hint],i)=>{
      const pair=i===2&&section==='motor';
      return `<section class="card ${pair?'full':''}"><div class="cardhead">${icon(ic)}<h3>${title}</h3>${i===0&&section==='motor'?'<span class="pill">'+esc(draft.telem_poles)+' poles</span>':''}</div>
        ${pair?'<div class="pair">':''}${keys.map(row).join('')}${pair?'</div>':''}${hint?'<p class="note">'+hint+'</p>':''}</section>`;
    }).join('');
    const all=sel=>$('settings').querySelectorAll(sel);
    all('[data-hint]').forEach(b=>b.onclick=()=>{const x=$('row-'+b.dataset.hint).querySelector('.explain');x.hidden=!x.hidden});
    all('[data-rev]').forEach(b=>b.onclick=()=>{edit('revdir',Number(b.dataset.rev));render()});
    all('[data-key],[data-range]').forEach(el=>{
      el.oninput=()=>{
        const k=el.dataset.range||el.dataset.key,f=C.byKey[k];
        let v=el.type==='checkbox'?Number(el.checked):el.value===''?null:Number(el.value);
        if(el.type==='range'&&f.off&&v>0&&v<f.min) v=v>=f.min/2?f.min:0;
        edit(k,v);
        if(f.options){render();return}
        const area=$('row-'+k),sl=area.querySelector('[type=range]');
        if(sl){
          if(el===sl)area.querySelector('[type=number]').value=v;
          sl.value=v??0;sl.style.setProperty('--at',100*(sl.value-sl.min)/(sl.max-sl.min)+'%');
        }
        if(['timing','prot_volt','duty_rate'].includes(k))$('v-'+k).textContent=C.display(k,v);
        mark();
      };
    });
    $('settings').inert=busy;
    mark();
  }
  function stage(values,origin){
    const c=C.profile(values).settings;
    popup(origin,table(draft,c)+'<p class="note">This updates the draft only. Use Write ESC to save it to the controller.</p>',
      [cancel,['Apply to draft',()=>{draft=c;error='';persist();render();record(origin)},true]]);
  }
  $('tabs').innerHTML=C.sections.map(([key,name,i])=>`<button data-section="${key}">${icon(i)}${name}<span></span></button>`).join('');
  $('tabs').querySelectorAll('button').forEach(b=>b.onclick=()=>{section=b.dataset.section;render()});
  $('undo').onclick=()=>{draft={...base};persist();error='';render();record('Changes discarded')};
  $('review').onclick=()=>popup('Review changes',table(base,draft),[['Close']]);
  $('defaults').onclick=()=>stage(C.defaults,'Factory defaults');
  $('export').onclick=()=>{
    try{
      const data=C.profile(draft),a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
      a.download='FLYCOLOR3-rev17.3.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
    }catch(e){toast(e.message)}
  };
  $('load').onclick=()=>$('file').click();
  $('file').onchange=async e=>{
    const file=e.target.files[0]; e.target.value='';
    if(!file)return;
    try{
      if(file.size>32768)throw Error('File exceeds 32 KB');
      const c=C.importProfile(JSON.parse(await file.text()));
      stage(c,'Import JSON');
    }catch(err){toast(err.message)}
  };
  $('log').onclick=()=>{
    popup('Session log','<pre id="sessionLog">'+esc(logs.join('\n'))+'</pre>',[['Close']]);
    $('sessionLog').scrollTop=$('sessionLog').scrollHeight;
  };
  function guide(type){
    const url='https://github.com/neoxic/ESCape32/wiki/Configuration#cli-command-line-interface';
    return `<div class="warnbox">Remove all propellers. Disconnect power before changing wires. Disconnect the ESC signal from the flight controller motor output.</div>
      <ol><li>${type==='fc'?'Experimental UART bridge. Connect a disarmed ArduPilot controller via USB and close Mission Planner. Use a spare UART with MAVLink SERIAL_CONTROL. A disabled UART may have inactive pins on ArduPlane 4.7.2. Motor outputs do not support this connection.':'Use a USB–UART adapter with 3.3 V logic. Close any other app using its serial port.'}</li>
      <li>Connect ground and use the <a href="${url}" target="_blank" rel="noopener">ESCape32 single-wire circuit</a> between TX, RX and the ESC signal. Power the ESC separately.</li>
      <li>Open the port first. Keep the signal high while powering on the ESC. Wait at least 2 seconds, then select <b>Read ESC</b>.</li></ol>
      <p class="note">${type==='fc'?'Restart the controller after disconnecting to restore its UART settings.':'USB–UART · 38,400 baud · 8N1 · LF'} Keep throttle at zero.</p>`;
  }
  function connection(help=false){
    let selected=mode,port=uart;
    function show(){
      popup(help?'Connection guide':'Connect ESC',
        '<div class="segments"><button id="direct">USB–UART</button><button id="fc">ArduPilot UART</button></div>'+
        (selected==='fc'?'<select id="uart" aria-label="UART">'+[1,2,3,4,5,6].map(v=>`<option value="${v}" ${port===v?'selected':''}>SERIAL${v} · UART${v}</option>`).join('')+'</select>':'')+
        guide(selected)+(help?'':'<label><input id="consent" type="checkbox">Propellers removed, ESC disconnected from the motor output, serial port available</label>'),
        help?[['Close']]:[cancel,['Select port',()=>openLink(selected,port),true]]);
      $(selected).className='active';
      for(const key of ['direct','fc'])$(key).onclick=()=>{selected=key;show()};
      if($('uart'))$('uart').onchange=e=>port=Number(e.target.value);
      if(!help)requireTick();
    }
    show();
  }
  $('guide').onclick=()=>connection(true);
  function working(on){busy=on;$('settings').inert=on;head()}
  async function closeLink(reason=''){
    const old=link;
    link=null;info=null;readyAt=0;
    if(old)await old.close();
    origin='Local draft';
    error=reason;record(reason||'Port closed');render();
  }
  async function openLink(type,port){
    if(!navigator.serial||!window.isSecureContext){
      error='Web Serial is required. Open the app in desktop Chrome or Edge using localhost.';head();return;
    }
    working(true);
    try{
      const serial=await navigator.serial.requestPort();
      mode=type;uart=port;
      const current=new EscLink.Link(serial,mode,uart,record,msg=>{
        if(link===current)void closeLink(msg);
      });
      link=current;
      await current.open();current.guard();
      error='';uncertain=false;readyAt=Date.now()+2100;
      record('Port open. Ready to read.');
    }catch(e){await closeLink(e.name==='NotFoundError'?'Port selection canceled':e.message)}
    finally{working(false)}
  }
  $('connect').onclick=async()=>{
    if(!link)return connection();
    working(true);await closeLink();working(false);
  };
  function received(data,keep){
    info={...data.info,readAt:time()};base={...data.values};
    if(!keep)draft={...data.values};
    origin='ESC snapshot';error='';persist();render();
  }
  async function read(keep=false){
    const l=link;if(!l)return;
    working(true);info=null;
    try{
      record('Waiting for ESC reply…');
      if(Date.now()<readyAt)await new Promise(r=>setTimeout(r,readyAt-Date.now()));
      const data=await l.read();
      if(l!==link)return;
      received(data,keep);record('Read '+data.info.target+' · rev'+data.info.rev);
    }catch(e){error=e.message;record(error)}
    finally{working(false)}
  }
  $('read').onclick=()=>{
    if(uncertain)return toast('Disconnect and power cycle the ESC first');
    if(changes().length||(!info&&C.changed(draft,C.defaults).length))
      popup('Read ESC','<p>Keep your draft to compare it with the ESC, or replace it with the settings read from the ESC?</p>',
        [['Keep draft',()=>read(true)],['Replace draft',()=>read(false),true]]);
    else void read();
  };
  $('save').onclick=()=>{
    const l=link, desired={...draft},before={...base};
    if(!l||!info||busy||uncertain||Object.keys(C.validate(desired)).length)return;
    const caution=desired.brushed||!desired.arm||desired.throt_mode!==0?'Check the motor type, arming protection and throttle mode. ':'';
    popup('Write settings to ESC',
      '<p>FLYCOLOR3 · rev17.3</p>'+table(before,desired)+
      '<div class="warnbox">'+caution+'This writes to ESC flash. Keep power connected until verification finishes.</div><label><input type="checkbox" id="consent">I checked the connected ESC. The propellers are off and the motor is stopped.</label>',
      [cancel,['Write to flash',async()=>{
        if(l!==link||busy)return;
        working(true);
        try{
          record('Checking ESC settings before writing…');
          const data=await l.apply(before,desired);
          if(link!==l)return;
          received(data,false);record('Write verified');toast('Saved and verified');
        }catch(e){uncertain=true;info=null;error=e.message;record(error)}
        finally{working(false)}
      },true]]);
    requireTick();
  };
  window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue=''}});
  window.addEventListener('pagehide',()=>link?.close());
  $('board').innerHTML=Art.board();icons();render();record('Local draft · FLYCOLOR3');
})();
