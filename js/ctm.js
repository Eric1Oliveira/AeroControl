/* AeroControl — ctm.js
   Lê a pasta do Excel de CTM (Controle Técnico de Manutenção): "Resumo & Aeronave", "Célula & Sistemas",
   "Hélices & Governadores", "Motor LH", "Motor RH" e, quando houver, "ADs & DAs", "Programa Fases & Bienal"
   e "Corrosão & Não Programadas". Devolve a aeronave (motores, hélices, contadores e tabelas de consulta)
   e os itens no formato do AeroControl. Não grava nada e não usa DOM: roda no navegador e no Node. */
(function (raiz) {
  'use strict';
  const AC = raiz.AC = raiz.AC || {};

  const chave = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const txt = v => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim();
  const cheias = l => (l || []).filter(c => txt(c) !== '');
  const num = v => {
    const s = txt(v);
    if (!s || /^[-—–]$/.test(s)) return null;
    const n = AC.regras.lerNumero(s);
    return n === null ? null : Math.round(n * 10) / 10;
  };
  const semRascunho = s => txt(s).replace(/_{2,}/g, '').replace(/[-\s]+$/, '').trim();   // "PT6A-____" → "PT6A"

  /* data: número de série do Excel, dd/mm/aaaa ou aaaa-mm-dd */
  function data(v) {
    const s = txt(v);
    if (!s) return null;
    let m;
    if (/^\d{4,5}(\.\d+)?$/.test(s) && +s > 1000 && +s < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 864e5).toISOString().slice(0, 10);
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return `${m[1]}-${m[2]}-${m[3]}`;
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return null;
  }

  /* ---------- mapas de uma aeronave de CTM (bimotor) ---------- */
  const MAPAS = [
    { id: 'celula', tipo: 'celula', nome: 'Célula & Sistemas' },
    { id: 'motor-e', tipo: 'motor', nome: 'Motor LH' },
    { id: 'motor-d', tipo: 'motor', nome: 'Motor RH' },
    { id: 'helice-e', tipo: 'helice', nome: 'Hélice LH' },
    { id: 'helice-d', tipo: 'helice', nome: 'Hélice RH' },
    { id: 'ad', tipo: 'ad', nome: 'ADs & DAs' }
  ];
  /* lado de um texto: 'e' (LH / esquerdo), 'd' (RH / direito) ou '' */
  function lado(s) {
    const t = ' ' + String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + ' ';
    const e = /[^A-Z]LH[^A-Z]|ESQUERD/.test(t), d = /[^A-Z]RH[^A-Z]|DIREIT/.test(t);
    return e && !d ? 'e' : d && !e ? 'd' : '';
  }
  function destinoAba(nome) {
    const k = chave(nome);
    if (k.includes('resumo')) return 'resumo';
    if (k.includes('celula')) return 'celula';
    if (k.includes('helice')) return 'helice';
    if (k.includes('motor')) return lado(nome) === 'd' ? 'motor-d' : lado(nome) === 'e' ? 'motor-e' : 'motor-e';
    if (k.startsWith('ads') || k.includes('diretriz')) return 'ad';
    return 'consulta';
  }

  /* ---------- colunas das abas de itens (três formatos: CTM do manual, CTM da oficina e ADs) ---------- */
  const COLUNAS = [
    ['ref', k => k.startsWith('ata') || k.startsWith('numeroad')],
    ['grupo', k => k.startsWith('grupo') || k.startsWith('autoridade')],
    ['nome', k => k.startsWith('descricao') || k.startsWith('assunto')],
    ['pn', k => k.startsWith('pn')],
    ['ns', k => k === 'ns' || k === 'nserie'],
    ['efetividade', k => k.startsWith('efetividade')],
    ['tipo', k => k === 'tipocontrole' || k === 'basedecontrole'],
    ['freqHC', k => k === 'freqhc'],
    ['freqMeses', k => k === 'freqmeses'],
    ['intervalo', k => k.startsWith('intervalo')],
    ['unid', k => k === 'unid' || k === 'unidade'],
    ['servico', k => k === 'servico'],
    ['efData', k => ['dataultexec', 'execucaodata', 'ultcumprdata'].includes(k)],
    ['efHC', k => ['hcultexec', 'execucaohc', 'ultcumprhc'].includes(k)],
    ['proxData', k => ['proxvencdata', 'proxexecdata'].includes(k)],
    ['proxHC', k => ['proxvenchc', 'proxexechc'].includes(k)],
    ['obs', k => k.startsWith('toleranc') || k.startsWith('observac')],
    ['sb', k => k.startsWith('boletim')],
    ['efetivacao', k => k === 'dataefetivacao'],
    ['cumprimento', k => k === 'tipodecumprimento'],
    ['fcvo', k => k.startsWith('fcvo')]
  ];
  function cabecalhoItens(linhas) {
    for (let i = 0; i < Math.min(15, linhas.length); i++) {
      const ks = (linhas[i] || []).map(chave);
      if (!ks.some(k => k === 'tipocontrole' || k === 'basedecontrole')) continue;
      if (!ks.some(k => k.startsWith('descricao') || k.startsWith('assunto'))) continue;
      const col = {};
      ks.forEach((k, j) => { const c = COLUNAS.find(([campo, teste]) => !(campo in col) && k && teste(k)); if (c) col[c[0]] = j; });
      return { i, col };
    }
    return null;
  }
  const UNID_CAL = { meses: 'm', mes: 'm', anos: 'a', ano: 'a', dias: 'd', dia: 'd' };

  /* uma linha de item → campos do AeroControl. baseAba = contador padrão da aba (motor nas abas de motor) */
  function itemDaLinha(g, baseAba) {
    const tipo = chave(g('tipo')), unid = chave(g('unid'));
    const it = { tboHoras: null, tboCiclos: null, tboData: '', base: null, situacao: 'controlado' };
    const baseDe = k => /motorlh|motoresq/.test(k) ? 'motor-e' : /motorrh|motordir/.test(k) ? 'motor-d' : /celula/.test(k) ? null : baseAba;
    if (tipo.includes('naoequip')) it.situacao = 'na';
    else if (/oncondition|evento|sobcondic/.test(tipo)) it.situacao = 'oc';
    else if (tipo.startsWith('naoaplic')) {
      const c = chave(g('cumprimento'));
      it.situacao = /oncondition/.test(c) ? 'oc' : /jacumprid|cumpridanafab|incorporad/.test(c) ? 'na' : 'pendente';
    }
    if ('freqHC' in g.col || 'freqMeses' in g.col) {          // CTM do manual: Freq. (H/C) + Freq. (Meses)
      const hc = num(g('freqHC')), meses = num(g('freqMeses'));
      if (tipo.includes('horas') && hc !== null) it.tboHoras = hc;
      if (tipo.includes('ciclos') && hc !== null) it.tboCiclos = hc;
      if (tipo.includes('calend') && meses !== null) it.tboData = `${Math.round(meses)}m`;
      if (tipo.includes('horas') || tipo.includes('ciclos')) it.base = baseAba;
    } else {                                                   // CTM da oficina / ADs: Base de Controle + Intervalo + Unid.
      const n = num(g('intervalo'));
      if (n !== null) {
        if (tipo.startsWith('calend') || UNID_CAL[unid]) { if (UNID_CAL[unid]) it.tboData = `${Math.round(n)}${UNID_CAL[unid]}`; }
        else if (tipo.startsWith('horas') || unid === 'horas') { it.tboHoras = n; it.base = baseDe(tipo); }
        else if (tipo.startsWith('ciclos') || unid === 'ciclos') { it.tboCiclos = n; it.base = baseDe(tipo); }
      }
      if (/^(horas|ciclos)/.test(tipo)) it.base = baseDe(tipo);
    }
    /* último cumprimento: o valor de H/C vai para horas ou ciclos conforme o limite do item */
    const hc = num(g('efHC'));
    it.efetuadoData = data(g('efData'));
    it.efetuadoTsn = null; it.efetuadoCiclos = null;
    if (hc !== null) { if (it.tboCiclos !== null && it.tboHoras === null) it.efetuadoCiclos = Math.round(hc); else it.efetuadoTsn = hc; }
    return it;
  }

  /* lê uma aba de itens. destino = 'celula' | 'motor-e' | 'motor-d' | 'helice' (LH/RH pela linha) | 'ad' */
  function lerAbaItens(aba, destino, avisos) {
    const cab = cabecalhoItens(aba.linhas);
    if (!cab) return null;
    const out = [];
    const baseAba = destino.startsWith('motor') ? destino : null;
    let secao = '', ladoSecao = '';
    aba.linhas.slice(cab.i + 1).forEach((l, k) => {
      const linha = cab.i + k + 2;
      const c = cheias(l);
      if (!c.length) return;
      const g = campo => { const j = cab.col[campo]; return j === undefined ? '' : txt(l[j]); };
      g.col = cab.col;
      if (c.length === 1 && !g('nome')) { secao = txt(c[0]); ladoSecao = lado(secao); return; }
      const nome = g('nome');
      if (!nome) { avisos.push(`${aba.nome} · linha ${linha}: sem descrição — ficou de fora.`); return; }
      const it = itemDaLinha(g, baseAba);
      const extra = {};
      [['ref', 'ref'], ['servico', 'servico'], ['efetividade', 'efetividade'], ['sb', 'sb'], ['cumprimento', 'cumprimento'], ['fcvo', 'fcvo']]
        .forEach(([de, para]) => { if (g(de)) extra[para] = g(de); });
      if (g('efetivacao')) extra.efetivacao = data(g('efetivacao')) || g('efetivacao');
      /* próximo vencimento da planilha diferente do calculado = limite inicial (ex.: 1ª em 20.000 h, depois a cada 1.200 h):
         vale o da planilha; o intervalo recorrente fica guardado e entra no lugar ao registrar o cumprimento */
      const prox = num(g('proxHC'));
      const porCiclos = it.tboCiclos !== null && it.tboHoras === null;
      const ef = porCiclos ? it.efetuadoCiclos : it.efetuadoTsn, iv = porCiclos ? it.tboCiclos : it.tboHoras;
      if (prox !== null && ef !== null && iv !== null && prox > ef && Math.abs(ef + iv - prox) > 0.5) {
        extra.recorrente = porCiclos ? { ciclos: iv } : { horas: iv };
        if (porCiclos) it.tboCiclos = Math.round(prox - ef); else it.tboHoras = Math.round((prox - ef) * 10) / 10;
      }
      Object.assign(it, {
        secao, grupo: g('grupo'), nome, pn: semRascunho(g('pn')), ns: semRascunho(g('ns')), obs: g('obs'),
        tlvData: '', tlvHoras: null, validade: null, validadeMes: false, efetuadoMes: false, tsnBase: null, tsoNovo: false,
        refMapa: null, principal: false, extra: Object.keys(extra).length ? extra : null
      });
      if (destino === 'helice') {
        const s = lado(`${nome} ${g('grupo')}`) || ladoSecao;
        (s ? [s] : ['e', 'd']).forEach(x => out.push({ linha, it: Object.assign({}, it, { mapa: 'helice-' + x }) }));
      } else out.push({ linha, it: Object.assign(it, { mapa: destino }) });
    });
    return out;
  }

  /* ---------- tabelas de consulta: blocos com título, cabeçalho e linhas (colunas vazias somem) ---------- */
  function enxugar(colunas, linhas) {
    const largura = Math.max(colunas.length, ...linhas.map(l => l.length));
    const usadas = [];
    for (let j = 0; j < largura; j++) if (txt(colunas[j]) || linhas.some(l => txt(l[j]))) usadas.push(j);
    return { colunas: usadas.map(j => txt(colunas[j])), linhas: linhas.map(l => usadas.map(j => txt(l[j]))) };
  }
  function lerAbaConsulta(aba) {
    const L = aba.linhas;
    let ini = 0;
    const cab = [];
    while (ini < L.length && cheias(L[ini]).length <= 1 && cab.length < 2) { if (cheias(L[ini]).length) cab.push(txt(cheias(L[ini])[0])); ini++; }
    const blocos = [];
    let atual = null;
    for (const l of L.slice(ini)) {
      const c = cheias(l);
      if (!c.length) continue;
      if (c.length === 1) { atual = { titulo: txt(c[0]), cab: null, linhas: [] }; blocos.push(atual); continue; }
      if (!atual) { atual = { titulo: '', cab: null, linhas: [] }; blocos.push(atual); }
      if (!atual.cab) atual.cab = l; else atual.linhas.push(l);
    }
    return {
      titulo: aba.nome, sub: cab.join(' — '),
      blocos: blocos.filter(b => b.cab).map(b => Object.assign({ titulo: b.titulo }, enxugar(b.cab, b.linhas)))
    };
  }
  /* inspeções não programadas (raio, pouso duro…) também viram itens "sob condição" na célula */
  function eventosNaoProgramados(tabela) {
    const out = [];
    for (const b of tabela.blocos) {
      const ks = b.colunas.map(chave);
      const jNome = ks.findIndex(k => k.startsWith('condicao')), jReq = ks.findIndex(k => k.startsWith('requisito'));
      if (jNome < 0) continue;
      const jInt = ks.findIndex(k => k.startsWith('intervalo')), jRef = ks.findIndex(k => k.startsWith('refcruzada'));
      b.linhas.forEach(l => {
        if (!l[jNome]) return;
        const extra = { ref: l[0] };
        if (jRef >= 0 && l[jRef]) extra.servico = l[jRef];
        out.push({ linha: 0, it: {
          mapa: 'celula', secao: b.titulo, grupo: '', nome: l[jNome], pn: '', ns: '', situacao: 'oc', base: null,
          tboHoras: null, tboCiclos: null, tboData: '', tlvData: '', tlvHoras: null, validade: null, validadeMes: false,
          efetuadoData: null, efetuadoMes: false, efetuadoTsn: null, efetuadoCiclos: null, tsnBase: null, tsoNovo: false,
          refMapa: null, principal: false,
          obs: [jReq >= 0 ? l[jReq] : '', jInt >= 0 && l[jInt] ? `Quando: ${l[jInt]}` : ''].filter(Boolean).join(' · '), extra
        } });
      });
    }
    return out;
  }

  /* ---------- Resumo & Aeronave ---------- */
  function separarFabricante(s) {               // "Pratt & Whitney PT6A-135A" → fabricante + modelo
    const p = txt(s).split(' ');
    const i = p.findIndex(t => /\d/.test(t));
    return i > 0 ? { fabricante: p.slice(0, i).join(' '), modelo: p.slice(i).join(' ') } : { fabricante: '', modelo: txt(s) };
  }
  function lerResumo(aba, avisos) {
    const L = aba.linhas;
    const titulo = txt((L[0] || [])[0]), sub = txt((L[1] || [])[0]);
    const av = { matricula: '', fabricante: '', modelo: '', sn: '', ano: null, tsn: null, ciclos: null, posicaoData: null, manualRef: '' };
    const comp = { 'motor-e': {}, 'motor-d': {}, 'helice-e': {}, 'helice-d': {} };
    const tabelas = [];
    const mat = (titulo + ' ' + sub).match(/\b([A-Z]{2}-[A-Z0-9]{3})\b/);
    if (mat) av.matricula = mat[1];
    const sn = (titulo + ' ' + sub).match(/S\/N\s*([A-Z]{1,3}-\d+)/i);
    if (sn) av.sn = sn[1].toUpperCase();
    const ano = sub.match(/\bAno\s+(\d{4})/i);
    if (ano) av.ano = +ano[1];
    const fm = separarFabricante(sub.split(/[(|•]/)[0]);
    const pal = txt(sub.split(/[(|•]/)[0]).split(' ');
    av.fabricante = pal[0] || fm.fabricante; av.modelo = pal.slice(1).join(' ') || fm.modelo;
    const mm = sub.match(/\bMM\s+Rev\.?\s*[A-Z0-9]+/i);
    if (mm) av.manualRef = mm[0];

    /* seções: linhas "1. ...", "2. ..." (título à esquerda e, às vezes, outro à direita na coluna F) */
    const ehTitulo = l => /^\d+\.\s/.test(txt(l[0])) && cheias(l).length <= 2;
    const titulos = [];
    L.forEach((l, i) => { if (l && ehTitulo(l)) titulos.push(i); });
    const fim = i => { const p = titulos.find(t => t > i); return p === undefined ? L.length : p; };
    const contadores = { datadereferencia: v => { av.posicaoData = data(v); }, horastotaiscelula: v => { av.tsn = num(v); },
      ciclostotaiscelula: v => { av.ciclos = num(v); }, horastotaismotorlh: v => { comp['motor-e'].tsn = num(v); },
      ciclostotaismotorlh: v => { comp['motor-e'].csn = num(v); }, horastotaismotorrh: v => { comp['motor-d'].tsn = num(v); },
      ciclostotaismotorrh: v => { comp['motor-d'].csn = num(v); } };
    const pos = s => { const k = chave(s); const t = k.includes('motor') ? 'motor' : k.includes('helice') ? 'helice' : ''; const x = lado(s); return t && x ? `${t}-${x}` : ''; };

    for (const t of titulos) {
      const nomeSec = txt(L[t][0]), k = chave(nomeSec);
      const linhas = L.slice(t + 1, fim(t));
      if (k.includes('contadores')) {
        linhas.forEach(l => { const kk = chave(l[0]).replace(/tsn|csn/g, ''); const f = Object.keys(contadores).find(c => kk.startsWith(c)); if (f) contadores[f](l[1]); });
        /* bloco da direita (colunas F a I): dados do RAB / ficha dos componentes */
        const dir = linhas.map(l => [l[5], l[6], l[7], l[8]]).filter(l => cheias(l).length);
        if (dir.length > 1) {
          const tituloDir = txt(L[t][5]) || 'Dados da aeronave';
          tabelas.push({ titulo: tituloDir.replace(/^\d+\.\s*/, ''), sub: '', blocos: [Object.assign({ titulo: '' }, enxugar(dir[0], dir.slice(1)))] });
          dir.slice(1).forEach(([f, gv, h, iv]) => {
            const kf = chave(f), p = pos(f);
            if (p) {
              const sf = separarFabricante(gv);
              Object.assign(comp[p], { fabricante: comp[p].fabricante || sf.fabricante, modelo: comp[p].modelo || sf.modelo, sn: comp[p].sn || txt(h) });
              const tso = txt(iv).match(/TSO:?\s*([\d.,]+)/i);
              if (tso) comp[p].tso = AC.regras.lerNumero(tso[1]);
            }
            if (kf.startsWith('tsohelice')) { const v = AC.regras.lerNumero((txt(gv).match(/[\d.,]+/) || [])[0]); if (v !== null) ['helice-e', 'helice-d'].forEach(x => { if (comp[x].tso === undefined) comp[x].tso = v; }); }
            if (kf.startsWith('aeronave') && txt(h) && !av.sn) av.sn = txt(h);
            if (kf.startsWith('manuais')) av.manualRef = txt(gv);
            [[f, gv], [h, iv]].forEach(([rot, v]) => {
              const kr = chave(rot);
              if (kr.startsWith('numerodeserie') && txt(v) && !av.sn) av.sn = txt(v);
              if (kr.startsWith('anodefabricacao') && !av.ano) { const a = txt(v).match(/\d{4}/); if (a) av.ano = +a[0]; }
            });
          });
        }
        continue;
      }
      if (k.includes('painel')) continue;                         // contagens calculadas: o sistema refaz
      const blocos = [];
      const cab = linhas.find(l => cheias(l).length > 1);
      if (!cab) continue;
      const dados = linhas.slice(linhas.indexOf(cab) + 1).filter(l => cheias(l).length);
      if (k.includes('fichatecnica') && chave(cab[0]).startsWith('posicao')) {   // ficha de motores e hélices
        const ks = cab.map(chave);
        const j = f => ks.findIndex(f);
        const jF = j(x => x === 'fabricante'), jM = j(x => x.startsWith('modelo')), jS = j(x => x.startsWith('numerodeserie') || x === 'sn' || x === 'ns'),
          jTsn = j(x => x.startsWith('tsn')), jCsn = j(x => x.startsWith('csn')), jTso = j(x => x.startsWith('tso')), jCso = j(x => x.startsWith('cso')),
          jRev = j(x => x.startsWith('tshsi') || x.includes('ultrev')), jObs = j(x => x.startsWith('observ'));
        dados.forEach(l => {
          const p = pos(l[0]);
          if (!p) return;
          const c = comp[p], v = jj => jj >= 0 ? txt(l[jj]) : '';
          Object.assign(c, { fabricante: semRascunho(v(jF)) || c.fabricante, modelo: semRascunho(v(jM)) || c.modelo, sn: semRascunho(v(jS)).replace(/^[A-Z]{1,4}$/, '') || c.sn, obs: v(jObs) || c.obs });
          if (num(v(jTsn)) !== null && c.tsn === undefined) c.tsn = num(v(jTsn));
          if (num(v(jCsn)) !== null && c.csn === undefined) c.csn = num(v(jCsn));
          if (num(v(jTso)) !== null) c.tso = num(v(jTso));
          if (num(v(jCso)) !== null) c.cso = num(v(jCso));
          if (v(jRev)) c.ultRev = v(jRev);
        });
        continue;
      }
      blocos.push(Object.assign({ titulo: '' }, enxugar(cab, dados)));
      tabelas.push({ titulo: nomeSec.replace(/^\d+\.\s*/, ''), sub: '', blocos });
    }
    if (!av.matricula) avisos.push('Não achei a matrícula no título do Resumo.');
    return { av, comp, tabelas };
  }

  /* ---------- tudo ---------- */
  function reconhecer(abas) {
    return abas.some(a => destinoAba(a.nome) === 'resumo') && abas.some(a => cabecalhoItens(a.linhas));
  }
  /* abas = [{ nome, linhas }] (de AC.xlsx.ler). Devolve { aeronave, itens: [{ it, linha, aba }], tabelas, avisos, abas } */
  function ler(abas) {
    const avisos = [];
    const resumo = abas.find(a => destinoAba(a.nome) === 'resumo');
    const r = resumo ? lerResumo(resumo, avisos) : { av: {}, comp: {}, tabelas: [] };
    const itens = [], tabelas = r.tabelas.slice(), resumoAbas = [];
    let temAd = false;
    for (const aba of abas) {
      const dest = destinoAba(aba.nome);
      if (dest === 'resumo') { resumoAbas.push({ nome: aba.nome, destino: 'Dados da aeronave, motores e hélices', n: 0 }); continue; }
      const lidos = dest !== 'consulta' ? lerAbaItens(aba, dest, avisos) : null;
      if (lidos) {
        if (dest === 'ad') temAd = true;
        lidos.forEach(x => itens.push(Object.assign(x, { aba: aba.nome })));
        const nomes = dest === 'helice' ? 'Hélice LH e Hélice RH' : MAPAS.find(m => m.id === dest).nome;
        resumoAbas.push({ nome: aba.nome, destino: nomes, n: lidos.length });
        continue;
      }
      const t = lerAbaConsulta(aba);
      if (!t.blocos.length) { resumoAbas.push({ nome: aba.nome, destino: 'vazia — fora', n: 0 }); continue; }
      tabelas.push(t);
      const ev = eventosNaoProgramados(t);
      ev.forEach(x => itens.push(Object.assign(x, { aba: aba.nome })));
      resumoAbas.push({ nome: aba.nome, destino: 'Aba Programa (consulta)' + (ev.length ? ` + ${ev.length} eventos sob condição` : ''), n: ev.length });
    }
    /* ordem dentro de cada mapa = ordem da planilha */
    const ordem = {};
    itens.forEach(x => { ordem[x.it.mapa] = (ordem[x.it.mapa] || 0) + 10; x.it.ordem = ordem[x.it.mapa]; });

    const ref = { refTsn: r.av.tsn ?? 0, refCiclos: r.av.ciclos ?? null };
    const mapas = MAPAS.filter(m => m.id !== 'ad' || temAd).map(m => {
      if (m.tipo === 'celula' || m.tipo === 'ad') return Object.assign({}, m);
      const c = r.comp[m.id] || {};
      return Object.assign({}, m, {
        fabricante: c.fabricante || '', modelo: c.modelo || '', sn: c.sn || '',
        tsn: c.tsn ?? null, csn: c.csn ?? null, tso: c.tso ?? null, cso: c.cso ?? null, ultRev: c.ultRev || '', obs: c.obs || ''
      }, ref);
    });
    tabelas.forEach((t, i) => { t.id = 't' + (i + 1); });
    const aeronave = Object.assign({ utilMensal: 20, tso: null, origem: 'Planilha CTM' }, r.av, {
      fabricante: (r.av.fabricante || '').toUpperCase(), modelo: (r.av.modelo || '').toUpperCase(), mapas, tabelas
    });
    return { aeronave, itens, tabelas, avisos, abas: resumoAbas };
  }

  AC.ctm = { reconhecer, ler, MAPAS, lado, destinoAba };
})(typeof window !== 'undefined' ? window : globalThis);
