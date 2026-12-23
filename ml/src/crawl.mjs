// Captures rendered pages of ordinary sites (and one login page each) in a throwaway headless Chrome profile.
import {spawn} from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
const [,,inp,out,conc='12',limitSec='100000']=process.argv; const prof=fs.mkdtempSync(path.join(os.tmpdir(),'crawl-'));
const ch=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port=0',`--user-data-dir=${prof}`,'--no-first-run','--mute-audio','--disable-extensions','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms)); let ap; for(let i=0;i<60&&!ap;i++){await sleep(250);try{ap=fs.readFileSync(path.join(prof,'DevToolsActivePort'),'utf8').split('\n')}catch{}}
if(!ap){ch.kill();console.log('Chrome did not start');process.exit(1)}
const ws=new WebSocket(`ws://127.0.0.1:${ap[0]}${ap[1]}`); await new Promise(r=>ws.onopen=r);
let id=0; const wait=new Map(),ev=new Map();
ws.onmessage=m=>{const d=JSON.parse(m.data); if(d.id){wait.get(d.id)?.(d);wait.delete(d.id)} else ev.get(d.sessionId)?.(d)};
const send=(method,params={},sessionId)=>new Promise(r=>{const i=++id;const t=setTimeout(()=>{wait.delete(i);r({})},8000);wait.set(i,d=>{clearTimeout(t);r(d)});ws.send(JSON.stringify({id:i,method,params,sessionId}))});
await send('Browser.setDownloadBehavior',{behavior:'deny'});
const JS=`(()=>{const re=/^\\s*(log ?in|sign ?in|my account|net ?banking|customer login|account|लॉगिन|connexion|se connecter|anmelden|accedi|iniciar sesi[oó]n|entrar|войти|登录|ログイン)/i;const a=[...document.querySelectorAll('a[href]')].find(x=>/^https?:/.test(x.href)&&(re.test(x.innerText||'')||/\\/(login|signin|sign-in|log-in)\\b/i.test(x.href)));return JSON.stringify({url:location.href,title:document.title,login:a?a.href:null,html:(()=>{const c=document.documentElement.cloneNode(true);c.querySelectorAll('script,style,noscript,svg,template').forEach(e=>e.remove());return c.outerHTML.slice(0,400000)})()})})()`;
async function grab(url){const t=await send('Target.createTarget',{url:'about:blank'});const tid=t.result?.targetId;if(!tid)return null;
 const s=(await send('Target.attachToTarget',{targetId:tid,flatten:true})).result?.sessionId; let status=null,res;const loaded=new Promise(r=>res=r);
 ev.set(s,d=>{if(d.method==='Page.loadEventFired')res();if(d.method==='Page.javascriptDialogOpening')send('Page.handleJavaScriptDialog',{accept:false},s);if(d.method==='Network.responseReceived'&&d.params.type==='Document'&&d.params.frameId===tid)status=d.params.response.status});
 await Promise.all([send('Page.enable',{},s),send('Network.enable',{},s),send('Network.setBlockedURLs',{urls:['*.jpg*','*.jpeg*','*.png*','*.webp*','*.gif*','*.mp4*','*.woff*']},s)]);
 const n=await send('Page.navigate',{url},s); let o=null; if(!n.result?.errorText){await Promise.race([loaded,sleep(8000)]);await sleep(1000);const r=await send('Runtime.evaluate',{expression:JS,returnByValue:true},s);try{o=JSON.parse(r.result.result.value);o.status=status}catch{}}
 ev.delete(s);send('Target.closeTarget',{targetId:tid});return o}
const q=fs.readFileSync(inp,'utf8').split(/\s+/).filter(Boolean); const gz=zlib.createGzip();gz.pipe(fs.createWriteStream(out)); let ok=0,lg=0,n=0;const t0=Date.now(),el=()=>Math.round((Date.now()-t0)/1000);
const put=o=>gz.write(JSON.stringify(o)+'\n');
await Promise.all(Array.from({length:+conc},async()=>{while(q.length&&el()<+limitSec){const d=q.pop();n++;try{let o=await grab('https://'+d);if(o){ok++;put({site:d,kind:'home',...o});if(o.login&&o.login.split('#')[0]!==o.url){const l=await grab(o.login);if(l){lg++;put({site:d,kind:'login',...l})}}}}catch(e){}
 if(n%100===0)console.log(n,'ok',ok,'login',lg,el()+'s')}}));
await new Promise(r=>gz.end(r)); console.log('done',n,ok,lg,el()+'s'); ws.close(); ch.kill(); await sleep(800); fs.rmSync(prof,{recursive:true,force:true}); process.exit(0);
