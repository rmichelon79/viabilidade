// Requires SheetJS (XLSX) loaded globally via CDN

export function exportFluxoXLS(state, results) {
  if (typeof XLSX === 'undefined') {
    alert('Biblioteca SheetJS não carregada. Verifique a conexão e recarregue a página.')
    return
  }

  const { base } = results
  const nome = state.premissas?.nome || 'Viabilidade'
  const wb = XLSX.utils.book_new()

  // ── ABA 1: RESUMO (caso base) ────────────────────────────────
  const resumoData = [
    [nome],
    [`Exportado em: ${new Date().toLocaleString('pt-BR')}`],
    [],
    ['Indicador', 'Base'],
    // Receitas
    ['RECEITAS', ''],
    ['VGV Bruto (R$)',              base.vgvBruto],
    ['VGV Líquido de Permuta (R$)', base.vgvLiquidoPermuta],
    ['VGV Ajustado — c/ INCC (R$)', base.vgvAjustado],
    ['(-) Permuta Financeira (R$)', base.permutaTotal],
    ['(-) Impostos s/ Receita (R$)',base.impostosTotal],
    ['Receita Líquida (R$)',        base.recLiqTotal],
    // Custos
    ['CUSTOS E DESPESAS', ''],
    ['(-) Total Custos C&D (R$)',   base.totalCustos],
    // Resultado operacional
    ['RESULTADO OPERACIONAL', ''],
    ['Resultado Operacional (R$)',  base.resultOp],
    ['Margem s/ VGV Líq. Permuta (%)', base.margemVGV*100],
    ['Margem s/ Receita Líq. (%)',  base.margemRec*100],
    // Financiamento
    ['FINANCIAMENTO', ''],
    ['(+) Desembolsos (R$)',        base.desembolsosTotal],
    ['(-) Juros Totais (R$)',       base.jurosTotais],
    ['(-) Amortização (R$)',        base.amortTotal],
    ['Custo Líq. Financiamento (R$)',base.custoLiqFinanc],
    // Resultado final
    ['RESULTADO FINAL', ''],
    ['Resultado Final (R$)',        base.resultFinal],
    ['Margem Final s/ VGV Líq. Permuta (%)', base.margemFinal*100],
    // Indicadores financeiros
    ['INDICADORES FINANCEIROS', ''],
    ['VPL (R$)',                    base.vpl],
    ['TIR (% a.a.)',                base.tir*100],
    ['Exposição Máx. (R$)',         base.exposicao],
    ['Mês da Exposição Máx.',       base.mesExposicao],
    // Linha do tempo
    ['LINHA DO TEMPO', ''],
    ['Mês de Lançamento',           base.mesLanc],
    ['Mês de Entrega',              base.mesEntr],
    ['Total de Meses',              base.totalM],
  ]

  const wsResumo = XLSX.utils.aoa_to_sheet(resumoData)
  // Formato numérico para R$
  styleResumoSheet(wsResumo, resumoData)
  wsResumo['!cols'] = [{ wch: 38 }, { wch: 18 }]
  XLSX.utils.book_append_sheet(wb, wsResumo, 'Resumo')

  // ── ABA 2: FLUXO MENSAL (caso base) ─────────────────────────
  const cenarios = [
    { key: 'base', label: 'Base', r: base },
  ]

  for (const { label, r } of cenarios) {
    const n = r.totalM + 1
    const header = ['Mês', 'Receita Líq. (R$)', 'Custos (R$)', 'Financiamento (R$)', 'Juros (R$)', 'Amortização (R$)', 'Fluxo Mensal (R$)', 'Fluxo Acumulado (R$)']

    // Build rows — guard arrays with fallback to empty
    const recLiq  = r.recLiqMensal  || []
    const custos  = r.custos        || []
    const disb    = r.disb          || []
    const juros   = r.jurosMensal   || []
    const amort   = r.amortMensal   || []
    const fluxo   = r.fluxo         || []
    const fluxAcum= r.fluxoAcum     || []

    const rows = [header]
    for (let t = 0; t < n; t++) {
      rows.push([
        t,
        round2(recLiq[t]  || 0),
        round2(custos[t]  || 0),
        round2(disb[t]    || 0),
        round2(juros[t]   || 0),
        round2(amort[t]   || 0),
        round2(fluxo[t]   || 0),
        round2(fluxAcum[t]|| 0),
      ])
    }
    // Totals row
    rows.push([
      'TOTAL',
      round2(recLiq.slice(0,n).reduce((a,b)=>a+b,0)),
      round2(custos.slice(0,n).reduce((a,b)=>a+b,0)),
      round2(disb.slice(0,n).reduce((a,b)=>a+b,0)),
      round2(juros.slice(0,n).reduce((a,b)=>a+b,0)),
      round2(amort.slice(0,n).reduce((a,b)=>a+b,0)),
      '',
      round2(fluxAcum[n-1] || 0),
    ])

    const ws = XLSX.utils.aoa_to_sheet(rows)
    ws['!cols'] = [
      { wch: 6 }, { wch: 20 }, { wch: 20 }, { wch: 22 },
      { wch: 18 }, { wch: 20 }, { wch: 20 }, { wch: 22 },
    ]
    // Freeze header row
    ws['!freeze'] = { xSplit: 0, ySplit: 1 }
    XLSX.utils.book_append_sheet(wb, ws, `Fluxo ${label}`)
  }

  // ── DOWNLOAD ─────────────────────────────────────────────────
  const filename = `viab-${nome.replace(/\s+/g,'-').replace(/[^\w-]/g,'')}-fluxo.xlsx`
  XLSX.writeFile(wb, filename)
}

function round2(v) { return Math.round(v * 100) / 100 }

function styleResumoSheet(ws, data) {
  // Apply number format to numeric cells in columns B/C/D (rows 5+)
  const FMT_BRL  = '#,##0'
  const FMT_PCT  = '0.00"%"'
  const pctRows  = new Set([15, 16, 24, 26, 27])  // 0-indexed in data

  data.forEach((row, r) => {
    row.forEach((val, c) => {
      if (c === 0 || typeof val !== 'number') return
      const cellRef = XLSX.utils.encode_cell({ r, c })
      if (!ws[cellRef]) return
      const isPct = pctRows.has(r)
      ws[cellRef].z = isPct ? FMT_PCT : FMT_BRL
    })
  })
}
