/* AeroControl — regras.js
   Toda a matemática do MICCA mora aqui: vencimento por data e por horas,
   "o que ocorrer primeiro", disponibilidade, TSN/TSO de componente e previsão
   pela utilização média. Sem DOM — roda igual no navegador e no Node (testes). */
(function (raiz) {
  'use strict';
  const AC = raiz.AC = raiz.AC || {};

  const DIA = 86400000;
  const UNID = { d: 'dia', m: 'mês', a: 'ano' };
  const UNID_PL = { d: 'dias', m: 'meses', a: 'anos' };
  const UNID_DIAS = { d: 1, m: 30.4375, a: 365.25 };

  /* ---------- datas (sempre ISO aaaa-mm-dd, sem fuso) ---------- */
  function partes(iso) { const [y, m, d] = iso.split('-').map(Number); return { y, m, d }; }
  function iso(y, m, d) { return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
  function diasNoMes(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function utc(isoStr) { const p = partes(isoStr); return Date.UTC(p.y, p.m - 1, p.d); }
  function hojeISO() { const t = new Date(); return iso(t.getFullYear(), t.getMonth() + 1, t.getDate()); }
  function diffDias(de, ate) { return Math.round((utc(ate) - utc(de)) / DIA); }
  function somaDias(isoStr, n) { const t = new Date(utc(isoStr) + n * DIA); return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); }
  function somaMeses(isoStr, n) {
    const p = partes(isoStr);
    let total = p.y * 12 + (p.m - 1) + n;
    const y = Math.floor(total / 12), m = total % 12 + 1;
    return iso(y, m, Math.min(p.d, diasNoMes(y, m)));
  }
  /* intervalo de calendário: { n: 12, u: 'm' } */
  function somaIntervalo(isoStr, iv) {
    if (iv.u === 'd') return somaDias(isoStr, iv.n);
    if (iv.u === 'm') return somaMeses(isoStr, iv.n);
    return somaMeses(isoStr, iv.n * 12);
  }
  function lerIntervalo(txt) {
    if (!txt) return null;
    if (typeof txt === 'object') return txt;
    const m = String(txt).trim().toLowerCase().match(/^(\d+)\s*([dma])/);
    return m ? { n: Number(m[1]), u: m[2] } : null;
  }
  function intervaloTxt(iv, curto) {
    if (!iv) return '';
    if (curto) return `${iv.n} ${iv.u}`;
    return `${iv.n} ${iv.n === 1 ? UNID[iv.u] : UNID_PL[iv.u]}`;
  }
  function intervaloEmDias(iv) { return iv ? iv.n * UNID_DIAS[iv.u] : null; }

  /* ---------- formatação pt-BR ---------- */
  function fmtData(isoStr, soMes) {
    if (!isoStr) return '';
    const p = partes(isoStr);
    return soMes ? `${String(p.m).padStart(2, '0')}/${p.y}` : `${String(p.d).padStart(2, '0')}/${String(p.m).padStart(2, '0')}/${p.y}`;
  }
  /* horas no padrão do MICCA: 1574,9 (sem separador de milhar) */
  function fmtH(n) {
    if (n === null || n === undefined || n === '' || isNaN(n)) return '';
    const v = Math.round(Number(n) * 10) / 10;
    return (v < 0 ? '−' : '') + Math.abs(v).toFixed(1).replace('.', ',');
  }
  function fmtInt(n) { return (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('pt-BR'); }
  function lerNumero(txt) {
    if (txt === null || txt === undefined) return null;
    const s = String(txt).trim().replace(/\s/g, '');
    if (!s) return null;
    const limpo = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
    const v = Number(limpo);
    return isFinite(v) ? v : null;
  }
  /* "1 ano e 2 meses" — para leitura humana de prazos longos */
  function prazoHumano(dias) {
    const neg = dias < 0, d = Math.abs(dias);
    let txt;
    if (d < 45) txt = `${d} ${d === 1 ? 'dia' : 'dias'}`;
    else if (d < 365) { const m = Math.round(d / 30.4375); txt = `${m} ${m === 1 ? 'mês' : 'meses'}`; }
    else {
      const a = Math.floor(d / 365.25), m = Math.round((d - a * 365.25) / 30.4375);
      txt = `${a} ${a === 1 ? 'ano' : 'anos'}` + (m ? ` e ${m} ${m === 1 ? 'mês' : 'meses'}` : '');
    }
    return neg ? `há ${txt}` : txt;
  }

  /* ---------- situação ---------- */
  const SITUACOES = {
    vencido:     { rotulo: 'Vencido',        ordem: 0 },
    atencao:     { rotulo: 'Atenção',        ordem: 1 },
    semregistro: { rotulo: 'Sem lançamento', ordem: 2 },
    pendente:    { rotulo: 'Regularizando',  ordem: 3 },
    ok:          { rotulo: 'Em dia',         ordem: 4 },
    oc:          { rotulo: 'Sob condição',   ordem: 5 },
    outro:       { rotulo: 'Outro controle', ordem: 6 },
    na:          { rotulo: 'N/A',            ordem: 7 },
    nota:        { rotulo: '',               ordem: 8 }
  };

  /* contexto de cálculo: data de referência, limiares de alerta e utilização */
  function contexto(cfg) {
    cfg = cfg || {};
    return {
      ref: cfg.dataRef || hojeISO(),
      alertaDias: cfg.alertaDias ?? 30,
      alertaHoras: cfg.alertaHoras ?? 25
    };
  }

  /* utilização média (h/dia) — dos lançamentos recentes, senão do cadastro */
  function utilizacaoDia(aeronave, lancamentos, ref) {
    const recentes = (lancamentos || []).filter(l => l.aeronaveId === aeronave.id && l.data <= ref && diffDias(l.data, ref) <= 180);
    if (recentes.length >= 2) {
      const ini = recentes.reduce((a, l) => l.data < a ? l.data : a, ref);
      const span = Math.max(diffDias(ini, ref), 30);
      const horas = recentes.reduce((s, l) => s + (l.horas || 0), 0);
      if (horas > 0) return { porDia: horas / span, origem: 'lançamentos' };
    }
    return { porDia: (aeronave.utilMensal || 0) / 30.4375, origem: 'cadastro' };
  }

  /* ---------- contadores: célula e grandes componentes ----------
     Motor e hélice guardam TSN/CSN/TSO/CSO de um dia (refTsn/refCiclos = TSN e ciclos da célula naquele dia)
     e andam junto com a célula: hoje = valor gravado + o que a célula voou desde então. */
  const vazioN = v => v === null || v === undefined || v === '';
  const r1 = v => Math.round(v * 10) / 10;
  function componente(aeronave, m) {
    if (!m || m.tipo === 'celula') return null;
    const ch = Number(aeronave.tsn) || 0, cc = vazioN(aeronave.ciclos) ? null : Number(aeronave.ciclos);
    const dh = ch - (vazioN(m.refTsn) ? ch : Number(m.refTsn));
    const dc = cc !== null && !vazioN(m.refCiclos) ? cc - Number(m.refCiclos) : 0;
    const h = v => vazioN(v) ? null : r1(Number(v) + dh), c = v => vazioN(v) ? null : Math.round(Number(v) + dc);
    return { tsn: h(m.tsn), csn: c(m.csn), tso: h(m.tso), cso: c(m.cso) };
  }
  /* horas e ciclos que um item enxerga: os da célula, ou os do motor indicado em item.base */
  function contador(aeronave, base) {
    const cel = { h: Number(aeronave.tsn) || 0, c: vazioN(aeronave.ciclos) ? null : Number(aeronave.ciclos) };
    if (!base || base === 'celula') return cel;
    const m = (aeronave.mapas || []).find(x => x.id === base);
    const comp = componente(aeronave, m);
    return comp ? { h: comp.tsn, c: comp.csn } : cel;
  }
  /* "Motor LH" quando o item conta pelo motor; '' quando conta pela célula */
  function nomeBase(aeronave, base) {
    if (!base || base === 'celula') return '';
    const m = (aeronave.mapas || []).find(x => x.id === base);
    return m ? m.nome : '';
  }
  /* ciclos por hora voada (para prever vencimento por ciclos); sem histórico, 1 pouso por hora */
  function ciclosPorHora(aeronave) {
    const t = Number(aeronave.tsn) || 0, c = Number(aeronave.ciclos) || 0;
    return t > 50 && c > 0 ? c / t : 1;
  }

  /* núcleo: calcula tudo de um item */
  function calcular(item, aeronave, ctx, utilDia) {
    const r = {
      situacao: item.situacao || 'controlado', vencData: null, vencTsn: null, vencCiclos: null, diasRest: null, horasRest: null, ciclosRest: null,
      tsnComp: null, tso: null, rege: null, previsao: null, diasEquiv: Infinity,
      fracD: null, fracH: null, fracC: null, alertaD: false, alertaH: false, alertaC: false, ivDias: null, ivHoras: null, ivCiclos: null
    };
    const cont = contador(aeronave, item.base);
    r.contH = cont.h; r.contC = cont.c;
    const tsnCel = cont.h;

    /* tempos do componente */
    if (item.tsnBase === 'IGN') r.tsnComp = 'IGN';
    else if (item.tsnBase !== null && item.tsnBase !== undefined) {
      r.tsnComp = item.efetuadoTsn !== null && item.efetuadoTsn !== undefined
        ? item.tsnBase + (tsnCel - item.efetuadoTsn) : item.tsnBase;
    }
    if (item.tsoNovo) r.tso = 'NOVO';
    else if (item.tsnBase !== null && item.tsnBase !== undefined && item.efetuadoTsn !== null && item.efetuadoTsn !== undefined) r.tso = tsnCel - item.efetuadoTsn;

    if (r.situacao !== 'controlado') return r;

    const tbo = lerIntervalo(item.tboData), tlv = lerIntervalo(item.tlvData);
    const temCal = !!(tbo || tlv || item.validade);
    const horasLim = [item.tboHoras, item.tlvHoras].filter(v => v !== null && v !== undefined && v !== '');
    const temHoras = horasLim.length > 0;

    /* vencimento por data */
    if (item.validade) {
      r.vencData = item.validade;
    } else if (temCal && item.efetuadoData) {
      const datas = [tbo, tlv].filter(Boolean).map(iv => somaIntervalo(item.efetuadoData, iv));
      r.vencData = datas.sort()[0];
      r.ivDias = Math.min(...[tbo, tlv].filter(Boolean).map(intervaloEmDias));
    }
    if (r.vencData) {
      r.diasRest = diffDias(ctx.ref, r.vencData);
      if (r.ivDias) r.fracD = Math.max(0, Math.min(1, r.diasRest / r.ivDias));
      const lim = r.ivDias ? Math.min(ctx.alertaDias, r.ivDias * 0.25) : ctx.alertaDias;
      r.alertaD = r.diasRest <= lim;
    }

    /* vencimento por horas (da célula ou do motor do item) */
    if (temHoras && item.efetuadoTsn !== null && item.efetuadoTsn !== undefined && tsnCel !== null) {
      r.ivHoras = Math.min(...horasLim.map(Number));
      r.vencTsn = item.efetuadoTsn + r.ivHoras;
      r.horasRest = Math.round((r.vencTsn - tsnCel) * 10) / 10;
      r.fracH = Math.max(0, Math.min(1, r.horasRest / r.ivHoras));
      r.alertaH = r.horasRest <= Math.min(ctx.alertaHoras, r.ivHoras * 0.25);
    }

    /* vencimento por ciclos (pousos da célula ou ciclos do motor) */
    if (!vazioN(item.tboCiclos) && !vazioN(item.efetuadoCiclos) && cont.c !== null) {
      r.ivCiclos = Number(item.tboCiclos);
      r.vencCiclos = Number(item.efetuadoCiclos) + r.ivCiclos;
      r.ciclosRest = r.vencCiclos - cont.c;
      r.fracC = Math.max(0, Math.min(1, r.ciclosRest / r.ivCiclos));
      r.alertaC = r.ciclosRest <= Math.min(ctx.alertaHoras, r.ivCiclos * 0.25);
    }

    /* sem nenhum vencimento calculável (falta o último cumprimento, ou o item não tem limite) */
    if (!r.vencData && r.vencTsn === null && r.vencCiclos === null) {
      r.situacao = 'semregistro';
      return r;
    }

    /* o que ocorrer primeiro */
    const uH = utilDia > 0 ? utilDia : 0, uC = uH * ciclosPorHora(aeronave);
    const limites = [];
    if (r.diasRest !== null) limites.push({ por: 'data', rest: r.diasRest, dias: r.diasRest });
    if (r.horasRest !== null) limites.push({ por: 'horas', rest: r.horasRest, dias: uH > 0 ? r.horasRest / uH : null });
    if (r.ciclosRest !== null) limites.push({ por: 'ciclos', rest: r.ciclosRest, dias: uC > 0 ? r.ciclosRest / uC : null });
    const comDias = limites.filter(l => l.dias !== null).sort((a, b) => a.dias - b.dias);
    if (comDias.length) {
      r.rege = comDias[0].por;
      r.diasEquiv = comDias[0].dias;
      r.previsao = somaDias(ctx.ref, Math.floor(r.diasEquiv));
    } else {
      const l = limites.sort((a, b) => a.rest - b.rest)[0];
      r.rege = l.por;
      r.diasEquiv = l.rest < 0 ? -1 : 1e6 + l.rest;
    }
    /* sem utilização conhecida: o único limite já estourado manda */
    const estourados = limites.filter(l => l.rest < 0);
    if (estourados.length === 1) r.rege = estourados[0].por;

    if (estourados.length) r.situacao = 'vencido';
    else if (r.alertaD || r.alertaH || r.alertaC) r.situacao = 'atencao';
    else r.situacao = 'ok';
    return r;
  }

  /* resumo de uma aeronave inteira */
  function resumoAeronave(aeronave, itens, ctx, lancamentos) {
    const util = utilizacaoDia(aeronave, lancamentos, ctx.ref);
    const cont = { vencido: 0, atencao: 0, ok: 0, semregistro: 0, pendente: 0, oc: 0, outro: 0, na: 0, controlados: 0 };
    let proximo = null;
    const calc = new Map();
    for (const it of itens) {
      if (it.aeronaveId !== aeronave.id) continue;
      const r = calcular(it, aeronave, ctx, util.porDia);
      calc.set(it.id, r);
      if (r.situacao === 'nota') continue;
      cont[r.situacao] = (cont[r.situacao] || 0) + 1;
      if (['vencido', 'atencao', 'ok', 'semregistro'].includes(r.situacao)) cont.controlados++;
      if (r.situacao === 'atencao' || r.situacao === 'ok') {
        if (!proximo || r.diasEquiv < proximo.r.diasEquiv) proximo = { item: it, r };
      }
    }
    const diasSemHoras = aeronave.posicaoData ? diffDias(aeronave.posicaoData, ctx.ref) : null;
    return { cont, proximo, calc, util, diasSemHoras };
  }

  /* compara dois resultados por urgência (para ordenar listas) */
  function porUrgencia(a, b) {
    const oa = SITUACOES[a.situacao]?.ordem ?? 9, ob = SITUACOES[b.situacao]?.ordem ?? 9;
    if (oa !== ob) return oa - ob;
    return (a.diasEquiv ?? Infinity) - (b.diasEquiv ?? Infinity);
  }

  /* ---------- histórico de cumprimentos ----------
     O item guarda só o último cumprimento (é ele que dá o vencimento). Os demais ficam no histórico. */
  const dif = (x, y) => !vazioN(x) && !vazioN(y) && Math.abs(Number(x) - Number(y)) > 0.05;
  const ultimoDe = it => ({ data: it.efetuadoData || null, tsn: vazioN(it.efetuadoTsn) ? null : Number(it.efetuadoTsn), ciclos: vazioN(it.efetuadoCiclos) ? null : Number(it.efetuadoCiclos) });
  const temUltimo = it => { const u = ultimoDe(it); return !!u.data || u.tsn !== null || u.ciclos !== null; };
  const mesmoCumprimento = (a, b) => (a.data || '') === (b.data || '') && !dif(a.tsn, b.tsn) && !dif(a.ciclos, b.ciclos);
  /* veio antes do último cumprimento do item? Então entra só no histórico e o vencimento não muda.
     pedido = a pessoa escolheu "Registrar anterior" (decide quando a data não resolve).
     Horas e ciclos só desempatam na célula: no motor o contador recomeça quando ele é trocado. */
  function ehAnterior(it, c, pedido) {
    if (!temUltimo(it)) return false;
    const u = ultimoDe(it);
    if (u.data && c.data) {
      const n = it.efetuadoMes ? 7 : 10, novo = c.data.slice(0, n), atual = u.data.slice(0, n);
      if (novo !== atual) return novo < atual;
    }
    if (!it.base) {
      if (dif(c.tsn, u.tsn)) return Number(c.tsn) < u.tsn;
      if (dif(c.ciclos, u.ciclos)) return Number(c.ciclos) < u.ciclos;
    }
    return !!pedido;
  }
  /* intervalo que vale depois do 1º cumprimento: o recorrente, quando o item ainda está no limite inicial */
  function limitesRepetitivos(it) {
    const rec = it.extra && it.extra.recorrente;
    return rec ? Object.assign({}, it, rec.horas ? { tboHoras: rec.horas } : {}, rec.ciclos ? { tboCiclos: rec.ciclos } : {}) : it;
  }
  /* todos os cumprimentos conhecidos de um item, do mais novo ao mais antigo: o atual, os registrados e os que
     estavam no cadastro (planilha) quando o primeiro registro foi feito. "limites" = intervalo que valia em cada um */
  function linhaDoTempo(it, registros) {
    const ordem = registros.slice().sort((a, b) => String(a.criadoEm).localeCompare(String(b.criadoEm)));
    const comAntes = ordem.filter(c => c.antes);
    const hoje = limitesRepetitivos(it);
    const linhas = ordem.map(c => {
      const k = comAntes.indexOf(c);
      return { id: c.id, data: c.data || null, tsn: c.tsn ?? null, ciclos: vazioN(c.ciclos) ? null : Number(c.ciclos), obs: c.obs, troca: c.troca, criadoEm: c.criadoEm,
        anterior: k < 0, podeDesfazer: k < 0 || k === comAntes.length - 1, limites: k < 0 ? hoje : k + 1 < comAntes.length ? comAntes[k + 1].antes : it };
    });
    for (const est of [it].concat(comAntes.map(c => c.antes))) {
      if (!temUltimo(est)) continue;
      const u = ultimoDe(est);
      if (linhas.some(l => mesmoCumprimento(l, u))) continue;
      linhas.push(Object.assign(u, { id: null, cadastro: true, mes: !!est.efetuadoMes, obs: est.obs, limites: est, criadoEm: '',
        inicio: (u.tsn === 0 || u.ciclos === 0) && !(u.tsn > 0) && !(u.ciclos > 0) }));   // "0 h" = começo da contagem, não um serviço feito
    }
    const doItem = temUltimo(it) && linhas.find(l => mesmoCumprimento(l, ultimoDe(it)));
    if (doItem) doItem.atual = true;
    return linhas.sort((a, b) => (b.atual ? 1 : 0) - (a.atual ? 1 : 0) || String(b.data || '').localeCompare(String(a.data || '')) || (b.tsn ?? -1) - (a.tsn ?? -1) || (b.ciclos ?? -1) - (a.ciclos ?? -1));
  }
  /* até quando valeu cada cumprimento (data, horas e/ou ciclos) */
  function validadeDe(l, aeronave, ctx) {
    const r = calcular(Object.assign({}, l.limites, { situacao: 'controlado', efetuadoData: l.data, efetuadoTsn: l.tsn, efetuadoCiclos: l.ciclos, validade: l.atual ? l.limites.validade : null }), aeronave, ctx, 0);
    return { data: r.vencData, tsn: r.vencTsn, ciclos: r.vencCiclos };
  }
  /* registro fora de ordem na célula: data mais antiga com TSN/ciclos maiores que os de um cumprimento mais novo (ou o contrário) */
  function foraDeOrdem(it, linhas, c) {
    if (it.base || !c.data) return null;
    for (const l of linhas) {
      if (!l.data || l.data === c.data) continue;
      const s = l.data > c.data ? 1 : -1;
      if (dif(c.tsn, l.tsn) && (c.tsn - l.tsn) * s > 0) return { linha: l, campo: 'tsn' };
      if (dif(c.ciclos, l.ciclos) && (c.ciclos - l.ciclos) * s > 0) return { linha: l, campo: 'ciclos' };
    }
    return null;
  }
  /* a planilha trouxe um cumprimento mais novo: devolve o antigo, que precisa ir para o histórico (ou null) */
  function cumprimentoSubstituido(antigo, novo, registros) {
    if (!temUltimo(antigo) || !temUltimo(novo)) return null;
    const u = ultimoDe(antigo);
    if (mesmoCumprimento(u, ultimoDe(novo)) || !ehAnterior(novo, u)) return null;
    const l = linhaDoTempo(antigo, registros).find(x => x.atual);
    return l.cadastro && !l.inicio ? Object.assign(u, { itemId: antigo.id, aeronaveId: antigo.aeronaveId, obs: [antigo.obs, antigo.efetuadoMes ? 'dia não informado' : ''].filter(Boolean).join(' · ') }) : null;
  }

  AC.regras = {
    hojeISO, diffDias, somaDias, somaMeses, somaIntervalo, lerIntervalo, intervaloTxt, intervaloEmDias,
    fmtData, fmtH, fmtInt, lerNumero, prazoHumano, SITUACOES, contexto, utilizacaoDia, calcular,
    resumoAeronave, porUrgencia, componente, contador, nomeBase,
    temUltimo, ehAnterior, limitesRepetitivos, linhaDoTempo, validadeDe, foraDeOrdem, mesmoCumprimento, cumprimentoSubstituido
  };
})(typeof window !== 'undefined' ? window : globalThis);
