const Art=(()=>{
  const paths={
    terminal:'M3 5h18v14H3zM6 9l3 3-3 3m5 0h5', bolt:'M14 2 4 14h7l-1 8 10-12h-7z',
    pulse:'M2 12h5l3-8 4 16 3-8h5',shield:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',
    dial:'M3 18a10 10 0 1 1 18 0H3zM12 15l5-7M6 12h1m5-6v1',
    sliders:'M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11M8 4h4v4H8zM13 10h4v4h-4zM6 16h4v4H6z',
    refresh:'M20 9a8 8 0 0 0-14-3L3 9m0-5v5h5M4 15a8 8 0 0 0 14 3l3-3m0 5v-5h-5',
    save:'M4 3h13l4 4v14H3V3zM8 3v6h8V3M7 21v-8h10v8',
    download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    folder:'M3 6V4h6l2 2h9v4M2 9h20l-3 11H4z',
    history:'M3 10a9 9 0 1 1 2 8M3 4v6h6M12 6v6l4 2',
    undo:'M9 5 3 11l6 6M3 11h12q6 0 6 7',
    close:'M5 5l14 14M19 5 5 19', plug:'M9 3v5m6-5v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v4',
    rotor:'M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0M9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0M12 3v6m9 3h-6m-3 9v-6m-9-3h6',
    help:'M2 12a10 10 0 1 0 20 0 10 10 0 0 0-20 0M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3v.1',
    info:'M2 12a10 10 0 1 0 20 0 10 10 0 0 0-20 0M12 11v6m0-10v.1',
    next:'M6 12h13m-5-5 5 5-5 5',chip:'M5 5h14v14H5zM9 9h6v6H9zM8 2v3m8-3v3M8 19v3m8-3v3M2 8h3m-3 8h3M19 8h3m-3 8h3',
  };
  const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
  const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
  function board(){
    const pads=repeat(3,i=>`<rect x="177" y="${37+24*i}" width="20" height="15" rx="3"/>`);
    const chips=repeat(6,i=>`<g transform="translate(${107+35*(i%2)} ${36+24*Math.floor(i/2)})">
      <path d="M0 4h28M0 9h28M0 14h28" stroke="#9da7b6" stroke-width="2.5"/>
      <rect x="4" width="20" height="18" rx="2" fill="#13191f" stroke="#59626a"/>
      <path d="M8 5h11M8 8h7" stroke="#454e55"/></g>`);
    return `<svg viewBox="0 0 230 138" aria-hidden="true">
      <defs><linearGradient id="pad"><stop stop-color="#c8a261"/><stop offset=".55" stop-color="#ffe2a1"/><stop offset="1" stop-color="#b38c55"/></linearGradient></defs>
      <g fill="none" stroke="#404c55" stroke-width=".8"><path d="M8 23h214M8 115h214M23 9v120M207 9v120" stroke-dasharray="3 4"/></g>
      <g transform="rotate(-9 115 69)">
      <path d="M34 28h162l8 8v66l-8 8H34l-8-8V36Z" fill="#193738" stroke="#53817b" stroke-width="1.4"/>
      <path d="M48 42h41l8 8h79m-128 46h41l8-8h79M42 60h19m-19 8h19m-19 8h19M95 58h80M95 80h80" fill="none" stroke="#386260" stroke-width="2"/>
      <g fill="url(#pad)">${pads}<rect x="32" y="35" width="15" height="15" rx="3"/><rect x="32" y="88" width="15" height="15" rx="3"/><circle cx="37" cy="60" r="3.5"/><circle cx="37" cy="76" r="3.5"/></g>
      <path d="M53 43h8m-4-4v8m-4 48h8" stroke="#c8d6d2" stroke-width="1.5"/>
      <g transform="translate(78 69) rotate(45)">${repeat(4,j=>`<path d="M-12-16h24" stroke="#b2bbc7" stroke-width="6" stroke-dasharray="2 2" transform="rotate(${90*j})"/>`)}
      <rect x="-14" y="-14" width="28" height="28" rx="3" fill="#13191f" stroke="#616b71"/><circle cx="-10" cy="-10" r="1.5" fill="#a7b7b7"/></g>
      ${chips}
      ${repeat(5,i=>`<rect x="${69+7*i}" y="33" width="4" height="7" rx="1" fill="#b7b395"/><circle cx="${71+7*i}" cy="102" r="2" fill="#8ba9a2"/>`)}
      </g></svg>`;
  }
  function motor(rev) {
    return `<svg viewBox="-101 -101 202 202" role="img" aria-label="Motor direction, ${rev?'reverse':'normal'}">
    <defs>
    <linearGradient id="steel" x2=".85" y2="1"><stop stop-color="#b8c0c8"/><stop offset=".18" stop-color="#485662"/><stop offset=".4" stop-color="#191e25"/><stop offset=".68" stop-color="#64707b"/><stop offset=".83" stop-color="#282e37"/><stop offset="1" stop-color="#7a838b"/></linearGradient>
    <linearGradient id="cu"><stop stop-color="#74341c"/><stop offset=".28" stop-color="#df7332"/><stop offset=".52" stop-color="#ffb879"/><stop offset=".72" stop-color="#b55b2b"/><stop offset="1" stop-color="#68260c"/></linearGradient>
    <radialGradient id="spindle" cx=".35" cy=".26"><stop stop-color="#edf3ff"/><stop offset=".6" stop-color="#828d96"/><stop offset="1" stop-color="#444e59"/></radialGradient>
    </defs>
    ${repeat(72,i=>`<path d="M0 -87v${i%6===0?-7:-3}" stroke="${i%6===0?'#75818e':'#414b59'}" transform="rotate(${5*i})"/>`)}
    <g transform="scale(${rev?-1:1} 1)" stroke="#b7f465" stroke-width="2.4" fill="none">
    <path d="M-79 -25A83 83 0 0 1 60 -57M79 25A83 83 0 0 1-60 57"/><path d="m51-58 11 3-2-11M-51 58l-11-3 2 11"/></g>
    <circle r="74" fill="#090b0e" stroke="#07090d" stroke-width="5"/><circle r="71" stroke="url(#steel)" stroke-width="6" fill="#101419"/>
    ${repeat(14,i=>`<path d="M-13 -64Q0 -67 13 -64L11 -59Q0 -61-11 -59Z" transform="rotate(${360*i/14})" fill="url(#steel)" stroke="#79808a" stroke-width=".4"/>`)}
    ${repeat(12,i=>`<g transform="rotate(${30*i})"><path d="M-11 -55H11L7 -25H-7Z" fill="#672713"/>${repeat(10,j=>`<rect x="${-10.5+j*.3}" y="${-54+2.84*j}" width="${21-j*.6}" height="2.7" rx="1.35" fill="url(#cu)" stroke="#401909" stroke-width=".34"/>`)}<path d="M-13 -56Q0 -60 13 -56" stroke="#687481" stroke-width="3" fill="none"/></g>`)}
    <circle r="28" fill="#141a20" stroke="url(#steel)" stroke-width="5"/>
    ${repeat(4,i=>`<circle cy="-22" r="3.5" fill="#06090d" transform="rotate(${90*i+45})" stroke="#525b65"/>`)}
    <circle r="16" fill="#0c1015" stroke="url(#spindle)" stroke-width="3"/><circle r="10" fill="url(#spindle)"/><path d="m-5 0 2.5-4.33h5L5 0 2.5 4.33h-5Z" fill="#11151c"/></svg>`;
  }
  return {icon,board,motor};
})();
