import { getState, setPremissas } from '../store.js'
import { calcAll, vsoRates } from '../calc.js'
import { buildGrid, makeSteps, METRICS, heatColor } from '../sensibilidade.js'
import { gerarParecer } from '../parecer.js'
import { exportJSON } from '../save.js'
import { exportFluxoXLS } from '../xlsexport.js'

// Caso-base único (os cenários comparativos foram substituídos; o mapa de calor
// de sensibilidade entra na etapa 2).
const SC = ['base']
const LABELS = { base: 'Base' }
const COLORS = { base: '#7AA436' }

let _chartAcum = null
let _chartMensal = null

// Estado do mapa de calor (persiste entre re-renders da página)
let _mapMetric = 'margemVGV'
let _mapRegime = 'base'   // lenta | base | rapida

export function render(container) {
  container.innerHTML = `
<div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:12px">
  <div>
    <h1 class="page-title">Resultados</h1>
    <p class="page-sub">Caso base — Viabilidade econômica</p>
  </div>
  <div class="no-print" style="display:flex;gap:8px;align-items:center;margin-top:4px">
    <button class="btn-sm btn-export" id="btn-parecer"     style="display:flex;align-items:center;gap:6px">📄 Parecer p/ comitê (PDF)</button>
    <button class="btn-sm btn-export" id="btn-export-xls"  style="display:flex;align-items:center;gap:6px">📊 Exportar XLS</button>
    <button class="btn-sm btn-export" id="btn-print"       style="display:flex;align-items:center;gap:6px">🖨 Imprimir / PDF</button>
  </div>
</div>
<div id="results-root"></div>
`
  document.getElementById('btn-export-xls')?.addEventListener('click',  () => exportFluxoXLS(getState(), calcAll(getState())))
  document.getElementById('btn-export-json')?.addEventListener('click', () => exportJSON(getState()))
  document.getElementById('btn-parecer')?.addEventListener('click',     () => gerarParecer({ metric: _mapMetric, regime: _mapRegime }))
  document.getElementById('btn-print')?.addEventListener('click',       () => window.print())
  renderResults(container)
}

function renderResults(container) {
  const state = getState()
  const p = state.premissas
  const res = calcAll(state)

  const root = document.getElementById('results-root')
  if (!root) return

  root.innerHTML = `

<!-- Projeto info -->
<div class="card" style="margin-bottom:16px">
  <div style="display:flex;gap:48px;flex-wrap:wrap">
    <div><span class="info-label">Empreendimento</span><br><strong>${esc(p.nome)}</strong></div>
    <div><span class="info-label">Endereço</span><br><strong>${esc(p.endereco)}</strong></div>
    <div><span class="info-label">Data base</span><br><strong>${p.data || '–'}</strong></div>
    <div><span class="info-label">Prazo total</span><br><strong>${res.base.totalM} meses</strong></div>
    <div><span class="info-label">Entrega</span><br><strong>Mês ${res.base.mesEntr}</strong></div>
  </div>
</div>

<!-- KPI cards por cenário -->
<div class="kpi-3col">
  ${SC.map(k => kpiCard(k, res[k])).join('')}
</div>

<!-- Mapa de calor de sensibilidade ao risco -->
<div class="card" style="margin-top:16px" id="hm-card">
  <div class="card-title">MAPA DE CALOR — SENSIBILIDADE AO RISCO</div>
  <style>
    #hm-card .hm-lbl { font-size:.72rem; color:#64748b; text-transform:uppercase; letter-spacing:.04em; }
    #hm-card .hm-btn { font-size:.78rem; padding:5px 11px; border-radius:6px; border:1px solid #E4DED2; background:#fff; color:#64748b; cursor:pointer; }
    #hm-card .hm-btn.on { background:#EEF0DC; border-color:#7AA436; color:#5A7A1F; font-weight:700; }
    #hm-card .hm-cell { position:relative; border-radius:6px; padding:9px 4px; text-align:center; }
    #hm-card .hm-cell .v { font-size:.95rem; font-weight:700; color:#1b1b16; }
    #hm-card .hm-cell .ax { font-size:.62rem; color:#3a3a30; }
    #hm-card .hm-faixa input { width:64px; }
  </style>
  <div style="display:flex;flex-wrap:wrap;gap:18px;align-items:center;margin-bottom:12px">
    <div style="display:flex;gap:8px;align-items:center"><span class="hm-lbl">Métrica</span><div id="hm-metric" style="display:flex;gap:4px;flex-wrap:wrap"></div></div>
    <div style="display:flex;gap:8px;align-items:center"><span class="hm-lbl">Velocidade</span><div id="hm-regime" style="display:flex;gap:4px"></div></div>
    <div style="display:flex;gap:6px;align-items:center"><span class="hm-lbl">Piso <span id="hm-piso-name" style="text-transform:none"></span></span><input id="hm-piso" type="number" step="0.5" class="fi" style="width:74px"><span class="unit">%</span></div>
  </div>
  <details class="hm-faixa" style="margin-bottom:12px">
    <summary style="font-size:.72rem;font-weight:600;color:#475569;letter-spacing:.04em;cursor:pointer;text-transform:uppercase">⚙ Faixa do mapa</summary>
    <div style="display:flex;flex-wrap:wrap;gap:16px;margin-top:8px;font-size:.78rem;color:#475569">
      <div>Preço — amplitude ±<input class="fi" type="number" min="0" step="1" data-mk="mapaAmpPreco">% · passo <input class="fi" type="number" min="0" step="0.5" data-mk="mapaPassoPreco">%</div>
      <div>Custo — amplitude ±<input class="fi" type="number" min="0" step="1" data-mk="mapaAmpCusto">% · passo <input class="fi" type="number" min="0" step="0.5" data-mk="mapaPassoCusto">%</div>
    </div>
  </details>
  <div style="display:grid;grid-template-columns:20px 1fr;gap:8px;align-items:stretch">
    <div style="writing-mode:vertical-rl;transform:rotate(180deg);text-align:center;font-size:.72rem;color:#64748b;align-self:center">← pior · Custo de obra · melhor →</div>
    <div id="hm-grid-wrap" style="overflow-x:auto"></div>
  </div>
  <div style="text-align:center;font-size:.72rem;color:#64748b;margin:6px 0 0 20px">← pior · Preço de venda · melhor →</div>
  <div id="hm-leitura" style="background:#F7F5F0;border-radius:8px;padding:10px 14px;margin-top:14px;font-size:.8rem;color:#22201B;line-height:1.6"></div>
</div>

<!-- Tabela comparativa -->
<div class="card" style="margin-top:16px;overflow-x:auto">
  <div class="card-title">RESULTADO DETALHADO — CASO BASE</div>
  <table class="data-table comp-table">
    <thead>
      <tr>
        <th>Indicador</th>
        <th style="color:${COLORS.base}">Base</th>
      </tr>
    </thead>
    <tbody>
      ${section('RECEITAS')}
      ${row('VGV Bruto (R$)',                 SC.map(k => brl(res[k].vgvBruto)))}
      ${row('VGV Líquido de Permuta (R$)',    SC.map(k => brl(res[k].vgvLiquidoPermuta)))}
      ${row('VGV Ajustado — c/ INCC (R$)',    SC.map(k => brl(res[k].vgvAjustado)))}
      ${row('(−) Permuta Financeira (R$)',  SC.map(k => brlN(res[k].permutaTotal)))}
      ${row('(−) Impostos sobre Receita (R$)', SC.map(k => brlN(res[k].impostosTotal)))}
      ${rowHL('Receita Líquida (R$)',        SC.map(k => brl(res[k].recLiqTotal)))}
      ${section('CUSTOS E DESPESAS')}
      ${row('(−) Total Custos e Despesas C&D (R$)', SC.map(k => brlN(res[k].totalCustos)))}
      ${section('RESULTADO OPERACIONAL')}
      ${rowHL('Resultado Operacional (R$)', SC.map(k => brlC(res[k].resultOp)))}
      ${row('Margem s/ VGV Bruto (%)',       SC.map(k => pct(res[k].margemVGV)))}
      ${row('Margem s/ Receita Líquida (%)', SC.map(k => pct(res[k].margemRec)))}
      ${section('FINANCIAMENTO BANCÁRIO')}
      ${row('(+) Desembolsos Recebidos (R$)',      SC.map(k => brl(res[k].desembolsosTotal)))}
      ${row('(−) Juros Totais Pagos (R$)',         SC.map(k => brlN(res[k].jurosTotais)))}
      ${row('(−) Amortização Total (R$)',           SC.map(k => brlN(res[k].amortTotal)))}
      ${rowHL('Custo Líquido do Financiamento (R$)', SC.map(k => brlC(res[k].custoLiqFinanc)))}
      ${section('RESULTADO FINAL')}
      ${rowHL('Resultado Final do Projeto (R$)', SC.map(k => brlC(res[k].resultFinal)))}
      ${row('Resultado s/ VGV Líq. Permuta (%)', SC.map(k => pct(res[k].margemAjustado)))}
      ${row('Resultado s/ VGV Bruto (%)',        SC.map(k => pct(res[k].margemFinal)))}
      ${row('Resultado s/ Custo Total (%)',      SC.map(k => retStr(res[k].resultFinal, res[k].totalCustos)))}
      ${row('Resultado s/ Exposição Máx. (%)',   SC.map(k => retStr(res[k].resultFinal, Math.abs(res[k].exposicao))))}
      ${section('INDICADORES FINANCEIROS')}
      ${rowHL('VPL do Projeto (R$)',             SC.map(k => brlC(res[k].vpl)))}
      ${rowHL('TIR do Projeto (% a.a.)',         SC.map(k => pctHL(res[k].tir)))}
      ${row('Exposição Máx. de Caixa (R$)',      SC.map(k => brlC(res[k].exposicao)))}
      ${row('Mês da Exposição Máxima',           SC.map(k => `m ${res[k].mesExposicao}`))}
      ${section('LINHA DO TEMPO')}
      ${row('Mês do Lançamento',  SC.map(k => `m ${res[k].mesLanc}`))}
      ${row('Prazo de Obra (m)',  SC.map(k => `${p.prazoObra} m`))}
      ${row('Mês de Entrega',     SC.map(k => `m ${res[k].mesEntr}`))}
      ${row('Total de Meses',     SC.map(k => `${res[k].totalM} m`))}
    </tbody>
  </table>
</div>

<!-- Gráficos -->
<div class="card" style="margin-top:16px">
  <div class="card-title">FLUXO DE CAIXA ACUMULADO (R$)</div>
  <div style="position:relative;height:320px">
    <canvas id="chart-acum"></canvas>
  </div>
</div>

<div class="card" style="margin-top:16px;margin-bottom:16px">
  <div class="card-title">FLUXO MENSAL — Cenário Base</div>
  <div style="position:relative;height:320px">
    <canvas id="chart-mensal"></canvas>
  </div>
</div>
`

  renderChartAcum(res)
  renderChartMensal(res.base)
  renderHeatmap()
}

// ── Mapa de calor de sensibilidade ─────────────────────────────────────────────
// Cor (heatColor) e VSO por regime (regimeVso) vêm de sensibilidade.js — mesma
// lógica usada no parecer PDF.
function hmFmt(v) { return (v === null || v === undefined || Number.isNaN(v)) ? 'n/d' : _decBR(v * 100, 1) + '%' }

function renderHeatmap() {
  const card = document.getElementById('hm-card')
  if (!card) return
  const p = getState().premissas

  // Botões de métrica
  const mBox = document.getElementById('hm-metric')
  mBox.innerHTML = METRICS.map(m => `<button class="hm-btn ${m.k === _mapMetric ? 'on' : ''}" data-metric="${m.k}">${m.label}</button>`).join('')
  // Botões de regime (velocidade) — mostram a VSO de lançamento / pós de cada regime
  const rBox = document.getElementById('hm-regime')
  const regLabels = { lenta: 'Lenta', base: 'Base', rapida: 'Rápida' }
  rBox.innerHTML = ['lenta', 'base', 'rapida'].map(k => {
    const r = vsoRates(p, k)
    return `<button class="hm-btn ${k === _mapRegime ? 'on' : ''}" data-regime="${k}">${regLabels[k]} <span style="opacity:.7">${_decBR(r.lanc, 1)}/${_decBR(r.pos, 1)}%/m</span></button>`
  }).join('')
  // Piso da métrica ativa
  const met = METRICS.find(m => m.k === _mapMetric)
  const nameEl = document.getElementById('hm-piso-name'); if (nameEl) nameEl.textContent = met.label.toLowerCase()
  const pisoIn = document.getElementById('hm-piso'); if (pisoIn) pisoIn.value = p[met.piso] ?? ''
  // Campos de faixa
  card.querySelectorAll('[data-mk]').forEach(el => { el.value = p[el.dataset.mk] ?? '' })

  if (!card._wired) {
    card.addEventListener('click', e => {
      const mb = e.target.closest('[data-metric]'); if (mb) { _mapMetric = mb.dataset.metric; renderHeatmap(); return }
      const rb = e.target.closest('[data-regime]'); if (rb) { _mapRegime = rb.dataset.regime; renderHeatmap(); return }
    })
    // 'change' (não 'input'): gravar a cada tecla dispara o subscribe do app.js
    // que re-renderiza a página inteira e faz o campo perder o foco — impedindo
    // digitar o 2º dígito. Commit ao sair do campo / Enter.
    card.addEventListener('change', e => {
      if (e.target.id === 'hm-piso') { const m = METRICS.find(x => x.k === _mapMetric); setPremissas({ [m.piso]: parseFloat(e.target.value) || 0 }); drawGrid(); return }
      if (e.target.dataset.mk) { setPremissas({ [e.target.dataset.mk]: parseFloat(e.target.value) || 0 }); drawGrid(); return }
    })
    card._wired = true
  }
  drawGrid()
}

function drawGrid() {
  const wrap = document.getElementById('hm-grid-wrap')
  if (!wrap) return
  const state = getState()
  const p = state.premissas
  const precoSteps = makeSteps(p.mapaAmpPreco, p.mapaPassoPreco)
  const custoSteps = makeSteps(p.mapaAmpCusto, p.mapaPassoCusto)
  const grid = buildGrid(state, { precoSteps, custoSteps, regime: _mapRegime })
  const met = METRICS.find(m => m.k === _mapMetric)
  const piso = (p[met.piso] || 0) / 100

  let min = Infinity, max = -Infinity
  for (const row of grid) for (const c of row) { const v = c[_mapMetric]; if (v === null || v === undefined || Number.isNaN(v)) continue; if (v < min) min = v; if (v > max) max = v }
  if (!isFinite(min)) { min = 0; max = 1 }

  let h = `<div style="display:grid;grid-template-columns:repeat(${precoSteps.length},minmax(58px,1fr));gap:3px;min-width:${precoSteps.length * 58}px">`
  for (let ri = 0; ri < grid.length; ri++) for (let ci = 0; ci < grid[ri].length; ci++) {
    const cell = grid[ri][ci], v = cell[_mapMetric]
    const bg = heatColor(v, piso, min, max)
    const isBase = Math.abs(precoSteps[ci]) < 1e-9 && Math.abs(custoSteps[ri]) < 1e-9
    const ring = isBase ? 'box-shadow:0 0 0 2px #22201B;z-index:1;' : ''
    const sp = n => (n > 0 ? '+' : '') + (Math.round(n * 10) / 10)
    h += `<div class="hm-cell" data-r="${ri}" data-c="${ci}" style="background:${bg};${ring}"><div class="v">${hmFmt(v)}</div><div class="ax">P ${sp(precoSteps[ci])} · C ${sp(custoSteps[ri])}</div></div>`
  }
  h += '</div>'
  wrap.innerHTML = h

  // guarda a grade p/ a leitura no hover
  wrap._grid = grid; wrap._steps = { precoSteps, custoSteps }
  wrap.querySelectorAll('[data-r]').forEach(el => el.onmouseenter = () => hmLeitura(+el.dataset.r, +el.dataset.c))
  const bi = custoSteps.findIndex(v => Math.abs(v) < 1e-9), bj = precoSteps.findIndex(v => Math.abs(v) < 1e-9)
  hmLeitura(bi < 0 ? 0 : bi, bj < 0 ? 0 : bj)
}

function hmLeitura(ri, ci) {
  const wrap = document.getElementById('hm-grid-wrap')
  if (!wrap || !wrap._grid) return
  const cell = wrap._grid[ri]?.[ci]; if (!cell) return
  const { precoSteps, custoSteps } = wrap._steps
  const sp = n => (n > 0 ? '+' : '') + (Math.round(n * 10) / 10)
  const isBase = Math.abs(precoSteps[ci]) < 1e-9 && Math.abs(custoSteps[ri]) < 1e-9
  const tag = isBase ? ' <span style="color:#94a3b8">· caso base</span>' : ''
  const el = document.getElementById('hm-leitura')
  const r = vsoRates(getState().premissas, _mapRegime)
  el.innerHTML = `<strong>Preço ${sp(precoSteps[ci])}% · Custo ${sp(custoSteps[ri])}% · VSO lanç ${_decBR(r.lanc, 1)}%/m · pós ${_decBR(r.pos, 1)}%/m</strong>${tag}`
    + `<div style="display:flex;flex-wrap:wrap;gap:16px;margin-top:5px">`
    + `<span>Margem s/ VGV: <strong>${hmFmt(cell.margemVGV)}</strong></span>`
    + `<span>TIR: <strong>${hmFmt(cell.tir)}</strong></span>`
    + `<span>Margem s/ custo: <strong>${hmFmt(cell.margemCusto)}</strong></span>`
    + `<span>Margem s/ exp.: <strong>${hmFmt(cell.margemExp)}</strong></span>`
    + `<span>Resultado: <strong>${brlM(cell.resultFinal)}</strong></span>`
    + `<span>Exposição: <strong>${brlM(cell.exposicao)}</strong></span>`
    + `</div>`
}

function kpiCard(k, r) {
  const tirOk = isFinite(r.tir) && r.tir > 0
  const vplOk = r.vpl > 0
  const retVGV   = retRatio(r.resultFinal, r.vgvLiquidoPermuta)
  const retCusto = retRatio(r.resultFinal, r.totalCustos)
  const retExp   = retRatio(r.resultFinal, Math.abs(r.exposicao))
  return `
<div class="kpi-card" style="border-top:4px solid ${COLORS[k]}">
  <div class="kpi-scenario" style="color:${COLORS[k]}">${LABELS[k]}</div>
  <div class="kpi-block">
    <div class="kpi-label">VGV Ajustado <span style="font-weight:400;opacity:.7">(c/ INCC)</span></div>
    <div class="kpi-value">${brlM(r.vgvAjustado)}</div>
    <div style="font-size:0.68rem;color:#94a3b8;margin-top:1px">Bruto: ${brlM(r.vgvBruto)} · Líq. permuta: ${brlM(r.vgvLiquidoPermuta)}</div>
  </div>
  <div class="kpi-block">
    <div class="kpi-label">Resultado Final</div>
    <div class="kpi-value ${r.resultFinal >= 0 ? 'pos' : 'neg'}">${brlM(r.resultFinal)}</div>
  </div>
  <div class="kpi-block">
    <div class="kpi-label">Resultado sobre</div>
    <div style="display:flex;flex-direction:column;gap:2px;margin-top:3px">
      ${retLine('VGV líq.perm.', retVGV)}
      ${retLine('Custo', retCusto)}
      ${retLine('Exposição máx.', retExp)}
    </div>
  </div>
  <div class="kpi-block">
    <div class="kpi-label">VPL</div>
    <div class="kpi-value ${vplOk ? 'pos' : 'neg'}">${brlM(r.vpl)}</div>
  </div>
  <div class="kpi-block">
    <div class="kpi-label">TIR a.a.</div>
    <div class="kpi-value ${tirOk ? 'pos' : 'neg'}">${tirOk ? pct(r.tir, 1) : '–'}</div>
  </div>
  <div class="kpi-block">
    <div class="kpi-label">Exposição Máx.</div>
    <div class="kpi-value neg">${brlM(r.exposicao)}</div>
  </div>
</div>`
}

// Retorno = resultado final / base; null quando a base é ~0 (sem sentido econômico).
function retRatio(res, base) { return Math.abs(base) > 1 ? res / base : null }
function retLine(label, v) {
  const txt = v === null ? '–' : pct(v)
  const cls = v === null ? '' : (v >= 0 ? 'pos' : 'neg')
  return `<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px">
    <span style="font-size:0.72rem;color:#64748b">${label}</span>
    <span class="${cls}" style="font-size:0.9rem;font-weight:700">${txt}</span>
  </div>`
}

function renderChartAcum(res) {
  const canvas = document.getElementById('chart-acum')
  if (!canvas) return
  // Inclui as 3 velocidades para o eixo cobrir o cenário mais lento.
  const CURVES = [
    { k: 'base',   label: 'Base',   color: '#7AA436', dash: [],    width: 2.5 },
    { k: 'lenta',  label: 'Lenta',  color: '#dc2626', dash: [6,4], width: 1.8 },
    { k: 'rapida', label: 'Rápida', color: '#2563eb', dash: [2,3], width: 1.8 },
  ].filter(c => res[c.k])
  const maxM = Math.max(...CURVES.map(c => res[c.k].totalM))
  const labels = Array.from({ length: maxM + 1 }, (_, i) => i)

  const mesLanc = res.base.mesLanc
  const mesEntr = res.base.mesEntr

  // Acumulado é plano após o último fluxo; preenche a cauda com o valor final
  // para a linha não cortar antes do fim do eixo.
  const padTail = arr => {
    const out = arr.slice(0, maxM + 1)
    const last = out.length ? out[out.length - 1] : 0
    while (out.length <= maxM) out.push(last)
    return out
  }

  const datasets = CURVES.map(c => ({
    label: c.label,
    data: padTail(res[c.k].fluxoAcum),
    borderColor: c.color,
    backgroundColor: 'transparent',
    borderWidth: c.width,
    borderDash: c.dash,
    pointRadius: 0,
    tension: 0.3,
  }))

  // Annotation lines via extra datasets
  const zeroLine = { label: '', data: labels.map(() => 0), borderColor: '#94a3b8', borderWidth: 1, borderDash: [4,4], pointRadius: 0, fill: false }

  if (_chartAcum) { _chartAcum.destroy(); _chartAcum = null }

  _chartAcum = new Chart(canvas, {
    type: 'line',
    data: { labels, datasets: [...datasets, zeroLine] },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'top', labels: { filter: i => i.text !== '' } },
        tooltip: {
          callbacks: {
            label: ctx => ctx.dataset.label
              ? `${ctx.dataset.label}: R$ ${_intBR(ctx.raw)}`
              : null,
          },
        },
        annotation: {
          annotations: {
            lanc: { type: 'line', xMin: mesLanc, xMax: mesLanc, borderColor: '#94a3b8', borderWidth: 1, borderDash: [6,3], label: { content: 'Lançamento', display: true, position: 'start', font: { size: 10 } } },
            entr: { type: 'line', xMin: mesEntr, xMax: mesEntr, borderColor: '#94a3b8', borderWidth: 1, borderDash: [6,3], label: { content: 'Entrega', display: true, position: 'start', font: { size: 10 } } },
          }
        },
      },
      scales: {
        x: { title: { display: true, text: 'Mês' } },
        y: { title: { display: true, text: 'R$' }, ticks: { callback: v => 'R$ ' + fmtM(v) } },
      },
    },
  })
}

function renderChartMensal(r) {
  const canvas = document.getElementById('chart-mensal')
  if (!canvas) return
  const n = r.totalM + 1
  const labels = Array.from({ length: n }, (_, i) => i)

  if (_chartMensal) { _chartMensal.destroy(); _chartMensal = null }

  _chartMensal = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Receita Líquida', data: r.recLiqMensal.slice(0, n), backgroundColor: '#7AA43655', borderColor: '#7AA436', borderWidth: 1 },
        { label: '(-) Custos', data: r.custos.slice(0, n).map(v => -v), backgroundColor: '#dc262655', borderColor: '#dc2626', borderWidth: 1 },
        { label: 'Financiamento', data: r.disb.slice(0, n).map((v, i) => v), backgroundColor: '#f59e0b55', borderColor: '#f59e0b', borderWidth: 1 },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'top' }, tooltip: {
        callbacks: { label: ctx => `${ctx.dataset.label}: R$ ${_intBR(Math.abs(ctx.raw))}` }
      }},
      scales: {
        x: { stacked: false, title: { display: true, text: 'Mês' } },
        y: { title: { display: true, text: 'R$' }, ticks: { callback: v => 'R$ ' + fmtM(v) } },
      },
    },
  })
}

export function update(container) { renderResults(container) }
export function destroy() {
  if (_chartAcum)  { _chartAcum.destroy();  _chartAcum = null }
  if (_chartMensal){ _chartMensal.destroy(); _chartMensal = null }
}

// ── Formatação robusta (sem toLocaleString) ───────────────────────────────────
function _intBR(n) { return String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.') }
function _decBR(n, d) {
  if (d === 0) return _intBR(n)
  const r = (Math.round(Math.abs(n) * Math.pow(10,d)) / Math.pow(10,d)).toFixed(d)
  const [i, f = ''] = r.split('.')
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + f.padEnd(d,'0')
}

// Helpers
function section(label) {
  return `<tr><td colspan="2" style="background:#f1f5f9;font-weight:700;font-size:0.75rem;color:#475569;padding:6px 12px;letter-spacing:0.05em">${label}</td></tr>`
}
function row(label, vals) {
  return `<tr><td>${label}</td>${vals.map(v => `<td>${v}</td>`).join('')}</tr>`
}
function rowHL(label, vals) {
  return `<tr style="background:#f8fafc"><td><strong>${label}</strong></td>${vals.map(v => `<td><strong>${v}</strong></td>`).join('')}</tr>`
}
function brl(v)       { return 'R$ ' + _intBR(v) }
function brlN(v)      { return '(R$ ' + _intBR(v) + ')' }
function brlC(v)      { return v >= 0 ? brl(v) : brlN(-v) }
function brlM(v)      { const s = _decBR(v/1e6, 2); return v < 0 ? `(R$ ${s}M)` : `R$ ${s}M` }
function pct(v, d=1)  { return _decBR(v*100, d) + '%' }
function retStr(res, base) { return Math.abs(base) > 1 ? pct(res / base) : '–' }
function pctHL(v)     { return isFinite(v) && v > 0 ? pct(v, 1) : '–' }
function fmtM(v)      { return (v<0?'-':'') + _decBR(Math.abs(v)/1e6, 1) + 'M' }
function esc(s)       { return String(s||'').replace(/</g,'&lt;').replace(/>/g,'&gt;') }
