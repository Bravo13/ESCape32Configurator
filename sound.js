// Local conversion of user-supplied text. No playback or built-in tunes.
const EscSound=(()=>{
  'use strict';
  const limit=255;
  function native(text){
    if(typeof text!=='string'||!text||text.length>limit)throw Error('Use 1–255 bytes of ESCape32 notation.');
    const start=text.match(/^\d+/)?.[0]||'';
    const bpm=start?Number(start):120;
    if(bpm<10||bpm>999||start.length>3)throw Error('Tempo must be 10–999 BPM.');
    const token=/([+-]?)([a-gA-G]|_)(#?)(\d{0,2})/y;
    let pos=start.length,high=false,count=0,units=0;
    while(pos<text.length){
      token.lastIndex=pos;
      const m=token.exec(text);
      if(!m||m[2]==='_'&&m[3]||m[4]&&Number(m[4])===0)throw Error('Invalid duration or note at character '+(pos+1)+'.');
      if(m[1]){
        if(high===(m[1]==='+'))throw Error('Invalid octave shift at character '+(pos+1)+'.');
        high=!high;
      }
      count++;units+=Number(m[4]||1);pos=token.lastIndex;
    }
    if(!count)throw Error('The sequence is empty.');
    return {text,bpm,count,seconds:Math.floor(240000/bpm)*units/16000};
  }
  function convert(input,tempo,shift=0){
    if(typeof input!=='string'||input.length>4096)throw Error('Maximum input length is 4096 characters.');
    const source=input.replace(/\s+/g,'');
    const override=tempo!==''&&tempo!=null;
    if(override&&(!Number.isInteger(+tempo)||+tempo<10||+tempo>999))throw Error('Tempo must be 10–999 BPM.');
    if(!source.includes(':')){
      const data=native(source);
      return override?native(String(+tempo)+data.text.replace(/^\d+/,'')):data;
    }
    const parts=source.toLowerCase().split(':');
    if(parts.length!==3)throw Error('Expected an RTTTL name, settings and sequence.');
    const options={d:16,o:4,b:120};
    if(parts[1])for(const field of parts[1].split(',')){
      const m=/^([dob])=(\d+)$/.exec(field);
      if(!m)throw Error('Invalid RTTTL header.');
      options[m[1]]=Number(m[2]);
    }
    const bpm=override?+tempo:options.b;
    if(![1,2,4,8,16,32].includes(options.d)||options.o<4||options.o>7||bpm<10||bpm>999)
      throw Error('Check RTTTL duration, octave and tempo.');
    const events=parts[2].split(',').map((word,i)=>{
      const m=/^(32|16|8|4|2|1)?([a-ghp])(#?)(\.?)([4-7]?)(\.?)$/.exec(word);
      if(!m||m[4]&&m[6]||m[2]==='p'&&m[3])throw Error('Invalid RTTTL item '+(i+1)+'.');
      const rest=m[2]==='p',oct=Number(m[5]||options.o)+shift;
      if(!rest&&(oct<4||oct>6))throw Error('Octave outside 4–6. Adjust the RTTTL octave shift.');
      const symbol=rest?'_':m[2]==='h'?'b':m[2];
      const units=(m[4]||m[6]?24:16)/Number(m[1]||options.d);
      return {symbol,oct,rest,sharp:m[3],units};
    });
    // Choose an exact time grid for the entire sequence, including dotted durations.
    const scale=[1,2,4].find(f=>f*bpm<=999&&events.every(e=>Number.isInteger(f*e.units)&&f*e.units<=99));
    if(!scale)throw Error('These durations cannot be represented exactly at this tempo.');
    let text=String(bpm*scale),bank=4;
    for(const e of events){
      if(!e.rest&&e.oct===6&&bank===4){text+='+';bank++}
      if(!e.rest&&e.oct===4&&bank===5){text+='-';bank--}
      text+=(!e.rest&&e.oct>bank?e.symbol.toUpperCase():e.symbol)+e.sharp;
      if(e.units*scale>1)text+=e.units*scale;
    }
    return {...native(text),bpm};
  }
  return {convert,native,limit};
})();
if(typeof module!=='undefined')module.exports=EscSound;
