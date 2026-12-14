import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createApp } from './app.ts';
import { readFileSync } from 'node:fs';
const here=fileURLToPath(new URL('..',import.meta.url));
const edgeSecret=process.env.EDGE_SECRET_FILE?readFileSync(process.env.EDGE_SECRET_FILE,'utf8').trim():undefined;
if(process.env.APP_ENV==='production'&&!edgeSecret)throw new Error('Produção exige EDGE_SECRET_FILE.');
const app=await createApp({root:process.env.CALCULATRIBUTO_ROOT || resolve(here,'..'),dist:resolve(here,'dist'),edgeSecret,
 publicOrigin:process.env.PUBLIC_ORIGIN,allowedHosts:process.env.ALLOWED_HOSTS?.split(',').filter(Boolean),indexable:process.env.INDEXABLE==='true'});
const port=Number(process.env.PORT || 4321);
const host=process.env.HOST || '127.0.0.1';
if(host!=='127.0.0.1'&&!edgeSecret)throw new Error('Bind não local exige autenticação da borda.');
await app.listen({port,host});
console.log(JSON.stringify({event:'started',app:'CalculaTributo',port,host,environment:process.env.APP_ENV||'staging'}));
for(const signal of ['SIGINT','SIGTERM'] as const) process.on(signal,async()=>{await app.close();process.exit(0);});
