// ─── Sensibilidade — grade preço × custo para o mapa de calor de risco ───────
// Roda o motor (calcScenario) variando preço de venda e custo de obra sobre o
// caso base, para uma dada VSO. Devolve uma matriz de células com as 4 métricas.
import { calcScenario, absorcaoFromVSO } from './calc.js'

// Gera os passos simétricos de um eixo a partir de amplitude (±%) e passo (%).
export function makeSteps(amp, passo) {
  const a = Math.abs(amp) || 0
  const s = Math.abs(passo) || 0
  if (s < 1e-9 || a < 1e-9) return [-a, 0, a].filter((v, i, arr) => arr.indexOf(v) === i)
  const out = []
  for (let v = -a; v <= a + 1e-9; v += s) out.push(Math.round(v * 1000) / 1000)
  if (!out.some(v => Math.abs(v) < 1e-9)) { out.push(0); out.sort((x, y) => x - y) }
  return out
}

// Constrói a grade. opts: { precoSteps, custoSteps, vso }.
// Linhas = custo (ascendente: topo = menor custo = melhor); colunas = preço (ascendente).
export function buildGrid(state, opts) {
  const { premissas: p, unidades, cenarios: c } = state
  const ini = p.mesesDesenvolvimento | 0
  const absor = absorcaoFromVSO(opts.vso, ini)
  const grid = []
  for (const cp of opts.custoSteps) {
    const row = []
    const pCell = { ...p, custoM2: (p.custoM2 || 0) * (1 + cp / 100) }
    for (const pp of opts.precoSteps) {
      const unid = unidades.map(u => ({ ...u, precoBase: (u.precoBase || 0) * (1 + pp / 100) }))
      const sc = { ...c.base, absorcao: absor }
      const r = calcScenario(pCell, unid, sc, 'cell')
      row.push({
        margemVGV: r.margemFinal,
        tir: r.tir,
        margemCusto: Math.abs(r.totalCustos) > 1 ? r.resultFinal / r.totalCustos : null,
        margemExp: Math.abs(r.exposicao) > 1 ? r.resultFinal / Math.abs(r.exposicao) : null,
        resultFinal: r.resultFinal,
        exposicao: r.exposicao,
      })
    }
    grid.push(row)
  }
  return grid
}

export const METRICS = [
  { k: 'margemVGV',   label: 'Margem s/ VGV',       piso: 'pisoMargemVGV' },
  { k: 'tir',         label: 'TIR',                 piso: 'pisoTIR' },
  { k: 'margemCusto', label: 'Margem s/ custo',     piso: 'pisoMargemCusto' },
  { k: 'margemExp',   label: 'Margem s/ exposição', piso: 'pisoMargemExp' },
]

// VSO de cada regime de velocidade, a partir da VSO base e da variação relativa.
export function regimeVso(p) {
  const base = p.vsoBase || 0
  const d = (p.vsoVariacao || 0) / 100
  return { lenta: base * (1 - d), base, rapida: base * (1 + d) }
}

// Cor da célula: pivota no piso (vermelho abaixo → âmbar no piso → verde acima).
// Usada na tela (Resultados) e no parecer PDF, para cores idênticas.
const _RED = [226, 75, 74], _AMB = [239, 159, 39], _GRN = [99, 153, 34]
const _mix = (a, b, t) => '#' + a.map((x, i) => Math.round(x + (b[i] - x) * Math.max(0, Math.min(1, t))).toString(16).padStart(2, '0')).join('')
export function heatColor(v, piso, min, max) {
  if (v === null || v === undefined || Number.isNaN(v)) return '#cfcdc4'
  if (v >= piso) { const t = max > piso ? (v - piso) / (max - piso) : 1; return _mix(_AMB, _GRN, t) }
  const t = piso > min ? (v - min) / (piso - min) : 0; return _mix(_RED, _AMB, t)
}
