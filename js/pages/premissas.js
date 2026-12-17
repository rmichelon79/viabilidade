import { getState, setPremissas, setCenario } from '../store.js'
import { absorcaoFromVSO, vsoRates } from '../calc.js'

// ─── Lógica pura ─────────────────────────────────────────────────────────────
// Âncoras: VGV (premissa direta) e CO = custo TOTAL de obra (direto + indireto).
export function calcAnchors(p) {
  const VGV = p.vgv || 0
  const custoDireto = (p.custoM2 || 0) * (p.areaEquivalente || 0)
  const CO = custoDireto * (1 + (p.custoIndireto || 0) / 100)
  return { VGV, custoDireto, CO }
}

const _dec1 = n => (Math.round((n || 0) * 10) / 10)

// Nº de meses de IPTU: do mês 0 até a entrega (inclusive), idêntico ao que o
// fluxo acumula em calc.js (IPTU incide até mesEntr = obraInício + prazoObra).
// Usa o início real da obra (obraInicioMes), não o fim do desenvolvimento.
export function iptuMeses(p) {
  const obraInicio = Number.isFinite(p.obraInicioMes) ? (p.obraInicioMes | 0) : (p.mesesDesenvolvimento | 0)
  return obraInicio + (p.prazoObra | 0) + 1
}

// Grupos na ordem de apresentação pedida.
export const GROUPS = [
  { id: 'terreno',   title: 'PERMUTA E CUSTOS DO TERRENO' },
  { id: 'incorp',    title: 'CUSTOS DE INCORPORAÇÃO' },
  { id: 'obra',      title: 'CUSTOS DE OBRA' },
  { id: 'comercial', title: 'CUSTOS COMERCIAIS' },
  { id: 'marketing', title: 'DESPESAS DE MARKETING' },
  { id: 'adm',       title: 'DESPESAS ADMINISTRATIVAS' },
]

// kind: 'pct' (campo % VGV) | 'obra' (custoM2×área) | 'indireto' (% custo direto)
export const COST_ROWS = [
  { group: 'terreno',   desc: 'Permuta financeira do terreno', kind: 'pct', key: 'permutaFinanceira' },
  { group: 'terreno',   desc: 'Permuta física do terreno',     kind: 'pct', key: 'permutaFisica' },
  { group: 'terreno',   desc: 'Aquisição do Terreno',          kind: 'pct', key: 'aquisicaoTerreno' },
  { group: 'terreno',   desc: 'Legalização do Terreno (ITBI)', kind: 'pct', key: 'itbiRegistro' },
  { group: 'terreno',   desc: 'IPTU do terreno (até a entrega)', kind: 'iptu', key: 'iptuAnual' },
  { group: 'incorp',    desc: 'Consultorias e Projetos de Incorporação', kind: 'pct', key: 'projetos' },
  { group: 'incorp',    desc: 'Alvarás e licenças',            kind: 'pct', key: 'alvaras' },
  { group: 'incorp',    desc: 'Taxas e Registros da Incorporação', kind: 'pct', key: 'registrosInc' },
  { group: 'incorp',    desc: 'Seguros da Incorporação',       kind: 'pct', key: 'seguros' },
  { group: 'obra',      desc: 'Custo direto de obra',          kind: 'obra' },
  { group: 'obra',      desc: 'Custo indireto (BDI, fiscaliz.)', kind: 'indireto' },
  { group: 'comercial', desc: 'Comissões de vendas',           kind: 'pct', key: 'comissoes' },
  { group: 'comercial', desc: 'Equipe Comercial',              kind: 'pct', key: 'gestaoComercial' },
  { group: 'marketing', desc: 'Marketing',                     kind: 'pct', key: 'marketing' },
  { group: 'adm',       desc: 'Gestão da incorporação / adm',  kind: 'pct', key: 'gestaoAdm' },
]

const EDITAVEIS = {
  pct:      ['global', 'pctVGV', 'pctCO'],
  iptu:     ['global', 'pctVGV'],   // total e % efetivo editáveis (back-solve da taxa a.a.)
  obra:     [],   // só leitura — edita pelos campos R$/m² e área acima
  indireto: [],   // só leitura — edita pelo campo % indireto acima
}
function isEditable(row, col) { return EDITAVEIS[row.kind].includes(col) }

export function readRow(row, p, A) {
  const safe = (n, dd) => (dd ? n / dd : 0)
  if (row.kind === 'pct') {
    const pctVGV = p[row.key] || 0
    const global = pctVGV / 100 * A.VGV
    return { global, pctVGV, pctCO: safe(global, A.CO) * 100 }
  }
  if (row.kind === 'iptu') {
    const meses = iptuMeses(p)
    const global = A.VGV * (p.iptuAnual || 0) / 100 * meses / 12
    return { global, pctVGV: safe(global, A.VGV) * 100, pctCO: safe(global, A.CO) * 100 }
  }
  if (row.kind === 'obra') {
    const global = (p.areaEquivalente || 0) * (p.custoM2 || 0)
    return { global, pctVGV: safe(global, A.VGV) * 100, pctCO: safe(global, A.CO) * 100 }
  }
  const global = A.custoDireto * (p.custoIndireto || 0) / 100
  return { global, pctVGV: safe(global, A.VGV) * 100, pctCO: safe(global, A.CO) * 100 }
}

export function writeRow(row, col, val, p, A) {
  const v = Number(val) || 0
  const safe = (n, dd) => (dd ? n / dd : 0)
  if (row.kind === 'pct') {
    if (col === 'pctVGV') return { [row.key]: v }
    if (col === 'global') return { [row.key]: safe(v, A.VGV) * 100 }
    if (col === 'pctCO')  return { [row.key]: safe(v / 100 * A.CO, A.VGV) * 100 }
  } else if (row.kind === 'iptu') {
    const meses = iptuMeses(p)
    const fator = A.VGV * meses / 12   // global = iptuAnual/100 * fator
    if (col === 'global') return { iptuAnual: safe(v, fator) * 100 }
    if (col === 'pctVGV') return { iptuAnual: safe(v / 100 * A.VGV, fator) * 100 }
  } else if (row.kind === 'obra') {
    const area = p.areaEquivalente || 0
    if (col === 'global') return { custoM2: safe(v, area) }
    if (col === 'pctVGV') return { custoM2: safe(v / 100 * A.VGV, area) }
  } else if (row.kind === 'indireto') {
    if (col === 'global') return { custoIndireto: safe(v, A.custoDireto) * 100 }
    if (col === 'pctVGV') return { custoIndireto: safe(v / 100 * A.VGV, A.custoDireto) * 100 }
  }
  return {}
}

const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const nf2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const brl = v => 'R$ ' + nf0.format(Math.round(v || 0))
function fmtCol(col, v) {
  if (v === null || v === undefined || Number.isNaN(v)) return ''
  if (col === 'global') return nf0.format(Math.round(v))
  return nf2.format(v)
}

// ─── Render ──────────────────────────────────────────────────────────────────
function costTable(groupId, showPctCO = true) {
  const cols = showPctCO ? ['global', 'pctVGV', 'pctCO'] : ['global', 'pctVGV']
  const rowsHtml = COST_ROWS
    .map((row, i) => ({ row, i }))
    .filter(x => x.row.group === groupId)
    .map(({ row, i }) => {
      const cellOf = (c) => {
        if (isEditable(row, c)) return `<td class="td-r"><input class="td-input td-num" type="text" inputmode="decimal" data-r="${i}" data-c="${c}"></td>`
        return `<td class="td-r td-calc" data-cc="${c}" data-rr="${i}"></td>`
      }
      return `<tr data-row="${i}"><td class="fl">${row.desc}</td>${cols.map(cellOf).join('')}</tr>`
    }).join('')
  const thPctCO = showPctCO ? '<th class="th-r">% custo obra</th>' : ''
  return `
  <table class="data-table prem-mini">
    <thead><tr><th>Descrição</th><th class="th-r">Valor global (R$)</th><th class="th-r">% VGV</th>${thPctCO}</tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>`
}

export function render(container) {
  container.innerHTML = `
<div class="page-header">
  <div class="prem-emp-top" id="prem-emp-nome">—</div>
  <h1 class="page-title">Premissas</h1>
  <p class="page-sub">Custos interligados (edite valor global, % VGV ou % custo obra — os outros recalculam)</p>
</div>

<style>
  .prem-mini { width:100%; }
  .prem-mini th, .prem-mini td { padding:5px 8px; }
  .prem-mini td.fl { color:#374151; }
  .prem-mini .td-calc { color:#64748b; }
  .prem-mini .td-input { width:100%; }
  .prem-card .card-title { display:flex; justify-content:space-between; align-items:baseline; }
  .prem-card .ct-sub { font-weight:400; color:#64748b; font-size:.72rem; letter-spacing:0; text-transform:none; }
  .prem-note { font-size:.74rem; line-height:1.4; color:#64748b; background:#f6faef; border-left:3px solid #7AA436; border-radius:4px; padding:7px 9px; margin:4px 0 10px; }
  .anchor-bar { display:flex; gap:28px; flex-wrap:wrap; }
  .prem-emp-top { font-size:1.4rem; font-weight:700; color:#22201B; margin-bottom:2px; }
  .obra-total { display:flex; justify-content:space-between; align-items:baseline; margin-top:10px; padding-top:10px; border-top:2px solid #22201B; font-weight:700; font-size:1.05rem; color:#22201B; }
  .obra-total #obra-total-pct { margin-left:18px; }
  .financ-val { display:flex; justify-content:space-between; align-items:baseline; margin-bottom:12px; font-weight:700; color:#22201B; }
  .iptu-calc { display:flex; justify-content:space-between; align-items:baseline; margin-top:8px; font-weight:600; color:#22201B; }
  .iptu-calc #iptu-total-pct { margin-left:18px; }
  .prem-mini th.th-r, .prem-mini td.td-r { text-align:right; }
  .prem-mini .td-input { text-align:right; }
  .vso-tab { width:100%; border-collapse:collapse; font-size:.85rem; }
  .vso-tab th, .vso-tab td { padding:5px 6px; text-align:center; white-space:nowrap; }
  .vso-tab thead th { font-size:.66rem; color:#64748b; text-transform:uppercase; letter-spacing:.04em; border-bottom:1px solid #e2e8f0; font-weight:600; }
  .vso-tab tbody th { text-align:left; font-weight:700; }
  .vso-tab tbody th.r-base { color:#5A7A1F; }
  .vso-tab tbody th.r-lenta { color:#dc2626; }
  .vso-tab tbody th.r-rapida { color:#2563eb; }
  .vso-tab input { width:52px; text-align:right; padding:3px 5px; border:1px solid #d7d3c7; border-radius:5px; font-size:.85rem; }
  .vso-tab .unit { color:#94a3b8; font-size:.7rem; margin-left:2px; }
  .vso-tab .prazo { color:#475569; font-variant-numeric:tabular-nums; }
</style>

<div class="sections-grid">

  <div class="card">
    <div class="card-title">LINHA DO TEMPO</div>
    <div class="field-row"><label class="fl">Data de início</label><input class="fi w100" type="date" data-key="data"></div>
    <div class="field-row"><label class="fl">Meses de desenvolvimento</label><div class="fi-unit"><input class="fi w80" type="number" min="0" data-key="mesesDesenvolvimento"><span class="unit">m</span></div></div>
    <div class="field-row"><label class="fl">Duração do lançamento</label><div class="fi-unit"><input class="fi w80" type="number" min="1" data-key="duracaoLancamento"><span class="unit">m</span></div></div>
    <div class="field-row"><label class="fl">Prazo de obra</label><div class="fi-unit"><input class="fi w80" type="number" min="1" data-key="prazoObra"><span class="unit">m</span></div></div>
  </div>

  <div class="card">
    <div class="card-title">VGV E RECEITA</div>
    <div class="field-row"><label class="fl">VGV bruto (tabela de preços)</label><div class="fi-unit"><input class="fi" style="width:140px" type="number" step="1000" data-key="vgv"><span class="unit">R$</span></div></div>
    <div class="field-row"><label class="fl">Área privativa de venda</label><div class="fi-unit"><input class="fi w100" type="number" step="1" data-key="areaPrivativa"><span class="unit">m²</span></div></div>
    <div class="anchor-bar" style="margin:4px 0 12px">
      <div><div class="kpi-mini-label">Preço médio de venda</div><div class="kpi-mini-val" id="anchor-pm2">–</div></div>
      <div><div class="kpi-mini-label">Custo total de obra</div><div class="kpi-mini-val" id="anchor-co">–</div></div>
    </div>
    <div class="field-row"><label class="fl">Imposto sobre receita — RET</label><div class="fi-unit"><input class="fi w80" type="number" step="0.01" data-key="impostoRET"><span class="unit">%</span></div></div>
    <div class="field-row"><label class="fl">INCC / correção durante obra (ao mês)</label><div class="fi-unit"><input class="fi w80" type="number" step="0.01" data-key="inccMensal"><span class="unit">%</span></div></div>
    <p class="prem-note">O INCC corrige <b>os dois lados</b> ao longo da obra: as receitas (parcelas da obra e saldo nas chaves, do mês da venda até o pagamento) e o custo direto + indireto de obra (do mês-base até cada desembolso). A entrada e as unidades vendidas prontas não são corrigidas. O "Custo total de obra" acima é o orçamento a valor de hoje; o custo corrigido (nominal) aparece no fluxo e no parecer.</p>
    <div class="field-row"><label class="fl">Taxa de desconto — VPL (ao ano)</label><div class="fi-unit"><input class="fi w80" type="number" step="0.5" data-key="taxaDescontoAA"><span class="unit">%</span></div></div>
    <p class="prem-note"><b>Bases de VGV usadas no modelo:</b><br>
    • <b>VGV bruto</b> (valor cheio de tabela, acima) → base da <b>margem</b> (operacional e final) e da <b>permuta financeira</b> do terreno.<br>
    • <b>VGV líquido de permuta</b> (bruto − permuta física) → base dos <b>custos atrelados à venda</b>: comissões, equipe comercial, marketing e gestão/adm.<br>
    • <b>VGV ajustado</b> (líquido de permuta já corrigido pelo INCC = receita bruta efetiva recebida) → base do <b>imposto RET</b>.</p>
  </div>

  <div class="card">
    <div class="card-title">CONDIÇÕES DE PAGAMENTO</div>
    <div class="field-row"><label class="fl">% Entrada (assinatura)</label><div class="fi-unit"><input class="fi w80" type="number" step="1" min="0" max="100" data-cen="pctEntrada"><span class="unit">%</span></div></div>
    <div class="field-row"><label class="fl">% Durante obra (parcelas)</label><div class="fi-unit"><input class="fi w80" type="number" step="1" min="0" max="100" data-cen="pctObra"><span class="unit">%</span></div></div>
    <div class="field-row"><label class="fl">% Saldo nas chaves</label><div class="fi-unit"><input class="fi w80" type="number" data-cen="pctChaves" readonly style="background:#f8fafc;color:#64748b"><span class="unit">%</span></div></div>
    <div class="obra-total"><span>Total</span><span id="cb-total">–</span></div>
  </div>

  <div class="card">
    <div class="card-title">VELOCIDADE DE VENDAS (VSO)</div>
    <p class="prem-note">% do VGV vendido por mês, em duas fases: no período de lançamento (<span id="cb-durlanc">–</span> meses, acima) e após o lançamento, até esgotar. Início das vendas: <strong id="cb-ini">–</strong>.</p>
    <table class="vso-tab">
      <thead><tr><th></th><th>Lançamento</th><th>Pós-lançamento</th><th>Prazo</th></tr></thead>
      <tbody>
        <tr><th class="r-base">Base</th>
          <td><input type="number" step="0.1" min="0" data-vso="base" data-phase="lanc" data-key="vsoLancamento"><span class="unit">%/m</span></td>
          <td><input type="number" step="0.1" min="0" data-vso="base" data-phase="pos" data-key="vsoPos"><span class="unit">%/m</span></td>
          <td class="prazo" id="prazo-base">–</td></tr>
        <tr><th class="r-lenta">Lenta</th>
          <td><input type="number" step="0.1" min="0" data-vso="lenta" data-phase="lanc" data-key="vsoLancLenta"><span class="unit">%/m</span></td>
          <td><input type="number" step="0.1" min="0" data-vso="lenta" data-phase="pos" data-key="vsoPosLenta"><span class="unit">%/m</span></td>
          <td class="prazo" id="prazo-lenta">–</td></tr>
        <tr><th class="r-rapida">Rápida</th>
          <td><input type="number" step="0.1" min="0" data-vso="rapida" data-phase="lanc" data-key="vsoLancRapida"><span class="unit">%/m</span></td>
          <td><input type="number" step="0.1" min="0" data-vso="rapida" data-phase="pos" data-key="vsoPosRapida"><span class="unit">%/m</span></td>
          <td class="prazo" id="prazo-rapida">–</td></tr>
      </tbody>
    </table>
    <p class="prem-note" style="margin-top:8px">Lenta e Rápida já vêm derivadas da Base (±<span id="cb-var">20</span>%); edite qualquer célula para fixar um valor próprio. Usadas no mapa de calor e nas linhas do gráfico de fluxo acumulado.</p>
    <div style="margin-top:12px"><canvas id="cb-abs-chart" height="150"></canvas></div>
  </div>

  <div class="card prem-card">
    <div class="card-title">PERMUTA E CUSTOS DO TERRENO</div>
    ${costTable('terreno', false)}
  </div>

  <div class="card prem-card">
    <div class="card-title">CUSTOS DE INCORPORAÇÃO</div>
    ${costTable('incorp')}
    <div class="divider"></div>
    <div class="fl-s" style="margin-bottom:6px">Desembolso — Projetos (Consultorias/Projetos + Alvarás)</div>
    <div class="field-row"><label class="fl">Início</label><div class="fi-unit"><input class="fi w80" type="number" min="0" data-key="projInicioMes"><span class="unit">m</span></div></div>
    <div class="field-row"><label class="fl">Fim</label><div class="fi-unit"><input class="fi w80" type="number" min="0" data-key="projFimMes"><span class="unit">m</span></div></div>
    <div class="field-row"><label class="fl">Curva</label>
      <select class="fi" data-key="curvaProj" style="width:160px">
        <option value="linear">Linear</option>
        <option value="s">Curva S</option>
        <option value="adiantada">S adiantada</option>
        <option value="atrasada">S atrasada</option>
      </select></div>
    <div class="divider"></div>
    <div class="fl-s" style="margin-bottom:6px">Desembolso — Legalização (ITBI + Registros da incorporação)</div>
    <div class="field-row"><label class="fl">Início</label><div class="fi-unit"><input class="fi w80" type="number" min="0" data-key="legalInicioMes"><span class="unit">m</span></div></div>
    <div class="field-row"><label class="fl">Fim</label><div class="fi-unit"><input class="fi w80" type="number" min="0" data-key="legalFimMes"><span class="unit">m</span></div></div>
    <div class="field-row"><label class="fl">Curva</label>
      <select class="fi" data-key="curvaLegal" style="width:160px">
        <option value="linear">Linear</option>
        <option value="s">Curva S</option>
        <option value="adiantada">S adiantada</option>
        <option value="atrasada">S atrasada</option>
      </select></div>
  </div>

  <div class="card prem-card">
    <div class="card-title">CUSTOS DE OBRA</div>
    <div class="field-row"><label class="fl">Área equivalente de construção</label><div class="fi-unit"><input class="fi w100" type="number" step="10" data-key="areaEquivalente"><span class="unit">m²</span></div></div>
    <div class="field-row"><label class="fl">Custo de construção</label><div class="fi-unit"><input class="fi w100" type="number" step="100" data-key="custoM2"><span class="unit">R$/m²</span></div></div>
    <div class="field-row"><label class="fl">Custo indireto (BDI, fiscalização) — sobre o custo direto</label><div class="fi-unit"><input class="fi w80" type="number" step="0.5" data-key="custoIndireto"><span class="unit">%</span></div></div>
    <div class="divider"></div>
    ${costTable('obra', false)}
    <div class="obra-total"><span>Custo total de obra</span><span><span id="obra-total-val">–</span><span id="obra-total-pct">–</span></span></div>
    <div class="divider"></div>
    <div class="fl-s" style="margin-bottom:6px">Desembolso da obra</div>
    <div class="field-row"><label class="fl">Início da obra</label><div class="fi-unit"><input class="fi w80" type="number" min="0" data-key="obraInicioMes"><span class="unit">m</span></div></div>
    <div class="field-row"><label class="fl">Curva de desembolso</label>
      <select class="fi" data-key="curvaObra" style="width:160px">
        <option value="s">Curva S (padrão)</option>
        <option value="linear">Linear</option>
        <option value="adiantada">S adiantada</option>
        <option value="atrasada">S atrasada</option>
      </select></div>
  </div>

  <div class="card prem-card">
    <div class="card-title">CUSTOS COMERCIAIS</div>
    ${costTable('comercial', false)}
  </div>

  <div class="card prem-card">
    <div class="card-title">DESPESAS DE MARKETING</div>
    ${costTable('marketing', false)}
    <div class="divider"></div>
    <div class="fl-s" style="margin-bottom:6px">Desembolso — % do budget por período <span id="mkt-soma-tag" style="font-weight:600"></span></div>
    <div class="field-row"><label class="fl">Desenvolvimento <span style="color:#7C7568">(antes do lançamento)</span></label><div class="fi-unit"><input class="fi w80" type="number" min="0" step="5" data-key="mktPctDesenv"><span class="unit">%</span></div></div>
    <div class="field-row"><label class="fl">Lançamento</label><div class="fi-unit"><input class="fi w80" type="number" min="0" step="5" data-key="mktPctLanc"><span class="unit">%</span></div></div>
    <div class="field-row"><label class="fl">Manutenção <span style="color:#7C7568">(pós-lançamento, prop. à absorção)</span></label><div class="fi-unit"><input class="fi w80" type="number" min="0" step="5" data-key="mktPctManut"><span class="unit">%</span></div></div>
  </div>

  <div class="card prem-card">
    <div class="card-title">DESPESAS ADMINISTRATIVAS</div>
    ${costTable('adm')}
  </div>

  <div class="card">
    <div class="card-title">FINANCIAMENTO</div>
    <div class="financ-val"><span>Valor do financiamento</span><span id="anchor-financ">–</span></div>
    <div class="field-row"><label class="fl">Financiamento — sobre o custo total de obra</label><div class="fi-unit"><input class="fi w80" type="number" step="1" data-key="financiamentoPct"><span class="unit">%</span></div></div>
    <div class="field-row"><label class="fl">Taxa de juros (ao ano)</label><div class="fi-unit"><input class="fi w80" type="number" step="0.1" data-key="taxaJurosAA"><span class="unit">%</span></div></div>
    <div class="field-row"><label class="fl">Mês de início do financiamento</label><div class="fi-unit"><input class="fi w80" type="number" step="1" data-key="mesInicioFinanciamento"><span class="unit">m</span></div></div>
    <div class="field-row"><label class="fl">Prazo de amortização (0 = na entrega)</label><div class="fi-unit"><input class="fi w80" type="number" step="1" data-key="prazoAmortizacao"><span class="unit">m</span></div></div>
  </div>

</div>
`
  // reaproveita o canvas do gráfico a cada re-render da página
  if (_chart) { _chart.destroy(); _chart = null }

  // popula parâmetros
  const p = getState().premissas
  container.querySelectorAll('[data-key]').forEach(el => {
    if (el.dataset.vso) return   // VSO populada abaixo (valor próprio ou derivado)
    if (el.dataset.key in p) el.value = p[el.dataset.key]
  })
  populateCaso(container)
  refreshGrid(container)
  renderChart()

  // listener delegado: parâmetros (data-key), células de custo (data-c),
  // condições de pagamento (data-cen). VSO fica no 'change' (abaixo).
  container.addEventListener('input', e => {
    const el = e.target
    if (el.dataset.vso) return
    if (el.dataset.key !== undefined) {
      const v = el.type === 'number' ? (parseFloat(el.value) || 0) : el.value
      setPremissas({ [el.dataset.key]: v })
      if (['custoM2', 'areaEquivalente', 'custoIndireto', 'financiamentoPct', 'iptuAnual', 'vgv', 'areaPrivativa', 'mesesDesenvolvimento', 'prazoObra', 'mktPctDesenv', 'mktPctLanc', 'mktPctManut'].includes(el.dataset.key)) refreshGrid(container, el)
      if (['mesesDesenvolvimento', 'duracaoLancamento'].includes(el.dataset.key)) { updateVsoKpis(container); renderChart() }
      return
    }
    if (el.dataset.cen !== undefined) {
      const k = el.dataset.cen
      setCenario('base', { [k]: parseFloat(el.value) || 0 })
      if (k === 'pctEntrada' || k === 'pctObra') updateChaves(container)
      updateTotal(container)
      return
    }
    if (el.dataset.c !== undefined) {
      const row = COST_ROWS[Number(el.dataset.r)]
      const pNow = getState().premissas
      const A = calcAnchors(pNow)
      setPremissas(writeRow(row, el.dataset.c, el.value, pNow, A))
      refreshGrid(container, el)
    }
  })

  // VSO: commit ao sair do campo / Enter (evita perder o foco ao digitar).
  container.addEventListener('change', e => {
    if (!e.target.dataset.vso) return
    setPremissas({ [e.target.dataset.key]: parseFloat(e.target.value) || 0 })
    populateCaso(container)   // re-deriva lenta/rápida que ainda seguem a base
    renderChart()
  })
}

// ── Caso base (condições de pagamento + VSO) ─────────────────────────────────
function populateCaso(container) {
  const { premissas: p, cenarios: c } = getState()
  const base = c.base
  container.querySelectorAll('[data-cen]').forEach(el => { if (el.dataset.cen in base) el.value = base[el.dataset.cen] })
  container.querySelectorAll('[data-vso]').forEach(el => { el.value = _dec1(vsoRates(p, el.dataset.vso)[el.dataset.phase]) })
  updateChaves(container)
  updateTotal(container)
  updateVsoKpis(container)
}

function updateChaves(container) {
  const base = getState().cenarios.base
  const chaves = Math.max(0, 100 - (base.pctEntrada || 0) - (base.pctObra || 0))
  setCenario('base', { pctChaves: chaves })
  const el = container.querySelector('[data-cen="pctChaves"]')
  if (el) el.value = chaves.toFixed(0)
}

function updateTotal(container) {
  const base = getState().cenarios.base
  const total = (base.pctEntrada || 0) + (base.pctObra || 0) + (base.pctChaves || 0)
  const el = container.querySelector('#cb-total')
  if (el) { el.textContent = total.toFixed(0) + '%'; el.style.color = Math.abs(total - 100) < 0.1 ? '#16a34a' : '#dc2626' }
}

function updateVsoKpis(container) {
  const p = getState().premissas
  const ini = p.mesesDesenvolvimento | 0
  const set = (id, t) => { const el = container.querySelector('#' + id); if (el) el.textContent = t }
  const prazoDe = regime => {
    const abs = absorcaoFromVSO(p, regime)
    const last = abs.reduce((li, v, i) => v > 0 ? i : li, ini)
    const prazo = Math.max(0, last - ini + 1)
    return prazo ? prazo + ' meses' : '—'
  }
  set('cb-ini', 'Mês ' + ini)
  set('cb-durlanc', Math.max(1, (p.duracaoLancamento || 1) | 0))
  set('cb-var', _dec1(p.vsoVariacao ?? 20))
  set('prazo-base', prazoDe('base'))
  set('prazo-lenta', prazoDe('lenta'))
  set('prazo-rapida', prazoDe('rapida'))
}

const ACCENT = '#7AA436'
let _chart = null
function renderChart() {
  const canvas = document.getElementById('cb-abs-chart')
  if (!canvas || typeof Chart === 'undefined') return
  const p = getState().premissas
  const abs = absorcaoFromVSO(p)
  const last = abs.reduce((li, v, i) => v > 0 ? i : li, 0)
  const maxM = Math.min(abs.length, last + 4)
  const labels = Array.from({ length: maxM }, (_, i) => i)
  const data = labels.map(i => (abs[i] || 0) * 100)
  if (_chart) { _chart.data.labels = labels; _chart.data.datasets[0].data = data; _chart.update(); return }
  _chart = new Chart(canvas, {
    type: 'bar',
    data: { labels, datasets: [{ label: '% VGV/mês', data, backgroundColor: ACCENT + 'cc', borderColor: ACCENT, borderWidth: 0 }] },
    options: {
      responsive: true, maintainAspectRatio: true,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => _dec1(ctx.raw) + '% no mês ' + ctx.label } } },
      scales: { x: { title: { display: true, text: 'Mês' } }, y: { title: { display: true, text: '% VGV/mês' }, beginAtZero: true } },
    },
  })
}

// Recalcula e reescreve todas as células (exceto a em edição) + âncoras.
function refreshGrid(container, exceptEl) {
  const p = getState().premissas
  const A = calcAnchors(p)
  COST_ROWS.forEach((row, i) => {
    const vals = readRow(row, p, A)
    container.querySelectorAll(`[data-r="${i}"]`).forEach(inp => {
      if (inp !== exceptEl) inp.value = fmtCol(inp.dataset.c, vals[inp.dataset.c])
    })
    container.querySelectorAll(`[data-rr="${i}"]`).forEach(td => {
      td.textContent = fmtCol(td.dataset.cc, vals[td.dataset.cc])
    })
  })
  const set = (id, t) => { const el = container.querySelector('#' + id); if (el) el.textContent = t }
  const area = p.areaPrivativa || 0
  set('anchor-pm2', area > 0 ? brl(A.VGV / area) + '/m²' : '—')
  set('anchor-co', brl(A.CO))
  set('anchor-financ', brl(A.CO * (p.financiamentoPct || 0) / 100))
  set('obra-total-val', brl(A.CO))
  set('obra-total-pct', nf2.format(A.VGV ? A.CO / A.VGV * 100 : 0))
  set('prem-emp-nome', p.nome || '(empreendimento sem nome)')
  const soma = (p.mktPctDesenv || 0) + (p.mktPctLanc || 0) + (p.mktPctManut || 0)
  const tag = container.querySelector('#mkt-soma-tag')
  if (tag) {
    const ok = Math.abs(soma - 100) < 0.01
    tag.textContent = ok ? '✓ 100%' : `soma ${nf2.format(soma)}% — será normalizada p/ 100%`
    tag.style.color = ok ? 'var(--oliva)' : 'var(--neg)'
  }
}
