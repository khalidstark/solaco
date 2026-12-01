(async function(){
const $=s=>document.querySelector(s);
const LAT=30.03;
// ---------- state
const P=new URLSearchParams(location.search);const Q={view:P.get("view")&&P.get("view").split(",")};
const S={metric:"kwh",batt:false,scheme:"nm",cost:25000,tar:0,costB:10000,hour:15,month:12,sel:-1,theme:"dark"};
const CFG={degr:.005,esc:.08,disc:.12,life:25,om:.01,invYear:12,invFrac:.10,battLife:12};
const fmt=(v,d=0)=>isFinite(v)?v.toLocaleString("en-US",{maximumFractionDigits:d,minimumFractionDigits:d}):"-";
// ---------- data
const man=await (await fetch("data/manifest.json")).json(); const N=man.n;
async function f32(name){const b=await (await fetch(`data/${name}.f32`)).arrayBuffer();return new Float32Array(b)}
$("#loadmsg").textContent="Loading "+fmt(N)+" roofs";
const [coords,starts]=await Promise.all([fetch("data/poly.f32").then(r=>r.arrayBuffer()).then(b=>new Float32Array(b)),fetch("data/starts.u32").then(r=>r.arrayBuffer()).then(b=>new Uint32Array(b))]);
const D={}; await Promise.all(man.cols.map(async c=>D[c]=await f32(c)));
const summary=await (await fetch("data/summary.json")).json();
const cells=await (await fetch("data/cells.geojson")).json();
const NV=man.nvert;
const vcount=new Uint32Array(N); for(let i=0;i<N;i++)vcount[i]=starts[i+1]-starts[i];
// per-vertex elevation (height, metres)
const elev=new Float32Array(NV); for(let i=0;i<N;i++){const h=D.height_m[i];for(let k=starts[i];k<starts[i+1];k++)elev[k]=h}
// ---------- economics (client side, same formulas as src/econ.py)
let F=0,G=0;
function precompute(){F=0;G=0;for(let t=1;t<=CFG.life;t++){const d=Math.pow(1+CFG.disc,-t);F+=Math.pow(1-CFG.degr,t-1)*Math.pow(1+CFG.esc,t-1)*d;G+=Math.pow(1+CFG.esc,t-1)*d}}
precompute();
function econ(i){
  const k=D.kwp[i]; if(k<=0)return null;
  const useBatt=S.batt; const mult=1+S.tar/100;
  let sav=(useBatt?D.sav_nbb[i]:(S.scheme==="nm"?D.sav_nm[i]:D.sav_nb[i]));
  // tariff change scales the energy-bill part approximately linearly
  sav*=mult;
  const pv=k*S.cost, bt=useBatt?D.batt_kwh[i]*S.costB:0, capex=pv+bt;
  const npv=-capex+sav*F-CFG.om*capex*G-CFG.invFrac*pv*Math.pow(1+CFG.disc,-CFG.invYear)-bt*Math.pow(1+CFG.disc,-CFG.battLife);
  return {capex,sav,payback:sav>0?capex/sav:99,npv,batt:bt};
}
// ---------- colour
const RAMP=[[34,20,76],[110,34,120],[200,60,110],[250,120,60],[255,200,80],[255,244,176]];
function ramp(t){t=Math.max(0,Math.min(1,t));const x=t*(RAMP.length-1),i=Math.min(RAMP.length-2,Math.floor(x)),f=x-i,a=RAMP[i],b=RAMP[i+1];return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f]}
const MET={
 kwh:{name:"kWh per year",lo:8000,hi:80000,fmt:v=>fmt(v/1000)+" MWh",val:i=>D.annual_kwh[i],t:v=>Math.log(v/8000)/Math.log(10)},
 payback:{name:"payback, years",lo:5,hi:16,fmt:v=>fmt(v)+" yr",val:i=>{const e=econ(i);return e?e.payback:NaN},t:v=>1-(v-5)/11},
 score:{name:"suitability score",lo:0,hi:100,fmt:v=>fmt(v),val:i=>D.score[i],t:v=>(v-30)/65},
 shade:{name:"expected shade loss",lo:0,hi:12,fmt:v=>fmt(v)+"%",val:i=>D.shade_loss[i]*100,t:v=>1-v/12},
 port:{name:"selected by optimiser",lo:0,hi:1,fmt:v=>v?"yes":"no",val:i=>D.port15[i]>0.5&&D.kwp[i]>0?1:0,t:v=>v}
};
function paintLegend(){const m=MET[S.metric];const st=[];for(let k=0;k<=10;k++){const c=ramp(k/10);st.push(`rgb(${c.map(Math.round)}) ${k*10}%`)}
 $("#legbar").style.background=`linear-gradient(90deg,${st.join(",")})`;
 if(S.metric==="port"){$("#legMin").textContent="not chosen";$("#legMax").textContent="chosen (15 bn EGP)";$("#legName").textContent=""}
 else{const inv=S.metric==="payback"||S.metric==="shade";$("#legMin").textContent=(inv?m.hi:m.lo)>=0?m.fmt(inv?m.hi:m.lo):"";$("#legMax").textContent=m.fmt(inv?m.lo:m.hi);$("#legName").textContent=m.name}}
let colors=new Uint8Array(NV*4), bcol=new Uint8Array(N*4);
function recolor(){
  const m=MET[S.metric];
  for(let i=0;i<N;i++){
    let r,g,b,a;
    if(D.kwp[i]<=0){r=70;g=82;b=110;a=170}
    else{const v=m.val(i);const c=ramp(m.t(v));r=c[0];g=c[1];b=c[2];a=S.metric==="port"&&v===0?120:245}
    if(i===S.sel){r=110;g=231;b=200;a=255}
    bcol[i*4]=r;bcol[i*4+1]=g;bcol[i*4+2]=b;bcol[i*4+3]=a;
    for(let k=starts[i];k<starts[i+1];k++){const o=k*4;colors[o]=r;colors[o+1]=g;colors[o+2]=b;colors[o+3]=a}
  }
}
// ---------- sun
function sun(){
  const n=[17,47,75,105,135,162,198,228,258,288,318,344][S.month-1];
  const dec=23.45*Math.sin(2*Math.PI*(284+n)/365)*Math.PI/180, w=(S.hour-12)*15*Math.PI/180, ph=LAT*Math.PI/180;
  const el=Math.asin(Math.sin(ph)*Math.sin(dec)+Math.cos(ph)*Math.cos(dec)*Math.cos(w));
  const azS=Math.atan2(Math.sin(w),Math.cos(w)*Math.sin(ph)-Math.tan(dec)*Math.cos(ph)); const az=azS+Math.PI;
  return {el,az};
}
const MN=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function effects(){
  const {el,az}=sun(); const up=el>0.03;
  const amb=new deck.AmbientLight({color:[255,255,255],intensity:up?0.75:0.5});
  const dir=up?new deck.DirectionalLight({color:[255,236,205],intensity:2.3,direction:[-Math.sin(az)*Math.cos(el),-Math.cos(az)*Math.cos(el),-Math.sin(el)],_shadow:true}):new deck.DirectionalLight({color:[120,140,255],intensity:.6,direction:[-.3,-.3,-1]});
  const le=new deck.LightingEffect({amb,dir}); le.shadowColor=[0,0,0,0.55]; return [le];
}
$("#sunOut").textContent="";
function sunLabel(){const h=Math.floor(S.hour),m=Math.round((S.hour-h)*60);const {el}=sun();$("#sunOut").textContent=`${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}  ${el>0?Math.round(el*180/Math.PI)+"° up":"night"}`;$("#monOut").textContent=MN[S.month-1]}
// ---------- map
const styleUrl=t=>t==="dark"?"https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json":"https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";
const map=new maplibregl.Map({container:"map",style:styleUrl("dark"),center:Q.view?[+Q.view[0],+Q.view[1]]:[31.485,30.03],zoom:Q.view?+Q.view[2]:13.4,pitch:Q.view?+Q.view[3]:58,bearing:Q.view?+Q.view[4]:-20,maxPitch:75,attributionControl:{compact:true}});
map.addControl(new maplibregl.NavigationControl({visualizePitch:true}),"bottom-right");
const overlay=new deck.MapboxOverlay({interleaved:false,layers:[],effects:[]}); map.addControl(overlay);
const ground=[[[31.2,29.8],[31.95,29.8],[31.95,30.25],[31.2,30.25]]];
function layers(){
  return [
   new deck.SolidPolygonLayer({id:"ground",data:ground,getPolygon:d=>d,getFillColor:S.theme==="dark"?[10,14,26,40]:[240,244,252,40],pickable:false}),
   new deck.SolidPolygonLayer({id:"roofs",data:{length:N,startIndices:starts,attributes:{getPolygon:{value:coords,size:2},getFillColor:{value:colors,size:4},getElevation:{value:elev,size:1}}},
     _normalize:false,positionFormat:"XY",extruded:true,elevationScale:1.35,pickable:true,autoHighlight:true,highlightColor:[110,231,200,255],
     material:{ambient:.55,diffuse:.8,shininess:24,specularColor:[255,236,205]},
     onClick:i=>{if(i.index>=0)select(i.index)},
     getTooltip:null})
  ];
}
function refresh(){overlay.setProps({layers:layers(),effects:effects()})}
// ---------- viewport stats
function stats(){
  const b=map.getBounds(),w=b.getWest(),e=b.getEast(),s=b.getSouth(),n=b.getNorth();
  let cnt=0,tot=0,co=0;const pb=[];
  for(let i=0;i<N;i++){const x=D.lon[i],y=D.lat[i];if(x<w||x>e||y<s||y>n||D.kwp[i]<=0)continue;cnt++;tot+=D.annual_kwh[i];co+=D.co2_t_yr[i];const ec=econ(i);if(ec)pb.push(ec.payback)}
  pb.sort((a,b)=>a-b);const med=pb.length?pb[pb.length>>1]:NaN;
  $("#kRoofs").textContent=fmt(cnt);const big=tot/1000>99999;$("#kMwh").textContent=big?fmt(tot/1e6,0):fmt(tot/1000);$("#kMwh").nextElementSibling.textContent=big?"GWh a year":"MWh a year";$("#kPay").textContent=fmt(med,1);$("#kCo2").textContent=fmt(co);
  return {med};
}
let baseMed=null;
function battNote(){
  const sv=S.batt; S.batt=false; const a=statsQuiet(); S.batt=true; const b=statsQuiet(); S.batt=sv;
  $("#battNote").textContent=`Median payback in view: ${fmt(a,1)} years without a battery, ${fmt(b,1)} years with one. Egypt's tariff is flat by hour, so storing solar earns little unless exports are paid below the lowest tier.`;
}
function statsQuiet(){const bd=map.getBounds(),w=bd.getWest(),e=bd.getEast(),s=bd.getSouth(),n=bd.getNorth();const pb=[];for(let i=0;i<N;i+=3){const x=D.lon[i],y=D.lat[i];if(x<w||x>e||y<s||y>n)continue;const ec=econ(i);if(ec)pb.push(ec.payback)}pb.sort((a,b)=>a-b);return pb.length?pb[pb.length>>1]:NaN}
// ---------- detail
function select(i){
  S.sel=i; recolor(); refresh();
  const ec=econ(i); const lon=D.lon[i],lat=D.lat[i];
  $("#dTitle").textContent=D.kwp[i]>0?"Rooftop "+Math.round(D.annual_kwh[i]/1000)+" MWh":"Roof too small";
  $("#dSub").textContent=`${fmt(D.area_m2[i])} m² footprint, ${fmt(D.height_m[i])} m high, about ${fmt(D.n_dwell[i])} dwellings. ${lat.toFixed(4)}N ${lon.toFixed(4)}E`;
  $("#dKwh").textContent=fmt(D.annual_kwh[i]);$("#dKwp").textContent=fmt(D.kwp[i],1);
  const mo=[];for(let m=1;m<=12;m++)mo.push(D["m"+m][i]);const mx=Math.max(...mo,1);
  let svg="";mo.forEach((v,k)=>{const h=v/mx*84,x=8+k*24;svg+=`<rect x="${x}" y="${96-h}" width="17" height="${h}" rx="3" fill="url(#g)"/><text x="${x+8.5}" y="112" text-anchor="middle">${MN[k][0]}</text>`});
  $("#dChart").innerHTML=`<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd75e"/><stop offset="1" stop-color="#d9456b"/></linearGradient></defs>`+svg+`<text x="8" y="10" style="font-size:10px">kWh per month, peak ${fmt(mx)}</text>`;
  const rows=[];
  if(ec){
   rows.push(["Install cost",fmt(ec.capex/1000)+"k EGP ("+fmt(ec.capex/54.8/1000,1)+"k USD)"],["Bill saved, year 1",fmt(ec.sav/1000,1)+"k EGP"],["Payback",fmt(ec.payback,1)+" years",ec.payback<8?"good":ec.payback>13?"bad":""],["25-year NPV",fmt(ec.npv/1000)+"k EGP",ec.npv>0?"good":"bad"]);
   const keep=S.batt;S.batt=!keep;const e2=econ(i);S.batt=keep;
   rows.push([keep?"Without battery":"With battery",fmt(e2.payback,1)+" years, NPV "+fmt(e2.npv/1000)+"k",e2.npv>ec.npv?"good":"bad"]);
  }
  rows.push(["Usable roof",fmt(D.usable_m2[i])+" m²"],["Shade loss (expected)",fmt(D.shade_loss[i]*100,1)+"%"],["Yield",fmt(D.spec_yield[i])+" kWh per kWp"],["Score",fmt(D.score[i])+" of 100"],["CO2 avoided",fmt(D.co2_t_yr[i],1)+" t a year"]);
  $("#dList").innerHTML=rows.map(r=>`<dt>${r[0]}</dt><dd class="${r[2]||""}">${r[1]}</dd>`).join("");
  $("#dNote").textContent="Height is "+(D.height_m[i]>0?"an estimate (Google Open Buildings 2.5D calibrated on labelled buildings, typical error about 3 m), so shade is an expected value. City-wide model with 55% usable roof assumed; the Studio lays out panels around obstacles seen in the satellite photo and can give a smaller system.":"");
  $("#detail").classList.remove("hidden");
}
$("#closeDetail").onclick=()=>{S.sel=-1;$("#detail").classList.add("hidden");recolor();refresh()};
// ---------- controls
function sync(){$("#costOut").textContent=fmt(S.cost)+" EGP/kWp";$("#tarOut").textContent=(S.tar>0?"+":"")+S.tar+"%";$("#cbOut").textContent=fmt(S.costB)+" EGP/kWh";$("#battCostRow").style.opacity=S.batt?1:.45;sunLabel()}
let tmr;function update(full=true){sync();if(full){recolor();paintLegend()}refresh();clearTimeout(tmr);tmr=setTimeout(()=>{stats();battNote();if(S.sel>=0)select(S.sel)},120)}
document.querySelectorAll("#metricSeg button").forEach(b=>b.onclick=()=>{document.querySelectorAll("#metricSeg button").forEach(x=>x.classList.remove("on"));b.classList.add("on");S.metric=b.dataset.m;update()});
document.querySelectorAll("#schemeSeg button").forEach(b=>b.onclick=()=>{document.querySelectorAll("#schemeSeg button").forEach(x=>x.classList.remove("on"));b.classList.add("on");S.scheme=b.dataset.s;update()});
$("#battToggle").onchange=e=>{S.batt=e.target.checked;update()};
for(const [id,k,sc] of [["costKwp","cost",1],["tariffUp","tar",1],["costBatt","costB",1]]) $("#"+id).oninput=e=>{S[k]=+e.target.value;update()};
$("#sunH").oninput=e=>{S.hour=+e.target.value;sync();refresh()};
$("#sunM").oninput=e=>{S.month=+e.target.value;sync();refresh()};
$("#themeBtn").onclick=()=>{S.theme=S.theme==="dark"?"light":"dark";document.documentElement.dataset.theme=S.theme;$("#themeBtn").textContent=S.theme==="dark"?"Light map":"Dark map";map.setStyle(styleUrl(S.theme));refresh()};
$("#aboutBtn").onclick=e=>{e.preventDefault();$("#about").showModal()};
$("#sheetHandle").onclick=()=>$("#console").classList.toggle("collapsed");
if(innerWidth<=760)$("#console").classList.add("collapsed");
// neighbourhoods
const top=cells.features.map(f=>f.properties&&Object.assign({},f.properties,{c:f.geometry.coordinates[0]})).filter(Boolean).sort((a,b)=>b.mwh-a.mwh).slice(0,6);
$("#cellList").innerHTML=top.map((c,i)=>{const lon=(c.c[0][0]+c.c[2][0])/2,lat=(c.c[0][1]+c.c[2][1])/2;return `<li><button data-lon="${lon}" data-lat="${lat}">${fmt(c.n)} roofs, ${fmt(c.mwh/1000,1)} GWh <small>payback ${fmt(c.med_payback,1)} yr</small></button></li>`}).join("");
document.querySelectorAll("#cellList button").forEach(b=>b.onclick=()=>map.flyTo({center:[+b.dataset.lon,+b.dataset.lat],zoom:15.4,pitch:62,bearing:-25,duration:2200}));
map.on("moveend",()=>{clearTimeout(tmr);tmr=setTimeout(()=>{stats();battNote()},150)});
map.on("styledata",()=>{});
map.once("load",()=>{update();$("#loading").classList.add("done");window.__ready=true});
setTimeout(()=>{if(!window.__ready){update();$("#loading").classList.add("done");window.__ready=true}},9000);
if(P.get("metric")){document.querySelector(`#metricSeg [data-m=${P.get("metric")}]`).click()}
if(P.get("batt")){$("#battToggle").checked=true;S.batt=true;update()}
if(P.get("hour")){S.hour=+P.get("hour");$("#sunH").value=S.hour;sync();refresh()}
if(P.get("sel")){setTimeout(()=>select(+P.get("sel")),400)}
window.__S=S;window.__select=select;
})();
