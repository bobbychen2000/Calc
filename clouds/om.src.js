// Reads the forecast of one spot straight from Open-Meteo's open archive on Amazon S3 (https://github.com/open-meteo/open-data), a few small pieces of each file.
// This worker is a program of its own. It holds Open-Meteo's file reader (https://github.com/open-meteo/typescript-omfiles) and, in om_file_format.web.wasm,
// its file format with TurboPFor (https://github.com/open-meteo/om-file-format), both GNU GPL version 2; the same license holds for this file: see om-license.txt.
import {OmFileReader,OmDataType} from '@openmeteo/file-reader';
const B='https://openmeteo.s3.amazonaws.com/data/',wait=ms=>new Promise(r=>setTimeout(r,ms));
async function ask(u,range,tries=3){let err;for(let k=0;k<tries;k++){const a=new AbortController(),z=setTimeout(()=>a.abort(),9e3+4e3*k);try{const r=await fetch(u,{signal:a.signal,cache:'no-store',headers:range?{Range:range}:{}});if(r.status===404||r.status===403)throw Object.assign(Error('missing'),{gone:true});if(r.status!==(range?206:200))throw Error('HTTP '+r.status);return{r,b:range?new Uint8Array(await r.arrayBuffer()):await r.json()}}catch(e){if(e.gone)throw e;err=e}finally{clearTimeout(z)}await wait(400*2**k)}throw err}
class File{constructor(u){this.u=u}async count(){if(!this.n){const{r}=await ask(this.u,'bytes=0-0');this.n=+r.headers.get('content-range').split('/')[1];this.e=r.headers.get('etag')}return this.n}
 async getBytes(o,s){const{r,b}=await ask(this.u,`bytes=${o}-${o+s-1}`);if(this.e&&r.headers.get('etag')!==this.e)throw Object.assign(Error('changed'),{changed:true});return b}async close(){}}
const metas={},files=new Map(),OLD=6e5;
const meta=m=>{const q=metas[m];if(q&&Date.now()-q.at<OLD/2)return q.p;const p=ask(B+m+'/static/meta.json').then(x=>x.b);metas[m]={at:Date.now(),p};p.catch(()=>{delete metas[m]});return p};
const open=(u,run)=>{const k=u+'|'+run,q=files.get(k);if(q&&Date.now()-q.at<OLD)return q.p;const p=OmFileReader.create(new File(u));files.set(k,{at:Date.now(),p});p.catch(e=>{if(!e.gone)files.delete(k)});if(files.size>90)files.delete(files.keys().next().value);return p};
// a file that is replaced while it is read is read once more
async function cut(u,run,ranges){for(let k=0;;k++){try{const r=await open(u,run);return await r.read({type:OmDataType.FloatArray,ranges:ranges.map(([start,end])=>({start,end}))})}catch(e){const c=e.changed||e.cause&&e.cause.changed;files.delete(u+'|'+run);if(!c||k>2)throw e;await wait(300)}}}
const gone=e=>e.gone||e.cause&&e.cause.gone||/missing/.test(String(e&&e.message));
// hour by hour from hour h0 (since 1970); hours without a value are NaN. A file of three-hour steps gives each hour the value of its step's end
async function series(m,v,j,i,h0,nh){const q=await meta(m),dt=q.temporal_resolution_seconds/3600,n=q.chunk_time_length,out=new Float32Array(nh).fill(NaN),a=Math.ceil(h0/dt),b=Math.ceil((h0+nh-1)/dt),J=[];
 for(let c=Math.floor(a/n);c<=Math.floor(b/n);c++){const s=Math.max(a,c*n),e=Math.min(b+1,(c+1)*n);J.push(cut(`${B}${m}/${v}/chunk_${c}.om`,q.last_run_initialisation_time,[[j,j+1],[i,i+1],[s-c*n,e-c*n]]).then(d=>{for(let k=0;k<d.length;k++)for(let x=0;x<dt;x++){const h=(s+k)*dt-x-h0;if(h>=0&&h<nh)out[h]=d[k]}},e=>{if(!gone(e))throw e}))}
 await Promise.all(J);return out}
// the 2.5 km squares of the National Blend of Models
const R=6371200,rad=Math.PI/180,N0=Math.sin(25*rad),FF=Math.cos(25*rad)*Math.tan(Math.PI/4+25*rad/2)**N0/N0,rh=a=>R*FF/Math.tan(Math.PI/4+a*rad/2)**N0,XY=(o,a)=>[rh(a)*Math.sin(N0*rad*(o+95)),-rh(a)*Math.cos(N0*rad*(o+95))],[X0,Y0]=XY(-126.276552,19.228976),D=2539.703;
const near=(H,w,x,y,i0,j0,sea)=>{let b=null,d=9;for(let k=0;k<H.length;k++){if(!(H[k]>-900)&&!sea)continue;const i=i0+k%w,j=j0+Math.floor(k/w),e=Math.hypot(i-x,j-y);if(e<d){d=e;b={i,j,z:H[k]}}}return b};
async function spot(lon,lat,h0,nh){
 const gx=(lon+180)/360*3072,GY=.11714935,gy=lat/GY+1535/2,gi=Math.round(gx)%3072,gj=Math.max(0,Math.min(1535,Math.round(gy))),qi=Math.round((lon+180)*4)%1440,qj=Math.round((lat+90)*4),G='ncep_gfs013',Q='ncep_gfs025',NB='ncep_nbm_conus';
 const[px,py]=XY(lon,lat),x=(px-X0)/D,y=(py-Y0)/D,us=Math.abs(lon+97)<40&&x>2&&y>2&&x<2342&&y<1594,o={},all=L=>Promise.all(Object.entries(L).map(async([k,p])=>{o[k]=await p})),soft=p=>p.catch(()=>null);
 if(us){const i0=Math.round(x)-1,j0=Math.round(y)-1,H=await cut(`${B}${NB}/static/HSURF.om`,0,[[j0,j0+3],[i0,i0+3]]),c=near(H,3,x,y,i0,j0)||{i:i0+1,j:j0+1,z:0},s=v=>series(NB,v,c.j,c.i,h0,nh);
  await all({t:s('temperature_2m'),h:s('relative_humidity_2m'),p:s('precipitation_probability'),r:s('precipitation'),c:s('cloud_cover'),w:s('wind_speed_10m'),g:s('wind_gusts_10m'),d:s('wind_direction_10m'),v:soft(s('visibility')),s:soft(s('thunderstorm_probability')),f:soft(s('snowfall')),u:soft(series(G,'uv_index',gj,gi,h0,nh)),b:soft(series(Q,'pressure_msl',qj,qi,h0,nh))});
  return{src:'nbm',cell:[c.i,c.j],z:Math.max(0,c.z),run:(await meta(NB)).last_run_initialisation_time,...o}}
 const s=v=>series(G,v,gj,gi,h0,nh),s2=v=>series(Q,v,qj,qi,h0,nh),la=Math.floor(lat);
 const[H,dem]=await Promise.all([soft(cut(`${B}${G}/static/HSURF.om`,0,[[gj,gj+1],[gi,gi+1]])),soft((async()=>{const f=await open(`${B}copernicus_dem90/static/lat_${la}.om`,0),[h,w]=f.getDimensions(),j=Math.min(h-1,Math.floor((lat-la)*h)),i=Math.min(w-1,Math.floor((lon+180)/360*w));return f.read({type:OmDataType.FloatArray,ranges:[{start:j,end:j+1},{start:i,end:i+1}]})})()),
  all({t:s('temperature_2m'),h:s('relative_humidity_2m'),p:soft(series('ecmwf_ifs025_ensemble','precipitation_probability',qj,qi,h0,nh)),r:s('precipitation'),c:s('cloud_cover'),U:s('wind_u_component_10m'),V:s('wind_v_component_10m'),g:soft(s2('wind_gusts_10m')),v:soft(s2('visibility')),f:soft(s('snowfall_water_equivalent')),u:soft(s('uv_index')),b:soft(s2('pressure_msl'))})]);
 // the model's ground lies higher or lower than the spot: 0.65 degrees for each 100 m
 const z=dem&&dem[0]>-400&&dem[0]<9e3?Math.max(0,dem[0]):null,k=H&&H[0]>-400&&z!==null?(H[0]-z)*.0065:0;o.t=o.t.map(q=>q+k);o.w=o.U.map((a,i)=>Math.hypot(a,o.V[i]));o.d=o.U.map((a,i)=>(Math.atan2(a,o.V[i])/rad+180+360)%360);delete o.U;delete o.V;if(o.f)o.f=o.f.map(q=>q*.7);
 return{src:'gfs',cell:null,z:z===null?H&&H[0]:z,run:(await meta(G)).last_run_initialisation_time,...o}}
const ROUND={t:10,r:100,w:10,g:10,f:100,u:10,b:10};
onmessage=async e=>{const{id,lon,lat,h0,nh}=e.data;try{const F=await spot(lon,lat,h0,nh);for(const k in F)if(F[k]instanceof Float32Array){const m=ROUND[k]||1;F[k]=Array.from(F[k],q=>Number.isFinite(q)?Math.round(q*m)/m:null)}if(!F.t||F.t.filter(q=>q!==null).length<24)throw Error('no temperatures');postMessage({id,F})}catch(x){postMessage({id,err:String(x&&x.message||x)+(x&&x.cause?' / '+x.cause:'')})}};
