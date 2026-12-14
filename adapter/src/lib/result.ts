/** Projeção dos campos publicados pelos motores. Não calcula tributos. */
export type Engine = 'regular' | 'simples';
export type JsonObject = Record<string, any>;
export const stateLabels: Record<string, string> = {
  CALCULADO: 'Calculado', CALCULO_SIMULADO: 'Simulação',
  INCONSISTENCIA_ENTRADA: 'Revise os dados', NAO_IMPLEMENTADO: 'Cenário não implementado',
  FALHA_TECNICA: 'Falha no motor', NAO_CALCULADO: 'Não calculado',
  SOMENTE_RECEITA: 'Somente receita', PENDENTE: 'Apuração pendente'
};
export function projectResult(engine: Engine, data: JsonObject, officialSimulationWarning = false) {
  const items = (Array.isArray(data.objetos) ? data.objetos : []).map((item: JsonObject) => ({
    number: item.nObj,
    state: typeof item.estadoItem === 'string' ? item.estadoItem : 'DESCONHECIDO',
    label: stateLabels[item.estadoItem] || 'Estado não reconhecido — confira os detalhes',
    calculated: ['CALCULADO', 'CALCULO_SIMULADO'].includes(item.estadoItem),
    errors: Array.isArray(item.erros) ? item.erros.map((e: JsonObject) => ({
      code: String(e.code || ''), title: String(e.title || 'Revise este item'),
      detail: String(e.detail || ''), pointer: String(e.pointer || '')
    })) : [],
    reason: item.motivoEstado ?? item.motivo ?? null,
    tax: item.tribCalc ?? null
  }));
  const hasCalculated = items.some((i: JsonObject) => i.calculated);
  // Totais vêm exclusivamente dos campos totais da resposta oficial.
  const total = data.total;
  const regular = total?.tribCalc;
  const money = (v: unknown) => typeof v === 'string' || typeof v === 'number' ? String(v) : null;
  const totals = !hasCalculated ? { cbs: null, ibs: null, is: null } : engine === 'regular' ? {
    cbs: money(regular?.IBSCBSTot?.gCBS?.vCBS), ibs: money(regular?.IBSCBSTot?.gIBS?.vIBS),
    is: money(regular?.ISTot?.vIS)
  } : {
    cbs: money(total?.vCBSSNtot), ibs: money(total?.vIBSSNtot), is: money(total?.totalIs)
  };
  return { items, totals, hasCalculated,
    partial: hasCalculated && items.some((i: JsonObject) => !i.calculated),
    simulated: officialSimulationWarning || items.some((i: JsonObject) => i.state === 'CALCULO_SIMULADO') };
}
