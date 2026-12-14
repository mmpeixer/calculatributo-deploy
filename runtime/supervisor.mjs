import {spawn} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
export function configuration(env){
 const root=fileURLToPath(new URL('..',import.meta.url));
 const port=Number(env.PORT||3000),regularPort=Number(env.REGULAR_PORT||28080),simplesPort=Number(env.SIMPLES_PORT||28082);
 if([port,regularPort,simplesPort].some(n=>!Number.isInteger(n)||n<1024||n>65535)||new Set([port,regularPort,simplesPort]).size!==3)throw new Error('Portas inválidas');
 if(typeof env.EDGE_SECRET!=='string'||env.EDGE_SECRET.length<32||env.EDGE_SECRET.length>256)throw new Error('Definir EDGE_SECRET nos segredos da hospedagem, entre 32 e 256 caracteres');
 const origin=new URL(env.PUBLIC_ORIGIN||'https://calculatributo.pages.dev');
 if(origin.protocol!=='https:'||origin.pathname!=='/'||origin.username||origin.password||origin.search||origin.hash)throw new Error('PUBLIC_ORIGIN deve ser uma origem HTTPS');
 const backend=env.BACKEND_HOST||'';
 if(!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(backend)||backend.includes('..'))throw new Error('Definir BACKEND_HOST real, sem protocolo ou caminho');
 return {root:resolve(env.DEPLOY_ROOT||root),port,regularPort,simplesPort,publicOrigin:origin.origin,backend};
}
export async function supervise(env=process.env){
 const c=configuration(env);const work=mkdtempSync(resolve(tmpdir(),'calculatributo-'));
 const secretFile=resolve(work,'edge-secret');writeFileSync(secretFile,env.EDGE_SECRET,{mode:0o600});
 const {EDGE_SECRET,...cleanEnv}=env;
 const java=env.JAVA_EXECUTABLE||'java';let stopping=false;const children=new Map();const failures=new Map();
 const javaArgs=(name,port)=>['-Xms128m','-Xmx640m','-XX:ActiveProcessorCount=1','--enable-native-access=ALL-UNNAMED',`-Dorg.sqlite.tmpdir=${work}`,'-jar',resolve(c.root,'artifacts',name==='regular'?'api-regime-geral.jar':'api-simples-nacional.jar'),'--spring.profiles.active=offline','--server.address=127.0.0.1',`--server.port=${port}`,'--management.server.port=-1','--management.tracing.enabled=false','--management.otlp.tracing.export.enabled=false','--server.tomcat.threads.max=16','--springdoc.api-docs.enabled=false','--springdoc.swagger-ui.enabled=false','--versao.url=http://127.0.0.1:9/indisponivel'];
 const services=[{name:'regular',command:java,args:javaArgs('regular',c.regularPort),cwd:resolve(c.root,'regular'),health:`http://127.0.0.1:${c.regularPort}/api/calculadora/dados-abertos/versao`},{name:'simples',command:java,args:javaArgs('simples',c.simplesPort),cwd:resolve(c.root,'simples'),health:`http://127.0.0.1:${c.simplesPort}/api/versao`},{name:'adapter',command:process.execPath,args:['--max-old-space-size=256',resolve(c.root,'adapter/server/index.ts')],cwd:resolve(c.root,'adapter'),health:`http://127.0.0.1:${c.port}/healthz`}];
 const log=(event,service)=>console.log(JSON.stringify({event,service,at:new Date().toISOString()}));
 function start(s){
  if(stopping)return;const child=spawn(s.command,s.args,{cwd:s.cwd,windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...cleanEnv,CALCULATRIBUTO_ROOT:c.root,PORT:String(c.port),HOST:env.HOST||'0.0.0.0',APP_ENV:'production',INDEXABLE:'false',EDGE_SECRET_FILE:secretFile,PUBLIC_ORIGIN:c.publicOrigin,ALLOWED_HOSTS:`127.0.0.1:${c.port},localhost:${c.port},${c.backend}`,REGULAR_URL:`http://127.0.0.1:${c.regularPort}/api`,SIMPLES_URL:`http://127.0.0.1:${c.simplesPort}/api`}});
  children.set(s.name,child);child.stdout.pipe(process.stdout);child.stderr.pipe(process.stderr);log('started',s.name);
  child.on('error',()=>log('spawn-failed',s.name));
  child.on('close',()=>{children.delete(s.name);if(stopping)return;const recent=(failures.get(s.name)||[]).filter(t=>Date.now()-t<60000);recent.push(Date.now());failures.set(s.name,recent);log('exited',s.name);if(recent.length>=4){shutdown(1);return;}setTimeout(()=>start(s),Math.min(1000*2**recent.length,15000));});
 }
 const alive=new Map();const started=Date.now();let probing=false;
 const monitor=setInterval(async()=>{if(stopping||probing||Date.now()-started<180000)return;probing=true;try{for(const s of services){let healthy=false;try{healthy=(await fetch(s.health,{signal:AbortSignal.timeout(3000)})).ok;}catch{}const count=healthy?0:(alive.get(s.name)||0)+1;alive.set(s.name,count);if(count>=3){log('unhealthy',s.name);children.get(s.name)?.kill();alive.set(s.name,0);break;}}}finally{probing=false;}},15000);
 function shutdown(code=0){if(stopping)return;stopping=true;clearInterval(monitor);for(const child of children.values())child.kill('SIGTERM');setTimeout(()=>{for(const child of children.values())child.kill('SIGKILL');rmSync(work,{recursive:true,force:true});process.exit(code);},3000);}
 process.on('SIGTERM',()=>shutdown());process.on('SIGINT',()=>shutdown());
 process.on('message',message=>{if(message==='shutdown')shutdown();});
 for(const s of services)start(s);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await supervise();

