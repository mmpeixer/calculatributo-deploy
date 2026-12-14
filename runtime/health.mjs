const port=process.env.PORT||3000;
try{const r=await fetch(`http://127.0.0.1:${port}/healthz`,{signal:AbortSignal.timeout(5000)});process.exit(r.status===200?0:1);}catch{process.exit(1);}
