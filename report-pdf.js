/* Local Letter-size reports. Standard PDF fonts, vector charts and the paths from
   tools/8a.svg. No third-party scripts, uploads, external fonts or print dialog. */
window.FitPDF = (() => {
  'use strict';
  const W=612,H=792,L=36,R=W-L,B=738,span=R-L;
  const navy='#06233c', lime='#c4ce69', ink='#173750', muted='#476075', green='#50621f',
    grid='#dce6ec', pale='#f0f5f8', white='#ffffff';
  const clean=v=>String(v??'').replace(/[\x00-\x1f\x7f-\x9f\s]+/g,' ').trim();
  const list=x=>Array.isArray(x)?x:[];
  const n=v=>String(Math.round(v*1000)/1000);
  const rgb=c=>[1,3,5].map(i=>n(parseInt(c.slice(i,i+2),16)/255)).join(' ');
  const windows='€_‚ƒ„…†‡ˆ‰Š‹Œ_Ž__‘’“”•–—˜™š›œ_žŸ';
  function literal(s) {
    let result='';
    for(const ch of s){
      const u=ch.codePointAt(0);
      if(u<127)result+=('()\\'.includes(ch)?'\\':'')+ch;
      else{
        const cp=u<=255?u:128+windows.indexOf(ch);
        if(cp<128)return null;
        result+='\\'+cp.toString(8);
      }
    }
    return '('+result+')';
  }
  function pdfBytes(pages,images) {
    // Everything except JPEG streams is emitted as ASCII, so offsets are exact bytes.
    const objects=[null,'<< /Type /Catalog /Pages 2 0 R >>','',
      ...['Helvetica','Helvetica-Bold'].map(name=>'<< /Type /Font /Subtype /Type1 /BaseFont /'+name+' /Encoding /WinAnsiEncoding >>')];
    for(const im of images)objects.push(['<< /Type /XObject /Subtype /Image /Width '+im.width+' /Height '+im.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+im.bytes.length+' >>\nstream\n',im.bytes,'\nendstream']);
    const kids=[];
    for(const page of pages){
      const text=page.ops.join('\n');
      const refs=[...page.used].map(i=>'/I'+i+' '+(5+i)+' 0 R').join(' ');
      const body=objects.length;
      objects.push('<< /Length '+text.length+' >>\nstream\n'+text+'\nendstream');
      kids.push(objects.length+' 0 R');
      objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << '+refs+' >> >> /Contents '+body+' 0 R >>');
    }
    objects[2]='<< /Type /Pages /Count '+kids.length+' /Kids ['+kids.join(' ')+'] >>';
    const parts=[],offsets=[];
    let size=0;
    function put(part){parts.push(part);size+=part.length}
    put('%PDF-1.4\n');
    for(let i=1;i<objects.length;i++){
      offsets.push(String(size).padStart(10,'0')+' 00000 n \n');
      put(i+' 0 obj\n');
      if(Array.isArray(objects[i]))objects[i].forEach(put);else put(objects[i]);
      put('\nendobj\n');
    }
    const end=size;
    put('xref\n0 '+objects.length+'\n0000000000 65535 f \n'+offsets.join('')+'trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+end+'\n%%EOF\n');
    return new Blob(parts,{type:'application/pdf'});
  }

  async function create(report={}) {
    const title=clean(report.title)||'Personal report', range=clean(report.range);
    const pages=[],images=[],cache=new Map();
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    const measure=(v,size,bold=false)=>{
      ctx.font=(bold?'bold ':'')+'40px Arial,sans-serif';
      return ctx.measureText(v).width*size/40;
    };
    let page,y;
    const draw=s=>page.ops.push(s);
    const box=(x,t,w,h,color)=>draw(rgb(color)+' rg '+[x,H-t-h,w,h].map(n).join(' ')+' re f');
    const line=(x,t,a,b,color=grid,weight=.7)=>draw(rgb(color)+' RG '+n(weight)+' w '+n(x)+' '+n(H-t)+' m '+n(a)+' '+n(H-b)+' l S');
    // User-entered text outside WinAnsi is painted locally with the phone's font.
    function paint(s,x,baseline,size,width,bold,fg,bg){
      const key=JSON.stringify([s,bold,fg,bg]);
      if(!cache.has(key)){
        canvas.width=Math.max(1,Math.ceil(measure(s,40,bold))+3);canvas.height=60;
        ctx.fillStyle=bg;ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.font=(bold?'bold ':'')+'40px Arial,sans-serif';
        ctx.fillStyle=fg;ctx.fillText(s,0,44);
        const bytes=Uint8Array.from(atob(canvas.toDataURL('image/jpeg',.95).split(',')[1]),ch=>ch.charCodeAt(0));
        cache.set(key,images.length);images.push({width:canvas.width,height:60,bytes});
      }
      const id=cache.get(key);
      page.used.add(id);
      const utf16=s.split('').map(ch=>ch.charCodeAt(0).toString(16).padStart(4,'0')).join('');
      draw('/Span << /ActualText <FEFF'+utf16+'> >> BDC q '+n(width)+' 0 0 '+n(size*1.5)+' '+n(x)+' '+n(H-baseline-size*.4)+' cm /I'+id+' Do Q EMC');
    }
    function text(v,x,t,size=10,bold=false,fg=ink,max=span,bg=white,right=false) {
      const s=clean(v);if(!s)return;
      const w=measure(s,size,bold),width=Math.min(max,w);
      if(right)x-=width;
      const str=literal(s);
      if(str===null)return paint(s,x,t,size,width,bold,fg,bg);
      const scale=w>max?100*max/w:100;
      draw('BT /F'+(bold?2:1)+' '+n(size)+' Tf '+rgb(fg)+' rg '+n(scale)+' Tz '+n(x)+' '+n(H-t)+' Td '+str+' Tj ET');
    }
    function wrap(v,max,size,bold=false){
      const out=[];
      let cur='';
      for(const word of clean(v).split(' ')){
        if(cur&&measure(cur+' '+word,size,bold)>max){out.push(cur);cur=''}
        if(measure(word,size,bold)<=max)cur+=(cur?' ':'')+word;
        else for(const ch of word){
          if(cur&&measure(cur+ch,size,bold)>max){out.push(cur);cur=''}
          cur+=ch;
        }
      }
      if(cur)out.push(cur);
      return out;
    }
    function fresh(){
      page={ops:[],used:new Set()};pages.push(page);
      box(0,0,W,56,navy);box(0,56,W,2,lime);
      // Vector 8A mark in the same 528-unit square as icon-192.png.
      draw('q .066 0 0 -.066 31.64 783.92 cm 1 1 1 rg 529 177.5 m 238 177.5 l 218 177.5 203.5 190 203.5 210 c 203.5 389 l 203.5 409 218 422.5 239 422.5 c 530 422.5 l 530 449 l 530 475 509 496.5 480 496.5 c 206 496.5 l 164 496.5 130 464 130 422 c 130 184 l 130 141 164 107.5 206 107.5 c 481 107.5 l 509 107.5 529 124 529 151 c h f '+rgb(lime)+' rg 224 198.5 m 530 198.5 l 475 256 l 358 256 l 358 406 l 291.5 406 l 291.5 256 l 224 256 l h 375 287.5 m 531 287.5 l 485 344 l 429.5 344 l 429.5 406 l 375 406 l h f Q');
      text('The Fit Company',80,33,15,true,white,200,navy);
      text('PERSONAL REPORT',R,32,9,true,lime,150,navy,true);
      y=79;
      if(pages.length>1){
        text(title,L,y,12,true,navy,268);
        text(range,R,y,9,false,muted,255,white,true);
        y+=19;
      }
    }
    function room(h){if(y+h>B)fresh()}
    function lines(v,size,bold,fg,leading,after=8){
      for(const row of wrap(v,span-2,size,bold)){
        room(leading);text(row,L,y+size,size,bold,fg);y+=leading;
      }
      y+=after;
    }
    fresh();
    lines(title,24,true,navy,28,3);
    if(range)lines(range,12,true,green,16,7);
    if(report.subtitle)lines(report.subtitle,10,false,muted,14,10);

    const metrics=list(report.metrics),cols=metrics.length===2?2:3;
    for(let i=0;i<metrics.length;i+=cols){
      const group=metrics.slice(i,i+cols),w=(span-10*(cols-1))/cols;
      const details=group.map(m=>wrap(m.detail,w-22,9));
      const height=60+Math.max(...details.map(x=>x.length))*12;
      room(Math.min(height+10,630));
      const block=Math.min(height,608);
      group.forEach((m,j)=>{
        const x=L+j*(w+10);
        box(x,y,w,block,pale);box(x,y,w,2,lime);
        text(m.label,x+10,y+19,9,true,muted,w-20,pale);
        text(m.value,x+10,y+42,18,true,navy,w-20,pale);
        details[j].slice(0,45).forEach((v,k)=>text(v,x+10,y+57+12*k,9,false,muted,w-20,pale));
      });
      y+=block+10;
      details.forEach((d,j)=>{if(d.length>45)lines(group[j].label+' · '+d.slice(45).join(' '),9,false,muted,13)});
    }
    for(const note of list(report.notes))lines(note,10,false,muted,14);
    for(const chart of list(report.charts)){
      const points=list(chart.points),valid=v=>v!=null&&clean(v)!==''&&Number.isFinite(Number(v));
      let low=Infinity,high=-Infinity,count=0;
      for(const pt of points)if(valid(pt?.value)){
        low=Math.min(low,+pt.value);high=Math.max(high,+pt.value);count++;
      }
      if(!count)continue;
      if(low===high){const d=Math.max(1,Math.abs(low)*.05);low-=d;high+=d}
      room(178);
      const top=y+34,left=L+53,width=span-63,depth=92;
      text(chart.title,L,y+15,14,true,navy,380);
      text(chart.unit,R,y+15,10,true,green,144,white,true);
      for(let i=0;i<=4;i++){
        const t=top+i*depth/4,value=high-(high-low)*i/4;
        line(left,t,left+width,t);
        text(Number(value.toFixed(3)).toLocaleString('en-US'),left-8,t+3,8.5,false,muted,43,white,true);
      }
      const dates=points.map(p=>Date.parse(p?.label+'T00:00:00Z'));
      const calendar=dates.every(Number.isFinite)&&dates.at(-1)>dates[0];
      const coord=i=>left+width*(calendar?(dates[i]-dates[0])/(dates.at(-1)-dates[0]):points.length===1?.5:i/(points.length-1));
      let prev=null;
      points.forEach((pt,i)=>{
        if(!valid(pt?.value)){prev=null;return}
        const x=coord(i),t=top+depth*(high-pt.value)/(high-low);
        if(prev)line(prev.x,prev.t,x,t,green,1.6);
        if(points.length<=46||!prev||!valid(points[i+1]?.value))box(x-1.8,t-1.8,3.6,3.6,navy);
        prev={x,t};
      });
      if(points.length===1)text(points[0].label,left+width/2+Math.min(108,measure(points[0].label,9)/2),top+112,9,false,muted,216,white,true);
      else{
        text(points[0]?.label,left,top+112,9,false,muted,207);
        text(points.at(-1)?.label,R,top+112,9,false,muted,207,white,true);
      }
      y+=165;
    }

    for(const table of list(report.tables)){
      const headers=list(table.headers),rows=list(table.rows);
      if(!headers.length||!rows.length)continue;
      const size=headers.length>=8?8.5:9.5,leading=size+3,pad=5;
      const desires=headers.map((v,i)=>{
        let max=measure(clean(v),size,true);
        for(const r of rows.slice(0,150))max=Math.max(max,measure(clean(r[i]),size));
        return Math.min(180,max+pad*2+2);
      });
      const minimums=headers.map((v,i)=>{
        // Reserve single-line space for dates and small numeric values before
        // allocating space for narrative columns, which can wrap at words.
        let min=measure(clean(v),size,true);
        for(const r of rows.slice(0,150)){
          const s=clean(r[i]);
          if(/^[+\-]?[\d.,:/\-]+%?$/.test(s))min=Math.max(min,measure(s,size));
        }
        return Math.max(30,Math.min(68,min+2*pad+2));
      });
      const total=desires.reduce((a,b)=>a+b,0);
      const floor=Math.min(42,span/headers.length*.78);
      if(minimums.reduce((a,b)=>a+b,0)>span)minimums.fill(floor);
      const spareWidth=span-minimums.reduce((a,b)=>a+b,0);
      const widths=desires.map((d,i)=>minimums[i]+spareWidth*d/total);
      // Distribute any spare width to columns that would otherwise wrap common values.
      for(let i=0;i<widths.length;i++){
        for(let j=0;j<widths.length&&widths[i]<desires[i];j++){
          const spare=Math.max(0,widths[j]-Math.max(desires[j],minimums[j]));
          const move=Math.min(spare,desires[i]-widths[i]);widths[i]+=move;widths[j]-=move;
        }
      }
      const cells=(r,bold)=>headers.map((_,i)=>wrap(r[i],widths[i]-2*pad-1,size,bold));
      const height=c=>Math.max(1,...c.map(s=>s.length));
      const heading=cells(headers,true);
      function band(c,start,num,bg,bold=false){
        const dy=10+num*leading;
        box(L,y,span,dy,bg);
        let x=L;
        c.forEach((lines,i)=>{
          lines.slice(start,start+num).forEach((v,j)=>text(v,x+pad,y+5+size+j*leading,size,bold,bold?white:ink,widths[i]-pad*2,bg));
          x+=widths[i];
        });
        y+=dy;
      }
      function tableHead(continued){
        text(clean(table.title)+(continued?' · continued':''),L,y+15,13,true,navy);
        y+=25;band(heading,0,height(heading),navy,true);
      }
      if(height(heading)*leading>490)throw Error('A column heading is too long to fit in this PDF.');
      room(55+leading*(height(heading)+Math.min(3,height(cells(rows[0],false)))));
      tableHead(false);
      for(let i=0;i<rows.length;i++){
        const c=cells(rows[i],false),num=height(c);
        if(y+num*leading+10>B&&num*leading+10<=B-98-35-height(heading)*leading){fresh();tableHead(true)}
        let start=0;
        while(start<num){
          const count=Math.min(num-start,Math.floor((B-y-10)/leading));
          if(count<=0){fresh();tableHead(true);continue}
          band(c,start,count,i%2?pale:white);start+=count;
        }
        if(i%200===199)await new Promise(resolve=>setTimeout(resolve,0));
      }
      line(L,y,R,y);y+=16;
    }
    pages.forEach((p,i)=>{
      page=p;line(L,752,R,752);
      text('The Fit Company  /  Personal data',L,770,9,false,muted);
      text((i+1)+' / '+pages.length,R,770,9,true,navy,86,white,true);
    });
    return pdfBytes(pages,images);
  }
  return Object.freeze({create});
})();
