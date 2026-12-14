import { DatabaseSync } from 'node:sqlite';
export function openCatalog(filename: string) {
  const db = new DatabaseSync(filename, { readOnly: true });
  db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=2000;');
  const normalize = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  db.function('normalize', { deterministic: true }, normalize);
  const alive = (start: string, end: string) => `${start} <= ? AND (${end} IS NULL OR ${end} >= ?)`;
  const active=(row: any, date: string)=>row.start<=date && (!row.end || row.end>=date);
  const vocabularies = Object.fromEntries(['NCM','NBS'].map(prefix=>{
    const rows=db.prepare(`SELECT ${prefix}_CD AS code, ${prefix}_DESCRICAO AS description, ${prefix}_INICIO_VIGENCIA AS start, ${prefix}_FIM_VIGENCIA AS end FROM ${prefix}`).all() as any[];
    const descriptions=new Map(rows.map(row=>[row.code,row.description]));
    const leaves=rows.filter(row=>row.code.length===(prefix==='NCM'?8:9)).map(row=>{
      const words=[];for(let size=2;size<=row.code.length;size++){const description=descriptions.get(row.code.slice(0,size));if(description)words.push(description);}
      return {...row,text:normalize(words.join(' ')),context:words.join(' › ')};
    });
    return [prefix,leaves];
  }));
  const associations=Object.fromEntries([['NCM','NCMA'],['NBS','NBSA']].map(([kind,prefix])=>[kind,
    db.prepare(`SELECT ${prefix}_${kind}_CD AS code, ${prefix}_CLTR_ID AS id, ${prefix}_INICIO_VIGENCIA AS start, ${prefix}_FIM_VIGENCIA AS end FROM ${kind}_APLICAVEL`).all() as any[]]));
  // Índice de busca apenas em memória, composto de descrições e vínculos oficiais.
  // Nenhuma tabela ou regra tributária é criada ou alterada.
  function relatedClasses(term: string, kind: string, date: string) {
    const prefixes=new Set<string>();
    for(const row of vocabularies[kind])if(active(row,date)&&(row.text.includes(term)||row.code.startsWith(term)))for(let n=2;n<=row.code.length;n++)prefixes.add(row.code.slice(0,n));
    return [...new Set(associations[kind].filter((row:any)=>active(row,date)&&prefixes.has(row.code)).map((row:any)=>Number(row.id)))];
  }
  function search(p: { kind: string; q: string; date: string; nature?: string; tax: string; uf?: string; doc?: string; engine?: string }) {
    const tokens = normalize(p.q).trim().split(/\s+/).filter(Boolean).slice(0,6);
    let sql = '', args: (string|number)[] = [];
    if (p.kind === 'ufs') return db.prepare('SELECT UF_SIGLA AS code, UF_NOME AS description FROM UF ORDER BY UF_SIGLA').all();
    if (p.kind === 'activities') {
      sql = `SELECT DISTINCT ATSN_CATIVSN AS code, ATSN_DESCRICAO AS description, ATSN_ANEXO_SEM_FATOR_R AS annex,
        ATSN_ANEXO_COM_FATOR_R AS factorAnnex, ATSN_IN_ISS_NO_SIMPLES AS hasIss,
        ATSN_IN_ADMITE_BENEFICIO_MUNICIPAL AS municipalBenefit FROM ATIVIDADE_SIMPLES_NACIONAL a
        JOIN TIPO_DFE_ATIVIDADE_SIMPLES_NACIONAL t ON TDAS_ATSN_ID=ATSN_ID
        JOIN TIPO_DFE d ON d.TPDF_ID=t.TDAS_TPDF_ID WHERE ${alive('ATSN_INICIO_VIGENCIA','ATSN_FIM_VIGENCIA')}
        AND ${alive('TDAS_INICIO_VIGENCIA','TDAS_FIM_VIGENCIA')} AND TPDF_TIPO=? ORDER BY ATSN_ORDEM`;
      return db.prepare(sql).all(p.date,p.date,p.date,p.date,Number(p.doc || '55'));
    }
    if (p.kind === 'classification') {
      sql = `SELECT DISTINCT c.CLTR_CD AS code, c.CLTR_DESCRICAO AS description, s.SITR_CD AS cst,
        c.CLTR_NOMENCLATURA AS nomenclature, c.CLTR_TPRBSN AS revenueType FROM CLASSIFICACAO_TRIBUTARIA c
        JOIN SITUACAO_TRIBUTARIA s ON s.SITR_ID=c.CLTR_SITR_ID
        JOIN TRIBUTO_SITUACAO_TRIBUTARIA t ON t.TRST_SITR_ID=s.SITR_ID
        JOIN TRIBUTO b ON b.TBTO_ID=t.TRST_TBTO_ID
        WHERE b.TBTO_SIGLA=? AND ${alive('c.CLTR_INICIO_VIGENCIA','c.CLTR_FIM_VIGENCIA')}
        AND ${alive('s.SITR_INICIO_VIGENCIA','s.SITR_FIM_VIGENCIA')} AND ${alive('t.TRST_INICIO_VIGENCIA','t.TRST_FIM_VIGENCIA')}`;
      args=[p.tax,p.date,p.date,p.date,p.date,p.date,p.date];
      if (p.engine === 'simples') sql += ' AND c.CLTR_TPRBSN > 0';
      if (p.nature) { sql += " AND (c.CLTR_NOMENCLATURA IS NULL OR c.CLTR_NOMENCLATURA='' OR c.CLTR_NOMENCLATURA LIKE ?)"; args.push(p.nature === 'service' ? '%NBS%' : '%NCM%'); }
      for (const t of tokens) {
        const related=relatedClasses(t,p.nature==='service'?'NBS':'NCM',p.date);
        sql += ' AND (normalize(c.CLTR_DESCRICAO) LIKE ? OR c.CLTR_CD LIKE ?';args.push('%'+t+'%',t+'%');
        if(related.length){sql+=` OR c.CLTR_ID IN (${related.map(()=>'?').join(',')})`;args.push(...related);}
        sql+=')';
      }
      sql += ' ORDER BY CASE WHEN c.CLTR_CD=? THEN 0 WHEN c.CLTR_CD LIKE ? THEN 1 ELSE 2 END,c.CLTR_CD LIMIT 24';
      args.push(p.q,p.q+'%');
    } else if (p.kind === 'municipality') {
      sql=`SELECT m.MUNI_CD AS code, m.MUNI_NOME AS description, u.UF_SIGLA AS uf FROM MUNICIPIO m
        JOIN UF u ON u.UF_CD=m.MUNI_UF_CD WHERE date(m.MUNI_INICIO_VIGENCIA)<=? AND (m.MUNI_FIM_VIGENCIA IS NULL OR date(m.MUNI_FIM_VIGENCIA)>=?)`;
      args=[p.date,p.date]; if(p.uf){sql+=' AND u.UF_SIGLA=?';args.push(p.uf);}
      for(const t of tokens){sql+=' AND (normalize(m.MUNI_NOME) LIKE ? OR CAST(m.MUNI_CD AS TEXT) LIKE ?)'; args.push('%'+t+'%',t+'%');}
      sql+=' ORDER BY m.MUNI_NOME LIMIT 24';
    } else {
      const rows=vocabularies[p.kind==='ncm'?'NCM':'NBS'];
      const rank=(code:string)=>code===p.q?0:code.startsWith(p.q)?1:2;
      return rows.filter((row:any)=>active(row,p.date)&&tokens.every(t=>row.text.includes(t)||row.code.startsWith(t)))
        .sort((a:any,b:any)=>rank(a.code)-rank(b.code)||a.code.localeCompare(b.code)).slice(0,24)
        .map(({code,description,context}:any)=>({code,description,context}));
    }
    return db.prepare(sql).all(...args);
  }
  function municipalityMatches(code: number, uf: string) {
    return Boolean(db.prepare('SELECT 1 FROM MUNICIPIO m JOIN UF u ON u.UF_CD=m.MUNI_UF_CD WHERE m.MUNI_CD=? AND u.UF_SIGLA=?').get(code,uf));
  }
  return { search, municipalityMatches, close: () => db.close() };
}
