/* One way to write a date, on every screen and page.
   FitDay('2026-12-24')        Thu, Dec 24          the year is added only when it is not this year
   FitDay.short('2026-12-24')  Dec 24               for charts and tight places
   FitDay.time(milliseconds)   Thu, Dec 24, 9:22 AM
   Takes a yyyy-mm-dd date, a full ISO time or milliseconds. Anything else comes back unchanged. */
window.FitDay=(()=>{
 const at=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?new Date(v+'T12:00:00'):typeof v==='string'&&/^\d+$/.test(v)?new Date(+v):typeof v==='string'&&!/^\d{4}-\d{2}-\d{2}T/.test(v)?new Date(NaN):new Date(v);
 const say=(v,o)=>{const d=at(v);if(v==null||v===''||isNaN(d))return String(v??'');return d.toLocaleDateString(undefined,{...o,month:'short',day:'numeric',...(d.getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{})})};
 const day=v=>say(v,{weekday:'short'});
 day.short=v=>say(v,{});
 day.time=v=>{const d=at(v);return isNaN(d)?String(v??''):day(+d)+', '+d.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})};
 return day;
})();
