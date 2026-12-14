import { z } from 'zod';
const code = (length: number) => z.string().regex(new RegExp(`^\\d{${length}}$`));
const amount = z.number().min(0).max(9999999999999.99);
const rate = z.number().min(0).max(100);
const decimal = z.string().regex(/^\d{1,13}(\.\d{1,2})?$/);
const rateText = z.string().regex(/^\d{1,3}(\.\d{1,34})?$/).refine(v => Number(v) <= 100);
export const date = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/).refine(v => {
  const d = new Date(v + 'T12:00:00Z'); return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
}, 'Informe uma data válida.');
const iso = z.string().max(40).refine(v => /^20\d{2}-\d{2}-\d{2}T/.test(v) && date.safeParse(v.slice(0,10)).success && Number.isFinite(Date.parse(v)));
const identity = { id: z.string().min(1).max(80), versao: z.string().min(1).max(20) };
const selective = z.object({ cst: code(3), cClassTrib: code(6), baseCalculo: amount,
  quantidade: amount.optional(), unidade: z.string().regex(/^[A-Za-z0-9³²%]{1,8}$/).optional(),
  impostoInformado: amount.optional() }).strict();
const nominal = z.object({ cbs: rate.optional(), ibsEstadual: rate.optional(), ibsMunicipal: rate.optional(),
  impostoSeletivo: z.object({ adValorem: rate.optional(), adRem: amount.optional() }).strict().optional() }).strict();
const regularItem = z.object({ numero: z.number().int().min(1).max(9999999), cst: code(3), cClassTrib: code(6),
  ncm: code(8).optional(), nbs: code(9).optional(), baseCalculo: amount.optional(),
  quantidade: amount.optional(), unidade: z.string().regex(/^[A-Za-z0-9³²%]{1,8}$/).optional(),
  impostoSeletivo: selective.optional(), aliquotasNominais: nominal.optional() }).strict()
  .refine(v => !(v.ncm && v.nbs), 'Escolha NCM ou NBS.');
export const regularSchema = z.object({ ...identity, dhFatoGerador: iso,
  uf: z.string().regex(/^[A-Z]{2}$/), municipio: z.number().int().min(1000000).max(9999999),
  tpDoc: z.number().int().min(1).max(999).optional(),
  gCompraGov: z.object({ tpEnteGov: z.number().int().min(1).max(6), tpOperGov: z.number().int().min(1).max(5).optional() }).strict().optional(),
  itens: z.array(regularItem).min(1).max(20) }).strict();
const pair = z.object({ pCBSSN: rateText.nullable().optional(), pIBSSN: rateText.nullable().optional() }).strict();
const annex = pair.extend({ semRedistribuicaoISS: pair.optional() });
const effective = z.object({ fatorR: z.boolean().nullable().optional(), impedimentoSublimite: z.boolean().optional(),
  anexoI: pair.optional(), anexoII: pair.optional(), anexoIII: annex.optional(), anexoIV: annex.optional(), anexoV: annex.optional() }).strict();
const snItem = z.object({ numero: z.number().int().min(1).max(9999999), cClassTrib: code(6),
  cAtivSN: code(2).optional(), ncm: code(8).optional(), nbs: code(9).optional(),
  baseCalculo: decimal, valorImpostoSeletivo: decimal.optional(),
  tribISSQN: z.enum(['1','2','3','4']).optional(), tpRetISSQN: z.enum(['1','2','3']).optional(),
  tpBM: z.enum(['1','2','3','4']).optional() }).strict().refine(v => !(v.ncm && v.nbs));
export const simplesSchema = z.object({ ...identity, data: date,
  tpDoc: z.enum(['55','65','57','67','63','93','62','91']), CRT: z.enum(['1','2','3','4']).optional(),
  tpRegimeIBSCBS: z.enum(['1','2']).optional(), opSimpNac: z.enum(['1','2','3','4']).optional(),
  regApIBSCBSSN: z.enum(['1','2','3']).optional(), regApTribSN: z.enum(['1','2','3']).optional(),
  tpEnteGov: z.enum(['1','2','3','4']).optional(), aliquotasEfetivas: effective.optional(),
  itens: z.array(snItem).min(1).max(20) }).strict();
export const calculateSchema = z.discriminatedUnion('engine', [
  z.object({ engine: z.literal('regular'), operation: regularSchema }).strict(),
  z.object({ engine: z.literal('simples'), operation: simplesSchema }).strict()
]);
export const baseSchema = z.object({ anoFatoGerador: z.number().int().min(2026).max(2099),
  tipoDocumento: z.union([z.literal(55),z.literal(65)]), natureza: z.enum(['bem','servico']),
  vProd: amount, vFrete: amount.optional(), vSeg: amount.optional(), vOutro: amount.optional(), vDesc: amount.optional(),
  vIS: amount.optional(), vPIS: amount.optional(), vCOFINS: amount.optional(), vICMS: amount.optional(), vFCP: amount.optional()
}).strict();
export const catalogSchema = z.object({ kind: z.enum(['classification','ncm','nbs','municipality','activities','ufs']),
  q: z.string().max(100).default(''), date, nature: z.enum(['product','service']).optional(),
  tax: z.enum(['CBS','IS']).default('CBS'), uf: z.string().regex(/^[A-Z]{2}$/).optional(),
  doc: z.enum(['55','65','57','67','63','93','62','91']).optional(), engine: z.enum(['regular','simples']).optional()
}).strict();
