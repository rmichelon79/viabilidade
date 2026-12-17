import { getCurve, curvaDesembolso } from './curvass.js'

// Distribui um total em arr[ini..fim] segundo o tipo de curva (default linear).
// ini/fim ausentes (não-finitos) caem nos defaults. Soma distribuída = total.
function distribuir(arr, total, iniRaw, fimRaw, tipo, defIni, defFim) {
  const ini = Number.isFinite(iniRaw) ? (iniRaw | 0) : defIni
  let fim = Number.isFinite(fimRaw) ? (fimRaw | 0) : defFim
  if (fim < ini) fim = ini
  const n = fim - ini + 1
  const c = curvaDesembolso(tipo || 'linear', n)
  for (let k = 0; k < n; k++) { const m = ini + k; if (m >= 0 && m < arr.length) arr[m] += total * c[k] }
}

// VGV bruto: agora é uma premissa direta (p.vgv). Mantido como helper para
// compatibilidade de chamadas.
export function calcVGV(p) {
  return (p && p.vgv) || 0
}

function calcNPV(flows, r) {
  return flows.reduce((s, cf, t) => s + cf / Math.pow(1 + r, t), 0)
}

// TIR por bisseção na taxa MENSAL. O fluxo do projeto não é convencional
// (amortização do financiamento gera uma inversão de sinal perto da entrega),
// o que fazia o Newton convergir para raízes espúrias em margens finas.
// Como NPV(0) = soma dos fluxos = resultado final, ancoramos a busca pelo
// sinal do resultado: projeto lucrativo ⇒ TIR > 0 (cruzamento convencional).
function calcIRR(flows) {
  const npvAt = r => flows.reduce((s, cf, t) => s + cf / Math.pow(1 + r, t), 0)
  const npv0 = npvAt(0)
  let a, b, na, nb, tries = 0
  if (npv0 >= 0) {
    a = 0; na = npv0; b = 1.0; nb = npvAt(b)
    while (nb >= 0 && tries < 80) { b *= 1.5; nb = npvAt(b); tries++ }
    if (nb >= 0) return NaN
  } else {
    b = 0; nb = npv0; a = -0.9; na = npvAt(a)
    while (na <= 0 && a > -0.999 && tries < 80) { a += (-0.999 - a) * 0.5; na = npvAt(a); tries++ }
    if (na <= 0) return NaN
  }
  for (let i = 0; i < 200; i++) {
    const mid = (a + b) / 2
    const nm = npvAt(mid)
    if (Math.abs(nm) < 1e-6) { a = mid; b = mid; break }
    if (na * nm < 0) { b = mid; nb = nm } else { a = mid; na = nm }
  }
  const r = (a + b) / 2
  return r > -0.999 ? Math.pow(1 + r, 12) - 1 : NaN
}

// VSO (% do VGV/mês) de cada fase (lançamento + pós) para um regime de velocidade
// ('base' | 'lenta' | 'rapida'). A base vem de vsoLancamento/vsoPos (fallback para
// vsoBase em estudos antigos). Lenta/Rápida usam valores próprios quando definidos
// (vsoLancLenta/vsoPosLenta, vsoLancRapida/vsoPosRapida); caso contrário são
// derivados da base por ± vsoVariacao — ou seja, seguem a base automaticamente até
// o usuário editá-los.
export function vsoRates(p, regime = 'base') {
  const baseL = (p.vsoLancamento ?? p.vsoBase) || 0
  const baseP = (p.vsoPos ?? p.vsoBase) || 0
  const d = (p.vsoVariacao ?? 20) / 100
  if (regime === 'lenta')  return { lanc: p.vsoLancLenta  ?? baseL * (1 - d), pos: p.vsoPosLenta  ?? baseP * (1 - d) }
  if (regime === 'rapida') return { lanc: p.vsoLancRapida ?? baseL * (1 + d), pos: p.vsoPosRapida ?? baseP * (1 + d) }
  return { lanc: baseL, pos: baseP }
}

// Gera a curva de absorção a partir de DUAS VSO (% do VGV/mês): uma no período de
// lançamento (duracaoLancamento meses a partir do lançamento) e outra após, até
// esgotar. Sobra (fase pós = 0 ou fim do horizonte) é jogada no último mês vendido.
export function absorcaoFromVSO(p, regime = 'base', maxLen = 120) {
  const mesLanc = Math.max(0, p.mesesDesenvolvimento | 0)
  const durLanc = Math.max(1, (p.duracaoLancamento || 1) | 0)
  const { lanc, pos } = vsoRates(p, regime)
  const vL = Math.max(0, lanc / 100), vP = Math.max(0, pos / 100)
  const a = new Array(maxLen).fill(0)
  const lancFim = mesLanc + durLanc
  let acum = 0, m = mesLanc
  // Fase de lançamento
  while (acum < 1 - 1e-9 && m < lancFim && m < maxLen && vL > 0) {
    const f = Math.min(vL, 1 - acum); a[m] = f; acum += f; m++
  }
  if (m < lancFim) m = lancFim
  // Fase pós-lançamento
  while (acum < 1 - 1e-9 && m < maxLen && vP > 0) {
    const f = Math.min(vP, 1 - acum); a[m] = f; acum += f; m++
  }
  // Garante soma = 1 (timing); sobra vai para o último mês com venda
  if (acum < 1 - 1e-9) {
    let last = a.reduce((li, v, i) => v > 0 ? i : li, mesLanc)
    a[Math.min(last, maxLen - 1)] += (1 - acum)
  }
  return a
}

// Convert UI % values (e.g. 5) to decimal (0.05)
function d(pctVal) { return pctVal / 100 }

export function calcScenario(p, sc, nome) {
  const mesLanc = p.mesesDesenvolvimento | 0
  // Início da obra: campo próprio (default = fim do desenvolvimento). A entrega acompanha o fim da obra.
  const obraInicio = Number.isFinite(p.obraInicioMes) ? (p.obraInicioMes | 0) : mesLanc
  const mesEntr = obraInicio + (p.prazoObra | 0)
  // Extend totalM to cover all absorption months (pessimista may sell post-delivery)
  const abs = sc.absorcao || []
  const lastAbsMonth = abs.reduce((max, v, i) => v > 0 ? i : max, 0)
  // ...e também as janelas de custos de incorporação/legalização, para que nenhum
  // desembolso caia além do horizonte e seja descartado por distribuir() (soma do
  // fluxo < valor de tabela). Janela ausente cai no default (fim do desenvolvimento).
  const projFim  = Number.isFinite(p.projFimMes)  ? (p.projFimMes  | 0) : mesLanc
  const legalFim = Number.isFinite(p.legalFimMes) ? (p.legalFimMes | 0) : mesLanc
  const totalM = Math.max(mesEntr + 6, lastAbsMonth + 1, projFim, legalFim)

  const vgvBruto = p.vgv || 0
  // VGV líquido de permuta = VGV bruto menos a permuta física (unidades entregues
  // ao terreno). É a base de receita e dos custos atrelados à venda.
  const vgvLiquidoPermuta = vgvBruto * (1 - d(p.permutaFisica))

  const tjm = Math.pow(1 + d(p.taxaJurosAA), 1 / 12) - 1
  const tdm = Math.pow(1 + d(p.taxaDescontoAA), 1 / 12) - 1
  const incc = d(p.inccMensal)

  const pctE = d(sc.pctEntrada)
  const pctO = d(sc.pctObra)
  const pctC = d(sc.pctChaves)

  // === RECEITA BRUTA MENSAL ===
  const recBruta = new Array(totalM + 1).fill(0)

  // O INCC corrige monetariamente o saldo devedor DURANTE a obra: a entrada (no
  // ato) não corrige; as parcelas da obra e o saldo nas chaves corrigem do mês da
  // venda até o pagamento. Unidade vendida pronta (após a entrega) é à vista.
  for (let ts = 0; ts <= totalM; ts++) {
    const frac = abs[ts] || 0
    if (!frac) continue
    const vv = vgvLiquidoPermuta * frac

    if (ts >= mesEntr) {
      recBruta[ts] += vv
    } else {
      recBruta[ts] += vv * pctE                         // entrada: sem correção
      const mr = mesEntr - ts - 1
      if (mr > 0) {
        const parc = (vv * pctO) / mr
        for (let t = ts + 1; t < mesEntr && t <= totalM; t++) {
          recBruta[t] += parc * Math.pow(1 + incc, t - ts)   // parcelas da obra corrigidas
        }
      } else {
        recBruta[ts] += vv * pctO
      }
      if (mesEntr <= totalM) recBruta[mesEntr] += vv * pctC * Math.pow(1 + incc, mesEntr - ts)  // chaves: corrigido até a entrega
    }
  }

  const perm = d(p.permutaFinanceira)
  const ret = d(p.impostoRET)
  // Receita bruta efetiva = soma mensal JÁ corrigida pelo INCC (o índice aumenta
  // o total nominal recebido; antes era renormalizado para o VGV ajustado).
  const recBrutaTotal = recBruta.reduce((a, b) => a + b, 0)
  // Permuta financeira incide sobre o VGV BRUTO (valor cheio), não sobre o ajustado.
  const permutaTotal = vgvBruto * perm
  const impostosTotal = recBrutaTotal * ret          // RET sobre a receita efetiva
  const recLiqTotal = recBrutaTotal - permutaTotal - impostosTotal

  // Receita líquida mensal: proporção líquida aplicada à receita bruta mensal
  // (sem renormalização — o INCC flui para o total).
  const fracLiq = recBrutaTotal > 0 ? recLiqTotal / recBrutaTotal : 0
  const recLiqMensal = recBruta.map(r => r * fracLiq)

  // === CUSTOS MENSAIS ===
  const z = () => new Array(totalM + 1).fill(0)
  const cTerreno   = z()  // C01 Aquisição terreno
  const cITBI      = z()  // C02 ITBI e registro
  const cIPTU      = z()  // C03 IPTU
  const cProjAlv   = z()  // C04+C05 Projetos + Alvarás
  const cRegistros = z()  // C06 Registros e incorporação
  const cSeguros   = z()  // C07 Seguros
  const cObra      = z()  // C08+C09 Custo direto + indireto
  const cComissoes = z()  // C10 Comissões de venda
  const cGestCom   = z()  // C11 Gestão comercial
  const cMarketing = z()  // C12 Marketing
  const cAdm       = z()  // C13 Gestão ADM

  const curve = curvaDesembolso(p.curvaObra || 's', p.prazoObra)
  const custoDireto = (p.custoM2 || 0) * (p.areaEquivalente || 0)
  const custoIndir  = custoDireto * d(p.custoIndireto)
  const md = Math.max(1, mesLanc)

  // C01 Aquisição: month 0
  cTerreno[0] = vgvBruto * d(p.aquisicaoTerreno)

  // C02 ITBI + C06 Registros: distribuídos na janela de "legalização" (ver abaixo)

  // C03 IPTU: incide TODO mês desde o início do empreendimento até a entrega
  // (IPTU mensal = % a.a. / 12). Antes contava só os meses de desenvolvimento.
  const iptuMensal = vgvBruto * d(p.iptuAnual) / 12
  for (let t = 0; t <= mesEntr && t <= totalM; t++) cIPTU[t] = iptuMensal

  // C04–C05 Projetos + Alvarás: janela própria (default: do mês 0 até o fim do desenvolvimento)
  distribuir(cProjAlv, vgvBruto * (d(p.projetos) + d(p.alvaras)),
             p.projInicioMes, p.projFimMes, p.curvaProj, 0, mesLanc)

  // C02 ITBI + C06 Registros: janela de "legalização" (default: do mês 0 até o fim do desenvolvimento)
  distribuir(cITBI,      vgvBruto * d(p.itbiRegistro), p.legalInicioMes, p.legalFimMes, p.curvaLegal, 0, mesLanc)
  distribuir(cRegistros, vgvBruto * d(p.registrosInc), p.legalInicioMes, p.legalFimMes, p.curvaLegal, 0, mesLanc)

  // C07 Seguros: spread over construction via S-curve
  const segurosTotal = vgvBruto * d(p.seguros)
  for (let t = 0; t < p.prazoObra; t++) {
    const m = obraInicio + t
    if (m <= totalM) cSeguros[m] = segurosTotal * curve[t]
  }

  // C08+C09 Custo direto + indireto: S-curve over construction, corrigido pelo
  // INCC do mês-base (0) até o mês do desembolso — o orçamento (custoM2) está a
  // valor de hoje; o custo nominal cresce com o índice ao longo da obra.
  for (let t = 0; t < p.prazoObra; t++) {
    const m = obraInicio + t
    if (m <= totalM) cObra[m] = (custoDireto + custoIndir) * curve[t] * Math.pow(1 + incc, m)
  }

  // C10 Comissões e C11 Gestão Comercial: proporcionais à absorção
  // Base = vgvLiquidoPermuta (incidem sobre o preço efetivo de venda)
  const totComissoes = vgvLiquidoPermuta * d(p.comissoes)
  const totGestCom   = vgvLiquidoPermuta * d(p.gestaoComercial)
  for (let t = 0; t <= totalM; t++) {
    const f = abs[t] || 0
    cComissoes[t] = totComissoes * f
    cGestCom[t]   = totGestCom   * f
  }

  // C12 Marketing: base = vgvLiquidoPermuta (budget atrelado ao valor efetivo de vendas).
  // Budget dividido em 3 períodos parametrizáveis por % (desenvolvimento / lançamento / manutenção):
  //  - Desenvolvimento: meses [0, mesLanc-1]        → uniforme (pré-lançamento)
  //  - Lançamento:      meses [mesLanc, lancFim-1]  → uniforme (pico de campanha)
  //  - Manutenção:      meses [lancFim, totalM]     → proporcional à absorção (sustentação)
  const totMarketing = vgvLiquidoPermuta * d(p.marketing)
  const durLancPrem  = Math.max(1, (p.duracaoLancamento || 1) | 0)
  const lancFim      = mesLanc + durLancPrem   // primeiro mês de manutenção

  // percentuais (default replica o comportamento antigo: 0 / 50 / 50), normalizados p/ 100%
  const pDes0 = Number.isFinite(p.mktPctDesenv) ? p.mktPctDesenv : 0
  const pLan0 = Number.isFinite(p.mktPctLanc)   ? p.mktPctLanc   : 50
  const pMan0 = Number.isFinite(p.mktPctManut)  ? p.mktPctManut  : 50
  const somaPct = pDes0 + pLan0 + pMan0
  const kPct = somaPct > 1e-9 ? 1 / somaPct : 0
  let shareDes = totMarketing * pDes0 * kPct
  let shareLan = totMarketing * pLan0 * kPct
  let shareMan = totMarketing * pMan0 * kPct

  // janelas de cada período, recortadas em [0, totalM]
  const janelaMkt = (a, b) => { const lo = Math.max(0, a), hi = Math.min(totalM, b); return hi >= lo ? [lo, hi, hi - lo + 1] : [0, -1, 0] }
  const [desLo, desHi, nDes] = janelaMkt(0, mesLanc - 1)
  const [lanLo, lanHi, nLan] = janelaMkt(mesLanc, lancFim - 1)
  const [manLo, manHi, nMan] = janelaMkt(lancFim, totalM)

  // períodos sem meses devolvem seu share ao lançamento (preserva o total)
  if (nDes === 0) { shareLan += shareDes; shareDes = 0 }
  if (nMan === 0) { shareLan += shareMan; shareMan = 0 }

  // Desenvolvimento e Lançamento: uniforme no intervalo
  if (nDes > 0 && shareDes > 0) for (let m = desLo; m <= desHi; m++) cMarketing[m] += shareDes / nDes
  if (nLan > 0 && shareLan > 0) {
    for (let m = lanLo; m <= lanHi; m++) cMarketing[m] += shareLan / nLan
  } else if (shareLan > 0) {
    // sem janela de lançamento válida: concentra no mês de lançamento recortado
    cMarketing[Math.min(totalM, Math.max(0, mesLanc))] += shareLan
  }
  // Manutenção: proporcional à absorção; fallback uniforme se não houver absorção
  if (nMan > 0 && shareMan > 0) {
    const absRestante = abs.slice(manLo, manHi + 1).reduce((s, v) => s + v, 0)
    if (absRestante > 1e-9) {
      for (let m = manLo; m <= manHi; m++) cMarketing[m] += shareMan * (abs[m] || 0) / absRestante
    } else {
      for (let m = manLo; m <= manHi; m++) cMarketing[m] += shareMan / nMan
    }
  }

  // C13 Gestão ADM: base = vgvLiquidoPermuta (honorário sobre receita efetiva)
  const gestaoTotal = vgvLiquidoPermuta * d(p.gestaoAdm)
  for (let t = 0; t <= totalM; t++) cAdm[t] = gestaoTotal / (totalM + 1)

  // Soma total de custos
  const custos = new Array(totalM + 1).fill(0)
  const _itens = [cTerreno, cITBI, cIPTU, cProjAlv, cRegistros, cSeguros, cObra, cComissoes, cGestCom, cMarketing, cAdm]
  for (let t = 0; t <= totalM; t++)
    custos[t] = _itens.reduce((s, arr) => s + arr[t], 0)

  const totalCustos = custos.reduce((a, b) => a + b, 0)
  const resultOp = recLiqTotal - totalCustos
  // Margem sobre o VGV bruto (valor cheio de tabela)
  const margemVGV = vgvBruto > 0 ? resultOp / vgvBruto : 0
  const margemRec = recLiqTotal > 0 ? resultOp / recLiqTotal : 0

  // === FINANCIAMENTO ===
  // Base = custo TOTAL de obra já corrigido pelo INCC (soma da linha cObra,
  // C08+C09) — o financiamento cobre a % do custo nominal efetivo da obra.
  const custoObraTotal  = cObra.reduce((a, b) => a + b, 0)
  const volumeFinanc    = custoObraTotal * d(p.financiamentoPct)
  // Desembolsos seguem a CurvaS a partir do mês de início do financiamento
  // (mínimo = mesLanc, pois obra só começa no lançamento)
  const mesInicioFinanc = Math.max(obraInicio, (p.mesInicioFinanciamento || 0) | 0)
  const disb = new Array(totalM + 1).fill(0)
  // Meses disponíveis para desembolso: do início do financiamento até a entrega
  // (o banco não libera após a obra concluída). Renormaliza a curva nessa janela
  // para que o volume financiado seja TOTALMENTE desembolsado (soma = volumeFinanc),
  // mesmo quando o financiamento começa depois do lançamento.
  const janela = []
  for (let t = 0; t < p.prazoObra; t++) {
    const m = mesInicioFinanc + t
    if (m <= totalM && m <= mesEntr) janela.push([m, curve[t]])
  }
  const somaJanela = janela.reduce((s, x) => s + x[1], 0) || 1
  janela.forEach(([m, w]) => { disb[m] += volumeFinanc * w / somaJanela })

  let saldo = 0
  let saldoEntrega = 0
  const jurosMensal = new Array(totalM + 1).fill(0)
  const amortMensal = new Array(totalM + 1).fill(0)
  const prazoAmort  = (p.prazoAmortizacao || 0) | 0

  for (let t = 0; t <= totalM; t++) {
    // Juros sobre saldo ANTES do desembolso do mês
    jurosMensal[t] = saldo * tjm
    saldo += disb[t]

    if (prazoAmort === 0) {
      // Bullet: amortização total na entrega
      if (t === mesEntr) { amortMensal[t] = saldo; saldo = 0 }
    } else {
      // SAC: amortização constante a partir da entrega
      if (t === mesEntr) saldoEntrega = saldo
      if (t >= mesEntr && saldoEntrega > 0.01) {
        const parcela = Math.min(saldoEntrega / prazoAmort, saldo)
        if (parcela > 0.01) { amortMensal[t] = parcela; saldo -= parcela }
      }
    }
  }

  const desembolsosTotal = disb.reduce((a, b) => a + b, 0)
  const jurosTotais = jurosMensal.reduce((a, b) => a + b, 0)
  const amortTotal = amortMensal.reduce((a, b) => a + b, 0)
  const custoLiqFinanc = desembolsosTotal - amortTotal - jurosTotais

  const resultFinal = resultOp + custoLiqFinanc

  // === FLUXO DE CAIXA ===
  const fluxo = new Array(totalM + 1).fill(0)
  for (let t = 0; t <= totalM; t++) {
    fluxo[t] = recLiqMensal[t] - custos[t] + disb[t] - jurosMensal[t] - amortMensal[t]
  }

  const fluxoAcum = []
  let acum = 0
  for (const v of fluxo) { acum += v; fluxoAcum.push(acum) }

  const exposicao = Math.min(...fluxoAcum)
  const mesExposicao = fluxoAcum.indexOf(exposicao)

  const vpl = calcNPV(fluxo, tdm)
  const tir = calcIRR(fluxo)

  return {
    nome,
    vgvBruto,
    vgvLiquidoPermuta,
    vgvAjustado: recBrutaTotal,          // VGV ajustado = receita bruta já corrigida pelo INCC
    receitaBruta: recBrutaTotal,
    permutaTotal, impostosTotal, recLiqTotal,
    totalCustos, resultOp, margemVGV, margemRec,
    desembolsosTotal, jurosTotais, amortTotal,
    custoLiqFinanc,
    resultFinal,
    // Margem final sobre o VGV bruto (valor cheio de tabela)
    margemFinal: vgvBruto > 0 ? resultFinal / vgvBruto : 0,
    vpl, tir, exposicao, mesExposicao,
    mesLanc, mesEntr, totalM,
    fluxo, fluxoAcum,
    recLiqMensal, custos, disb, jurosMensal, amortMensal,
    custoDetalhe: { cTerreno, cITBI, cIPTU, cProjAlv, cRegistros, cSeguros, cObra, cComissoes, cGestCom, cMarketing, cAdm },
  }
}

export function calcAll(state) {
  const { premissas: p, cenarios: c } = state
  // Caso-base único, calculado nos 3 regimes de velocidade (a curva de absorção
  // vem das VSO lançamento + pós de cada regime). base alimenta KPIs/tabelas;
  // lenta/rápida alimentam as linhas do gráfico de fluxo acumulado.
  const mk = regime => ({ ...c.base, absorcao: absorcaoFromVSO(p, regime) })
  return {
    base:   calcScenario(p, mk('base'),   'Base'),
    lenta:  calcScenario(p, mk('lenta'),  'Lenta'),
    rapida: calcScenario(p, mk('rapida'), 'Rápida'),
  }
}
