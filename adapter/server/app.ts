import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import staticFiles from '@fastify/static';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { createAdmission } from './limits.ts';
import { calculateSchema, catalogSchema, baseSchema } from './validation.ts';
import { openCatalog } from './catalog.ts';
import { projectResult, type Engine } from '../src/lib/result.ts';
export interface AppOptions { root: string; dist: string; rateMax?: number; fetcher?: typeof fetch;
  regularUrl?: string; simplesUrl?: string; edgeSecret?: string; publicOrigin?: string; allowedHosts?: string[]; indexable?: boolean; maxQueued?:number;queueWaitMs?:number; }
export async function createApp(options: AppOptions) {
  const app = Fastify({ logger: false, bodyLimit: 49152, requestTimeout: 15000,
    connectionTimeout: 15000, trustProxy: false, onProtoPoisoning: 'error', onConstructorPoisoning: 'error' });
  const catalog=openCatalog(resolve(options.root,'upstream/regular/calculadora/db/calculadora-pro.db'));
  const bases={regular:options.regularUrl || process.env.REGULAR_URL || 'http://127.0.0.1:8080/api',
    simples:options.simplesUrl || process.env.SIMPLES_URL || 'http://127.0.0.1:8082/api'};
  for(const base of Object.values(bases)){const u=new URL(base);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)throw new Error('Configuração upstream inválida');}
  const allowedHosts=new Set(options.allowedHosts || ['127.0.0.1:4321','localhost:4321',`127.0.0.1:${process.env.PORT || 4321}`,`localhost:${process.env.PORT || 4321}`]);
  const authenticatedIps=new WeakMap<object,string>();
  const safeEqual=(a:string,b:string)=>timingSafeEqual(createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest());
  if(options.edgeSecret && options.edgeSecret.length<32)throw new Error('O segredo da borda deve ter pelo menos 32 caracteres.');
  app.addHook('onClose',()=>catalog.close());
  await app.register(rateLimit,{ global: false, max: 120, timeWindow: '1 minute',keyGenerator:req=>authenticatedIps.get(req)||req.ip,
    errorResponseBuilder: () => ({ statusCode: 429, error: 'Muitas solicitações. Aguarde um minuto e tente novamente.' }) });
  app.addHook('onRequest',async(req,reply)=>{
    const host=req.headers.host || '';
    if(!allowedHosts.has(host)) return reply.code(403).send({error:'Endereço do site não autorizado.'});
    reply.header('X-Content-Type-Options','nosniff').header('Referrer-Policy','no-referrer')
      .header('X-Frame-Options','DENY').header('Permissions-Policy','camera=(), microphone=(), geolocation=()')
      .header('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    if(!options.indexable)reply.header('X-Robots-Tag','noindex, nofollow, noarchive');
    if(req.url.startsWith('/api/')) {
      reply.header('Cache-Control','no-store').header('X-Robots-Tag','noindex');
      const origin=req.headers.origin;
      if(origin && ![`http://${host}`,`https://${host}`,options.publicOrigin].filter(Boolean).includes(origin)) return reply.code(403).send({error:'Origem não autorizada.'});
      if(req.headers['sec-fetch-site']==='cross-site') return reply.code(403).send({error:'Requisição externa bloqueada.'});
      if(options.edgeSecret){
        const token=req.headers['x-calculatributo-key'];
        if(typeof token!=='string'||!safeEqual(token,options.edgeSecret))return reply.code(403).send({error:'Acesso permitido somente pela borda autorizada.'});
        const ip=req.headers['x-calculatributo-ip'];
        if(typeof ip==='string'&&isIP(ip))authenticatedIps.set(req,ip);
      }
    }
  });
  app.setErrorHandler((error,_req,reply)=>{
    const errorCode=(error as {statusCode?:number}).statusCode;
    const status=errorCode && errorCode>=400 && errorCode<500 ? errorCode : 500;
    reply.code(status).send({error: status===413?'A solicitação excede o limite de 48 KiB.':status===429?'Muitas solicitações. Aguarde um minuto.':status===415?'Envie os dados em JSON.':status===400?'Dados inválidos. Revise os campos.':'Não foi possível concluir a solicitação. Tente novamente.'});
  });
  app.get('/api/health',{config:{rateLimit:{max:60,timeWindow:'1 minute'}}},async()=>({status:'ok', app:'CalculaTributo', version:'0.3.0', independent:true}));
  app.get('/healthz',{config:{rateLimit:{max:60,timeWindow:'1 minute'}}},async(_req,reply)=>{
    const healthy=await Promise.all(Object.entries(bases).map(async([engine,base])=>{
      try{return (await (options.fetcher||fetch)(base+(engine==='regular'?'/calculadora/dados-abertos/versao':'/versao'),{redirect:'error',signal:AbortSignal.timeout(2000)})).ok;}catch{return false;}
    }));
    return reply.header('Cache-Control','no-store').code(healthy.every(Boolean)?200:503).send({status:healthy.every(Boolean)?'ready':'starting'});
  });
  app.get('/internal/ready',async(req,reply)=>{
    if(!['127.0.0.1','::1'].includes(req.ip))return reply.code(403).send({status:'forbidden'});
    const statuses=await Promise.all(Object.entries(bases).map(async([engine,base])=>{
      try{const r=await (options.fetcher||fetch)(base+(engine==='regular'?'/calculadora/dados-abertos/versao':'/versao'),{redirect:'error',signal:AbortSignal.timeout(2000)});return r.status===200;}catch{return false;}
    }));
    return reply.code(statuses.every(Boolean)?200:503).send({status:statuses.every(Boolean)?'ready':'degraded',regular:statuses[0],simples:statuses[1]});
  });
  app.get('/api/catalog',{config:{rateLimit:{max:120,timeWindow:'1 minute'}}},async(req,reply)=>{
    const parsed=catalogSchema.safeParse(req.query);
    if(!parsed.success) return reply.code(400).send({error:'Parâmetros de busca inválidos.'});
    return { source:'Base oficial Receita Federal · V0074', items:catalog.search(parsed.data) };
  });
  const admission=createAdmission(4,options.maxQueued??16,options.queueWaitMs??1500);
  async function upstream(engine: Engine,path: string,payload: unknown) {
    const base=bases[engine];
    const res=await (options.fetcher || fetch)(base+path,{method:'POST',headers:{'content-type':'application/json','accept':'application/json'},
      body:JSON.stringify(payload),signal:AbortSignal.timeout(10000),redirect:'error'});
    const reader=res.body?.getReader();if(!reader)throw new Error('EMPTY_UPSTREAM');
    const chunks:Uint8Array[]=[];let length=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>2_000_000){await reader.cancel();throw new Error('UPSTREAM_TOO_LARGE');}chunks.push(value);}}
    finally{reader.releaseLock();}
    const text=Buffer.concat(chunks).toString('utf8');
    const data=JSON.parse(text);
    if(!data || typeof data!=='object' || Array.isArray(data)) throw new Error('INVALID_UPSTREAM');
    const warnings: string[]=[];
    const officialHeaders: Record<string,string>={};
    const descriptions:Record<string,string>={
      '1':'Alíquotas da CBS e do IBS ainda não definidas em lei.',
      '2':'Alíquotas da CBS e do IBS e redutor em compras governamentais ainda não definidos em lei.',
      '3':'Alíquotas da CBS e do IBS, alíquotas e classificações tributárias do IS ainda não definidos em lei.',
      '4':'Alíquotas da CBS e do IBS, redutor de compras governamentais fictícios, alíquotas e classificações do IS ainda não definidos em lei.',
      '5':'Para a classificação tributária informada, a alíquota ainda não foi definida em lei.',
      '6':'Alíquotas da CBS, do IBS e do IS informadas pelo usuário; redutor em compras governamentais não definido.'
    }; // Descrições do cabeçalho no contrato OpenAPI oficial; sem inferir alíquotas.
    for(const [key,value] of res.headers) {
      if(/warning|simulad|^x-calc-(app|db)-version$/i.test(key))officialHeaders[key]=value;
      if(/warning|simulad/i.test(key))warnings.push(key==='x-warning-dados-simulados'&&descriptions[value]?`Aviso do motor: ${descriptions[value]}`:`Aviso do motor (${key}): ${value}`);
    }
    return {data,httpStatus:res.status,warnings,officialHeaders,
      engineVersion:res.headers.get('x-calc-app-version'),databaseVersion:res.headers.get('x-calc-db-version')};
  }
  app.post('/api/calculate',{config:{rateLimit:{max:options.rateMax ?? 30,timeWindow:'1 minute'}}},async(req,reply)=>{
    const parsed=calculateSchema.safeParse(req.body);
    if(!parsed.success) return reply.code(400).send({error:'Revise os dados enviados.',fields:parsed.error.issues.map(e=>({path:e.path.join('.'),message:e.message})).slice(0,12)});
    const {engine,operation}=parsed.data;
    if(engine==='regular' && !catalog.municipalityMatches(operation.municipio,operation.uf)) return reply.code(400).send({error:'O município não pertence à UF informada.'});
    const release=await admission.acquire();
    if(!release)return reply.code(503).header('Retry-After','2').send({error:'Calculadora ocupada. Tente novamente em instantes.'});
    try {
      const result=await upstream(engine,engine==='regular'?'/calculadora/observabilidade/regime-geral':'/calculadora/observabilidade/simples-nacional/nao-assistido',operation);
      if(result.httpStatus>=500) return reply.code(502).send({error:'O motor oficial não conseguiu processar este cenário. Tente novamente.'});
      return reply.code(result.httpStatus).send({engine,build:'CalculaTributo-security-r1',version:result.engineVersion || (engine==='regular'?'1.7.3':'1.0.2'),receivedAt:new Date().toISOString(),
        ...result, summary:projectResult(engine,result.data,Boolean(result.officialHeaders['x-warning-dados-simulados']))});
    } catch { return reply.code(502).send({error:'O motor oficial está iniciando ou temporariamente indisponível. Aguarde e tente novamente.'}); }
    finally{release();}
  });
  app.post('/api/base',{config:{rateLimit:{max:30,timeWindow:'1 minute'}}},async(req,reply)=>{
    const parsed=baseSchema.safeParse(req.body); if(!parsed.success) return reply.code(400).send({error:'Componentes da base inválidos.'});
    const release=await admission.acquire();
    if(!release)return reply.code(503).header('Retry-After','2').send({error:'Calculadora ocupada. Tente novamente.'});
    try { const result=await upstream('regular','/calculadora/base-calculo/base-calculo-unificada',parsed.data); return reply.code(result.httpStatus>=500?502:result.httpStatus).send(result); }
    catch {return reply.code(502).send({error:'Não foi possível consultar o motor para apurar a base.'});}finally{release();}
  });
  if(existsSync(options.dist)) await app.register(staticFiles,{root:options.dist,index:['index.html'],dotfiles:'deny',redirect:true,
    setHeaders(res,path){res.header('Cache-Control',path.includes('/_astro/') || path.includes('\\_astro\\')?'public, max-age=31536000, immutable':'no-cache');}});
  app.setNotFoundHandler((_req,reply)=>reply.code(404).type('application/json').send({error:'Página ou operação não encontrada.'}));
  return app;
}


