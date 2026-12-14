export const DEFAULT_PREMISSAS = {
  nome: 'ALTANA',
  endereco: 'Rua Silveiro 720 - Porto Alegre/RS',
  data: '2026-03-27',
  vgv: 101709885,        // VGV bruto (R$) — entrada direta (antes vinha da tabela de preços)
  areaPrivativa: 4033,   // área privativa de venda (m²)
  mesesDesenvolvimento: 6,
  prazoObra: 48,
  duracaoLancamento: 3,    // meses do período de lançamento (para distribuição de marketing)
  obraInicioMes: 6,        // mês de início da obra (a entrega acompanha: início + prazoObra)
  curvaObra: 's',          // desembolso da obra: 's' | 'linear' | 'adiantada' | 'atrasada'
  projInicioMes: 0, projFimMes: 6, curvaProj: 'linear',       // distribuição dos projetos/alvarás
  legalInicioMes: 0, legalFimMes: 6, curvaLegal: 'linear',    // distribuição de legalização (ITBI + registros)
  mktPctDesenv: 0, mktPctLanc: 50, mktPctManut: 50,           // % do budget de marketing por período (desenvolvimento/lançamento/manutenção)
  vsoLancamento: 5,      // VSO no período de lançamento (% do VGV/mês)
  vsoPos: 2,             // VSO após o lançamento (% do VGV/mês)
  // Mapa de calor de sensibilidade (Resultados)
  mapaAmpPreco: 10, mapaPassoPreco: 5,   // amplitude (±%) e passo (%) do eixo preço
  mapaAmpCusto: 10, mapaPassoCusto: 5,   // amplitude (±%) e passo (%) do eixo custo
  vsoVariacao: 20,       // variação relativa da VSO nos regimes lenta/rápida (%)
  pisoMargemVGV: 10,     // metas (piso) por métrica — pinta vermelho abaixo, verde acima
  pisoTIR: 15, pisoMargemCusto: 15, pisoMargemExp: 50,
  impostoRET: 5,         // % (UI input as %)
  inccMensal: 0.5,       // % a.m.
  permutaFinanceira: 17.0625, // % VGV
  permutaFisica: 0,      // % VGV
  aquisicaoTerreno: 0,   // % VGV
  itbiRegistro: 0.4,     // % VGV
  iptuAnual: 0.25,       // % VGV/ano
  projetos: 1.5,         // % VGV
  alvaras: 0.3,          // % VGV
  registrosInc: 0.3,     // % VGV
  seguros: 0.3,          // % VGV
  custoM2: 4000,         // R$/m²
  areaEquivalente: 8800, // m²
  custoIndireto: 15,     // % sobre custo direto
  comissoes: 5,          // % VGV
  gestaoComercial: 0,    // % VGV
  marketing: 2.5,        // % VGV
  gestaoAdm: 5,          // % VGV
  financiamentoPct: 80,  // % custo direto
  taxaJurosAA: 16,       // % a.a.
  mesInicioFinanciamento: 12,
  prazoAmortizacao: 0,
  taxaDescontoAA: 7,     // % a.a.
}

// Caso-base único. A curva de absorção é gerada das VSO (lançamento + pós) em calc.js;
// aqui ficam só as condições de pagamento e o desconto/ágio base sobre a tabela.
export const DEFAULT_CENARIOS = {
  base: {
    desconto: 0,        // % sobre a tabela base (negativo = desconto, positivo = ágio)
    pctEntrada: 10,
    pctObra: 60,
    pctChaves: 30,
  },
}
