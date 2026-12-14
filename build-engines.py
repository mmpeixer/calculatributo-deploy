"""Build fixado: fontes oficiais e dois overlays de dependências, sem fórmulas próprias."""
import argparse,hashlib,json,os,pathlib,shutil,subprocess,zipfile
p=argparse.ArgumentParser();p.add_argument('--destination',required=True);p.add_argument('--maven-cache');p.add_argument('--verify',action='store_true');a=p.parse_args()
here=pathlib.Path(__file__).resolve().parent;dest=pathlib.Path(a.destination).resolve()
if dest.exists():raise SystemExit('Destino existente: não sobrescrever artefatos.')
dest.mkdir(parents=True);(dest/'artifacts').mkdir();(dest/'data').mkdir();(dest/'sources').mkdir();(dest/'evidence').mkdir()
lock=json.loads((here/'upstream-lock.json').read_text(encoding='utf-8-sig'));report={'engines':{},'taxRulesModified':False}
def run(args,cwd,log):
 with (dest/'evidence'/log).open('w',encoding='utf8') as f:
  subprocess.run(args,cwd=cwd,stdout=f,stderr=subprocess.STDOUT,check=True)
for engine,jar,dependency in [('regular','api-regime-geral.jar','spring-retry-2.0.13.jar'),('simples','api-simples-nacional.jar','opentelemetry-api-1.67.0.jar')]:
 source=dest/'sources'/engine;entry=lock[engine]
 run(['git','clone','--no-checkout',entry['url'],str(source)],here,engine+'-clone.log')
 run(['git','checkout','--detach',entry['commit']],source,engine+'-checkout.log')
 actual=subprocess.check_output(['git','rev-parse','HEAD'],cwd=source,text=True).strip()
 if actual!=entry['commit']:raise RuntimeError('Commit incompatível')
 run(['git','apply','--check',str(here/'patches'/(engine+'.patch'))],source,engine+'-patch-check.log')
 run(['git','apply',str(here/'patches'/(engine+'.patch'))],source,engine+'-patch.log')
 changed=subprocess.check_output(['git','diff','--name-only'],cwd=source,text=True).splitlines()
 if changed!=['pom.xml']:raise RuntimeError('Overlay alterou arquivos inesperados')
 (source/'calculadora/db').mkdir(parents=True,exist_ok=True)
 wrapper=source/('mvnw.cmd' if os.name=='nt' else 'mvnw')
 if os.name!='nt':wrapper.chmod(0o755)
 mvn=[str(wrapper),'--batch-mode']
 if a.maven_cache:mvn+=['-Dmaven.repo.local='+str(pathlib.Path(a.maven_cache).resolve())]
 if engine=='regular':run(mvn+['flyway:migrate','-Dflyway.configFiles=flyway/flyway-pro.conf'],source,'database.log')
 else:shutil.copy2(dest/'data/calculadora-pro.db',source/'calculadora/db/calculadora-pro.db')
 run(mvn+(['clean','verify'] if a.verify else ['clean','package','-DskipTests']),source,engine+'-build.log')
 target=source/'target'/jar
 with zipfile.ZipFile(target) as z:
  if 'BOOT-INF/lib/'+dependency not in z.namelist():raise RuntimeError('Correção de segurança ausente no JAR')
 shutil.copy2(target,dest/'artifacts'/jar)
 if engine=='regular':shutil.copy2(source/'calculadora/db/calculadora-pro.db',dest/'data/calculadora-pro.db')
 report['engines'][engine]={'commit':actual,'jar':jar,'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'securityDependency':dependency,'officialTestsExecuted':a.verify}
report['databaseSha256']=hashlib.sha256((dest/'data/calculadora-pro.db').read_bytes()).hexdigest()
(dest/'provenance.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print(json.dumps(report))
