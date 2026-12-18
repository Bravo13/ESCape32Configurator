// Numerical CLI fields in ESCape32 rel17 (src/prog.c), restricted to FLYCOLOR3.
// No motor commands or startup audio data are generated or replayed.
const EscConfig = (() => {
  'use strict';
  const sections = [
    ['motor','Motor','rotor'], ['power','Power','bolt'],
    ['throttle','Throttle & brake','dial'], ['limits','Protection','shield'],
    ['telemetry','Telemetry','pulse'], ['other','Other','sliders']
  ];
  const fields = [];
  let section;
  const add = (key,label,value,rule,unit='',hint='') => {
    const f = {key,label,value,unit,hint,section};
    if (Array.isArray(rule)) f.options=rule;
    else if (rule === 'bool') f.toggle=true;
    else if (rule === 'fixed') f.fixed=true;
    else [f.min,f.max,f.step=1,f.off=0]=rule.split(' ').map(Number);
    fields.push(f);
  };
  section='motor';
  add('revdir','Direction',0,'bool','','Reverses rotation relative to the motor wiring. Verify the actual direction separately.');
  add('timing','Timing advance',16,'1 31','°','Each step adds 0.9375°. Enter a CLI value from 1 to 31.');
  add('damp','Active freewheeling',1,'bool','','Uses complementary PWM. Reducing throttle can return energy to the power supply.');
  add('brushed','Brushed mode',0,'bool','','Keep this off for brushless motors.');
  add('freq_min','Min. PWM frequency',24,'16 48','kHz','Set both PWM limits to the same value for a fixed frequency.');
  add('freq_max','Max. PWM frequency',48,'16 96','kHz','Upper limit for variable PWM frequency.');
  add('sine_range','Sine startup range',0,'5 25 1 1','%','Set to 0 to disable sine startup.');
  add('sine_power','Startup power',8,'1 15','%','Applies during sine startup.');
  section='power';
  add('duty_min','Minimum duty cycle',1,'1 100','%');
  add('duty_max','Maximum duty cycle',100,'1 100','%');
  add('duty_spup','Spin-up duty limit',15,'1 100','%');
  add('duty_ramp','Full power threshold',0,'0 100','keRPM','Electrical speed at which full power is available. Set to 0 to disable the limit.');
  add('duty_rate','Duty cycle slew rate',30,'1 100','%/ms','Each CLI step adds 0.1% per millisecond.');
  section='throttle';
  add('throt_mode','Throttle mode',0,['Forward','Forward / reverse','Forward / brake / reverse','Forward / brake']);
  add('throt_rev','Reverse limit',0,['100%','75%','50%','25%']);
  add('throt_ztc','Coast at zero throttle',0,'bool');
  add('throt_cal','Auto-calibrate PWM',1,'bool','','Applies to pulse input. DShot does not need calibration.');
  add('duty_drag','Drag brake',0,'0 100','%');
  add('duty_lock','Rotor lock',0,['Off','Soft','Hard']);
  add('throt_brk','Max. brake strength',100,'0 100','%');
  add('throt_min','Minimum throttle',1000,'900 1900','µs');
  add('throt_mid','Throttle midpoint',1500,'1000 2000','µs');
  add('throt_max','Maximum throttle',2000,'1100 2100','µs');
  section='limits';
  add('arm','Require zero throttle',1,'bool','','Requires 250 ms at zero throttle after power-up. Keep enabled for aircraft.');
  add('prot_stall','Stall protection',0,'1500 3500 1 1','eRPM');
  add('prot_temp','Temperature limit',0,'60 140 1 1','°C');
  add('prot_volt','Cutoff per cell',0,'28 38 1 1','V','Each CLI step adds 0.1 V. Verify ESC voltage calibration before relying on the cutoff.');
  add('prot_cells','Cell count',0,'0 24','','Set to 0 for automatic detection.');
  add('prot_curr','Current limit',0,'0 999','A','Requires an accurate ESC current sensor.');
  section='telemetry';
  add('telem_poles','Motor poles',14,'2 100 2','','Use an even number. Set the pole count separately on the flight controller.');
  add('telem_mode','Telemetry protocol',0,['KISS','KISS auto','iBUS','S.Port','CRSF','MSB','HoTT'],'','Selects the dedicated telemetry output protocol. Bidirectional DShot is independent.');
  add('telem_phid','Physical ID',0,'0 28','','The valid range depends on the telemetry protocol.');
  add('telem_volt','Voltage adjustment',0,'-80 160','','About 0.6% per step. Use an independent voltage reference.');
  add('telem_curr','Current adjustment',0,'-100 200','','About 0.5% per step.');
  section='other';
  add('volume','Startup volume',25,'0 100','%');
  add('beacon','Beacon volume',50,'0 100','%');
  // Read only on this PB4 target or intentionally excluded from an aircraft profile.
  for (const [key,label,value] of [
    ['throt_set','Startup throttle',0],['input_mode','Input mode',0],['input_ch1','Throttle channel',0],['input_ch2','Second channel',0],
    ['analog_min','Analog input minimum',100],['analog_max','Analog input maximum',3200],
    ['prot_sens','Temperature sensor',0],['prot_park','Motor parking',0],['bec','BEC',0],['led','LEDs',0]
  ]) add(key,label,value,'fixed');
  const defaults = Object.fromEntries(fields.map(f=>[f.key,f.value]));
  const byKey = Object.fromEntries(fields.map(f=>[f.key,f]));
  const changed = (a,b)=>fields.filter(f=>a[f.key]!==b[f.key]).map(f=>f.key);
  function limits(f,c) {
    if(f.key==='telem_phid') return [[0,0],[0,0],[1,2],[1,28],[1,8],[1,2],[0,0]][c.telem_mode] || [0,0];
    return [f.min,f.max];
  }
  function validate(c) {
    const errors = {};
    for(const f of fields){
      const v=c[f.key], [lo,hi]=limits(f,c);
      const valid=f.fixed ? v===f.value : f.toggle ? v===0||v===1 : f.options ?
        v>=0&&v<f.options.length : (f.off && v===0)||(v>=lo&&v<=hi&&(v-lo)%f.step===0);
      if(!Number.isInteger(v)||!valid) errors[f.key]=f.fixed?'Incompatible with this profile':'Value out of range';
    }
    if(c.freq_max<c.freq_min) errors.freq_max='Must be ≥ freq_min';
    if(c.duty_max<c.duty_min) errors.duty_max='Must be ≥ duty_min';
    if(c.throt_brk<c.duty_drag) errors.throt_brk='Must be ≥ duty_drag';
    if(c.duty_lock && c.throt_mode>1) errors.throt_mode='Rotor lock requires throttle mode 0 or 1';
    if(c.brushed && c.sine_range) errors.sine_range='Disable sine startup';
    if(c.brushed && c.prot_stall) errors.prot_stall='Unavailable in brushed mode';
    if(c.brushed && c.duty_lock) errors.duty_lock='Unavailable in brushed mode';
    if(c.throt_min+100>c.throt_mid||c.throt_mid+100>c.throt_max) errors.throt_mid='Allow at least 100 µs on each side of the midpoint';
    return errors;
  }
  function check(c) {
    const errors=validate(c), key=Object.keys(errors)[0];
    if(key) throw Error(key+' · '+errors[key]);
    return c;
  }
  // Change parents before dependent fields. Reconcile clamping with a second pass.
  function order(a,b) {
    const keys=changed(a,b);
    const first=['brushed','telem_mode','duty_lock','freq_min','duty_min','duty_drag','throt_min','throt_max'];
    return [...first.filter(k=>keys.includes(k)),...keys.filter(k=>!first.includes(k))];
  }
  function display(k,v) {
    const f=byKey[k];
    if(!Number.isInteger(v)) return '—';
    if(f.toggle) return v?'On':'Off';
    if(f.options) return f.options[v]??String(v);
    if(!v&&f.off) return 'Off';
    if(k==='timing') return +(v*15/16).toFixed(3)+'°';
    if(k==='duty_rate'||k==='prot_volt') return (v/10).toFixed(1)+' '+f.unit;
    return String(v)+(f.unit?' '+f.unit:'');
  }
  function parseShow(text) {
    const out={};
    for(const line of text.split(/\r?\n/)){
      if(!line||line.startsWith('music:')) continue;
      const m=/^([a-z0-9_]+): (-?\d+)$/.exec(line);
      if(!m || !Object.hasOwn(byKey,m[1]) || Object.hasOwn(out,m[1])) throw Error('Invalid show response');
      out[m[1]]=Number(m[2]);
    }
    if(Object.keys(out).length!==fields.length) throw Error('Incomplete show response');
    return out;
  }
  function parseInfo(text) {
    const m=/^ESCape32 rev(\d+\.\d+) \[([A-Za-z0-9_-]+)\]$/m.exec(text);
    if(!m) throw Error('ESCape32 not recognized. Check the adapter and CLI mode.');
    const rpm=/^ERPM: (\d+)$/m.exec(text);
    if(!rpm) throw Error('Missing ERPM in info response');
    return {rev:m[1],target:m[2],rpm:Number(rpm[1]),temp:/^Temp: (-?\d+)C/m.exec(text)?.[1]};
  }
  function compatible(info){return info?.target==='FLYCOLOR3'&&info.rev==='17.3'}
  function profile(c) {
    check(c);
    return {format:'escape32-settings/1',target:'FLYCOLOR3',revision:'17.3',settings:Object.fromEntries(fields.map(f=>[f.key,c[f.key]]))};
  }
  function importProfile(p){
    if(p?.format!=='escape32-settings/1'||p.target!=='FLYCOLOR3'||p.revision!=='17.3'||!p.settings||
       Object.keys(p.settings).some(k=>!Object.hasOwn(byKey,k))) throw Error('Expected a FLYCOLOR3 rev17.3 profile');
    return profile(p.settings).settings;
  }
  return {sections,fields,byKey,defaults,changed,limits,validate,check,order,display,parseInfo,parseShow,compatible,profile,importProfile};
})();
if(typeof module!=='undefined') module.exports=EscConfig;
