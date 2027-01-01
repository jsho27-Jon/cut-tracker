// Scene IDs are preferences, never reused. Legacy renderer remains available when the switch is off.
window.FitSceneList=(()=>{
 const source='FitCo existing scene renderer / existing bundled media; static frames generated from that renderer.';
 const row=(label,still,loop,base)=>Object.freeze({label,kind:loop?'loop':still?'photo':'plain',still,loop,base,speed:Object.freeze({subtle:.55,immersive:1}),source});
 const drawn=(label,still,loop,base,crest,depth)=>Object.freeze({...row(label,still,loop,base),crest,depth,shade:true,source:"Made for The Fit Company with its own drawing code, December 2026"});
 /* Recorded frame by frame from scenes.js, so it looks the same without being drawn live. tint: recorded in gray, colored with the person's accent. */
 const recorded=(label,still,loop,base,tint=false)=>Object.freeze({...row(label,still,loop,base),recorded:true,tint,source:"Recorded from The Fit Company's own drawing in scenes.js, December 2026"});
 const retired=e=>Object.freeze({...e,retired:true});
 const scenes=Object.freeze({
  pacific:drawn('Moonlit Pacific','still-pacific-3d.webp','bg-pacific-3d.mp4','#09283f','#25a9c4','#07345f'),
  orbit:drawn('Orbital Drift','still-orbit-3d.webp','bg-orbit-3d.mp4','#211b42','#9469e3','#2a135e'),
  volcano:drawn('Volcano','still-volcano-3d.webp','bg-volcano-3d.mp4','#351713','#e78438','#711d16'),
  chalk:drawn('Chalk','still-chalk-3d-v2.webp','bg-chalk-3d-v2.mp4','#172b2b','#a6c7be','#304d49'),
  redwoods:retired(drawn('Redwoods','still-redwoods-3d.webp','bg-redwoods-3d.mp4','#1c352b','#76a77b','#29492f')),
  gearOrbit:drawn('Gear in Orbit','still-gearOrbit-3d.webp','bg-gearOrbit-3d.mp4','#172139','#7cb6e3','#263a6a'),
  cityNight:drawn('City at night','still-city.webp','bg-city.mp4','#142539','#8daee2','#233759'),
  mistyPeaks:retired(drawn('Misty mountains','still-peaks.webp','bg-peaks.mp4','#253c43','#a0d4d1','#254b57')),
  stormClouds:retired(drawn('Thunderstorm','still-storm.webp','bg-storm.mp4','#202b40','#7f9fc2','#26354b')),
  lavaFlow:drawn('Lava flow','still-lava.webp','bg-lava.mp4','#371a18','#e9803f','#772d1a'),
  classic:row('Classic',null,null,'transparent'),
  aurora:drawn('Northern Lights','still-aurora-3d.webp','bg-aurora-3d.mp4','#101932','#2fceb2','#4e287e'),
  rain:drawn('Rain on Glass','still-rain-3d.webp','bg-rain-3d.mp4','#20354a','#74b9ef','#223857'),
  embers:recorded('Glowing Embers','still-embers.webp','bg-embers.mp4','#301018'),
  nebula:drawn('Nebula Flight','still-nebula-3d.webp','bg-nebula-3d.mp4','#321b35','#d163a3','#461357'),
  meadow:row('Windblown Meadow','still3.webp','bg3.mp4','transparent'),
  ekgAccent:recorded('EKG · Accent pulse','still-ekg.webp','bg-ekg.mp4','#07192b',true),
  sky:row('Daytime Sky','scene-r1-sky.webp',null,'linear-gradient(#2586d6,#7ec4e8 46%,#3776b2)')
 });
 return Object.freeze({scenes,choices:()=>Object.fromEntries(Object.entries(scenes).filter(([,e])=>!e.retired).map(([id,e])=>[id,e.label])),resolve:id=>Object.hasOwn(scenes,id)&&!scenes[id].retired?scenes[id]:scenes.pacific});
})();
