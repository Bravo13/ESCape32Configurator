// Offline protocol tests. No physical serial port is opened.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const C=require('./config.js');
const {Link,Parser,frame,serialPacket}=require('./link.js');
const bytes=s=>new TextEncoder().encode(s);
const str=b=>new TextDecoder().decode(b);
const info='ESCape32 rev17.3 [FLYCOLOR3]\nTemp: 27C\nVolt: 45.75V\nCurr: 0.00A\nCsum: 0mAh\nERPM: 0';
const show=c=>Object.entries(c).map(([k,v])=>k+': '+v).join('\n')+'\nmusic: ';

test('verify binary field alignment when a release image is provided',{skip:!process.env.ESCAPE32_BIN},()=>{
  const b=fs.readFileSync(process.env.ESCAPE32_BIN);
  assert.equal(createHash('sha256').update(b).digest('hex'),'8c53c57fe4aa9aa38b089659da973ddc17f095c8a476b4ef42080a24db3089fd');
  const keys='arm damp revdir brushed timing sine_range sine_power freq_min freq_max duty_min duty_max duty_spup duty_ramp duty_rate duty_drag duty_lock throt_mode throt_rev throt_brk throt_set throt_ztc throt_cal throt_min throt_mid throt_max analog_min analog_max input_mode input_ch1 input_ch2 telem_mode telem_phid telem_poles telem_volt telem_curr prot_stall prot_temp prot_sens prot_volt prot_cells prot_curr prot_park volume beacon bec led'.split(' ');
  const decoded={};let offset=20;
  for(const key of keys){
    if(key==='volume')offset+=256;
    if(/^(throt_(min|mid|max)|analog_.*|telem_(volt|curr)|prot_(stall|curr))$/.test(key)){
      decoded[key]=b.readInt16LE(offset);offset+=2;
    }else decoded[key]=b[offset++];
  }
  assert.deepEqual(decoded,C.defaults);
});
test('FLYCOLOR3 rev17.3 numerical defaults, profile validation and JSON round trip',()=>{
  const decoded=C.defaults;
  assert.equal(Object.keys(decoded).length,46);
  const canonical=JSON.stringify(Object.entries(decoded).sort());
  assert.equal(createHash('sha256').update(canonical).digest('hex'),'3149c443f9759a2b3557bf38abad4703196310aa59f703a49c65f14d4681d145');
  assert.deepEqual(C.parseShow(show(decoded)),decoded);
  assert.deepEqual(C.importProfile(C.profile(decoded)),decoded);
  assert.throws(()=>C.importProfile({...C.profile(decoded),settings:{...decoded,timing:'1\nsave'}}));
  for(const bad of [{freq_max:17},{telem_poles:13},{prot_temp:20},{prot_volt:4},{sine_range:3},{telem_mode:3},{throt_set:100},{analog_min:1},{duty_min:70,duty_max:69}])
    assert.throws(()=>C.check({...decoded,...bad}));
});
test('MAVLink CRC rejection, fragmented packets and truncated trailing zeros',()=>{
  const seen=[],p=new Parser(),f=frame(126,serialPacket(1,'',0,1),255,1,1);
  const bad=f.slice();bad[11]^=1;
  for(const x of [bad,...Array.from(f,n=>Uint8Array.of(n))])p.push(x,m=>seen.push(m));
  assert.equal(seen.length,1);assert.equal(seen[0].data[6],101);assert.equal(seen[0].data[8],0);
  assert.equal(new DataView(serialPacket(1,'',38400).buffer).getUint32(0,true),38400);
});

class SerialMock {
  constructor(fc,flags={}){
    this.fc=fc;this.flags=flags;this.state={...C.defaults};this.sent=[];this.seq=0;
    this.readable=new ReadableStream({start:c=>{this.rx=c}});
    this.writable=new WritableStream({write:data=>this.receive(data)});
    this.mav=new Parser();
  }
  async open(opts) {
    assert.equal(opts.baudRate,this.fc?115200:38400);
    if(this.fc)this.heartbeat(!!this.flags.armed);
  }
  heartbeat(armed){this.reply(0,Uint8Array.of(0,0,0,0,1,3,armed?128:0,4,3))}
  reply(id,b){
    const packet=frame(id,b,this.seq++,1,1);
    this.rx.enqueue(packet.slice(0,7));this.rx.enqueue(packet.slice(7));
  }
  close(){}
  receive(data){
    if(!this.fc)return this.cli(str(data));
    this.mav.push(data,({id,data:d})=>{
      if(id===20){
        const name=str(d.slice(4,20)).split('\0')[0];assert.match(name,/^SERIAL1_(PROTOCOL|OPTIONS)$/);
        const b=new Uint8Array(25);b.set(bytes(name),8);b[24]=9;
        new DataView(b.buffer).setFloat32(0,name.endsWith('OPTIONS')?0:this.flags.used?5:-1,true);
        this.reply(22,b);return;
      }
      assert.equal(id,126);assert.equal(d[6],101);
      if(d[7]===0)this.released=true;
      if(d[8])this.cli(str(d.slice(9,9+d[8])));
    });
  }
  cli(raw){
    assert.ok(raw.endsWith('\n'));const line=raw.trim();this.sent.push(line);
    const [cmd,key,v]=line.split(' ');
    let out='';
    if(cmd==='info')out=this.flags.wrong?info.replace('FLYCOLOR3','OTHER'):info;
    else if(cmd==='show')out=show(this.state);
    else if(cmd==='set'){this.state[key]=this.flags.clamp?1:Number(v);out=key+': '+this.state[key]}
    else if(cmd==='save')this.saved=true;
    else throw Error(line);
    const buf=bytes(raw+(out?out+'\n':'')+'OK\n');
    for(let i=0;i<buf.length;i+=47){
      const chunk=buf.slice(i,i+47);
      if(this.fc){const b=new Uint8Array(79);b.set([101,1,chunk.length],6);b.set(chunk,9);this.reply(126,b)}
      else this.rx.enqueue(chunk);
    }
  }
}
for(const fc of [false,true])test((fc?'FC':'USB')+' read, write changed values, save and readback',async()=>{
  const p=new SerialMock(fc), l=new Link(p,fc?'fc':'direct',1);
  await l.open();const first=await l.read();
  assert.deepEqual(first.values,C.defaults);
  const desired={...first.values,revdir:1,freq_min:22,telem_volt:-5};
  assert.deepEqual((await l.apply(first.values,desired)).values,desired);
  assert.equal(p.sent.filter(s=>s.startsWith('set ')).length,3);
  assert.deepEqual(p.sent.slice(-3),['save','info','show']);
  await l.close();if(fc)assert.ok(p.released);
});
test('scope prefix and simulated rel17.3 response, split at every byte with and without echo',async()=>{
  const prefix='696e666f0a45534361706533322072657631372e33205b464c59434f4c';
  const wire=bytes('info\n'+info+'\nOK\n');
  assert.equal(wire.length,91);
  assert.ok(Buffer.from(wire).toString('hex').startsWith(prefix));
  for(const data of [wire,wire.slice(5)]){
    const logs=[],p=new SerialMock(false),l=new Link(p,'direct',1,s=>logs.push(s));
    p.cli=raw=>{
      assert.equal(raw,'info\n');
      for(const byte of data)p.rx.enqueue(Uint8Array.of(byte));
    };
    await l.open();
    assert.deepEqual(await l.info(),C.parseInfo(info));
    assert.ok(logs[0].startsWith('RX info · '+data.length+' B'));
    assert.match(logs[0],/0a 4f 4b 0a$/);
    await l.close();
  }
});
test('RX diagnostics distinguish silence, echo, truncation and damaged bytes without allowing writes',async()=>{
  const short=bytes('info\n'+info+'\nOK');
  await Promise.all([
    [bytes(''),/RX 0 B/,/RX info · 0 B$/],
    [bytes('info\n'),/command echo only/,/69 6e 66 6f 0a$/],
    [short,/FLYCOLOR3.*90 B.*LF/,/0a 4f 4b$/],
    [Uint8Array.of(...short,255),/91 B.*missing terminator/,/0a 4f 4b ff$/]
  ].map(async([data,error,report])=>{
    const logs=[],p=new SerialMock(false),l=new Link(p,'direct',1,s=>logs.push(s));
    p.cli=raw=>{p.sent.push(raw);if(data.length)p.rx.enqueue(data)};
    await l.open();
    await assert.rejects(l.apply(C.defaults,{...C.defaults,timing:20}),error);
    assert.deepEqual(p.sent,['info\n']);
    assert.match(logs[0],report);
    await l.close();
  }));
});
test('no serial forwarding when armed or UART is occupied',async()=>{
  for(const flags of [{armed:true},{used:true}]){
    const p=new SerialMock(true,flags),l=new Link(p,'fc',1);
    await assert.rejects(l.open());assert.deepEqual(p.sent,[]);await l.close();
  }
});
test('no save on unexpected target, external edit, clamped reply, eRPM or cable loss',async()=>{
  for(const f of ['wrong','external','clamp','spinning','lost']){
    const p=new SerialMock(false,{[f]:true}),l=new Link(p,'direct',1);
    await l.open();
    if(f==='external')p.state.freq_min=22;
    if(f==='spinning')l.info=async()=>({...C.parseInfo(info),rpm:1500});
    if(f==='lost'){p.rx.close();await l.loop}
    await assert.rejects(l.apply(C.defaults,{...C.defaults,timing:20}));
    assert.ok(!p.saved);await l.close();
  }
});
