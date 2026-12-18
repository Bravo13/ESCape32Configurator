(() => {
  'use strict';
  const C=EscConfig, $=id=>document.getElementById(id);
  const icons=(root=document)=>root.querySelectorAll('i[data-i]').forEach(i=>i.innerHTML=Art.icon(i.dataset.i));
  const icon=k=>'<i>'+Art.icon(k)+'</i>';
  const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let soundInput='',tempo='',octave=0;
  let previewVolume=10,autoPlay=false,previewAllowed=false;
  function clearPreview(){autoPlay=false;previewAllowed=false;previewVolume=10}
  const preserveSound=(values,from)=>Object.hasOwn(from,'music')?{...values,music:from.music}:values;
  const cacheKey=id=>'esc32.draft.'+id.target+'.'+id.rev;
  function loadDraft(id){
    const read=key=>{
      try{return C.importSettings(JSON.parse(localStorage.getItem(key)),id)}catch{return null}
    };
    return read(cacheKey(id))||read('esc32.17.single');
  }
  let identity=null,reason='',savedDraft=null;
  let draft={},base={},origin='Waiting for ESC';
  const title=id=>id.target+' · rev'+id.rev;
  const editable=()=>!!identity&&!reason;
  let section='motor',link=null,info=null,mode='direct',uart=1,busy=false;
  let error='',timer,readyAt=0,uncertain=false;
  const changes=()=>editable()?C.changed(base,draft):[];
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
    if(!editable()||Object.keys(C.validate(draft,base)).length)return;
    try{localStorage.setItem(cacheKey(identity),JSON.stringify(C.settingsFile(draft,identity)))}catch{}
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
    const n=changes().length,errors=editable()?C.validate(draft,base):{},bad=Object.keys(errors);
    $('target').textContent=identity?.target||'ESCape32';
    $('revision').textContent=identity?'rev'+identity.rev:'AUTO';
    $('hardware').textContent=identity?Object.keys(base).length+' reported settings':'Automatic target detection';
    $('meta').textContent=identity?title(identity)+'  /  '+(reason?'Read only':info?(n?'Edited draft':'Read from ESC'):origin):'Read a connected ESC or open a saved JSON file.';
    $('state').textContent=link?(mode==='fc'?'FC · UART'+uart:'USB–UART'):'Offline';
    $('transport').textContent=$('state').textContent;
    $('temperature').textContent=info?.temp!=null?info.temp+' °C':'—';
    $('rpm').textContent=info?.rpm!=null?String(info.rpm):'—';
    $('sample').textContent=info?'Last read at '+info.readAt:'Read the ESC to see its last reported values.';
    $('state').className=link?'live':'';
    $('connect').innerHTML=icon('plug')+(link?'Disconnect':'Connect');
    $('connect').className=link?'':'primary';
    $('connect').disabled=busy;
    $('read').disabled=busy||!link||uncertain;
    $('save').disabled=busy||!link||!info||!editable()||!n||bad.length>0||uncertain;
    $('save').innerHTML=icon('save')+'Write ESC'+(n?' · '+n:'');
    $('undo').hidden=!n;$('undo').disabled=busy;
    $('review').textContent=n?'Review changes ('+n+')':'No changes';
    $('review').disabled=!n||busy;
    $('notice').className=error||reason||bad.length||uncertain?'warn':'';
    let t=error||(reason?'Read only. '+reason+' You can export this snapshot.':'');
    if(!t&&bad.length) t=bad.map(k=>k+' · '+errors[k]).join(' / ');
    if(!t&&!link)t=identity?'Offline draft. Read a matching ESC before writing.':'Settings will appear here after the first read.';
    if(!error&&link&&!info)t='Power on the ESC, wait at least 2 seconds, then select Read ESC.';
    if(!t&&info)t='CLI active · '+(mode==='fc'?'ArduPilot / UART'+uart:'USB–UART')+' · Ready';
    if(uncertain)t+=' Flash state unknown. Power cycle the ESC, reconnect and read it again.';
    $('notice').innerHTML=icon('info')+'<span>'+esc(t)+'</span><button id="wire">Wiring '+icon('next')+'</button>';
    $('wire').onclick=()=>connection(true);
    $('files').querySelectorAll('button').forEach(b=>b.disabled=busy);
    $('reset').disabled=busy||!link||!info||!editable()||uncertain;
    $('export').disabled=busy||!identity||!!bad.length;
    $('load').disabled=busy||!!link&&(!info||!!reason);
    $('restore').hidden=!editable()||!savedDraft||!C.changed(preserveSound(savedDraft,draft),draft).length;
    $('guide').disabled=busy;$('log').disabled=busy;
    $('tabs').querySelectorAll('button').forEach(b=>{
      b.className=section===b.dataset.section?'active':'';
      b.querySelector('span').className=changes().some(k=>(k==='music'?'sound':C.byKey[k]?.section)===b.dataset.section)?'change':'';
    });
  }
  const groups={
    motor:[['Rotation','rotor',['revdir','damp','brushed']],['Commutation','pulse',['timing','freq_min','freq_max']],['Sine startup','bolt',['sine_range','sine_power']]],
    power:[['Duty cycle limits','dial',['duty_min','duty_max']],['Acceleration','bolt',['duty_spup','duty_ramp','duty_rate']]],
    throttle:[['Throttle control','sliders',['throt_mode','throt_rev','throt_ztc','throt_cal']],['Braking','dial',['duty_drag','duty_lock','throt_brk'],'Braking can raise the supply voltage. Check the power supply before running the motor.'],['PWM range','pulse',['throt_min','throt_mid','throt_max']]],
    limits:[['Motor protection','shield',['arm','prot_stall','prot_temp']],['Battery protection','bolt',['prot_volt','prot_cells','prot_curr']]],
    telemetry:[['Telemetry output','pulse',['telem_poles','telem_mode','telem_phid']],['Sensor calibration','sliders',['telem_volt','telem_curr'],'Verify readings against an independent measurement.']],
    other:[['Volume','sliders',['volume','beacon']],['Read-only settings','chip',C.fields.filter(f=>f.fixed).map(f=>f.key),'The editor preserves these settings, including board-specific input and output assignments.']]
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
    if(busy||!editable()||C.locked(k,base))return;
    draft[k]=v;error='';
    if(k==='brushed'&&v){
      for(const key of ['sine_range','duty_lock','prot_stall'])if(!C.locked(key,base))draft[key]=0;
    }
    if(k==='telem_mode'&&!C.locked('telem_phid',base)){
      const [lo,hi]=C.limits(C.byKey.telem_phid,draft);
      draft.telem_phid=Math.min(hi,Math.max(lo,draft.telem_phid));
    }
    persist();
  }
  function preview(text){
    const l=link,expected={...identity},before={...base},volume=previewVolume;
    if(!l||!info||!editable()||busy||uncertain)return;
    const run=async()=>{
      if(l!==link||busy||!info||!C.same(expected,identity))return;
      previewAllowed=true;working(true);error='';
      try{
        await l.preview(text,volume,before,expected);
        if(l===link)record('Playback complete · No settings written');
      }catch(e){
        clearPreview();error=e.message;record(error);
        if(l===link){info=null;render()}
      }finally{working(false)}
    };
    if(previewAllowed)return void run();
    popup('Play through the motor?',
      '<p>'+esc(title(expected))+' · '+volume+'% · '+C.sound.native(text).seconds.toFixed(2)+' s</p>'+
      '<div class="warnbox">Playback energizes the motor windings. Remove all propellers. Once started, the CLI cannot interrupt playback. No settings will be written.</div>'+
      '<p>This enables previews until the next ESC read or disconnect. Play on Apply only runs when you select Apply to draft.</p>'+
      '<label><input type="checkbox" id="consent">The propellers are off, the motor is stopped and I have permission to play the sounds I supply.</label>',
      [['Cancel',()=>{autoPlay=false;render()}],['Play on ESC',run,true]]);
    requireTick();
  }
  function soundEditor(){
    $('settings').innerHTML=`<section class="card full sound">
      <div class="cardhead">${icon('pulse')}<h3>Startup sound</h3><span class="pill">${draft.music===base.music?'On ESC':'Staged'} · ${draft.music.length} B</span></div>
      <p>Paste your own ESCape32 or RTTTL text, or import a local file. Preview through the connected motor before saving.</p>
      <textarea id="notation" maxlength="4096" aria-label="Startup sound text" spellcheck="false" placeholder="Paste ESCape32 or RTTTL text"></textarea>
      <div class="soundTools">
        <button id="loadTone">${icon('folder')}Import text</button><input id="toneFile" type="file" accept=".txt,.rtttl,.rtx,text/plain" hidden>
        <button id="currentTone" ${draft.music&&!draft.music.startsWith('~')?'':'disabled'}>Load current</button>
        <label>Tempo (BPM)<input id="tempo" type="number" min="10" max="999" placeholder="Auto"></label>
        <label>RTTTL octave shift<select id="octave"><option value="-1">−1</option><option value="0">0</option><option value="1">+1</option></select></label>
      </div>
      <div id="soundStatus" role="status"></div>
      <div class="soundTools playback">
        <button id="playTone" disabled>Play on ESC</button>
        <label>Preview volume (%)<input id="previewVolume" type="number" min="1" max="100"></label>
        <label><input type="checkbox" id="autoPlay">Play on Apply</label>
      </div>
      <div class="soundTools"><button id="stageTone">Apply to draft</button><button id="discardTone" class="plain">Discard sound edits</button></div>
      <p class="note">Apply to draft, then review with Write ESC. The sound runs on the next ESC power-up. JSON and browser drafts exclude sound data. Set startup volume to zero to mute a native melody.</p>
      </section>`;
    const input=$('notation');
    input.value=soundInput;$('tempo').value=tempo;$('octave').value=octave;
    const play=$('playTone'),volume=$('previewVolume'),auto=$('autoPlay');
    volume.value=previewVolume||'';auto.checked=autoPlay;
    auto.disabled=volume.disabled=!info||!editable()||uncertain;
    function update(){
      soundInput=input.value;tempo=$('tempo').value;octave=Number($('octave').value);
      previewVolume=Number(volume.value);autoPlay=auto.checked;
      $('octave').disabled=!soundInput.includes(':');
      const status=$('soundStatus'),stage=$('stageTone');
      stage.disabled=play.disabled=true;status.className='';
      if(!soundInput){status.textContent='Maximum length · 255 bytes after conversion';return}
      try{
        const v=C.sound.convert(soundInput,tempo,octave);
        if(mode==='fc'&&link&&v.text.length>59)throw Error('Use USB–UART for sounds longer than 59 bytes.');
        status.textContent=v.text.length+' / 255 bytes · '+v.bpm+' BPM · '+v.seconds.toFixed(2)+' s · '+v.count+(v.count===1?' event':' events');
        stage.disabled=!editable()||v.text===draft.music;
        if(!volume.disabled){
          if(!volume.value||!volume.validity.valid){
            status.textContent+=' · Enter preview volume from 1 to 100%.';
            if(autoPlay)stage.disabled=true;
          }else play.disabled=false;
        }
        return v.text;
      }catch(e){status.className='warn';status.textContent=e.message}
    }
    input.oninput=$('tempo').oninput=volume.oninput=auto.onchange=$('octave').onchange=update;
    play.onclick=()=>{const value=update();if(value&&!play.disabled)preview(value)};
    $('loadTone').onclick=()=>$('toneFile').click();
    function replace(value){input.value=value;$('tempo').value='';$('octave').value='0';update()}
    $('toneFile').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';
      if(!file)return;
      if(file.size>4096)return toast('Maximum file size is 4096 bytes.');
      try{const value=await file.text();if(input.isConnected&&!busy)replace(value)}catch(e){toast(e.message)}
    };
    $('currentTone').onclick=()=>replace(draft.music);
    $('stageTone').onclick=()=>{
      const value=update();
      if(!value||!editable()||$('stageTone').disabled)return;
      draft.music=value;render();record('Startup sound staged · '+value.length+' bytes');
      if(autoPlay)preview(value);
    };
    $('discardTone').onclick=()=>{draft.music=base.music;clearSound();render()};
    update();
  }
  function clearSound(){soundInput='';tempo='';octave=0}
  function render(){
    const keys=Object.keys(base);
    const rawKeys=keys.filter(k=>C.raw(k,base));
    const present=k=>Object.hasOwn(base,k)&&!C.raw(k,base);
    const tabs=C.sections.filter(([id])=>id==='raw'?rawKeys.length:id==='sound'?Object.hasOwn(base,'music'):groups[id].some(g=>g[2].some(present)));
    if(!tabs.some(([id])=>id===section))section=tabs[0]?.[0]||'motor';
    $('tabs').hidden=!tabs.length;
    $('tabs').innerHTML=tabs.map(([key,name,i])=>`<button data-section="${key}">${icon(i)}${name}<span></span></button>`).join('');
    $('tabs').querySelectorAll('button').forEach(b=>b.onclick=()=>{section=b.dataset.section;render()});
    if(!keys.length){
      $('settings').innerHTML=`<section class="card full welcome">
        ${Art.motor(false)}
        <div><h2>Get started</h2>
        <p>Remove the propellers and leave the ESC unpowered. Connect the serial adapter and select its port.</p>
        <p>Power on the ESC, wait at least two seconds and select <strong>Read ESC</strong>.</p>
        <button id="setupGuide">${icon('help')}Connection guide</button></div></section>`;
      $('setupGuide').onclick=()=>connection(true);
      head();return;
    }
    if(section==='sound'){
      soundEditor();head();return;
    }
    if(section==='raw'){
      const rows=rawKeys.map(k=>'<tr><td><code>'+esc(k)+'</code></td><td>'+esc(draft[k])+'</td></tr>').join('');
      $('settings').innerHTML='<section class="card full"><div class="cardhead">'+icon('terminal')+'<h3>Raw fields</h3><span class="pill">Read only</span></div><p class="note">The editor preserves these values as reported. Other settings remain available.</p><table><thead><tr><th>CLI field</th><th>Value</th></tr></thead><tbody>'+rows+'</tbody></table></section>';
      head();return;
    }
    $('settings').innerHTML=groups[section].map(([title,ic,fields,hint],i)=>{
      const keys=fields.filter(present);
      if(!keys.length)return '';
      const pair=i===2&&section==='motor';
      return `<section class="card ${pair?'full':''}"><div class="cardhead">${icon(ic)}<h3>${title}</h3>${i===0&&section==='motor'&&present('telem_poles')?'<span class="pill">'+esc(draft.telem_poles)+' poles</span>':''}</div>
        ${pair?'<div class="pair">':''}${keys.map(row).join('')}${pair?'</div>':''}${hint?'<p class="note">'+hint+'</p>':''}</section>`;
    }).join('');
    const all=sel=>$('settings').querySelectorAll(sel);
    if(!editable())all('[data-key],[data-range],[data-rev]').forEach(el=>el.disabled=true);
    if(draft.brushed===1){
      for(const k of ['timing','sine_range','sine_power','freq_min','duty_spup','duty_ramp','duty_lock','throt_ztc','prot_stall']){
        const row=$('row-'+k);
        if(!row)continue;
        row.classList.add('inactive');
        row.title='Unavailable in brushed mode';
        row.querySelectorAll('input,select').forEach(el=>el.disabled=true);
      }
    }
    all('[data-hint]').forEach(b=>b.onclick=()=>{const x=$('row-'+b.dataset.hint).querySelector('.explain');x.hidden=!x.hidden});
    all('[data-rev]').forEach(b=>b.onclick=()=>{edit('revdir',Number(b.dataset.rev));render()});
    all('[data-key],[data-range]').forEach(el=>{
      el.oninput=()=>{
        const k=el.dataset.range||el.dataset.key,f=C.byKey[k];
        let v=el.type==='checkbox'?Number(el.checked):el.value===''?null:Number(el.value);
        if(el.type==='range'&&f.off&&v>0&&v<f.min) v=v>=f.min/2?f.min:0;
        edit(k,v);
        if(f.options||k==='brushed'){render();return}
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
  function openFile(id,values,source){
    identity={target:id.target,rev:id.rev};
    reason='';origin=source;info=null;error='';
    savedDraft=loadDraft(identity);
    clearSound();base={...values};draft={...values};
    render();record(source+' · '+title(id));
  }
  function stage(values,source){
    if(!editable())return;
    const c=preserveSound(C.settingsFile(values,identity).settings,draft);
    C.check(c,base);
    popup(source,table(draft,c)+'<p class="note">This updates the draft only. Use Write ESC to save it to the controller.</p>',
      [cancel,['Apply to draft',()=>{draft=c;error='';persist();render();record(source)},true]]);
  }
  $('restore').onclick=()=>{try{stage(savedDraft,'Restore local draft')}catch(e){toast(e.message)}};
  $('undo').onclick=()=>{clearSound();draft={...base};persist();error='';render();record('Changes discarded')};
  $('review').onclick=()=>popup('Review changes',table(base,draft),[['Close']]);
  function download(values,id,suffix=''){
    const data=C.settingsFile(values,id),a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    a.download=id.target+'-rev'+id.rev+suffix+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  }
  $('export').onclick=()=>{
    try{download(draft,identity)}catch(e){toast(e.message)}
  };
  $('load').onclick=()=>$('file').click();
  $('file').onchange=async e=>{
    const file=e.target.files[0]; e.target.value='';
    if(!file)return;
    try{
      if(file.size>32768)throw Error('File exceeds 32 KB');
      const p=JSON.parse(await file.text());
      if(busy||link&&(!info||reason))throw Error('Read the connected ESC before importing.');
      const c=C.importSettings(p,link?identity:null),id={target:p.target,rev:p.revision};
      if(C.same(id,identity)&&editable())stage(c,'Import JSON');
      else if(!link)popup('Import JSON','<p>Open '+esc(title(id))+' as a local draft?</p>',
        [cancel,['Open draft',()=>openFile(id,c,'Imported settings'),true]]);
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
    clearPreview();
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
    clearPreview();
    const next={target:data.info.target,rev:data.info.rev};
    const candidate=preserveSound(draft,data.values);
    const retain=keep&&!data.reason&&editable()&&C.same(next,identity)&&
      !Object.keys(C.validate(candidate,data.values)).length;
    identity=next;reason=data.reason;info={...data.info,readAt:time()};
    base={...data.values};savedDraft=reason?null:loadDraft(identity);
    clearSound();draft=retain?candidate:{...base};
    if(keep&&!retain)toast('Draft does not match this ESC. Showing the device values.');
    origin='ESC snapshot';error='';render();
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
    if(editable()&&(changes().length||!info))
      popup('Read ESC','<p>Keep your settings for comparison or replace them with the ESC values? Both options reload startup sound data from the device.</p>',
        [['Keep draft',()=>read(true)],['Replace draft',()=>read(false),true]]);
    else void read();
  };
  $('reset').onclick=()=>{
    const l=link,expected={...identity},before={...base};
    if(!l||!info||!editable()||busy||uncertain)return;
    popup('Reset ESC to factory defaults?',
      '<p>'+esc(title(expected))+'</p>'+
      '<div class="warnbox">The ESC reset command immediately writes firmware defaults to flash. It can change motor direction, input mode, protection settings and the startup sound. Unsaved edits will be discarded.</div>'+
      '<p>Keep power connected. Check all settings and motor direction before use. The JSON backup excludes startup sound data.</p>'+
      '<button id="backup">'+icon('download')+'Export last ESC read</button>'+
      '<label><input type="checkbox" id="consent">I checked the connected ESC, removed the propellers and confirmed the motor is stopped. Reset this ESC now.</label>',
      [cancel,['Reset and write to flash',async()=>{
        if(l!==link||busy||!C.same(expected,identity))return;
        working(true);
        try{
          record('Checking the ESC before reset…');
          const data=await l.reset(before,expected);
          if(link!==l)return;
          received(data,false);persist();savedDraft=null;head();
          record('Reset acknowledged. Settings read back from ESC.');
          toast('Reset complete. Check direction and settings.');
        }catch(e){uncertain=true;info=null;error=e.message;record(error)}
        finally{working(false)}
      },true]]);
    $('backup').onclick=()=>download(before,expected,'-before-reset');
    $('buttons').lastElementChild.className='danger';
    requireTick();
  };
  $('save').onclick=()=>{
    const l=link, desired={...draft},before={...base};
    if(!l||!info||!editable()||busy||uncertain||Object.keys(C.validate(desired,base)).length)return;
    const expected={...identity};
    const caution=desired.brushed||desired.arm===0||desired.throt_mode>0?'Check the motor type, arming protection and throttle mode. ':'';
    popup('Write settings to ESC',
      '<p>'+esc(title(expected))+'</p>'+table(before,desired)+
      '<div class="warnbox">'+caution+'This writes to ESC flash. Keep power connected until verification finishes.</div><label><input type="checkbox" id="consent">I checked the connected ESC. The propellers are off and the motor is stopped.</label>',
      [cancel,['Write to flash',async()=>{
        if(l!==link||busy||!C.same(expected,identity))return;
        working(true);
        try{
          record('Checking ESC settings before writing…');
          const data=await l.apply(before,desired,expected);
          if(link!==l)return;
          received(data,false);persist();savedDraft=null;head();record('Write verified');toast('Saved and verified');
        }catch(e){uncertain=true;info=null;error=e.message;record(error)}
        finally{working(false)}
      },true]]);
    requireTick();
  };
  window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue=''}});
  window.addEventListener('pagehide',()=>link?.close());
  $('board').innerHTML=Art.board();icons();render();record('Ready · ESCape32');
})();
