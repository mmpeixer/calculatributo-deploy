/** Admissão limitada: quatro cálculos ativos, dezesseis na fila, espera máxima de 1,5s. */
export function createAdmission(maxActive=4,maxQueued=16,waitMs=1500){
 let active=0;
 const queue:{grant:(release:()=>void)=>void;timer:ReturnType<typeof setTimeout>}[]=[];
 function releaseToken(){
  let released=false;
  return ()=>{if(released)return;released=true;const next=queue.shift();if(next){clearTimeout(next.timer);next.grant(releaseToken());}else active--;};
 }
 async function acquire():Promise<(()=>void)|null>{
  if(active<maxActive){active++;return releaseToken();}
  if(queue.length>=maxQueued)return null;
  return new Promise(resolve=>{
   const entry={grant:resolve,timer:setTimeout(()=>{const i=queue.indexOf(entry);if(i>=0)queue.splice(i,1);resolve(null);},waitMs)};
   queue.push(entry);
  });
 }
 return {acquire};
}
