// USB serial and MAVLink 2 SERIAL_CONTROL. No arming, throttle or FC parameter writes.
const EscLink = ((cfg)=>{
  'use strict';
  const writeAccess=Symbol('verified transaction');
  const enc=new TextEncoder(), dec=new TextDecoder();
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
  const extras={0:50,20:214,22:220,126:220};
  const endOfReply=/(?:^|\n)(OK|ERROR)\n/;
  function rxReport(line,bytes){
    const heading='RX '+line+' · '+bytes.length+' B';
    if(!bytes.length)return heading;
    // Preserve the exact wire bytes, including malformed UTF-8 and line endings.
    const hex=b=>b.map(x=>x.toString(16).padStart(2,'0')).join(' ');
    if(line!=='info')return heading+' · last bytes in hex '+hex(bytes.slice(-12));
    const clipped=bytes.length>160;
    const head=bytes.slice(0,clipped?128:160),tail=clipped?bytes.slice(-32):[];
    const ascii=b=>b.map(x=>x===10?'\\n':x===13?'\\r':x>=32&&x<127?String.fromCharCode(x):'·').join('');
    return heading+' · '+ascii(head)+(clipped?'…'+ascii(tail):'')+'\nHEX '+hex(head)+(clipped?' … '+hex(tail):'');
  }
  function crc(bytes,extra){
    let c=65535;
    for(const b of [...bytes,extra]){
      let x=(c^b)&255; x^=(x<<4)&255;
      c=(c>>8)^(x<<8)^(x<<3)^(x>>4);
    }
    return c;
  }
  function frame(id,data,seq,sys=255,comp=190){
    let n=data.length;
    while(n>1&&!data[n-1]) n--;
    const b=new Uint8Array(12+n);
    b.set([253,n,0,0,seq&255,sys,comp,id,0,0]); b.set(data.slice(0,n),10);
    view(b).setUint16(n+10,crc(b.slice(1,n+10),extras[id]),true);
    return b;
  }
  class Parser{
    buf=new Uint8Array();
    push(bytes,cb){
      let b=new Uint8Array(this.buf.length+bytes.length);
      b.set(this.buf); b.set(bytes,this.buf.length);
      let p=0;
      while(p<b.length){
        const v2=b[p]===253;
        if(!v2 && b[p]!==254){p++;continue}
        const h=v2?10:6;
        if(p+h>b.length) break;
        const end=p+h+b[p+1], next=end+2+(v2&&(b[p+2]&1)?13:0);
        if(next>b.length) break;
        const s=p+(v2?5:3), id=v2?(b[s+2]|b[s+3]<<8|b[s+4]<<16):b[s+2];
        if(Object.hasOwn(extras,id)){
          if(crc(b.subarray(p+1,end),extras[id])!==view(b).getUint16(end,true)){p++;continue}
          const data=new Uint8Array(255);data.set(b.subarray(p+h,end));
          cb({sys:b[s],comp:b[s+1],id,data});
        }
        p=next;
      }
      this.buf=b.slice(p);
    }
  }
  function serialPacket(port,str='',baud=0,flags=22){
    const bytes=enc.encode(str);
    if(bytes.length>70) throw Error('Command exceeds the MAVLink payload limit');
    const b=new Uint8Array(79);
    view(b).setUint32(0,baud,true);
    b.set([100+port,flags,bytes.length],6); b.set(bytes,9); return b;
  }
  class Link{
    constructor(port,mode,uart,notify=()=>{},lost=()=>{}){
      this.port=port;this.fc=mode==='fc';this.uart=Number(uart);this.notify=notify;this.lost=lost;
      this.parser=new Parser();this.seq=0;this.params={};this.buffer='';this.closed=false;
    }
    async open(){
      if(this.fc&&![1,2,3,4,5,6].includes(this.uart))throw Error('Invalid UART');
      await this.port.open({baudRate:this.fc?115200:38400,bufferSize:16384,dataBits:8,stopBits:1,parity:'none',flowControl:'none'});
      this.reader=this.port.readable.getReader();this.writer=this.port.writable.getWriter();
      this.loop=this.pump();
      if(this.fc){
        this.notify('Waiting for an ArduPilot heartbeat…');
        await this.until(()=>this.sys,5500,'No heartbeat. Select the ArduPilot USB port and close Mission Planner.');
        this.guard();
        for(const suffix of ['PROTOCOL','OPTIONS']){
          const key='SERIAL'+this.uart+'_'+suffix;
          const p=new Uint8Array(20);
          p.set([255,255,this.sys,1]);p.set(enc.encode(key),4);
          for(let i=0;i<3&&!Object.hasOwn(this.params,key);i++){
            this.guard();await this.send(20,p);
            for(let j=0;j<25&&!Object.hasOwn(this.params,key);j++)await sleep(30);
          }
          if(this.params[key]!== (suffix==='PROTOCOL'?-1:0))
            throw Error(key+' = '+(this.params[key]??'?')+'. This experimental bridge expects an unused UART with PROTOCOL = −1 and OPTIONS = 0.');
        }
        this.guard();await this.send(126,serialPacket(this.uart,'',38400,4));this.locked=true;
        this.notify('UART'+this.uart+' · 38,400 baud. No flight controller parameters written.');
      }
    }
    async until(fn,limit,message){
      const deadline=Date.now()+limit;
      while(!fn()){
        if(this.closed||this.fault)throw Error(this.fault||'Port closed');
        if(Date.now()>deadline)throw Error(message);
        await sleep(15);
      }
    }
    guard(){
      if(this.closed||this.fault)throw Error(this.fault||'Port closed');
      if(this.fc&&(!this.sys||this.armed||Date.now()-this.lastBeat>3500))
        throw Error('No recent heartbeat from a disarmed flight controller');
    }
    send(id,data){return this.writer.write(frame(id,data,this.seq++))}
    onFrame({sys,comp,id,data}){
      if(comp!==1||!sys||(this.sys&&sys!==this.sys))return;
      if(id===0 && data[5]===3 && data[4]!==6){
        this.sys=sys;this.lastBeat=Date.now();this.armed=!!(data[6]&128);
        if(this.armed)this.fail('Flight controller armed. Connection blocked.');
      }
      if(sys!==this.sys)return;
      if(id===22) {
        const key=dec.decode(data.slice(8,24)).split('\0')[0];
        if(!['SERIAL'+this.uart+'_PROTOCOL','SERIAL'+this.uart+'_OPTIONS'].includes(key))return;
        this.params[key]=view(data).getFloat32(0,true);
        if(this.locked&&this.params[key]!== (key.endsWith('PROTOCOL')?-1:0))this.fail('UART settings changed');
      }
      if(id===126&&data[6]===100+this.uart&&(data[7]&1)&&data[8]<=70)
        this.accept(data.slice(9,9+data[8]));
    }
    accept(data){
      if(!this.pending){
        if(this.lateInfo&&data.length){
          this.notify(rxReport('after info timeout',Array.from(data)));
          this.lateInfo=false;
        }
        return;
      }
      if(this.rx.length+data.length>16384)return this.fail('Response too long. Check the port and CLI mode.');
      this.rx.push(...data);
      this.buffer+=dec.decode(data).replaceAll('\r','');
    }
    fail(message){
      if(this.fault||this.closed)return;
      this.fault=message;this.lost(message);
    }
    async pump(){
      try{
        while(!this.closed){
          const {value,done}=await this.reader.read();
          if(done)break;
          if(this.fc)this.parser.push(value,p=>this.onFrame(p));
          else this.accept(value);
        }
        if(!this.closed)this.fail('Device disconnected');
      }catch(e){if(!this.closed)this.fail('Lost connection · '+e.message)}
    }
    async close(){
      if(this.closed)return;
      this.closed=true;
      if(this.locked){try{await this.send(126,serialPacket(this.uart,'',0,0))}catch{}}
      try{await this.reader?.cancel()}catch{}
      await this.loop;
      try{this.reader?.releaseLock()}catch{}
      try{this.writer?.releaseLock()}catch{}
      try{await this.port.close()}catch{}
    }
    async command(line,access){
      if(/^(set |save$|reset$|play )/.test(line)&&access!==writeAccess)throw Error('Use a verified device operation.');
      this.guard();
      if(this.pending)throw Error('Another command is still running');
      const play=/^play (\S+) ([1-9]\d?|100)$/.exec(line);
      const isSound=!!play||line.startsWith('set music ');
      let duration=0;
      if(play)duration=cfg.sound.native(play[1]).seconds;
      else if(isSound)cfg.sound.native(line.slice(10));
      else if(!/^(info|show|help|save|reset|get [a-z0-9_]+|set [a-z0-9_]+ -?\d+)$/.test(line))
        throw Error('Command unavailable');
      if(!isSound&&line.includes(' ')&&!Object.hasOwn(cfg.byKey,line.split(' ')[1]))throw Error('Unknown setting');
      const label=play?'play':isSound?'set music':line;
      this.buffer='';this.rx=[];this.lateInfo=false;this.pending=true;
      try {
        if(this.fc)await this.send(126,serialPacket(this.uart,line+'\n'));
        else await this.writer.write(enc.encode(line+'\n'));
        // The CLI replies only after the last event. A timeout must never retry play.
        const end=Date.now()+(this.fc?3200:1900)+Math.ceil(duration*1050);
        while(true){
          this.guard();
          const match=endOfReply.exec(this.buffer);
          if(match){
            const lines=this.buffer.slice(0,match.index).split('\n');
            if(lines[0]===line)lines.shift(); // Some single-wire converters echo TX.
            if(match[1]!=='OK')throw Error('ESC rejected command '+label);
            return lines.join('\n');
          }
          if(Date.now()>=end)break;
          await sleep(this.fc?10:5);
          if(this.fc){this.guard();if(!endOfReply.test(this.buffer))await this.send(126,serialPacket(this.uart))}
        }
        this.lateInfo=line==='info';
        if(!this.rx.length)throw Error(label+' · RX 0 B. The browser received no data.'+(this.fc?' Check the UART bridge.':' Check the RX pin on the adapter.'));
        if(this.buffer===line+'\n')throw Error(label+' · command echo only. The browser received no ESC reply.');
        const header=line==='info'&&this.buffer.match(/^ESCape32 rev\d+\.\d+ \[[A-Za-z0-9_-]+\]$/m);
        const reason=/(?:^|\n)(OK|ERROR)$/.test(this.buffer)?'missing final LF (0A)':'missing terminator OK\\n or ERROR\\n';
        throw Error((header?header[0]:label)+' · received '+this.rx.length+' B, '+reason+'. See the log.');
      }finally{
        this.pending=false;
        if(line==='info'||!endOfReply.test(this.buffer))this.notify(isSound?'RX '+label+' · '+this.rx.length+' B':rxReport(line,this.rx));
      }
    }
    async info(){return cfg.parseInfo(await this.command('info'))}
    async show(){
      return cfg.parseShow(await this.command('show'));
    }
    async read(){
      const info=await this.info();
      this.notify('Detected '+info.target+' · rev'+info.rev);
      const values=await this.show();
      const reason=cfg.blockReason(info,values);
      if(reason)this.notify('Read only · '+reason);
      return {info,values,reason};
    }
    verify(data,expected){
      if(!cfg.same(expected,data.info))throw Error('Target or revision changed. Read the ESC again.');
      if(data.reason)throw Error('Read only · '+data.reason);
    }
    async verifyBaseline(before,expected){
      const fresh=await this.read();
      this.verify(fresh,expected);
      if(cfg.changed(before,fresh.values).length)throw Error('ESC settings changed. Read the ESC again.');
    }
    async preview(text,volume,before,expected){
      if(!Object.hasOwn(before,'music'))throw Error('The ESC did not report a music setting.');
      if(!Number.isInteger(volume)||volume<1||volume>100)throw Error('Preview volume must be 1–100%.');
      const sound=cfg.sound.native(text);
      const cmd='play '+text+' '+volume;
      if(this.fc&&cmd.length+1>70)throw Error('Use USB–UART for this preview.');
      await this.verifyBaseline(before,expected);
      this.notify('Playing on ESC · '+sound.seconds.toFixed(2)+' s · '+volume+'%');
      await this.command(cmd,writeAccess);
    }
    async apply(before,desired,expected){
      cfg.check(desired,before);
      const keys=cfg.order(before,desired);
      if(this.fc&&keys.includes('music')&&desired.music.length+11>70)throw Error('Use USB–UART for sounds longer than 59 bytes.');
      if(!keys.length)throw Error('No changes');
      await this.verifyBaseline(before,expected);
      // Never send unrequested corrections, even if checkcfg adjusted another field.
      for(const k of keys){
        const line='set '+k+' '+desired[k];
        this.notify(k==='music'?'set music · '+desired.music.length+' B':line);
        const value=await this.command(line,writeAccess);
        if(value!==k+': '+desired[k])throw Error('Unexpected reply for '+k+(k==='music'?'':' ('+value+')')+'. Save canceled.');
      }
      const ram=await this.read();
      this.verify(ram,expected);
      const mismatch=cfg.changed(ram.values,desired);
      if(mismatch.length)throw Error('RAM differs for '+mismatch.join(', ')+'. Save canceled.');
      this.notify('save · Writing to flash');
      await this.command('save',writeAccess);
      const after=await this.read();
      this.verify(after,expected);
      if(cfg.changed(after.values,desired).length)throw Error('Verification failed after saving.');
      return after;
    }
    async reset(before,expected){
      await this.verifyBaseline(before,expected);
      const help=await this.command('help');
      if(!/^reset[ \t]*$/m.test(help))throw Error('The ESC does not list reset in CLI help.');
      this.notify('reset · Restoring firmware defaults in flash');
      await this.command('reset',writeAccess);
      // resetcfg() includes savecfg(). Never send a second save.
      const after=await this.read();
      this.verify(after,expected);
      if(cfg.changed(before,after.values).some(k=>!Object.hasOwn(before,k)||!Object.hasOwn(after.values,k)))
        throw Error('Setting list changed after reset. Read the ESC again.');
      return after;
    }
  }
  return {Link,Parser,frame,crc,serialPacket};
})(typeof module!=='undefined'?require('./config.js'):EscConfig);
if(typeof module!=='undefined') module.exports=EscLink;
