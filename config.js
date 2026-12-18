// ESCape32 CLI schema. Hardware limits follow rel17 src/util.c checkcfg().
// No motor commands or startup audio data are generated or replayed.
const EscConfig = (() => {
  'use strict';
  const sound=typeof module!=='undefined'?require('./sound.js'):EscSound;
  const same=(a,b)=>!!a&&!!b&&a.target===b.target&&a.rev===b.rev;
  const sections = [
    ['motor','Motor','rotor'], ['power','Power','bolt'],
    ['throttle','Throttle & brake','dial'], ['limits','Protection','shield'],
    ['telemetry','Telemetry','pulse'], ['other','Other','sliders'], ['sound','Startup sound','pulse'], ['raw','Raw fields','terminal']
  ];
  const fields = [];
  let section;
  const add = (key,label,rule,unit='',hint='') => {
    const f = {key,label,unit,hint,section};
    if (Array.isArray(rule)) f.options=rule;
    else if (rule === 'bool') f.toggle=true;
    else if (rule === 'fixed') f.fixed=true;
    else [f.min,f.max,f.step=1,f.off=0]=rule.split(' ').map(Number);
    fields.push(f);
  };
  section='motor';
  add('revdir','Direction','bool','','Reverses rotation relative to the motor wiring. Verify the actual direction separately.');
  add('timing','Timing advance','1 31','°','Each step adds 0.9375°. Enter a CLI value from 1 to 31.');
  add('damp','Active freewheeling','bool','','Uses complementary PWM. Reducing throttle can return energy to the power supply.');
  add('brushed','Brushed mode','bool','','Keep this off for brushless motors.');
  add('freq_min','Min. PWM frequency','16 48','kHz','Set both PWM limits to the same value for a fixed frequency.');
  add('freq_max','Max. PWM frequency','16 96','kHz','Upper limit for variable PWM frequency.');
  add('sine_range','Sine startup range','5 25 1 1','%','Set to 0 to disable sine startup.');
  add('sine_power','Startup power','1 15','%','Applies during sine startup.');
  section='power';
  add('duty_min','Minimum duty cycle','1 100','%');
  add('duty_max','Maximum duty cycle','1 100','%');
  add('duty_spup','Spin-up duty limit','1 100','%');
  add('duty_ramp','Full power threshold','0 100','keRPM','Electrical speed at which full power is available. Set to 0 to disable the limit.');
  add('duty_rate','Duty cycle slew rate','1 100','%/ms','Each CLI step adds 0.1% per millisecond.');
  section='throttle';
  add('throt_mode','Throttle mode',['Forward','Forward / reverse','Forward / brake / reverse','Forward / brake']);
  add('throt_rev','Reverse limit',['100%','75%','50%','25%']);
  add('throt_ztc','Coast at zero throttle','bool');
  add('throt_cal','Auto-calibrate PWM','bool','','Applies to pulse input. DShot does not need calibration.');
  add('duty_drag','Drag brake','0 100','%');
  add('duty_lock','Rotor lock',['Off','Soft','Hard']);
  add('throt_brk','Max. brake strength','0 100','%');
  add('throt_min','Minimum throttle','900 1900','µs');
  add('throt_mid','Throttle midpoint','1000 2000','µs');
  add('throt_max','Maximum throttle','1100 2100','µs');
  section='limits';
  add('arm','Require zero throttle','bool','','Requires 250 ms at zero throttle after power-up.');
  add('prot_stall','Stall protection','1500 3500 1 1','eRPM');
  add('prot_temp','Temperature limit','60 140 1 1','°C');
  add('prot_volt','Cutoff per cell','28 38 1 1','V','Each CLI step adds 0.1 V. Verify ESC voltage calibration before relying on the cutoff.');
  add('prot_cells','Cell count','0 24','','Set to 0 for automatic detection.');
  add('prot_curr','Current limit','0 999','A','Requires an accurate ESC current sensor.');
  section='telemetry';
  add('telem_poles','Motor poles','2 100 2','','Use an even number. Set the pole count separately on the flight controller.');
  add('telem_mode','Telemetry protocol',['KISS','KISS auto','iBUS','S.Port','CRSF','MSB','HoTT'],'','Selects the dedicated telemetry output protocol. Bidirectional DShot is independent.');
  add('telem_phid','Physical ID','0 28','','The valid range depends on the telemetry protocol.');
  add('telem_volt','Voltage adjustment','-80 160','','About 0.6% per step. Use an independent voltage reference.');
  add('telem_curr','Current adjustment','-100 200','','About 0.5% per step.');
  section='other';
  add('volume','Startup volume','0 100','%');
  add('beacon','Beacon volume','0 100','%');
  // Preserve input routing, preset throttle and board-specific outputs on write.
  for (const [key,label] of [
    ['throt_set','Startup throttle'],['input_mode','Input mode'],['input_ch1','Throttle channel'],['input_ch2','Second channel'],
    ['analog_min','Analog input minimum'],['analog_max','Analog input maximum'],
    ['prot_sens','Temperature sensor'],['prot_park','Motor parking'],['bec','BEC'],['led','LEDs']
  ]) add(key,label,'fixed');
  const byKey = Object.fromEntries(fields.map(f=>[f.key,f]));
  // Use the union so added, removed and unrecognized keys participate in verification.
  const changed=(a,b)=>[...new Set([...Object.keys(a),...Object.keys(b)])]
    .filter(k=>!Object.hasOwn(a,k)||!Object.hasOwn(b,k)||a[k]!==b[k]);
  function limits(f,c) {
    if(f.key==='telem_phid'&&Object.hasOwn(c,'telem_mode')){
      const ranges=[[0,0],[0,0],[1,2],[1,28],[1,8],[1,2],[0,0]];
      if(c.input_mode===4)for(const range of ranges)if(!range[1])range[1]=4;
      if(Number.isInteger(c.telem_mode)&&ranges[c.telem_mode])return ranges[c.telem_mode];
    }
    return [f.min,f.max];
  }
  function fits(f,v,c){
    if(!Number.isSafeInteger(v))return false;
    if(f.fixed)return true;
    if(f.toggle)return v===0||v===1;
    if(f.options)return v>=0&&v<f.options.length;
    const [lo,hi]=limits(f,c);
    return !!(f.off&&v===0)||(v>=lo&&v<=hi&&(v-lo)%f.step===0);
  }
  // New fields and new encodings of known fields remain visible, unchanged.
  const raw=(k,base)=>k!=='music'&&(!Object.hasOwn(byKey,k)||!fits(byKey[k],base[k],base));
  const locked=(k,base)=>!Object.hasOwn(base,k)||raw(k,base)||!!byKey[k]?.fixed;
  function validate(c,base=c) {
    const errors={};
    const delta=changed(base,c);
    for(const k of delta){
      if(!Object.hasOwn(c,k)||!Object.hasOwn(base,k))errors.schema='The set of settings changed';
      else if(k==='music'){
        try{sound.native(c.music)}catch(e){errors.music=e.message}
      }
      else if(locked(k,base))errors[k]='Read-only setting';
      else if(!fits(byKey[k],c[k],c))errors[k]='Value out of range';
    }
    const check=(keys,invalid,message)=>{
      if(invalid&&keys.some(k=>delta.includes(k))&&keys.every(k=>Object.hasOwn(c,k)&&!raw(k,base)))
        errors[keys[0]]??=message;
    };
    check(['freq_max','freq_min'],c.freq_max<c.freq_min,'Must be ≥ freq_min');
    check(['duty_max','duty_min'],c.duty_max<c.duty_min,'Must be ≥ duty_min');
    check(['throt_brk','duty_drag'],c.throt_brk<c.duty_drag,'Must be ≥ duty_drag');
    check(['throt_mode','duty_lock'],c.duty_lock&&c.throt_mode>1,'Rotor lock requires throttle mode 0 or 1');
    check(['throt_mode','input_mode'],c.input_mode===1&&c.throt_mode!==0,'Analog input requires forward mode');
    check(['telem_phid','telem_mode'],!fits(byKey.telem_phid,c.telem_phid,c),'Check the telemetry ID for this protocol');
    for(const key of ['sine_range','prot_stall','duty_lock'])
      check([key,'brushed'],c.brushed&&c[key],'Unavailable in brushed mode');
    check(['throt_mid','throt_min'],c.throt_min+100>c.throt_mid,'Allow at least 100 µs below the midpoint');
    check(['throt_mid','throt_max'],c.throt_mid+100>c.throt_max,'Allow at least 100 µs above the midpoint');
    return errors;
  }
  function check(c,base){
    const errors=validate(c,base),key=Object.keys(errors)[0];
    if(key)throw Error(key+' · '+errors[key]);
    return c;
  }
  // Send parent fields before their dependents.
  function order(a,b) {
    const keys=changed(a,b);
    const first=['brushed','telem_mode','duty_lock','freq_min','duty_min','duty_drag','throt_min','throt_max'];
    return [...first.filter(k=>keys.includes(k)),...keys.filter(k=>!first.includes(k))];
  }
  function display(k,v) {
    if(k==='music')return v?'Startup sound · '+v.length+' bytes':'Empty';
    const f=byKey[k];
    if(!f||!Number.isInteger(v))return String(v??'—');
    if(f.toggle) return v?'On':'Off';
    if(f.options) return f.options[v]??String(v);
    if(!v&&f.off) return 'Off';
    if(k==='timing') return +(v*15/16).toFixed(3)+'°';
    if(k==='duty_rate'||k==='prot_volt') return (v/10).toFixed(1)+' '+f.unit;
    return String(v)+(f.unit?' '+f.unit:'');
  }
  // Parse the fields actually returned by the device. Never fill gaps with defaults.
  function parseShow(text) {
    const entries=[],seen=new Set();
    for(const line of text.split(/\r?\n/)){
      if(!line)continue;
      const m=/^([A-Za-z][A-Za-z0-9_.-]{0,63}):[ \t]*(.*)$/.exec(line);
      if(!m||seen.has(m[1])||Object.hasOwn(Object.prototype,m[1]))throw Error('Malformed or duplicate show field.');
      seen.add(m[1]);
      const raw=m[2];
      entries.push([m[1],m[1]!=='music'&&/^-?\d+$/.test(raw)&&Number.isSafeInteger(Number(raw))?Number(raw):raw]);
    }
    if(!entries.length)throw Error('Empty show response.');
    return Object.fromEntries(entries);
  }
  function parseInfo(text) {
    const matches=[...text.matchAll(/^ESCape32 rev([0-9][\w.+-]{0,31}) \[([A-Za-z0-9_.+-]{1,64})\]\r?$/gm)];
    if(matches.length!==1)throw Error('Expected one ESCape32 target and revision. Check CLI mode.');
    const [,rev,target]=matches[0];
    const rpm=text.split(/\r?\n/).filter(s=>s.startsWith('ERPM:'));
    return {rev,target,rpm:rpm.length===1&&/^ERPM: \d+$/.test(rpm[0])?Number(rpm[0].slice(6)):null,
      temp:/^Temp: (-?\d+)C/m.exec(text)?.[1]};
  }
  function blockReason(info){
    if(!Number.isSafeInteger(info.rpm))return 'Missing or invalid ERPM in info.';
    if(info.rpm!==0)return 'Motor is spinning. Read again after it stops.';
    return '';
  }
  function settingsFile(c,id){
    if(typeof id?.target!=='string'||!/^[A-Za-z0-9_.+-]{1,64}$/.test(id.target)||
       typeof id.rev!=='string'||!/^[0-9][\w.+-]{0,31}$/.test(id.rev))throw Error('Invalid firmware identity.');
    if(!c||typeof c!=='object'||Array.isArray(c)||!Object.keys(c).length)throw Error('Expected settings.');
    const settings={...c};delete settings.music;
    for(const [k,v] of Object.entries(settings)){
      if(!/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(k)||Object.hasOwn(Object.prototype,k)||/^music$/i.test(k)||
        !(Number.isSafeInteger(v)||typeof v==='string'&&!/[\x00-\x1f]/.test(v)))throw Error('Invalid settings file.');
    }
    return {format:'escape32-settings/1',target:id.target,revision:id.rev,settings};
  }
  function importSettings(p,expected){
    if(!['escape32-settings/1','escape32-snapshot/1'].includes(p?.format))throw Error('Invalid settings file.');
    const id={target:p.target,rev:p.revision};
    if(expected&&!same(id,expected))throw Error('Target or revision does not match this ESC.');
    if(Object.hasOwn(p.settings||{},'music'))throw Error('Import sound data in Startup sound.');
    return settingsFile(p.settings,id).settings;
  }
  return {sections,sound,fields,byKey,changed,limits,validate,check,order,display,
    parseInfo,parseShow,same,blockReason,settingsFile,importSettings,raw,locked};
})();
if(typeof module!=='undefined') module.exports=EscConfig;
