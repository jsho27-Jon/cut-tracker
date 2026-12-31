// Scene IDs are preferences, never reused. R1 retains existing choices; new art and retirements ship later.
window.FitSceneList=(()=>{
 const source='FitCo existing scene renderer / existing bundled media; static frames generated from that renderer.';
 const row=(label,still,loop,base,legacy=false)=>Object.freeze({label,kind:legacy?'legacy':loop?'loop':still?'photo':'plain',still,loop,base,speed:Object.freeze({subtle:.55,immersive:1}),source});
 const scenes=Object.freeze({
  pacific:row('Moonlit Pacific','still0.webp','bg0.mp4','transparent'),
  orbit:row('Orbital Drift','still1.webp','bg1.mp4','transparent'),
  glacier:row('Glacier','scene-r1-glacier.webp',null,'linear-gradient(#37567c,#0a263f 43%,#345d7d)'),
  midnight:row('Midnight Ocean','scene-r1-midnight.webp',null,'linear-gradient(#124575,#061628 45%,#09213a)'),
  classic:row('Classic',null,null,'transparent'),
  aurora:row('Northern Lights','scene-r1-aurora.webp',null,'#101932'),
  rain:row('Rain on Glass','scene-r1-rain.webp',null,'#20354a'),
  embers:row('Glowing Embers',null,null,'#301018',true),
  nebula:row('Nebula Flight','still2.webp','bg2.mp4','transparent'),
  meadow:row('Windblown Meadow','still3.webp','bg3.mp4','transparent'),
  ekgAccent:row('EKG · Accent pulse',null,null,'#07192b',true),
  sky:row('Daytime Sky','scene-r1-sky.webp',null,'linear-gradient(#2586d6,#7ec4e8 46%,#3776b2)')
 });
 return Object.freeze({scenes,choices:()=>Object.fromEntries(Object.entries(scenes).map(([id,e])=>[id,e.label]))});
})();
