import { getState, setCenario, setPremissas } from '../store.js'
import { absorcaoFromVSO } from '../calc.js'

const ACCENT = '#7AA436'

export function render(container) {
  container.innerHTML = `
<div class="page-header">
  <h1 class="page-title">Caso base</h1>
  <p class="page-sub">Condições de pagamento e velocidade de vendas (VSO)</p>
</div>

<style>
  .cb-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(300px,1fr)); gap:16px; align-items:start; }
  .cb-kpi { display:flex; gap:28px; flex-wrap:wrap; margin-top:12px; }
  .cb-kpi .kpi-mini-label { font-size:.72rem; color:#64748b; }
  .cb-kpi .kpi-mini-val { font-size:1.15rem; font-weight:700; color:#22201B; }
  .cb-note { font-size:.8rem; color:#64748b; margin:0 0 8px; }
  .obra-total { display:flex; justify-content:space-between; align-items:baseline; margin-top:10px; padding-top:10px; border-top:2px solid #22201B; font-weight:700; font-size:1.05rem; color:#22201B; }
</style>

<div class="cb-grid">
  <div class="card">
    <div class="card-title">CONDIÇÕES DE PAGAMENTO</div>
    <div class="field-row"><label class="fl">Desconto / ágio sobre a tabela base</label><div class="fi-unit"><input class="fi w80" type="number" step="0.1" data-key="desconto"><span class="unit">%</span></div></div>
    <div class="field-row"><label class="fl">% Entrada (assinatura)</label><div class="fi-unit"><input class="fi w80" type="number" step="1" min="0" max="100" data-key="pctEntrada"><span class="unit">%</span></div></div>
    <div class="field-row"><label class="fl">% Durante obra (parcelas)</label><div class="fi-unit"><input class="fi w80" type="number" step="1" min="0" max="100" data-key="pctObra"><span class="unit">%</span></div></div>
    <div class="field-row"><label class="fl">% Saldo nas chaves</label><div class="fi-unit"><input class="fi w80" type="number" data-key="pctChaves" readonly style="background:#f8fafc;color:#64748b"><span class="unit">%</span></div></div>
    <div class="obra-total"><span>Total</span><span id="cb-total">–</span></div>
  </div>

  <div class="card">
    <div class="card-title">VELOCIDADE DE VENDAS (VSO)</div>
    <p class="cb-note">Percentual do VGV vendido por mês. Duas fases: no período de lançamento (<span id="cb-durlanc">–</span> meses, definido nas Premissas) e após o lançamento, até esgotar.</p>
    <div class="field-row"><label class="fl">VSO no lançamento</label><div class="fi-unit"><input class="fi w80" type="number" step="0.1" min="0" data-key="vsoLancamento"><span class="unit">%/m</span></div></div>
    <div class="field-row"><label class="fl">VSO após o lançamento</label><div class="fi-unit"><input class="fi w80" type="number" step="0.1" min="0" data-key="vsoPos"><span class="unit">%/m</span></div></div>
    <div class="cb-kpi">
      <div><div class="kpi-mini-label">Início das vendas</div><div class="kpi-mini-val" id="cb-ini">–</div></div>
      <div><div class="kpi-mini-label">Prazo de vendas</div><div class="kpi-mini-val" id="cb-prazo">–</div></div>
    </div>
    <div style="margin-top:16px"><canvas id="cb-abs-chart" height="150"></canvas></div>
  </div>
</div>
`
  populate(container)
  bind(container)
  renderChart()
}

function populate(container) {
  const { premissas: p, cenarios: c } = getState()
  const base = c.base
  container.querySelectorAll('[data-key]').forEach(el => {
    const k = el.dataset.key
    if (k === 'vsoLancamento' || k === 'vsoPos') { el.value = p[k] ?? '' }
    else if (k in base) { el.value = base[k] }
  })
  updateChaves(container)
  updateTotal(container)
  updateVsoKpis(container)
}

function bind(container) {
  container.addEventListener('input', e => {
    const k = e.target.dataset.key
    if (!k) return
    const v = parseFloat(e.target.value) || 0
    if (k === 'vsoLancamento' || k === 'vsoPos') {
      setPremissas({ [k]: v })
      updateVsoKpis(container)
      renderChart()
      return
    }
    setCenario('base', { [k]: v })
    if (k === 'pctEntrada' || k === 'pctObra') updateChaves(container)
    updateTotal(container)
  })
}

function updateChaves(container) {
  const base = getState().cenarios.base
  const chaves = Math.max(0, 100 - (base.pctEntrada || 0) - (base.pctObra || 0))
  setCenario('base', { pctChaves: chaves })
  const el = container.querySelector('[data-key="pctChaves"]')
  if (el) el.value = chaves.toFixed(0)
}

function updateTotal(container) {
  const base = getState().cenarios.base
  const total = (base.pctEntrada || 0) + (base.pctObra || 0) + (base.pctChaves || 0)
  const el = container.querySelector('#cb-total')
  if (el) {
    el.textContent = total.toFixed(0) + '%'
    el.style.color = Math.abs(total - 100) < 0.1 ? '#16a34a' : '#dc2626'
  }
}

function updateVsoKpis(container) {
  const p = getState().premissas
  const ini = p.mesesDesenvolvimento | 0
  const abs = absorcaoFromVSO(p)
  const last = abs.reduce((li, v, i) => v > 0 ? i : li, ini)
  const prazo = Math.max(0, last - ini + 1)
  const set = (id, t) => { const el = container.querySelector('#' + id); if (el) el.textContent = t }
  set('cb-ini', 'Mês ' + ini)
  set('cb-prazo', prazo ? prazo + ' meses' : '—')
  set('cb-durlanc', Math.max(1, (p.duracaoLancamento || 1) | 0))
}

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
      responsive: true,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ctx.raw.toFixed(2).replace('.', ',') + '%' } } },
      scales: {
        x: { title: { display: true, text: 'Mês' } },
        y: { title: { display: true, text: '% VGV' }, min: 0, ticks: { callback: v => v.toFixed(1) + '%' } },
      },
    },
  })
}

export function destroy() {
  if (_chart) { _chart.destroy(); _chart = null }
}
