/* AeroControl — telas/aeronave.js
   Uma aeronave: painel de instrumentos (TSN, motor, hélice), um mapa por aba
   (Célula, Motor, Hélice…), histórico e a folha lateral de cada item. */
(function () {
  'use strict';
  const AC = window.AC, R = AC.regras, D = AC.dados, U = AC.ui;
  const { esc, ic } = U;
  let atual = null; // { a, s, itens, ctx, aba }

  const NOMES_TIPO = { celula: 'Célula', motor: 'Motor', helice: 'Hélice', ad: 'ADs & DAs' };
  const dataItem = (iso, mes) => iso ? R.fmtData(iso, mes) : '';
  const tem = v => v !== null && v !== undefined && v !== '';

  /* texto dos limites: "TBO 2000 h · 12 anos" (ciclos e contador do motor quando houver) */
  function limites(it, curto, a) {
    const L = [];
    const parte = (h, c, d) => [tem(h) ? `${R.fmtH(h)} h` : '', tem(c) ? `${R.fmtInt(Number(c))} ciclos` : '', d ? R.intervaloTxt(R.lerIntervalo(d), curto) : ''].filter(Boolean).join(' · ');
    const tbo = parte(it.tboHoras, it.tboCiclos, it.tboData), tlv = parte(it.tlvHoras, null, it.tlvData);
    if (tbo) L.push(`<span class="t"><abbr title="Tempo entre revisões / intervalo de inspeção (TBO)">TBO</abbr>${tbo}</span>`);
    if (tlv) L.push(`<span class="t"><abbr title="Tempo limite de vida (TLV)">TLV</abbr>${tlv}</span>`);
    if (it.validade) L.push(`<span class="t"><abbr title="Data de validade fixa">VAL</abbr>validade</span>`);
    const base = a && R.nomeBase(a, it.base);
    if (base && (tem(it.tboHoras) || tem(it.tboCiclos))) L.push(`<span class="t base-cont">conta no ${esc(base)}</span>`);
    return L.join('') || '<span class="t">—</span>';
  }
  /* "TSN 8.114,2" para a célula; "Motor LH · TSN 1.189,5" quando o item conta pelo motor */
  const rotTsn = (a, it, v) => `${R.nomeBase(a, it.base) ? esc(R.nomeBase(a, it.base)) + ' · ' : ''}TSN ${R.fmtH(v)}`;
  const rotCsn = (a, it, v) => `${R.nomeBase(a, it.base) ? esc(R.nomeBase(a, it.base)) + ' · ' : ''}CSN ${R.fmtInt(Number(v))}`;
  /* linha de referências abaixo do nome: ATA / manual, P/N, N/S */
  function refs(it) {
    const ref = it.extra && it.extra.ref;
    return [ref ? `<span class="ref-ata">${esc(ref)}</span>` : '', it.pn ? `<span>P/N ${esc(it.pn)}</span>` : '', it.ns ? `<span>N/S ${esc(it.ns)}</span>` : ''].join('');
  }

  function nomeMapa(a, tipoOuId) {
    const m = a.mapas.find(x => x.id === tipoOuId) || a.mapas.find(x => x.tipo === tipoOuId);
    return m ? m.nome : (NOMES_TIPO[tipoOuId] || '');
  }

  /* ---------- linha da tabela ---------- */
  function linha(it, r, a) {
    if (it.situacao === 'nota') return `<tr class="nota"><td colspan="6">${esc(it.nome)}</td></tr>`;
    const sit = r.situacao;
    const pnns = refs(it);
    const controlado = ['vencido', 'atencao', 'ok', 'semregistro'].includes(sit);
    const motivo = !controlado && it.obs ? `<div class="motivo">${esc(it.obs)}</div>` : '';
    const nome = `<td class="c-nome"><button type="button" class="nome-item" data-acao="abrirItem" data-id="${it.id}">${esc(it.nome)}</button>${pnns ? `<div class="pnns">${pnns}</div>` : ''}${motivo}</td>`;
    const lim = `<td class="c-lim" data-rot="Limite">${limites(it, true, a)}</td>`;
    let meio;
    if (controlado) {
      const efe = it.efetuadoData || tem(it.efetuadoTsn) || tem(it.efetuadoCiclos)
        ? `<span class="l1">${dataItem(it.efetuadoData, it.efetuadoMes) || '—'}</span>${tem(it.efetuadoTsn) ? `<span class="l2">${rotTsn(a, it, it.efetuadoTsn)}</span>` : ''}${tem(it.efetuadoCiclos) ? `<span class="l2">${rotCsn(a, it, it.efetuadoCiclos)}</span>` : ''}` : '—';
      const venc = sit === 'semregistro' ? '—'
        : `${r.vencData ? `<span class="l1 ${r.rege === 'data' ? 'rege' + (r.diasRest < 0 ? ' v' : '') : ''}">${dataItem(r.vencData, it.validade ? it.validadeMes : (it.efetuadoMes))}</span>` : ''}${r.vencTsn !== null ? `<span class="l2 ${r.rege === 'horas' ? 'rege' + (r.horasRest < 0 ? ' v' : '') : ''}">${rotTsn(a, it, r.vencTsn)}</span>` : ''}${r.vencCiclos !== null ? `<span class="l2 ${r.rege === 'ciclos' ? 'rege' + (r.ciclosRest < 0 ? ' v' : '') : ''}">${rotCsn(a, it, r.vencCiclos)}</span>` : ''}`;
      const disp = sit === 'semregistro'
        ? `<button type="button" class="link" data-acao="cumprimento" data-id="${it.id}">Registrar o primeiro cumprimento</button>`
        : U.medidor(r);
      meio = `<td class="c-efe" data-rot="Último cumprimento">${efe}</td><td class="c-venc" data-rot="Vencimento">${venc}</td><td class="c-disp">${disp}</td>`;
    } else {
      let txt = '';
      if (sit === 'outro') {
        const alvo = it.refMapa && it.refMapa !== 'celula' ? a.mapas.find(m => m.tipo === it.refMapa) : null;
        txt = alvo ? `Controlado no mapa <button type="button" class="link" data-acao="irMapa" data-mapa="${alvo.id}">${esc(alvo.nome)}</button>`
          : it.refMapa === 'celula' ? 'Controlado em outro item deste mapa' : 'Controlado em documento próprio';
      } else if (sit === 'na') txt = 'Não aplicável a esta aeronave';
      else if (sit === 'oc') txt = 'Sob condição (O/C) — sem limite fixo';
      else if (sit === 'pendente') txt = 'Documento em regularização';
      meio = `<td class="c-largo" colspan="3">${txt}</td>`;
    }
    const apagada = ['na', 'outro'].includes(sit) ? ' apagada' : '';
    return `<tr class="linha s-${sit}${apagada}" data-acao="abrirItem" data-id="${it.id}">${nome}${lim}${meio}<td class="c-sit">${U.etiqueta(sit)}</td></tr>`;
  }

  /* ---------- tabela do mapa (redesenhada a cada filtro) ---------- */
  function filtrados() {
    const f = AC.estado.filtro;
    const q = f.busca.trim().toLowerCase();
    const termos = q ? q.split(/\s+/) : [];
    const doMapa = atual.itens.filter(i => i.mapa === atual.aba).sort((x, y) => (y.principal - x.principal) || x.ordem - y.ordem);
    const cont = { todos: 0, vencido: 0, atencao: 0, semregistro: 0, ok: 0, na: 0 };
    const vis = [];
    for (const it of doMapa) {
      const r = atual.s.calc.get(it.id);
      if (it.situacao === 'nota') { vis.push({ it, r, nota: true }); continue; }
      if (r.situacao === 'na') cont.na++;
      const naOculto = r.situacao === 'na' && !f.mostrarNA;
      const casaBusca = !termos.length || termos.every(t => `${it.nome} ${it.pn} ${it.ns} ${it.obs} ${it.grupo} ${it.extra ? Object.values(it.extra).filter(v => typeof v === 'string').join(' ') : ''}`.toLowerCase().includes(t));
      if (!naOculto && casaBusca) { cont.todos++; if (cont[r.situacao] !== undefined) cont[r.situacao]++; }
      if (naOculto || !casaBusca) continue;
      if (f.sit !== 'todos' && r.situacao !== f.sit) continue;
      vis.push({ it, r });
    }
    return { vis, cont };
  }

  function corpoTabela() {
    const { vis, cont } = filtrados();
    const f = AC.estado.filtro;
    const soItens = vis.filter(v => !v.nota);
    let html = '', secao = null, grupo = null;
    const filtrando = f.sit !== 'todos' || f.busca.trim();
    for (const v of vis) {
      if (v.nota && filtrando) continue;
      const it = v.it;
      if (it.secao !== secao) { secao = it.secao; grupo = null; if (secao) html += `<tr class="secao"><td colspan="6">${esc(secao)}</td></tr>`; }
      if (it.grupo !== grupo) { grupo = it.grupo; if (grupo) html += `<tr class="grupo"><td colspan="6">${esc(grupo)}</td></tr>`; }
      html += linha(it, v.r, atual.a);
    }
    if (!soItens.length) {
      const temItens = atual.itens.some(i => i.mapa === atual.aba);
      html = `<tr><td colspan="6"><div class="vazio-tabela">${temItens
        ? `<strong>Nenhum item com esse filtro</strong>Troque o filtro de situação ou limpe a busca.`
        : `<strong>Este mapa ainda não tem itens</strong>Cadastre os itens um a um ou importe a planilha do MICCA.<div style="margin-top:14px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button type="button" class="botao primario" data-acao="novoItem">${ic('mais')}Novo item</button><button type="button" class="botao" data-acao="importarCsv">${ic('subir')}Importar planilha</button></div>`}</div></td></tr>`;
    }
    return { html, cont };
  }

  function segmentos(cont) {
    const f = AC.estado.filtro;
    const seg = (v, rot, n, cls) => `<button type="button" data-acao="filtrarSit" data-v="${v}" aria-pressed="${f.sit === v}">${rot}<span class="n ${cls || ''}">${n}</span></button>`;
    return seg('todos', 'Todos', cont.todos) + seg('vencido', 'Vencidos', cont.vencido, cont.vencido ? 'n-venc' : '') + seg('atencao', 'Atenção', cont.atencao, cont.atencao ? 'n-aten' : '') + seg('semregistro', 'Sem lançamento', cont.semregistro) + seg('ok', 'Em dia', cont.ok);
  }

  function redesenharTabela() {
    const { html, cont } = corpoTabela();
    const tb = document.getElementById('corpo-mapa');
    if (tb) tb.innerHTML = html;
    const sg = document.getElementById('segmentos');
    if (sg) sg.innerHTML = segmentos(cont);
    const na = document.getElementById('cont-na');
    if (na) na.textContent = cont.na;
  }

  /* ---------- ficha técnica (célula, grandes componentes e situação) ---------- */
  function fichaTecnica(a, s, mudou) {
    const G = AC.graficos;
    const parado = s.diasSemHoras !== null && s.diasSemHoras > 15;
    const cel = `<div class="ft-col ft-celula"><span class="ft-rot">Célula · TSN</span>
      <span class="ft-num${mudou ? ' mudou' : ''}">${R.fmtH(a.tsn)}<small>h</small></span>
      <span class="ft-leg">TSO ${a.tso !== null && a.tso !== undefined ? R.fmtH(a.tso) : 'N/A'}${a.ciclos ? ` · ${a.ciclos} ciclos` : ''} · ${R.fmtH(s.util.porDia * 30.4375)} h/mês</span>
      <span class="ft-info${parado ? ' alerta' : ''}">${parado ? `Horas sem lançar há ${s.diasSemHoras} dias` : `Horas lançadas em ${R.fmtData(a.posicaoData)}`}</span></div>`;
    const comps = a.mapas.filter(m => m.tipo === 'motor' || m.tipo === 'helice');
    const barra = r => {
      if (!r || !['vencido', 'atencao', 'ok'].includes(r.situacao)) return '';
      const f = Math.min(r.fracH ?? 1, r.fracD ?? 1, r.fracC ?? 1);
      const rest = [r.horasRest !== null ? `${R.fmtH(r.horasRest)} h` : '', r.ciclosRest !== null ? `${R.fmtInt(r.ciclosRest)} c` : '', r.diasRest !== null ? R.prazoHumano(r.diasRest) : ''].filter(Boolean).join(' · ');
      return `<div class="ft-tbo"><div class="ft-tbo-rot"><span>Até a revisão geral</span><b class="t-${r.situacao}">${rest}</b></div><span class="ft-barra m-${r.situacao}"><i style="--f:${f.toFixed(3)}"></i></span></div>`;
    };
    const grandes = comps.map(m => {
      const p = atual.itens.find(i => i.mapa === m.id && i.principal);
      let tempos = '', tbo = '';
      if (p) {                                   // MICCA: os tempos vêm do item principal (Motor, Hélice)
        const r = s.calc.get(p.id);
        tempos = `<span class="ft-tempos"><span>TSN <b>${r.tsnComp === 'IGN' ? 'IGN' : R.fmtH(r.tsnComp) || 'N/A'}</b></span><span>TSO <b>${r.tso === 'NOVO' ? 'NOVO' : R.fmtH(r.tso) || 'N/A'}</b></span></span>`;
        tbo = barra(r);
      } else {                                   // CTM: os tempos ficam na aeronave e andam com a célula
        const c = R.componente(a, m) || {};
        const t = (rot, v, h) => v !== null && v !== undefined ? `<span>${rot} <b>${h ? R.fmtH(v) : R.fmtInt(v)}</b></span>` : '';
        tempos = `<span class="ft-tempos">${t('TSN', c.tsn, true)}${t('CSN', c.csn)}${t('TSO', c.tso, true)}${t('CSO', c.cso)}</span>`;
        if (!/<b>/.test(tempos)) tempos = '<span class="ft-tempos"><span>Tempos não informados</span></span>';
        const rev = atual.itens.find(i => i.mapa === m.id && i.situacao === 'controlado' && /revis[aã]o geral|overhaul|\(tbo/i.test(i.nome) && s.calc.get(i.id)?.situacao !== 'semregistro');
        tbo = rev ? barra(s.calc.get(rev.id)) : '';
      }
      return `<div class="ft-col"><span class="ft-rot">${esc(m.nome)}${m.fabricante ? ' · ' + esc(m.fabricante) : ''}</span>
        <span class="ft-mod">${esc(m.modelo || '—')}</span><span class="ft-sn">S/N ${esc(m.sn || '—')}</span>${tempos}${tbo}</div>`;
    }).join('');
    const sit = s.cont.vencido ? 'vencido' : s.cont.atencao ? 'atencao' : 'ok';
    const pct = s.cont.controlados ? s.cont.ok / s.cont.controlados : 0;
    const saude = `<div class="ft-col ft-saude">${G.anel(pct, sit, `${Math.floor(pct * 100)}% dos itens em dia`)}
      <div><span class="ft-rot">Itens em dia</span><ul class="ft-conts">
        <li><span class="ponto p-vencido"></span>${s.cont.vencido} ${s.cont.vencido === 1 ? 'vencido' : 'vencidos'}</li>
        <li><span class="ponto p-atencao"></span>${s.cont.atencao} em atenção</li>
        <li><span class="ponto p-semregistro"></span>${s.cont.semregistro} sem lançamento</li></ul></div></div>`;
    return `<section class="ficha-tecnica sobreposto nao-imprimir${comps.length > 2 ? ' bimotor' : ''}" aria-label="Dados técnicos da aeronave">${cel}${grandes}${saude}</section>`;
  }

  /* ---------- aba Programa: tabelas de consulta que vieram da planilha (fases, corrosão, RAB…) ---------- */
  function programa(a) {
    const tabs = a.tabelas || [];
    const tabela = b => `<div class="prog-tab-caixa"><table class="prog-tab">
      <thead><tr>${b.colunas.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${b.linhas.map(l => `<tr>${l.map((c, j) => j === 0 ? `<th scope="row">${esc(c)}</th>` : `<td${/^(x|—|-|n\/a)/i.test(c) && c.length < 14 ? ' class="prog-x"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    return `<div class="prog-barra nao-imprimir"><p>Tabelas da planilha CTM, só para consulta — os vencimentos ficam nas abas dos mapas.</p>
        <button type="button" class="botao" data-acao="imprimirPrograma">${ic('imprimir')}Imprimir</button></div>
      <div class="prog-doc"><div class="prog-doc-cab"><b>${esc(a.matricula)}</b> · ${esc(a.modelo)} · S/N ${esc(a.sn)}</div>
      ${tabs.map(t => `<section class="prog-sec">
        <div class="bloco-tit"><h2>${esc(t.titulo)}</h2></div>${t.sub ? `<p class="prog-sub">${esc(t.sub)}</p>` : ''}
        ${t.blocos.map(b => `${b.titulo ? `<h3 class="prog-bloco">${esc(b.titulo)}</h3>` : ''}${tabela(b)}`).join('')}
      </section>`).join('')}</div>`;
  }

  /* ---------- histórico ---------- */
  /* uma linha do histórico de cumprimentos (na folha do item e na aba Histórico) */
  const tempos = l => `${tem(l.tsn) ? ` · TSN ${R.fmtH(l.tsn)}` : ''}${tem(l.ciclos) ? ` · CSN ${R.fmtInt(l.ciclos)}` : ''}`;
  const trocaTxt = t => !t ? '' : t.nsAntes || t.pnAntes ? `Troca: N/S ${esc(t.nsAntes || '—')} → ${esc(t.nsDepois || '—')}` : `Instalado P/N ${esc(t.pnDepois || '—')}, N/S ${esc(t.nsDepois || '—')}`;
  function valeuAte(l, a, ctx) {
    const v = R.validadeDe(l, a, ctx);
    const p = [v.data ? R.fmtData(v.data) : '', v.tsn !== null ? `TSN ${R.fmtH(v.tsn)}` : '', v.ciclos !== null ? `CSN ${R.fmtInt(v.ciclos)}` : ''].filter(Boolean);
    return p.length ? `${l.atual ? 'Vale' : 'Valeu'} até ${p.join(' ou ')}` : '';
  }
  const detalheCum = (l, a, ctx) => [trocaTxt(l.troca), l.inicio ? 'Início da contagem' : esc(l.obs || 'sem referência'), valeuAte(l, a, ctx)].filter(Boolean).join(' · ');
  const botaoCum = (l, itemId, curto) => !l.id || !l.podeDesfazer ? '' : `<button type="button" class="botao pequeno sutil" data-acao="desfazerCumprimento" data-id="${l.id}" data-item="${itemId}"${l.anterior ? ' data-anterior="1"' : ''} title="${l.anterior ? 'Remover do histórico' : 'Desfazer este registro'}">${ic(l.anterior ? 'lixo' : 'desfazer')}${curto ? `<span class="so-leitor">${l.anterior ? 'Remover' : 'Desfazer'}</span>` : l.anterior ? 'Remover' : 'Desfazer'}</button>`;

  async function historico(a) {
    const lans = await D.lancamentos.daAeronave(a.id);
    const porItem = new Map();
    for (const c of await D.cumprimentos.daAeronave(a.id)) porItem.set(c.itemId, (porItem.get(c.itemId) || []).concat(c));
    const ultimoLanc = lans.find(l => l.tsnAntes !== undefined);
    const cums = atual.itens.flatMap(it => R.linhaDoTempo(it, porItem.get(it.id) || []).filter(l => !l.inicio).map(l => ({ it, l })))
      .sort((x, y) => String(y.l.data || '').localeCompare(String(x.l.data || '')) || (x.it.ordem || 0) - (y.it.ordem || 0));
    const cumHtml = cums.map(({ it, l }) =>
      `<li><span class="h-data">${R.fmtData(l.data, l.mes) || '—'}</span>
        <span><button type="button" class="link h-item" data-acao="abrirItem" data-id="${it.id}">${esc(it.nome)}</button><br><span class="h-det">${[tempos(l).slice(3), detalheCum(l, a, atual.ctx)].filter(Boolean).join(' · ')}</span></span>
        ${botaoCum(l, it.id, true) || '<span></span>'}</li>`).join('');
    const lanHtml = lans.map(l => `<li><span class="h-data">${R.fmtData(l.data)}</span>
        <span><b>+${R.fmtH(l.horas)} h</b> → TSN ${R.fmtH(l.tsnApos)}<br><span class="h-det">${l.pousos ? `${l.pousos} ${l.pousos === 1 ? 'pouso' : 'pousos'}` : ''}${l.pousos && l.obs ? ' · ' : ''}${esc(l.obs || '')}</span></span>
        ${ultimoLanc && l.id === ultimoLanc.id ? `<button type="button" class="botao pequeno sutil" data-acao="desfazerLancamento" title="Desfazer o último lançamento">${ic('desfazer')}<span class="so-leitor">Desfazer</span></button>` : '<span></span>'}</li>`).join('');
    return `<div class="hist-grade">
      <section class="lista-hist"><div class="bloco-tit"><h2>Horas voadas</h2><span>${lans.length} ${lans.length === 1 ? 'lançamento' : 'lançamentos'}</span></div>
        ${lans.length ? `<ol>${lanHtml}</ol>` : `<div class="vazio">Nenhum lançamento ainda. A posição atual veio do cadastro${a.origem ? ` (${esc(a.origem)})` : ''}. Use “Lançar horas” depois de cada voo ou no fechamento do diário de bordo.</div>`}</section>
      <section class="lista-hist"><div class="bloco-tit"><h2>Cumprimentos</h2><span>${cums.length} ${cums.length === 1 ? 'registro' : 'registros'}</span></div>
        ${cums.length ? `<ol>${cumHtml}</ol>` : `<div class="vazio">Nenhum cumprimento ainda. Abra um item e use “Registrar cumprimento”.</div>`}</section>
    </div>`;
  }

  /* ---------- tela ---------- */
  AC.telas.aeronave = async (id, aba, ctx) => {
    const a = await D.aeronaves.obter(id);
    if (!a) return { titulo: 'Aeronave', html: `${U.faixa({ sobre: 'Aeronave', titulo: 'Aeronave não encontrada', sub: 'Ela pode ter sido excluída.', acoes: '<a class="botao ouro" href="#/painel">Voltar ao painel</a>' })}` };
    const itens = await D.itens.daAeronave(id);
    const lans = await D.lancamentos.todos();
    const s = R.resumoAeronave(a, itens, ctx, lans);
    const temProg = !!(a.tabelas && a.tabelas.length);
    const abaOk = aba === 'historico' || (aba === 'programa' && temProg) || a.mapas.some(m => m.id === aba) ? aba : a.mapas[0].id;
    if (!atual || atual.a.id !== id || atual.aba !== abaOk) AC.estado.filtro = Object.assign({ sit: 'todos', busca: '' }, { mostrarNA: AC.estado.filtro.mostrarNA });
    atual = { a, s, itens, ctx, aba: abaOk };

    const mudou = !!(AC.estado.tsnAnterior && AC.estado.tsnAnterior.id === id);
    AC.estado.tsnAnterior = null;

    const abas = a.mapas.map(m => {
      const doMapa = itens.filter(i => i.mapa === m.id);
      const venc = doMapa.filter(i => s.calc.get(i.id)?.situacao === 'vencido').length;
      const ctrl = doMapa.filter(i => ['vencido', 'atencao', 'ok', 'semregistro'].includes(s.calc.get(i.id)?.situacao)).length;
      return `<a href="#/aeronave/${a.id}/${m.id}"${abaOk === m.id ? ' aria-current="page"' : ''}>${esc(m.nome)}<span class="cont">${ctrl}</span>${venc ? `<span class="cont-venc" title="${venc} vencido(s)">${venc}</span>` : ''}</a>`;
    }).join('') + (temProg ? `<a href="#/aeronave/${a.id}/programa"${abaOk === 'programa' ? ' aria-current="page"' : ''}>Programa</a>` : '')
      + `<a href="#/aeronave/${a.id}/historico"${abaOk === 'historico' ? ' aria-current="page"' : ''}>${ic('historico')}Histórico</a>`;

    let corpo;
    if (abaOk === 'historico') corpo = await historico(a);
    else if (abaOk === 'programa') corpo = programa(a);
    else {
      const { html, cont } = corpoTabela();
      corpo = `
        <div class="barra">
          <div class="segmentos" id="segmentos" role="group" aria-label="Filtrar por situação">${segmentos(cont)}</div>
          <label class="campo-busca">${ic('busca')}<span class="so-leitor">Buscar neste mapa</span><input type="search" data-filtro="busca" value="${esc(AC.estado.filtro.busca)}" placeholder="Buscar neste mapa"></label>
          <label class="alternar"><input type="checkbox" data-filtro="mostrarNA" ${AC.estado.filtro.mostrarNA ? 'checked' : ''}><span>Mostrar itens N/A (<span id="cont-na">${cont.na}</span>)</span></label>
          <div class="direita"><button type="button" class="botao" data-acao="novoItem">${ic('mais')}Novo item</button></div>
        </div>
        <div class="tabela-caixa"><table class="micca">
          <thead><tr><th scope="col">Item</th><th scope="col">Limite</th><th scope="col">Último cumprimento</th><th scope="col">Vencimento</th><th scope="col">Disponível</th><th scope="col" style="text-align:right">Situação</th></tr></thead>
          <tbody id="corpo-mapa">${html}</tbody></table></div>`;
    }

    const mapaAtual = a.mapas.find(m => m.id === abaOk);
    const acoes = `<button type="button" class="botao ouro" data-acao="lancarHoras" data-av="${a.id}">${ic('relogio')}Lançar horas</button>
      <a class="botao claro" href="#/imprimir/${a.id}/${mapaAtual ? mapaAtual.id : a.mapas[0].id}">${ic('imprimir')}Imprimir MICCA</a>
      <details class="menu"><summary class="botao icone claro" aria-label="Mais ações">${ic('pontos')}</summary>
        <div class="menu-lista">
          <button type="button" data-acao="editarAeronave" data-id="${a.id}">${ic('lapis')}Editar dados da aeronave</button>
          <button type="button" data-acao="novoItem">${ic('mais')}Novo item ${mapaAtual ? 'em ' + esc(mapaAtual.nome) : ''}</button>
          <button type="button" data-acao="importarCsv">${ic('subir')}Importar planilha</button>
          <button type="button" data-acao="exportarCsv">${ic('baixar')}Exportar ${mapaAtual ? esc(mapaAtual.nome) : 'mapa'} (CSV)</button>
          <button type="button" data-acao="novaAeronave" data-copiar="${a.id}">${ic('copiar')}Nova aeronave com esta estrutura</button>
          <hr><button type="button" class="perigo" data-acao="excluirAeronave" data-id="${a.id}">${ic('lixo')}Excluir aeronave</button>
        </div></details>`;
    const html = `
      ${U.faixa({
        migalha: `<a href="#/painel">Painel</a>${ic('seta')}<span>Aeronaves</span>${ic('seta')}<span aria-current="page">${esc(a.matricula)}</span>`,
        sobre: esc(a.fabricante), titulo: esc(a.matricula), tituloClasse: 'titulo-matricula',
        sub: `${esc(a.modelo)} · S/N ${esc(a.sn)}${a.ano ? ` · fabricada em ${esc(a.ano)}` : ''}${a.manualRef ? `<br>Manual de referência ${esc(a.manualRef)}${a.manualRev ? `, revisão de ${R.fmtData(a.manualRev)}` : ''}` : ''}${a.demo ? ' <span class="selo-ficticia claro">Fictícia</span>' : ''}`,
        acoes, alta: true
      })}
      <div class="pagina">
        ${fichaTecnica(a, s, mudou)}
        <nav class="abas nao-imprimir" aria-label="Mapas da aeronave">${abas}</nav>
        ${corpo}
      </div>`;
    return {
      titulo: a.matricula, html,
      depois: () => {
        AC.telas.aoFiltrar = (campo, el) => {
          if (campo === 'busca') AC.estado.filtro.busca = el.value;
          if (campo === 'mostrarNA') AC.estado.filtro.mostrarNA = el.checked;
          redesenharTabela();
        };
      }
    };
  };

  AC.telas.aeronaveAtual = () => atual;

  /* ---------- folha lateral do item ---------- */
  async function abrirItem(el) {
    const it = await D.itens.obter(el.dataset.id);
    if (!it) return;
    const a = await D.aeronaves.obter(it.aeronaveId);
    const ctx = R.contexto(AC.cfg());
    const util = R.utilizacaoDia(a, await D.lancamentos.todos(), ctx.ref);
    const r = R.calcular(it, a, ctx, util.porDia);
    const hist = R.linhaDoTempo(it, await D.cumprimentos.doItem(it.id));
    const mapa = a.mapas.find(m => m.id === it.mapa);
    const cap = t => t ? t.charAt(0) + t.slice(1).toLowerCase() : '';
    const local = [a.matricula, mapa?.nome, cap(it.secao), it.grupo].filter(Boolean).map(esc).join(' · ');
    const sit = r.situacao;
    const x = it.extra || {};

    let frase = '';
    const doQue = R.nomeBase(a, it.base) ? `do ${esc(R.nomeBase(a, it.base))}` : 'de célula';
    if (sit === 'vencido') {
      const v = [];
      if (r.diasRest !== null && r.diasRest < 0) v.push(`por data em <b>${R.fmtData(r.vencData)}</b> (${R.prazoHumano(r.diasRest)})`);
      if (r.horasRest !== null && r.horasRest < 0) v.push(`por horas com <b>${R.fmtH(r.vencTsn)} h</b> ${doQue} (${R.fmtH(-r.horasRest)} h além do limite)`);
      if (r.ciclosRest !== null && r.ciclosRest < 0) v.push(`por ciclos com <b>${R.fmtInt(r.vencCiclos)} ciclos</b> ${doQue} (${R.fmtInt(-r.ciclosRest)} além do limite)`);
      frase = `<b>Vencido</b> ${v.join(' e ')}.`;
    } else if (sit === 'ok' || sit === 'atencao') {
      const txt = {
        data: [`em <b>${R.fmtData(r.vencData)}</b> — faltam <b>${R.prazoHumano(r.diasRest)}</b>`, `em ${R.fmtData(r.vencData)}`],
        horas: [`com <b>${R.fmtH(r.vencTsn)} h</b> ${doQue} — faltam <b>${R.fmtH(r.horasRest)} h</b>`, `com ${R.fmtH(r.vencTsn)} h`],
        ciclos: [`com <b>${R.fmtInt(r.vencCiclos)} ciclos</b> ${doQue} — faltam <b>${R.fmtInt(r.ciclosRest)} ciclos</b>`, `com ${R.fmtInt(r.vencCiclos)} ciclos`]
      };
      const tem = { data: !!r.vencData, horas: r.vencTsn !== null, ciclos: r.vencCiclos !== null };
      const outros = Object.keys(txt).filter(k => k !== r.rege && tem[k]).map(k => txt[k][1]);
      frase = `Vence ${txt[r.rege][0]}${outros.length ? ` ou ${outros.join(' ou ')}, o que ocorrer primeiro` : ''}.`;
      if ((r.horasRest !== null || r.ciclosRest !== null) && util.porDia > 0 && r.previsao) frase += ` Na utilização média de ${R.fmtH(util.porDia * 30.4375)} h/mês, a previsão é <b>${R.fmtData(r.previsao)}</b>.`;
    } else if (sit === 'semregistro') frase = 'Ainda não há data de cumprimento. Registre o primeiro cumprimento para o sistema calcular o vencimento.';
    else if (sit === 'outro') frase = `Este item é controlado em outro lugar: <b>${esc(it.obs || nomeMapa(a, it.refMapa))}</b>.`;
    else if (sit === 'na') frase = `Não aplicável: <b>${esc(it.obs || 'sem motivo informado')}</b>.`;
    else if (sit === 'oc') frase = `Sob condição (O/C): não tem limite fixo de horas ou data.${it.obs ? ` <b>${esc(it.obs)}</b>` : ''}`;
    else if (sit === 'pendente') frase = it.extra && it.extra.cumprimento ? `${esc(it.extra.cumprimento)}: a confirmar.${it.obs ? ` <b>${esc(it.obs)}</b>` : ''}` : `Documento em regularização${it.obs ? ` junto a <b>${esc(it.obs)}</b>` : ''}.`;
    else frase = esc(it.nome);

    const linhaFicha = (rot, val, txt) => val ? `<dt>${rot}</dt><dd${txt ? ' class="txt"' : ''}>${val}</dd>` : '';
    const ficha = `<dl class="ficha">
      ${linhaFicha('Limite', limites(it, false, a).replace(/<span class="t( base-cont)?">/g, '<span>').replace(/<\/span><span>/g, '</span><br><span>'))}
      ${x.recorrente ? linhaFicha('Depois da 1ª', `a cada ${x.recorrente.horas ? R.fmtH(x.recorrente.horas) + ' h' : R.fmtInt(x.recorrente.ciclos) + ' ciclos'} — entra no lugar ao registrar o cumprimento`, true) : ''}
      ${linhaFicha('Último cumprimento', it.efetuadoData || tem(it.efetuadoTsn) || tem(it.efetuadoCiclos) ? [dataItem(it.efetuadoData, it.efetuadoMes) || '—', tem(it.efetuadoTsn) ? rotTsn(a, it, it.efetuadoTsn) : '', tem(it.efetuadoCiclos) ? rotCsn(a, it, it.efetuadoCiclos) : ''].filter(Boolean).join(' · ') : '')}
      ${linhaFicha('Vencimento', r.vencData || r.vencTsn !== null || r.vencCiclos !== null ? [r.vencData ? R.fmtData(r.vencData) : '', r.vencTsn !== null ? rotTsn(a, it, r.vencTsn) : '', r.vencCiclos !== null ? rotCsn(a, it, r.vencCiclos) : ''].filter(Boolean).join(' · ') : '')}
      ${R.nomeBase(a, it.base) ? linhaFicha(`${esc(R.nomeBase(a, it.base))} hoje`, [r.contH !== null ? `TSN ${R.fmtH(r.contH)}` : 'TSN não informado', r.contC !== null ? `CSN ${R.fmtInt(r.contC)}` : ''].filter(Boolean).join(' · ')) : ''}
      ${linhaFicha('TSN do componente', r.tsnComp === 'IGN' ? 'IGN (ignorado)' : r.tsnComp !== null ? R.fmtH(r.tsnComp) : '')}
      ${linhaFicha('TSO', r.tso === 'NOVO' ? 'NOVO' : r.tso !== null ? R.fmtH(r.tso) : '')}
      ${linhaFicha('Referência', it.obs && ['vencido', 'atencao', 'ok', 'semregistro'].includes(sit) ? esc(it.obs) : '', true)}
      ${linhaFicha('ATA / manual', esc(x.ref || ''), true)}${linhaFicha('Serviço', esc(x.servico || ''), true)}${linhaFicha('Efetividade', esc(x.efetividade || ''), true)}
      ${linhaFicha('Boletim (SB)', esc(x.sb || ''), true)}${linhaFicha('Efetivação', x.efetivacao ? (/^\d{4}-/.test(x.efetivacao) ? R.fmtData(x.efetivacao) : esc(x.efetivacao)) : '')}
      ${linhaFicha('Cumprimento', esc(x.cumprimento || ''), true)}${linhaFicha('FCVO / OS', esc(x.fcvo || ''), true)}${linhaFicha('Origem', esc(x.origem || ''), true)}
    </dl>`;

    const histHtml = hist.length
      ? `<ol>${hist.map(l => `<li><span><b>${R.fmtData(l.data, l.mes) || 'Sem data'}</b>${tempos(l)}${l.atual ? ' <span class="selo-ficticia">Atual</span>' : ''}<br><span class="motivo">${detalheCum(l, a, ctx)}</span></span>${botaoCum(l, it.id)}</li>`).join('')}</ol>`
      : '<p class="vazio">Nenhum cumprimento registrado ainda.</p>';

    const podeCumprir = ['vencido', 'atencao', 'ok', 'semregistro'].includes(sit);
    U.abrirFolha(`<div class="dlg-caixa">
      <header class="dlg-cab"><div><div class="folha-local">${local}</div><h2 id="dlg-tit">${esc(it.nome)}</h2>
        ${refs(it) ? `<div class="pnns">${refs(it)}</div>` : ''}</div>
        <button type="button" class="botao sutil icone" data-acao="fecharDialogo" aria-label="Fechar">${ic('fechar')}</button></header>
      <div class="dlg-corpo">
        <div class="resumo-venc">${U.etiqueta(sit) || ''}<p>${frase}</p>${['vencido', 'atencao', 'ok'].includes(sit) ? U.medidor(r) : ''}</div>
        ${ficha}
        <section class="hist-item"><div class="hist-cab"><h3>Histórico de cumprimentos</h3>${podeCumprir && hist.length ? `<button type="button" class="botao pequeno" data-acao="cumprimento" data-id="${it.id}" data-anterior="1">${ic('mais')}Registrar anterior</button>` : ''}</div>${histHtml}</section>
      </div>
      <footer class="dlg-rodape">
        <button type="button" class="botao perigo esq" data-acao="excluirItem" data-id="${it.id}">${ic('lixo')}Excluir</button>
        <button type="button" class="botao" data-acao="editarItem" data-id="${it.id}">${ic('lapis')}Editar</button>
        ${podeCumprir ? `<button type="button" class="botao primario" data-acao="cumprimento" data-id="${it.id}">${ic('chave')}Registrar cumprimento</button>` : ''}
      </footer></div>`);
  }

  Object.assign(AC.acoes, {
    abrirItem,
    irMapa: el => { if (atual) location.hash = `#/aeronave/${atual.a.id}/${el.dataset.mapa}`; },
    filtrarSit: el => { AC.estado.filtro.sit = el.dataset.v; redesenharTabela(); }
  });
})();
