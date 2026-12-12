/* AeroControl — acoes.js
   Formulários e ações que mudam dados: lançar horas, registrar cumprimento,
   cadastrar item/aeronave, importar planilha, data de referência e configurações. */
(function () {
  'use strict';
  const AC = window.AC, R = AC.regras, D = AC.dados, U = AC.ui;
  const { esc, ic } = U;

  const ctxAtual = () => R.contexto(AC.cfg());
  const val = (f, n) => (f.elements[n] ? String(f.elements[n].value).trim() : '');
  const marcado = (f, n) => !!(f.elements[n] && f.elements[n].checked);
  const opt = (v, rot, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(rot)}</option>`;
  const campo = (rot, html, cls, dica, id) => `<div class="campo ${cls || ''}"${id ? ` id="${id}"` : ''}>${rot ? `<label${html.includes('id="') ? ` for="${html.match(/id="([^"]+)"/)[1]}"` : ''}>${rot}</label>` : ''}${html}${dica ? `<span class="dica">${dica}</span>` : ''}</div>`;
  const temHoras = it => [it.tboHoras, it.tlvHoras].some(v => v !== null && v !== undefined && v !== '');
  const tem = v => v !== null && v !== undefined && v !== '';
  /* "da célula" ou "do Motor LH": de onde o item tira horas e ciclos */
  const doContador = (a, it) => R.nomeBase(a, it.base) ? `do ${R.nomeBase(a, it.base)}` : 'da célula';
  const usaCiclos = it => tem(it.tboCiclos) || tem(it.efetuadoCiclos) || !!(it.extra && it.extra.recorrente && it.extra.recorrente.ciclos);
  const intervaloRec = rec => rec.horas ? `${R.fmtH(rec.horas)} h` : `${R.fmtInt(rec.ciclos)} ciclos`;

  async function aeronavePadrao(el) {
    if (el && el.dataset && el.dataset.av) return el.dataset.av;
    const at = AC.telas.aeronaveAtual && AC.telas.aeronaveAtual();
    if (at && location.hash.includes('/aeronave/')) return at.a.id;
    return '';
  }
  function exigirAeronaveAtual() {
    const at = AC.telas.aeronaveAtual && AC.telas.aeronaveAtual();
    if (!at || !location.hash.includes('/aeronave/')) throw new Error('Abra uma aeronave para usar esta ação.');
    return at;
  }

  /* =================== LANÇAR HORAS =================== */
  async function lancarHoras(el) {
    const avs = await D.aeronaves.listar();
    if (!avs.length) throw new Error('Cadastre uma aeronave antes de lançar horas.');
    const sel = await aeronavePadrao(el) || avs[0].id;
    const ctx = ctxAtual();
    U.abrirDialogo(U.moldura({
      titulo: 'Lançar horas voadas', sub: 'O TSN da célula e todos os itens controlados por horas são atualizados na hora.',
      form: 'lancarHoras', previa: 'lancarHoras',
      corpo: `<div class="form-grade">
        ${campo('Aeronave', `<select id="lh-av" name="av">${avs.map(a => opt(a.id, `${a.matricula} — TSN ${R.fmtH(a.tsn)} h`, a.id === sel)).join('')}</select>`, 'c6')}
        ${campo('Data do voo', `<input id="lh-data" name="data" type="date" value="${ctx.ref}" required>`, 'meia')}
        <div class="campo meia"><span class="rot">Informar</span><div class="opcoes-radio">
          <label><input type="radio" name="modo" value="horas" checked>Horas voadas</label>
          <label><input type="radio" name="modo" value="tsn">Novo TSN</label></div></div>
        ${campo('<span id="lh-rot-valor">Horas voadas</span>', `<input id="lh-valor" name="valor" inputmode="decimal" placeholder="Ex.: 2,3" autocomplete="off" autofocus>`, 'meia', 'Use vírgula para o décimo, como no diário de bordo.')}
        ${campo('Pousos (opcional)', `<input id="lh-pousos" name="pousos" inputmode="numeric" placeholder="Ex.: 1">`, 'meia')}
        ${campo('Observação (opcional)', `<input id="lh-obs" name="obs" placeholder="Ex.: SBRF–SBFZ, diário de bordo nº 12, pág. 34">`, 'c6')}
        <div class="previa" id="lh-previa" aria-live="polite"></div>
      </div>`,
      rodape: `<button type="button" class="botao" data-acao="fecharDialogo">Cancelar</button><button type="submit" class="botao primario">${ic('relogio')}Lançar horas</button>`
    }));
  }
  async function contaHoras(f) {
    const a = await D.aeronaves.obter(val(f, 'av'));
    const v = R.lerNumero(val(f, 'valor'));
    if (!a || v === null) return { a, horas: null };
    const horas = f.elements.modo.value === 'tsn' ? Math.round((v - a.tsn) * 10) / 10 : v;
    return { a, horas };
  }
  AC.previas.lancarHoras = async f => {
    const modoTsn = f.elements.modo.value === 'tsn';
    document.getElementById('lh-rot-valor').textContent = modoTsn ? 'Novo TSN da célula' : 'Horas voadas';
    f.elements.valor.placeholder = modoTsn ? 'Ex.: 1577,2' : 'Ex.: 2,3';
    const box = document.getElementById('lh-previa');
    const { a, horas } = await contaHoras(f);
    if (!a) return;
    if (horas === null) { box.innerHTML = `TSN atual do <b>${esc(a.matricula)}</b>: <b>${R.fmtH(a.tsn)} h</b>, atualizado em ${R.fmtData(a.posicaoData)}.`; return; }
    if (horas <= 0) { box.innerHTML = modoTsn ? `O novo TSN precisa ser maior que o atual (${R.fmtH(a.tsn)} h).` : 'Informe horas maiores que zero.'; return; }
    const ctx = ctxAtual();
    const itens = await D.itens.daAeronave(a.id);
    const lans = await D.lancamentos.todos();
    const antes = R.resumoAeronave(a, itens, ctx, lans);
    const pousos = Math.round(R.lerNumero(val(f, 'pousos')) || 0);   // pousos viram ciclos (célula e motores)
    const depois = R.resumoAeronave(Object.assign({}, a, { tsn: a.tsn + horas }, pousos > 0 ? { ciclos: (Number(a.ciclos) || 0) + pousos } : {}), itens, ctx, lans);
    const mudam = { atencao: [], vencido: [] };
    for (const it of itens) {
      const s0 = antes.calc.get(it.id)?.situacao, s1 = depois.calc.get(it.id)?.situacao;
      if (s0 !== s1 && mudam[s1]) mudam[s1].push(it.nome.length < 22 && it.secao ? `${it.nome} (${it.secao.charAt(0) + it.secao.slice(1).toLowerCase()})` : it.nome);
    }
    const lista = (t, l) => l.length ? `<br>${t}: <b>${l.length}</b><ul>${l.slice(0, 4).map(n => `<li>${esc(n)}</li>`).join('')}${l.length > 4 ? `<li>e mais ${l.length - 4}</li>` : ''}</ul>` : '';
    box.innerHTML = `Novo TSN: <b>${R.fmtH(a.tsn + horas)} h</b> (+${R.fmtH(horas)} h)${pousos > 0 ? ` · ciclos <b>${R.fmtInt((Number(a.ciclos) || 0) + pousos)}</b>` : ''}.` +
      (mudam.atencao.length || mudam.vencido.length ? lista('Passam a vencidos', mudam.vencido) + lista('Entram em atenção', mudam.atencao) : '<br>Nenhum item muda de situação.') +
      (horas > 24 && !modoTsn ? `<br><b>Confira:</b> mais de 24 h num único lançamento.` : '');
  };
  AC.forms.lancarHoras = async f => {
    const { a, horas } = await contaHoras(f);
    if (!a) throw new Error('Escolha a aeronave.');
    if (horas === null) throw new Error('Informe as horas voadas.');
    if (horas <= 0) throw new Error(f.elements.modo.value === 'tsn' ? `O novo TSN precisa ser maior que o atual (${R.fmtH(a.tsn)} h).` : 'As horas precisam ser maiores que zero.');
    const data = val(f, 'data');
    if (!data) throw new Error('Informe a data do voo.');
    const pousos = R.lerNumero(val(f, 'pousos'));
    const l = await D.lancamentos.registrar({ aeronaveId: a.id, data, horas: Math.round(horas * 10) / 10, pousos: pousos ? Math.round(pousos) : null, obs: val(f, 'obs') });
    AC.estado.tsnAnterior = { id: a.id, tsn: l.tsnAntes };
    U.fecharDialogo();
    U.aviso(`${a.matricula}: +${R.fmtH(l.horas)} h · TSN ${R.fmtH(l.tsnApos)}`, { acao: { rotulo: 'Desfazer', fn: async () => { await D.lancamentos.desfazerUltimo(a.id); U.aviso('Lançamento desfeito.'); AC.redesenhar(); } } });
    await AC.redesenhar();
  };

  /* =================== REGISTRAR CUMPRIMENTO =================== */
  async function cumprimento(el) {
    const it = await D.itens.obter(el.dataset.id);
    const a = await D.aeronaves.obter(it.aeronaveId);
    const ctx = ctxAtual();
    const usaTsn = temHoras(it) || (it.tsnBase !== null && it.tsnBase !== undefined) || (tem(it.efetuadoTsn) && !usaCiclos(it));
    const cont = R.contador(a, it.base), de = esc(doContador(a, it));
    const componente = !!(it.pn || it.ns || it.tsoNovo);
    const ant = !!el.dataset.anterior;   // aberto por "Registrar anterior": campos em branco e botão para lançar vários
    U.abrirDialogo(U.moldura({
      titulo: ant ? 'Registrar cumprimento anterior' : 'Registrar cumprimento', sub: esc(it.nome),
      form: 'cumprimento', previa: 'cumprimento',
      corpo: `<input type="hidden" name="id" value="${it.id}"><input type="hidden" name="anterior" value="${ant ? '1' : ''}"><div class="form-grade">
        ${campo('Data do cumprimento', `<input id="cu-data" name="data" type="date" value="${ant ? '' : ctx.ref}" max="${ctx.ref}" required>`, 'meia')}
        ${usaTsn ? campo(`TSN ${de} no cumprimento`, `<input id="cu-tsn" name="tsn" inputmode="decimal" value="${ant ? '' : R.fmtH(cont.h)}">`, 'meia', ant ? 'O TSN daquele dia, como está na caderneta.' : cont.h !== null ? `TSN atual: ${R.fmtH(cont.h)} h` : 'TSN não informado no cadastro da aeronave.') : ''}
        ${usaCiclos(it) ? campo(`Ciclos ${de} no cumprimento`, `<input id="cu-cic" name="ciclos" inputmode="numeric" value="${!ant && cont.c !== null ? cont.c : ''}">`, 'meia', ant ? 'Os ciclos (pousos) daquele dia.' : cont.c !== null ? `CSN atual: ${R.fmtInt(cont.c)}` : 'Ciclos não informados no cadastro da aeronave.') : ''}
        ${campo(ant ? 'Referência' : 'Referência (vai para a coluna OBS)', `<textarea id="cu-obs" name="obs" rows="2" placeholder="Oficina, COM/ANAC, caderneta e página. Ex.: AMÉRICA DO SUL, COM 199903-03/ANAC (Cad. Cel. # 02, pág. 077)"></textarea>`, 'c6')}
        ${componente ? `<label class="alternar" style="grid-column:1/-1"><input type="checkbox" name="troca">Houve troca do componente (novo P/N ou N/S)</label>
        <div id="cu-troca" class="form-grade" style="grid-column:1/-1" hidden>
          ${campo('P/N instalado', `<input id="cu-pn" name="pn" value="${esc(it.pn)}">`, 'meia')}
          ${campo('N/S instalado', `<input id="cu-ns" name="ns" value="">`, 'meia')}
          ${campo('TSN do componente instalado', `<input id="cu-tsnc" name="tsnc" inputmode="decimal" value="0,0">`, 'meia', 'Zero para componente novo. IGN se for desconhecido.', 'cu-tsnc-c')}
          <label class="alternar meia" id="cu-novo-c" style="align-self:end;padding-bottom:10px"><input type="checkbox" name="novo" checked>Componente novo (TSO = NOVO)</label>
        </div>` : ''}
        <div class="previa" id="cu-previa" aria-live="polite"></div>
      </div>`,
      rodape: `<button type="button" class="botao" data-acao="fecharDialogo">${ant ? 'Fechar' : 'Cancelar'}</button>${ant ? '<button type="button" class="botao" data-acao="cumprimentoOutro">Salvar e lançar outro</button>' : ''}<button type="submit" class="botao primario">${ic('chave')}${ant ? 'Salvar' : 'Registrar cumprimento'}</button>`
    }));
  }
  function cumprimentoOutro(el) { const f = el.closest('form'); f.dataset.outro = '1'; f.requestSubmit(); }
  async function montarCumprimento(f) {
    const it = await D.itens.obter(val(f, 'id'));
    const a = await D.aeronaves.obter(it.aeronaveId);
    const data = val(f, 'data');
    const tsn = f.elements.tsn ? R.lerNumero(val(f, 'tsn')) : null;
    const cic = f.elements.ciclos ? R.lerNumero(val(f, 'ciclos')) : null;
    const ciclos = cic === null ? null : Math.round(cic);
    const troca = marcado(f, 'troca');
    const anterior = !!data && R.ehAnterior(it, { data, tsn, ciclos }, !!val(f, 'anterior'));
    const campos = { efetuadoData: data, efetuadoMes: false, obs: val(f, 'obs') };
    if (f.elements.tsn) campos.efetuadoTsn = tsn;
    if (f.elements.ciclos) campos.efetuadoCiclos = ciclos;
    /* limite inicial cumprido: daqui em diante vale o intervalo repetitivo */
    const rec = it.extra && it.extra.recorrente;
    if (rec) {
      if (rec.horas) campos.tboHoras = rec.horas;
      if (rec.ciclos) campos.tboCiclos = rec.ciclos;
      const ex = Object.assign({}, it.extra); delete ex.recorrente;
      campos.extra = ex;
    }
    if (troca) {
      const t = val(f, 'tsnc');
      campos.pn = val(f, 'pn'); campos.ns = val(f, 'ns');
      campos.tsnBase = /^ign/i.test(t) ? 'IGN' : (R.lerNumero(t) ?? 0);
      campos.tsoNovo = marcado(f, 'novo');
    } else if (f.elements.tsn && tsn !== null) {
      if (it.tsnBase === 'IGN') campos.tsnBase = 'IGN';
      else if (it.tsoNovo) campos.tsnBase = 0;                         // item de substituição: sai um, entra um novo
      else if (it.tsnBase === null || it.tsnBase === undefined) campos.tsnBase = temHoras(it) && a.origem !== 'Planilha CTM' ? tsn : null;   // CTM: tempos do componente ficam no motor/hélice
      else campos.tsnBase = Math.round((it.tsnBase + (tsn - (it.efetuadoTsn ?? tsn))) * 10) / 10;
      if (!it.tsoNovo) campos.tsoNovo = false;
    }
    return { it, a, data, tsn, ciclos, troca, campos, rec, anterior };
  }
  const textoVence = v => [v.data ? `<b>${R.fmtData(v.data)}</b>` : '', v.tsn !== null ? `<b>${R.fmtH(v.tsn)} h</b>` : '', v.ciclos !== null ? `<b>${R.fmtInt(v.ciclos)} ciclos</b>` : ''].filter(Boolean).join(' ou ');
  AC.previas.cumprimento = async f => {
    const t = document.getElementById('cu-troca');
    if (t) t.hidden = !marcado(f, 'troca');
    /* data antiga com o TSN de hoje ainda no campo: o valor sugerido não serve, sai (e volta se a data voltar) */
    const sugeridos = [f.elements.tsn, f.elements.ciclos].filter(c => c && c.defaultValue);
    const velha = R.ehAnterior(await D.itens.obter(val(f, 'id')), { data: val(f, 'data') });
    sugeridos.forEach(c => {
      if (velha && c.value === c.defaultValue) { c.value = ''; c.dataset.limpo = '1'; }
      else if (!velha && c.dataset.limpo) { if (!c.value) c.value = c.defaultValue; delete c.dataset.limpo; }
    });
    const { it, a, data, tsn, ciclos, campos, rec, anterior } = await montarCumprimento(f);
    const box = document.getElementById('cu-previa');
    ['cu-tsnc-c', 'cu-novo-c'].forEach(id => { const c = document.getElementById(id); if (c) c.hidden = anterior; });   // tempos do componente só valem para o que está instalado hoje
    if (!data) { box.innerHTML = f.dataset.salvo ? `Salvo no histórico: ${f.dataset.salvo}. Informe o próximo.` : 'Informe a data do cumprimento.'; return; }
    if (anterior) {
      const linhas = R.linhaDoTempo(it, await D.cumprimentos.doItem(it.id)), ult = linhas.find(l => l.atual), fora = R.foraDeOrdem(it, linhas, { data, tsn, ciclos });
      const vence = textoVence(R.validadeDe({ data, tsn, ciclos, limites: R.limitesRepetitivos(it) }, a, ctxAtual()));
      box.innerHTML = `Anterior ao último cumprimento${ult && ult.data ? ` (${R.fmtData(ult.data, ult.mes)})` : ''}: entra só no histórico, o vencimento atual não muda.` +
        (vence ? `<br>Valeu até ${vence}.` : '') +
        (fora ? `<br><b>Confira:</b> em ${R.fmtData(fora.linha.data)} o item já tinha ${fora.campo === 'tsn' ? `TSN ${R.fmtH(fora.linha.tsn)}` : `${R.fmtInt(fora.linha.ciclos)} ciclos`}.` : '');
      return;
    }
    const novo = Object.assign({}, it, campos, { validade: it.validade });
    const ctx = ctxAtual();
    const r = R.calcular(novo, a, ctx, R.utilizacaoDia(a, await D.lancamentos.todos(), ctx.ref).porDia);
    const de = esc(doContador(a, it));
    const partes = [r.vencData ? `<b>${R.fmtData(r.vencData)}</b>` : '', r.vencTsn !== null ? `<b>${R.fmtH(r.vencTsn)} h</b> ${de}` : '', r.vencCiclos !== null ? `<b>${R.fmtInt(r.vencCiclos)} ciclos</b> ${de}` : ''].filter(Boolean);
    box.innerHTML = (val(f, 'anterior') ? 'Mais novo que o último cumprimento: <b>passa a ser o atual</b>.<br>' : '') + (partes.length ? `Próximo vencimento: ${partes.join(' ou ')}${partes.length > 1 ? ', o que ocorrer primeiro' : ''}.` : 'Este item não tem limite de horas, ciclos nem data para calcular o próximo vencimento.') +
      (rec ? `<br>Limite inicial cumprido: daqui em diante o item vence a cada <b>${intervaloRec(rec)}</b>.` : '');
  };
  AC.forms.cumprimento = async f => {
    const outro = !!f.dataset.outro; delete f.dataset.outro;
    const { it, a, data, tsn, ciclos, troca, campos, anterior } = await montarCumprimento(f);
    const ctx = ctxAtual();
    const cont = R.contador(a, it.base), de = doContador(a, it);
    if (!data) throw new Error('Informe a data do cumprimento.');
    if (data > ctx.ref) throw new Error(`A data não pode ser depois de ${R.fmtData(ctx.ref)} (data de referência atual).`);
    if (anterior) {
      if (f.elements.tsn && val(f, 'tsn') && tsn === null) throw new Error(`TSN inválido: "${val(f, 'tsn')}". Use números como 1574,9.`);
      if (!it.base && tsn !== null && cont.h !== null && tsn > cont.h + 0.05) throw new Error(`O TSN informado (${R.fmtH(tsn)}) é maior que o TSN atual da célula (${R.fmtH(cont.h)}).`);
      if (!it.base && ciclos !== null && cont.c !== null && ciclos > cont.c) throw new Error(`Os ciclos informados (${R.fmtInt(ciclos)}) passam dos ciclos atuais da célula (${R.fmtInt(cont.c)}).`);
      if ((await D.cumprimentos.doItem(it.id)).some(c => R.mesmoCumprimento(c, { data, tsn, ciclos }))) throw new Error(`O cumprimento de ${R.fmtData(data)} já está no histórico deste item.`);
      await D.cumprimentos.registrarAnteriores([{ itemId: it.id, aeronaveId: it.aeronaveId, data, tsn, ciclos, obs: campos.obs, troca: troca ? { pnAntes: '', nsAntes: '', pnDepois: campos.pn, nsDepois: campos.ns } : null }]);
      if (document.getElementById('folha').open) await AC.acoes.abrirItem({ dataset: { id: it.id } });
      if (outro) {
        f.dataset.salvo = R.fmtData(data);
        ['data', 'tsn', 'ciclos'].forEach(n => { if (f.elements[n]) f.elements[n].value = ''; });
        if (f.elements.troca) f.elements.troca.checked = false;
        f.querySelector('.erro-form')?.remove(); AC.previas.cumprimento(f); f.elements.data.focus();
      } else { U.fecharDialogo(); U.aviso(`Cumprimento de ${R.fmtData(data)} salvo no histórico.`); }
      await AC.redesenhar();
      return;
    }
    if (f.elements.tsn) {
      if (tsn === null) throw new Error(`Informe o TSN ${de} no cumprimento.`);
      if (cont.h !== null && tsn > cont.h + 0.05) throw new Error(`O TSN informado (${R.fmtH(tsn)}) é maior que o TSN atual ${de} (${R.fmtH(cont.h)}). Lance as horas primeiro.`);
    }
    if (f.elements.ciclos) {
      if (ciclos === null && tem(it.tboCiclos)) throw new Error(`Informe os ciclos ${de} no cumprimento.`);
      if (ciclos !== null && cont.c !== null && ciclos > cont.c) throw new Error(`Os ciclos informados (${R.fmtInt(ciclos)}) passam dos ciclos atuais ${de} (${R.fmtInt(cont.c)}). Lance os pousos primeiro.`);
    }
    await D.cumprimentos.registrar(it, { efetuadoData: data, efetuadoTsn: tsn, efetuadoCiclos: ciclos, obs: campos.obs, campos, troca: troca ? { pnAntes: it.pn, nsAntes: it.ns, pnDepois: campos.pn, nsDepois: campos.ns } : null });
    U.fecharDialogo(); U.fecharFolha();
    U.aviso(`Cumprimento registrado: ${it.nome.length > 48 ? it.nome.slice(0, 46) + '…' : it.nome}`);
    await AC.redesenhar();
  };
  async function desfazerCumprimento(el) {
    const ant = !!el.dataset.anterior;
    const ok = await U.confirmar(ant ? { titulo: 'Remover do histórico?', texto: 'O registro sai do histórico. O vencimento atual do item não muda.', botao: 'Remover', perigo: true }
      : { titulo: 'Desfazer este cumprimento?', texto: 'O item volta a ter o último cumprimento anterior a este registro.', botao: 'Desfazer' });
    if (!ok) return;
    await D.cumprimentos.desfazer(el.dataset.id);
    if (ant && document.getElementById('folha').open) await AC.acoes.abrirItem({ dataset: { id: el.dataset.item } }); else U.fecharFolha();
    U.aviso(ant ? 'Cumprimento removido do histórico.' : 'Cumprimento desfeito.');
    await AC.redesenhar();
  }
  async function desfazerLancamento() {
    const at = exigirAeronaveAtual();
    const ok = await U.confirmar({ titulo: 'Desfazer o último lançamento?', texto: `O TSN do ${esc(at.a.matricula)} volta ao valor anterior.`, botao: 'Desfazer' });
    if (!ok) return;
    const l = await D.lancamentos.desfazerUltimo(at.a.id);
    U.aviso(`Lançamento de ${R.fmtH(l.horas)} h desfeito.`);
    await AC.redesenhar();
  }

  /* =================== ITEM (novo / editar) =================== */
  function campoIntervalo(nome, rot, valor) {
    const iv = R.lerIntervalo(valor);
    return campo(rot, `<div class="par"><input id="it-${nome}" name="${nome}N" inputmode="numeric" value="${iv ? iv.n : ''}" placeholder="—" aria-label="${rot}: quantidade">
      <select name="${nome}U" aria-label="${rot}: unidade">${opt('d', 'dias', iv && iv.u === 'd')}${opt('m', 'meses', iv && iv.u === 'm')}${opt('a', 'anos', !iv || iv.u === 'a')}</select></div>`, 'meia');
  }
  async function formItem(it, a) {
    const novo = !it.id;
    const ctx = ctxAtual();
    const r = R.calcular(it, a, ctx, 0);
    const itensAv = await D.itens.daAeronave(a.id);
    const doMapa = itensAv.filter(i => i.mapa === it.mapa);
    const secoes = [...new Set(itensAv.map(i => i.secao).filter(Boolean))];
    const grupos = [...new Set(doMapa.map(i => i.grupo).filter(Boolean))];
    const tsnHoje = r.tsnComp === 'IGN' ? 'IGN' : r.tsnComp !== null ? R.fmtH(r.tsnComp) : '';
    U.abrirDialogo(U.moldura({
      titulo: novo ? 'Novo item' : 'Editar item', sub: `${esc(a.matricula)} · os campos seguem as colunas do ${a.origem === 'Planilha CTM' ? 'CTM' : 'MICCA'}.`,
      form: 'item', previa: 'item',
      corpo: `<input type="hidden" name="id" value="${it.id || ''}"><input type="hidden" name="av" value="${a.id}">
      <datalist id="dl-secoes">${secoes.map(s => opt(s, s)).join('')}</datalist><datalist id="dl-grupos">${grupos.map(s => opt(s, s)).join('')}</datalist>
      <div class="form-grade">
        ${campo('Nomenclatura', `<textarea id="it-nome" name="nome" rows="2" required>${esc(it.nome || '')}</textarea>`, 'c6')}
        ${campo('Mapa', `<select id="it-mapa" name="mapa">${a.mapas.map(m => opt(m.id, m.nome, m.id === it.mapa)).join('')}</select>`, 'c2')}
        ${campo('Seção', `<input id="it-secao" name="secao" list="dl-secoes" value="${esc(it.secao || '')}" placeholder="Ex.: INSPEÇÕES ESPECIAIS">`, 'c2')}
        ${campo('Grupo', `<input id="it-grupo" name="grupo" list="dl-grupos" value="${esc(it.grupo || '')}" placeholder="Ex.: 500 horas">`, 'c2')}
        ${campo('P/N', `<input id="it-pn" name="pn" value="${esc(it.pn || '')}">`, 'meia')}
        ${campo('N/S', `<input id="it-ns" name="ns" value="${esc(it.ns || '')}">`, 'meia')}
        ${campo('Situação', `<select id="it-sit" name="situacao">${opt('controlado', 'Controlado (por horas, ciclos e/ou data)', it.situacao === 'controlado')}${opt('na', 'N/A — não aplicável', it.situacao === 'na')}${opt('outro', 'Controlado em outro mapa/documento (**)', it.situacao === 'outro')}${opt('oc', 'Sob condição (O/C)', it.situacao === 'oc')}${opt('pendente', 'Regularizando', it.situacao === 'pendente')}${opt('nota', 'Nota (linha de texto)', it.situacao === 'nota')}</select>`, 'meia')}
        ${campo('Controlado em', `<select id="it-ref" name="refMapa">${opt('', 'Documento próprio (AD, boletim…)', !it.refMapa)}${opt('celula', 'Outro item da Célula', it.refMapa === 'celula')}${opt('motor', 'Mapa do Motor', it.refMapa === 'motor')}${opt('helice', 'Mapa da Hélice', it.refMapa === 'helice')}</select>`, 'meia', '', 'it-ref-c')}
        <div class="sep-form" data-grupo-lim>Limites — vence no que ocorrer primeiro</div>
        ${campo('Conta horas e ciclos', `<select id="it-base" name="base">${opt('', 'Da célula', !it.base)}${a.mapas.filter(m => m.tipo === 'motor').map(m => opt(m.id, `Do ${m.nome}`, it.base === m.id)).join('')}</select>`, 'meia lim', 'Itens do motor (LLP, HSI) contam pelo TSN/CSN do próprio motor.')}
        ${campo('TBO ciclos', `<input id="it-tboC" name="tboC" inputmode="numeric" value="${tem(it.tboCiclos) ? it.tboCiclos : ''}" placeholder="—">`, 'meia lim')}
        ${campo('TBO horas', `<input id="it-tboH" name="tboH" inputmode="decimal" value="${R.fmtH(it.tboHoras)}" placeholder="—">`, 'meia lim')}
        ${campoIntervalo('tbo', 'TBO data', it.tboData)}
        ${campo('TLV horas', `<input id="it-tlvH" name="tlvH" inputmode="decimal" value="${R.fmtH(it.tlvHoras)}" placeholder="—">`, 'meia lim')}
        ${campoIntervalo('tlv', 'TLV data', it.tlvData)}
        ${campo('Validade fixa (opcional)', `<input id="it-val" name="validade" type="date" value="${it.validade || ''}">`, 'meia lim', 'Para baterias, extintores, seguros: a data impressa.')}
        <div class="sep-form" data-grupo-lim>Último cumprimento</div>
        ${campo('Data', `<input id="it-ed" name="efetuadoData" type="date" value="${it.efetuadoData || ''}" max="${ctx.ref}">`, 'c2 lim', novo ? '' : 'Aqui é só correção. Serviço feito entra em “Registrar cumprimento”, para ficar no histórico.')}
        ${campo('TSN do contador', `<input id="it-et" name="efetuadoTsn" inputmode="decimal" value="${R.fmtH(it.efetuadoTsn)}" placeholder="—">`, 'c2 lim', 'Célula ou motor, conforme o campo acima.')}
        ${campo('Ciclos do contador', `<input id="it-ec" name="efetuadoCiclos" inputmode="numeric" value="${tem(it.efetuadoCiclos) ? it.efetuadoCiclos : ''}" placeholder="—">`, 'c2 lim')}
        ${campo('TSN do componente hoje', `<input id="it-tsnc" name="tsnc" value="${esc(tsnHoje)}" placeholder="N/A">`, 'meia lim', 'Número, IGN (ignorado) ou vazio (N/A).')}
        <label class="alternar meia lim" style="align-self:end;padding-bottom:10px"><input type="checkbox" name="tsoNovo"${it.tsoNovo ? ' checked' : ''}>TSO = NOVO (instalado novo)</label>
        ${campo('OBS / referência', `<textarea id="it-obs" name="obs" rows="2">${esc(it.obs || '')}</textarea>`, 'c6')}
        ${campo('ATA / manual', `<input id="it-ata" name="ref" value="${esc((it.extra && it.extra.ref) || '')}" placeholder="Ex.: 05-20-00">`, 'c2')}
        ${campo('Serviço', `<input id="it-serv" name="servico" value="${esc((it.extra && it.extra.servico) || '')}" placeholder="Ex.: Inspeção, Substituição, Teste funcional">`, 'c4')}
        ${a.mapas.find(m => m.id === it.mapa)?.tipo !== 'celula' ? `<label class="alternar" style="grid-column:1/-1"><input type="checkbox" name="principal"${it.principal ? ' checked' : ''}>Item principal do mapa (motor/hélice mostrado no painel da aeronave)</label>` : ''}
      </div>`,
      rodape: `<button type="button" class="botao" data-acao="fecharDialogo">Cancelar</button><button type="submit" class="botao primario">${ic('ok')}${novo ? 'Cadastrar item' : 'Salvar item'}</button>`
    }), 'largo');
  }
  AC.previas.item = f => {
    const sit = f.elements.situacao.value;
    document.getElementById('it-ref-c').hidden = sit !== 'outro';
    f.querySelectorAll('.lim, [data-grupo-lim]').forEach(el => { el.hidden = sit === 'nota'; });
    f.querySelectorAll('.par').forEach(el => { el.closest('.campo').hidden = sit === 'nota'; });
  };
  AC.forms.item = async f => {
    const a = await D.aeronaves.obter(val(f, 'av'));
    const id = val(f, 'id');
    const antigo = id ? await D.itens.obter(id) : {};
    const nome = val(f, 'nome');
    if (!nome) throw new Error('Informe a nomenclatura do item.');
    const iv = p => { const n = R.lerNumero(val(f, p + 'N')); return n ? `${Math.round(n)}${val(f, p + 'U')}` : ''; };
    const num = n => { const t = val(f, n); if (!t) return null; const v = R.lerNumero(t); if (v === null) throw new Error(`Valor inválido: "${t}". Use números como 1574,9.`); return v; };
    const et = num('efetuadoTsn');
    const base = val(f, 'base') || null;
    const cont = R.contador(a, base), de = doContador(a, { base });
    const tsnTxt = val(f, 'tsnc');
    let tsnBase = null;
    if (/^ign/i.test(tsnTxt)) tsnBase = 'IGN';
    else if (tsnTxt) { const v = num('tsnc'); tsnBase = et !== null && cont.h !== null ? Math.round((v - (cont.h - et)) * 10) / 10 : v; }
    const inteiro = n => { const v = num(n); return v === null ? null : Math.round(v); };
    const extra = Object.assign({}, antigo.extra || {});
    for (const k of ['ref', 'servico']) { if (val(f, k)) extra[k] = val(f, k); else delete extra[k]; }
    const item = Object.assign({}, antigo, {
      aeronaveId: a.id, mapa: val(f, 'mapa'), secao: val(f, 'secao'), grupo: val(f, 'grupo'), nome, pn: val(f, 'pn'), ns: val(f, 'ns'),
      situacao: val(f, 'situacao'), refMapa: val(f, 'situacao') === 'outro' ? (val(f, 'refMapa') || null) : null,
      tboHoras: num('tboH'), tboData: iv('tbo'), tlvHoras: num('tlvH'), tlvData: iv('tlv'),
      validade: val(f, 'validade') || null, validadeMes: val(f, 'validade') && antigo.validade === val(f, 'validade') ? !!antigo.validadeMes : false,
      efetuadoData: val(f, 'efetuadoData') || null, efetuadoMes: val(f, 'efetuadoData') && antigo.efetuadoData === val(f, 'efetuadoData') ? !!antigo.efetuadoMes : false,
      efetuadoTsn: et, tsnBase, tsoNovo: marcado(f, 'tsoNovo'), obs: val(f, 'obs'), principal: marcado(f, 'principal'),
      base, tboCiclos: inteiro('tboC'), efetuadoCiclos: inteiro('efetuadoCiclos'), extra: Object.keys(extra).length ? extra : null
    });
    if (et !== null && cont.h !== null && et > cont.h + 0.05) throw new Error(`O TSN do último cumprimento (${R.fmtH(et)}) é maior que o TSN atual ${de} (${R.fmtH(cont.h)}).`);
    if (item.efetuadoCiclos !== null && cont.c !== null && item.efetuadoCiclos > cont.c) throw new Error(`Os ciclos do último cumprimento (${R.fmtInt(item.efetuadoCiclos)}) passam dos ciclos atuais ${de} (${R.fmtInt(cont.c)}).`);
    if (antigo.mapa && antigo.mapa !== item.mapa) item.ordem = null;
    if (item.principal) {
      const outros = (await D.itens.daAeronave(a.id)).filter(i => i.mapa === item.mapa && i.principal && i.id !== item.id);
      for (const o of outros) await D.itens.salvar(Object.assign(o, { principal: false }));
    }
    await D.itens.salvar(item);
    U.fecharDialogo();
    U.aviso(id ? 'Item salvo.' : 'Item cadastrado.');
    if (id && document.getElementById('folha').open) await AC.acoes.abrirItem({ dataset: { id } });
    await AC.redesenhar();
  };
  async function novoItem() {
    const at = exigirAeronaveAtual();
    const mapa = at.a.mapas.some(m => m.id === at.aba) ? at.aba : at.a.mapas[0].id;   // Histórico e Programa não são mapas
    const ultimo = at.itens.filter(i => i.mapa === mapa).sort((x, y) => y.ordem - x.ordem)[0];
    await formItem({ aeronaveId: at.a.id, mapa, situacao: 'controlado', secao: ultimo?.secao || '', grupo: ultimo?.grupo || '', tsnBase: null, efetuadoTsn: null }, at.a);
  }
  async function editarItem(el) {
    const it = await D.itens.obter(el.dataset.id);
    await formItem(it, await D.aeronaves.obter(it.aeronaveId));
  }
  async function excluirItem(el) {
    const it = await D.itens.obter(el.dataset.id);
    const ok = await U.confirmar({ titulo: 'Excluir este item?', texto: `<b>${esc(it.nome)}</b> e o histórico de cumprimentos dele saem do MICCA.`, botao: 'Excluir item', perigo: true });
    if (!ok) return;
    await D.itens.excluir(it.id);
    U.fecharFolha();
    U.aviso('Item excluído.', { acao: { rotulo: 'Desfazer', fn: async () => { await D.itens.salvarVarios([it]); U.aviso('Item restaurado.'); AC.redesenhar(); } } });
    await AC.redesenhar();
  }

  /* =================== AERONAVE (nova / editar) =================== */
  /* tempos = mostra TSN/CSN/TSO/CSO do componente (CTM); no MICCA eles vêm do item principal do mapa */
  function camposMapa(m, i, tempos, a) {
    const c = tempos ? (a && R.componente(a, m)) || m : {};
    const n = (k, rot, h) => campo(rot, `<input id="m${i}${k}" name="m${i}${k}" inputmode="${h ? 'decimal' : 'numeric'}" value="${tem(c[k]) ? (h ? R.fmtH(c[k]) : c[k]) : ''}" placeholder="—">`, 'c1');
    return `<div class="sep-form">${esc(m.nome)}</div>
      <input type="hidden" name="m${i}id" value="${esc(m.id)}">
      ${campo('Fabricante', `<input id="m${i}fab" name="m${i}fab" value="${esc(m.fabricante || '')}" placeholder="${m.tipo === 'motor' ? 'Ex.: Pratt & Whitney' : 'Ex.: Hartzell'}">`, 'c2')}
      ${campo('Modelo', `<input id="m${i}mod" name="m${i}mod" value="${esc(m.modelo || '')}">`, 'c2')}
      ${campo('S/N', `<input id="m${i}sn" name="m${i}sn" value="${esc(m.sn || '')}">`, 'c2')}
      ${tempos ? `${n('tsn', 'TSN', true)}${n('csn', 'CSN')}${n('tso', 'TSO', true)}${n('cso', 'CSO')}
      ${campo('Última revisão', `<input id="m${i}rev" name="m${i}rev" value="${esc(m.ultRev || '')}" placeholder="Data ou TSN">`, 'c2')}
      ${campo('Observação', `<input id="m${i}obs" name="m${i}obs" value="${esc(m.obs || '')}" placeholder="Ex.: TBO 3.600 h · HSI 1.800 h">`, 'c6')}` : ''}`;
  }
  async function formAeronave(a, copiarDe) {
    const novo = !a.id;
    const avs = await D.aeronaves.listar();
    const todos = await D.itens.todos();
    const ctx = ctxAtual();
    const contaItens = id => todos.filter(i => i.aeronaveId === id).length;
    const temPrincipal = m => todos.some(i => i.aeronaveId === a.id && i.mapa === m.id && i.principal);
    U.abrirDialogo(U.moldura({
      titulo: novo ? 'Nova aeronave' : `Editar ${esc(a.matricula)}`,
      sub: novo ? 'Copie a estrutura de uma aeronave do mesmo modelo e só preencha as datas — os ~150 itens já vêm prontos.' : a.origem === 'Planilha CTM' ? 'Dados da aeronave, dos motores e das hélices. Tempos dos motores e hélices valem para hoje.' : 'Dados do cabeçalho do MICCA.',
      form: 'aeronave', previa: 'aeronave',
      corpo: `<input type="hidden" name="id" value="${a.id || ''}"><div class="form-grade">
        ${campo('Matrícula', `<input id="av-mat" name="matricula" value="${esc(a.matricula || '')}" placeholder="PR-XXX" required style="text-transform:uppercase">`, 'c2')}
        ${campo('Fabricante', `<input id="av-fab" name="fabricante" value="${esc(a.fabricante || '')}" placeholder="Ex.: PIPER AIRCRAFT">`, 'c2')}
        ${campo('Modelo', `<input id="av-mod" name="modelo" value="${esc(a.modelo || '')}" placeholder="Ex.: PA-46R-350T">`, 'c2')}
        ${campo('S/N', `<input id="av-sn" name="sn" value="${esc(a.sn || '')}">`, 'c2')}
        ${campo('Ano de fabricação', `<input id="av-ano" name="ano" inputmode="numeric" value="${esc(a.ano || '')}">`, 'c2')}
        ${campo('Utilização média (h/mês)', `<input id="av-util" name="util" inputmode="decimal" value="${R.fmtH(a.utilMensal ?? 20)}">`, 'c2', 'Usada na previsão até os lançamentos de horas assumirem.')}
        ${campo('TSN da célula', `<input id="av-tsn" name="tsn" inputmode="decimal" value="${R.fmtH(a.tsn ?? 0)}">`, 'c2')}
        ${campo('Ciclos da célula (CSN)', `<input id="av-cic" name="ciclos" inputmode="numeric" value="${tem(a.ciclos) ? a.ciclos : ''}" placeholder="—">`, 'c2', 'Somam sozinhos com os pousos lançados.')}
        ${campo('TSO da célula', `<input id="av-tso" name="tso" inputmode="decimal" value="${R.fmtH(a.tso)}" placeholder="N/A">`, 'c2')}
        ${campo('Posição do TSN em', `<input id="av-pos" name="posicao" type="date" value="${a.posicaoData || ctx.ref}">`, 'c2')}
        ${campo('Manual de referência', `<input id="av-man" name="manual" value="${esc(a.manualRef || '')}" placeholder="Ex.: SM P/N 761-876">`, 'c2')}
        ${campo('Última revisão', `<input id="av-rev" name="revisao" type="date" value="${a.manualRev || ''}">`, 'c2')}
        ${novo ? `<div class="sep-form">Configuração e itens</div>
          <div class="campo c2"><span class="rot">Motores</span><div class="opcoes-radio"><label><input type="radio" name="motores" value="1" checked>Mono</label><label><input type="radio" name="motores" value="2">Bimotor</label></div></div>
          <label class="alternar c2" style="align-self:end;padding-bottom:10px;grid-column:span 2"><input type="checkbox" name="helice" checked>Possui hélice</label>
          ${campo('Copiar a estrutura de', `<select id="av-copiar" name="copiar">${opt('', 'Nenhuma — começar vazio', !copiarDe)}${avs.map(x => opt(x.id, `${x.matricula} (${x.modelo}) — ${contaItens(x.id)} itens`, x.id === copiarDe)).join('')}</select>`, 'c6', 'Copia nomenclatura, P/N, limites e aplicabilidade. N/S e datas de cumprimento ficam em branco para você preencher.')}
          <div id="av-mapas" class="form-grade" style="grid-column:1/-1"></div>`
        : a.mapas.filter(m => m.tipo === 'motor' || m.tipo === 'helice').map((m, i) => camposMapa(m, i, !temPrincipal(m), a)).join('')}
      </div>`,
      rodape: `${!novo ? `<button type="button" class="botao perigo esq" data-acao="excluirAeronave" data-id="${a.id}">${ic('lixo')}Excluir aeronave</button>` : ''}<button type="button" class="botao" data-acao="fecharDialogo">Cancelar</button><button type="submit" class="botao primario">${ic('ok')}${novo ? 'Cadastrar aeronave' : 'Salvar'}</button>`
    }), 'largo');
  }
  function mapasNovos(f) {
    const n = Number(f.elements.motores?.value || 1), hel = marcado(f, 'helice');
    const mapas = [{ id: 'celula', tipo: 'celula', nome: 'Célula' }];
    if (n === 1) mapas.push({ id: 'motor', tipo: 'motor', nome: 'Motor' });
    else mapas.push({ id: 'motor-e', tipo: 'motor', nome: 'Motor esquerdo' }, { id: 'motor-d', tipo: 'motor', nome: 'Motor direito' });
    if (hel) {
      if (n === 1) mapas.push({ id: 'helice', tipo: 'helice', nome: 'Hélice' });
      else mapas.push({ id: 'helice-e', tipo: 'helice', nome: 'Hélice esquerda' }, { id: 'helice-d', tipo: 'helice', nome: 'Hélice direita' });
    }
    return mapas;
  }
  AC.previas.aeronave = f => {
    const box = document.getElementById('av-mapas');
    if (!box) return;
    const mapas = mapasNovos(f).filter(m => m.tipo !== 'celula');
    const chaveAtual = mapas.map(m => m.id).join();
    if (box.dataset.chave === chaveAtual) return;
    const guardados = {};
    box.querySelectorAll('input').forEach(i => { guardados[i.name] = i.value; });
    box.dataset.chave = chaveAtual;
    box.innerHTML = mapas.map((m, i) => camposMapa(m, i, true)).join('');
    box.querySelectorAll('input').forEach(i => { if (guardados[i.name] && i.type !== 'hidden') i.value = guardados[i.name]; });
  };
  AC.forms.aeronave = async f => {
    const id = val(f, 'id');
    const antigo = id ? await D.aeronaves.obter(id) : null;
    const matricula = val(f, 'matricula').toUpperCase();
    if (!/^[A-Z0-9]{1,3}-?[A-Z0-9]{2,5}$/.test(matricula)) throw new Error('Informe a matrícula no formato PR-XXX.');
    const tsn = R.lerNumero(val(f, 'tsn'));
    if (tsn === null || tsn < 0) throw new Error('Informe o TSN da célula (pode ser 0,0).');
    const cicTxt = val(f, 'ciclos'), cic = cicTxt ? R.lerNumero(cicTxt) : null;
    if (cicTxt && (cic === null || cic < 0)) throw new Error('Os ciclos da célula precisam ser um número inteiro.');
    const ciclos = cic === null ? null : Math.round(cic);
    const mapas = antigo ? antigo.mapas.map(m => Object.assign({}, m)) : mapasNovos(f);
    mapas.forEach(m => {
      const i = [...f.querySelectorAll('input[name$="id"]')].find(x => /^m\d+id$/.test(x.name) && x.value === m.id);
      if (!i) return;
      const k = i.name.replace('id', '');
      m.fabricante = val(f, k + 'fab'); m.modelo = val(f, k + 'mod'); m.sn = val(f, k + 'sn');
      if (!f.elements[k + 'tsn']) return;
      /* os tempos digitados valem "hoje": gravam junto com a posição atual da célula */
      for (const [c, h] of [['tsn', 1], ['csn', 0], ['tso', 1], ['cso', 0]]) {
        const t = val(f, k + c), v = t ? R.lerNumero(t) : null;
        if (t && (v === null || v < 0)) throw new Error(`${m.nome}: valor inválido em ${c.toUpperCase()} ("${t}").`);
        m[c] = v === null ? null : h ? Math.round(v * 10) / 10 : Math.round(v);
      }
      m.refTsn = tsn; m.refCiclos = ciclos;
      m.ultRev = val(f, k + 'rev'); m.obs = val(f, k + 'obs');
    });
    const a = Object.assign({}, antigo || { ciclos: null, demo: false }, {
      id: id || undefined, matricula, fabricante: val(f, 'fabricante').toUpperCase(), modelo: val(f, 'modelo').toUpperCase(), sn: val(f, 'sn'),
      ano: R.lerNumero(val(f, 'ano')) || '', tsn, tso: R.lerNumero(val(f, 'tso')), posicaoData: val(f, 'posicao') || ctxAtual().ref,
      utilMensal: R.lerNumero(val(f, 'util')) ?? 0, manualRef: val(f, 'manual'), manualRev: val(f, 'revisao') || '', mapas, ciclos
    });
    const salvo = await D.aeronaves.salvar(a);
    const itensAv = await D.itens.daAeronave(salvo.id);
    const sincronizar = [];
    /* mantém o item principal (Motor, Hélice) com o modelo e S/N do cabeçalho */
    for (const m of mapas) {
      const p = itensAv.find(i => i.mapa === m.id && i.principal);
      if (p && (p.pn !== m.modelo || p.ns !== m.sn)) sincronizar.push(Object.assign({}, p, { pn: m.modelo || p.pn, ns: m.sn || p.ns }));
    }
    const copiar = !antigo && val(f, 'copiar');
    let copiados = 0;
    if (copiar) {
      const base = await D.itens.daAeronave(copiar);
      const baseAv = await D.aeronaves.obter(copiar);
      for (const b of base) {
        const tipo = baseAv.mapas.find(m => m.id === b.mapa)?.tipo || 'celula';
        const alvos = mapas.filter(m => m.tipo === tipo);
        for (const alvo of alvos) {
          const novo = Object.assign({}, b, {
            id: undefined, aeronaveId: salvo.id, mapa: alvo.id, ns: '', efetuadoData: null, efetuadoMes: false, efetuadoTsn: null,
            tsnBase: b.tsnBase === 'IGN' ? 'IGN' : null
          });
          if (b.principal) { novo.pn = alvo.modelo || b.pn; novo.ns = alvo.sn || ''; }
          if (b.validade) novo.validade = null;
          if (b.situacao === 'controlado' && b.tsoNovo && b.efetuadoTsn === 0 && !b.efetuadoData) { novo.efetuadoTsn = 0; novo.tsnBase = 0; } // estrutura original de fábrica
          sincronizar.push(novo); copiados++;
        }
      }
    }
    if (sincronizar.length) await D.itens.salvarVarios(sincronizar);
    U.fecharDialogo();
    if (antigo) { U.aviso('Aeronave salva.'); await AC.redesenhar(); }
    else {
      U.aviso(copiados ? `${salvo.matricula} cadastrada com ${copiados} itens. Agora é só registrar os cumprimentos.` : `${salvo.matricula} cadastrada.`);
      location.hash = `#/aeronave/${salvo.id}`;
    }
  };
  async function excluirAeronave(el) {
    const a = await D.aeronaves.obter(el.dataset.id);
    const n = (await D.itens.daAeronave(a.id)).length;
    const ok = await U.confirmar({ titulo: `Excluir ${a.matricula}?`, texto: `A aeronave, os ${n} itens do MICCA, as horas lançadas e o histórico saem do sistema. Isso não pode ser desfeito — exporte um backup antes, se precisar.`, botao: 'Excluir aeronave', perigo: true });
    if (!ok) return;
    await D.aeronaves.excluir(a.id);
    U.fecharDialogo();
    U.aviso(`${a.matricula} excluída.`);
    location.hash = '#/frota';
  }

  /* =================== PLANILHA =================== */
  async function exportarCsv() {
    const at = exigirAeronaveAtual();
    const mapa = at.a.mapas.some(m => m.id === at.aba) ? at.aba : at.a.mapas[0].id;   // Histórico e Programa não são mapas
    const ctx = ctxAtual();
    const txt = AC.planilha.exportarMapa(at.a, at.itens, mapa, ctx, at.s.util.porDia);
    const nome = at.a.mapas.find(m => m.id === mapa).nome;
    U.baixar(`MICCA-${at.a.matricula}-${nome}.csv`.replace(/\s+/g, '-'), txt, 'text/csv;charset=utf-8');
    U.aviso(`Mapa ${nome} exportado. O mesmo arquivo serve de modelo para importar.`);
  }
  /* ---- importar planilha: 1) escolher o arquivo  2) conferir  3) aplicar (só aí grava) ----
     Duas entradas: dentro de uma aeronave (importarCsv) ou a frota inteira pelo Painel (importarFrota). */
  let imp = null;
  const ST_IMP = { novo: 'Novo', atualiza: 'Atualiza', igual: 'Igual', repetida: 'Repetida' };
  const MAPAS_FROTA = [['celula', 'Célula', 'celula'], ['motor', 'Motor', 'motor'], ['helice', 'Hélice', 'helice']];
  const LIMITE_LINHAS = 400;   // acima disso a tabela pede para filtrar (frota com milhares de itens)
  const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const juntar = p => (p.length > 1 ? p.slice(0, -1).join(', ') + ' e ' + p[p.length - 1] : p[0] || '');

  function escolherArquivo({ titulo, sub, dica, abrir }) {
    imp = null;
    U.abrirDialogo(U.moldura({
      titulo, sub,
      corpo: `<label class="soltar" for="im-arq">${ic('subir')}<b>Escolher planilha</b>
          <span>Excel (.xlsx) ou CSV. Colunas com outros nomes (Part Number, Descrição, Serial…) são reconhecidas sozinhas.</span>
          <input id="im-arq" type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
        <p class="dica-imp">${dica}</p>`,
      rodape: `<button type="button" class="botao" data-acao="fecharDialogo">Cancelar</button>`
    }), 'estreito');
    const inp = document.getElementById('im-arq');
    inp.addEventListener('change', async () => {
      const arq = inp.files[0];
      if (!arq) return;
      try { await abrir(arq); }
      catch (e) { console.error(e); U.aviso(e.message || 'Não foi possível ler a planilha.', { tipo: 'erro' }); inp.value = ''; }
    });
  }
  function importarCsv() {
    const at = exigirAeronaveAtual();
    const mapa = at.a.mapas.some(m => m.id === at.aba) ? at.aba : at.a.mapas[0].id;   // Histórico e Programa não são mapas
    escolherArquivo({
      titulo: 'Importar planilha', sub: `Para ${esc(at.a.matricula)}. Você confere tudo antes de gravar.`,
      dica: 'Dica: o arquivo de “Exportar” é o modelo completo. Planilha com várias abas (Célula, Motor, Hélice) entra de uma vez. A planilha CTM (Resumo + abas de Célula, Motores, Hélices e ADs) é reconhecida sozinha.',
      abrir: arq => abrirConferencia(arq, at.a.id, mapa)
    });
  }
  function importarFrota() {
    escolherArquivo({
      titulo: 'Importar frota', sub: 'Itens de várias aeronaves numa planilha só, separados pela coluna Matrícula. Você confere tudo antes de gravar.',
      dica: 'Planilha CTM (Resumo + abas de Célula, Motores, Hélices e ADs) é reconhecida sozinha: cria a aeronave bimotor com motores, hélices e a aba Programa. Nas outras, aeronave que ainda não existe é criada junto (monomotor: Célula, Motor e Hélice — bimotor, cadastre antes). Uma aba “Aeronaves” com Matrícula, Modelo, TSN e Data da posição já preenche os dados delas; sem ela, você informa na conferência.',
      abrir: arq => abrirConferencia(arq, null, 'celula')
    });
  }

  async function abrirConferencia(arq, avId, mapaPadrao) {
    const P = AC.planilha, frota = !avId;
    const a = frota ? null : await D.aeronaves.obter(avId);
    let abas = (await P.abrir(arq)).filter(x => x.linhas.some(l => l.some(c => String(c ?? '').trim())));
    if (!abas.length) throw new Error('A planilha está vazia.');
    if (AC.ctm && AC.ctm.reconhecer(abas)) return abrirCtm(arq, abas, a);
    const dadosAv = new Map();
    let abaAv = null;
    if (frota) {
      abas = abas.filter(x => {
        const lista = P.lerAeronaves(x.linhas);
        if (!lista) return true;
        abaAv = x.nome; lista.forEach(r => dadosAv.set(P.chave(r.matricula), r));
        return false;
      });
      if (!abas.length) throw new Error('Achei só a lista de aeronaves — faltam as abas com os itens.');
    }
    const opcoesMapa = frota ? MAPAS_FROTA : a.mapas.map(m => [m.id, m.nome, m.tipo]);
    const pelaAba = nome => { const k = semAcento(nome); return (opcoesMapa.find(([, rot, tipo]) => k.includes(semAcento(rot))) || opcoesMapa.find(([, , tipo]) => k.includes(tipo)) || [])[0]; };
    imp = {
      frota, arquivo: arq.name, a, todas: frota ? await D.aeronaves.listar() : [a], novas: new Map(), dadosAv, abaAv, opcoesMapa,
      filtro: 'todos', filtroAv: '', desmarcados: new Set(), utilPor: {}, lancs: await D.lancamentos.todos(),
      existentes: JSON.parse(JSON.stringify(frota ? await D.itens.todos() : await D.itens.daAeronave(a.id))),
      abas: abas.map(x => ({ nome: x.nome, linhas: x.linhas, mapa: (abas.length > 1 && pelaAba(x.nome)) || mapaPadrao, campos: null }))
    };
    recalcular();
    desenharConferencia(true);
  }
  /* ---- planilha CTM (Resumo + abas de itens + abas de consulta): uma aeronave inteira de uma vez.
     A aeronave sai do Resumo: a cadastrada com a mesma matrícula é atualizada (só completa o que está vazio,
     o TSN dela não muda); se não existe, é criada ao aplicar. As abas de consulta viram a aba Programa. ---- */
  const PRESENTES_CTM = new Set(['mapa', 'secao', 'grupo', 'nome', 'pn', 'ns', 'tboData', 'tboHoras', 'tboCiclos', 'efetuadoData', 'efetuadoTsn', 'efetuadoCiclos', 'situacao', 'obs', 'base', 'extra']);
  const vazioC = v => v === null || v === undefined || v === '';
  async function abrirCtm(arq, abas, aAtual) {
    const P = AC.planilha, ctx = ctxAtual();
    const lido = AC.ctm.ler(abas);
    const mat = P.normalizarMatricula(lido.aeronave.matricula || '');
    if (!mat) throw new Error('Não achei a matrícula no Resumo da planilha CTM.');
    if (aAtual && P.chave(aAtual.matricula) !== P.chave(mat)) throw new Error(`Esta planilha é da ${mat}, não da ${aAtual.matricula}. Importe pelo Painel (Importar frota) ou abra a ${mat}.`);
    const cadastrada = aAtual || (await D.aeronaves.listar()).find(x => P.chave(x.matricula) === P.chave(mat));
    let alvo, antes = null, mudouAv = false;
    if (!cadastrada) {
      alvo = Object.assign({ id: D.novoId(), demo: false }, lido.aeronave, { matricula: mat, posicaoData: lido.aeronave.posicaoData || ctx.ref, tsn: lido.aeronave.tsn ?? 0 });
    } else {
      antes = JSON.parse(JSON.stringify(cadastrada));
      alvo = JSON.parse(JSON.stringify(cadastrada));
      for (const k of ['fabricante', 'modelo', 'sn', 'ano', 'manualRef']) if (vazioC(alvo[k]) && !vazioC(lido.aeronave[k])) { alvo[k] = lido.aeronave[k]; mudouAv = true; }
      if (vazioC(alvo.ciclos) && !vazioC(lido.aeronave.ciclos) && Number(alvo.tsn) === Number(lido.aeronave.tsn)) { alvo.ciclos = lido.aeronave.ciclos; mudouAv = true; }
      for (const m of lido.aeronave.mapas) {
        const ex = alvo.mapas.find(x => x.id === m.id);
        if (!ex) { alvo.mapas.push(m); mudouAv = true; continue; }
        if (m.tipo !== 'motor' && m.tipo !== 'helice') continue;
        for (const k of ['fabricante', 'modelo', 'sn', 'ultRev', 'obs']) if (vazioC(ex[k]) && !vazioC(m[k])) { ex[k] = m[k]; mudouAv = true; }
        const tempos = ['tsn', 'csn', 'tso', 'cso'];
        if (tempos.every(k => vazioC(ex[k])) && tempos.some(k => !vazioC(m[k]))) { tempos.forEach(k => { ex[k] = m[k]; }); ex.refTsn = m.refTsn; ex.refCiclos = m.refCiclos; mudouAv = true; }
      }
      if (lido.tabelas.length && JSON.stringify(alvo.tabelas || []) !== JSON.stringify(lido.tabelas)) { alvo.tabelas = lido.tabelas; mudouAv = true; }
    }
    imp = {
      frota: false, arquivo: arq.name, a: alvo, todas: cadastrada ? [alvo] : [], novas: cadastrada ? new Map() : new Map([[P.chave(mat), alvo]]),
      dadosAv: new Map(), abaAv: null, opcoesMapa: [], abas: [],
      filtro: 'todos', filtroAv: '', desmarcados: new Set(), utilPor: {}, lancs: await D.lancamentos.todos(),
      existentes: cadastrada ? JSON.parse(JSON.stringify(await D.itens.daAeronave(cadastrada.id))) : [],
      ctm: { lido, nova: !cadastrada, antes, mudouAv }
    };
    recalcular();
    desenharConferencia(true);
  }
  function quadroCtm() {
    const c = imp.ctm, nT = c.lido.tabelas.length;
    return `<div class="cf-abas"><div class="cf-aba cf-ctm">
      <div class="cf-aba-cab"><b>Planilha CTM · ${esc(imp.a.matricula)}</b><span>${esc([imp.a.fabricante, imp.a.modelo, imp.a.sn && 'S/N ' + imp.a.sn].filter(Boolean).join(' · '))}</span></div>
      <ul class="cf-ctm-lista">${c.lido.abas.map(x => `<li><b>${esc(x.nome)}</b><span>${esc(x.destino)}</span>${x.n ? `<em>${plural(x.n, 'item', 'itens')}</em>` : ''}</li>`).join('')}</ul>
      <p class="cf-ctm-nota">${c.nova ? `A ${esc(imp.a.matricula)} ainda não existe: é criada ao aplicar, com motores, hélices${nT ? ' e a aba Programa' : ''}.`
        : `Dados da aeronave, motores e hélices: só completa o que está vazio — o TSN e os ciclos lançados não mudam.${nT ? ` A aba Programa é ${(c.antes.tabelas || []).length ? 'substituída pela' : 'preenchida com a'} da planilha (${plural(nT, 'tabela', 'tabelas')}).` : ''}`}</p>
    </div></div>`;
  }
  /* importar frota: matrícula da linha → aeronave cadastrada, ou nova (só é criada ao aplicar) */
  function aeronaveDaLinha(txt) {
    const P = AC.planilha, m = P.normalizarMatricula(txt);
    if (!m) return null;
    const k = P.chave(m);
    const ex = imp.todas.find(x => P.chave(x.matricula) === k);
    if (ex) return ex;
    if (!imp.novas.has(k)) {
      const d = imp.dadosAv.get(k) || {};
      imp.novas.set(k, {
        id: D.novoId(), matricula: m, fabricante: d.fabricante || '', modelo: d.modelo || '', sn: d.sn || '', ano: d.ano || null,
        tsn: d.tsn ?? null, tso: null, posicaoData: d.posicaoData || null, utilMensal: 20, ciclos: null,
        mapas: MAPAS_FROTA.map(([id, nome, tipo]) => ({ id, tipo, nome }))
      });
    }
    return imp.novas.get(k);
  }
  const aeronaveDe = id => imp.todas.find(x => x.id === id) || [...imp.novas.values()].find(x => x.id === id);
  const semPosicao = a => a.tsn === null || a.tsn === undefined || !a.posicaoData;

  function recalcular() {
    if (imp.ctm) {
      imp.erros = imp.ctm.lido.avisos.slice();
      const entrada = imp.ctm.lido.itens.map(x => ({ it: Object.assign({}, x.it, { aeronaveId: imp.a.id }), linha: x.linha, aba: x.aba, presentes: PRESENTES_CTM }));
      imp.linhas = AC.planilha.conferir(entrada, imp.existentes);
      return;
    }
    const entrada = [];
    imp.erros = [];
    imp.abas.forEach(ab => {
      ab.res = null;
      if (!ab.mapa) return;   // "Não importar"
      const res = AC.planilha.interpretar(ab.linhas, imp.frota ? aeronaveDaLinha : imp.a, ab.mapa, ab.campos);
      ab.res = res; ab.campos = res.campos;
      res.itens.forEach(x => entrada.push({ it: x.it, linha: x.linha, aba: ab.nome, presentes: res.presentes }));
      res.erros.forEach(e => imp.erros.push(imp.abas.length > 1 ? `${ab.nome} · ${e}` : e));
    });
    imp.linhas = AC.planilha.conferir(entrada, imp.existentes);
  }
  const aplicaveis = () => imp.linhas.filter(l => (l.status === 'novo' || l.status === 'atualiza') && !imp.desmarcados.has(l.chave));
  const fmtValor = (campo, v) => {
    if (v === null || v === undefined || v === '') return '—';
    if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
    if (campo === 'situacao') return AC.planilha.SIT_TXT[v] || v;
    if (campo === 'refMapa') return AC.planilha.TIPO_TXT[v] || v;
    if (campo === 'base') return (AC.ctm && AC.ctm.MAPAS.find(m => m.id === v)?.nome) || v;
    if (campo === 'tboCiclos' || campo === 'efetuadoCiclos') return R.fmtInt(Number(v));
    if (typeof v === 'object') return [v.ref, v.servico, v.recorrente && 'limite inicial'].filter(Boolean).join(' · ') || 'referências';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return R.fmtData(v);
    if (typeof v === 'number') return R.fmtH(v);
    if (/^\d+[dma]$/.test(v)) return R.intervaloTxt(R.lerIntervalo(v));
    return String(v);
  };
  function controleTxt(it, a) {
    const p = [];
    if (it.tboHoras !== null && it.tboHoras !== undefined) p.push(`TBO ${R.fmtH(it.tboHoras)} h`);
    if (tem(it.tboCiclos)) p.push(`TBO ${R.fmtInt(Number(it.tboCiclos))} ciclos`);
    if (it.tboData) p.push(`TBO ${R.intervaloTxt(R.lerIntervalo(it.tboData))}`);
    if (it.tlvHoras !== null && it.tlvHoras !== undefined) p.push(`TLV ${R.fmtH(it.tlvHoras)} h`);
    if (it.tlvData) p.push(`TLV ${R.intervaloTxt(R.lerIntervalo(it.tlvData))}`);
    if (it.validade) p.push(`Validade ${R.fmtData(it.validade, it.validadeMes)}`);
    if (p.length && a && R.nomeBase(a, it.base)) p.push(`conta no ${R.nomeBase(a, it.base)}`);
    return p.join(' · ') || (it.situacao === 'oc' ? 'Sob condição' : it.situacao === 'na' ? 'N/A' : '—');
  }
  function linhaConferencia(l, ctx) {
    const it = l.it, a = aeronaveDe(it.aeronaveId);
    const mapa = a.mapas.find(m => m.id === it.mapa)?.nome || it.mapa;
    let venc = '—', etiq = '';
    if (semPosicao(a)) venc = 'informe TSN e posição da aeronave';
    else {
      if (!(a.id in imp.utilPor)) imp.utilPor[a.id] = R.utilizacaoDia(a, imp.lancs, ctx.ref).porDia;
      const r = R.calcular(it, a, ctx, imp.utilPor[a.id]);
      venc = [r.vencData ? R.fmtData(r.vencData) : '', r.vencTsn !== null ? `${R.fmtH(r.vencTsn)} h` : '', r.vencCiclos !== null ? `${R.fmtInt(r.vencCiclos)} ciclos` : ''].filter(Boolean).join(' · ') || '—';
      etiq = U.etiqueta(r.situacao);
    }
    const pode = l.status === 'novo' || l.status === 'atualiza';
    const mud = l.mud.length ? `<ul class="cf-mud">${l.mud.slice(0, 4).map(m => `<li>${esc(m.rotulo)}: <s>${esc(fmtValor(m.campo, m.de))}</s> → <b>${esc(fmtValor(m.campo, m.para))}</b></li>`).join('')}${l.mud.length > 4 ? `<li>e mais ${l.mud.length - 4} campos</li>` : ''}</ul>` : '';
    return `<tr class="cf-${l.status}">
      <td class="cf-marca">${pode ? `<input type="checkbox" data-cf-marca="${esc(l.chave)}"${imp.desmarcados.has(l.chave) ? '' : ' checked'} aria-label="Aplicar ${esc(it.nome)}">` : ''}</td>
      <td><span class="cf-selo cf-${l.status}">${ST_IMP[l.status]}</span><small class="cf-lin">linha ${l.linha}</small></td>
      <td><b class="cf-nome">${esc(it.nome)}</b><small>${esc([imp.frota ? a.matricula : '', mapa, it.secao, it.grupo].filter(Boolean).join(' · '))}</small>${mud}</td>
      <td class="cf-pn">${esc(it.pn || '—')}<small>${it.ns ? 'N/S ' + esc(it.ns) : ''}</small></td>
      <td>${esc(controleTxt(it, a))}</td>
      <td><span class="cf-venc">${esc(venc)}</span>${etiq}</td>
    </tr>`;
  }
  /* importar frota: quadro com as aeronaves da planilha; as novas pedem TSN e data da posição */
  function quadroAeronaves(porAv) {
    const novaK = new Map([...imp.novas].map(([k, x]) => [x.id, k]));
    const lista = [...imp.todas, ...imp.novas.values()].filter(x => porAv[x.id]).sort((x, y) => x.matricula.localeCompare(y.matricula));
    const nNovas = lista.filter(x => novaK.has(x.id)).length;
    const cartao = x => {
      const k = novaK.get(x.id), linhas = plural(porAv[x.id], 'linha', 'linhas');
      if (!k) return `<div class="cf-av"><div class="cf-av-cab"><b>${esc(x.matricula)}</b><span class="cf-selo cf-igual">Cadastrada</span></div>
        <small>${esc(x.modelo || '')}${x.modelo ? ' · ' : ''}TSN ${R.fmtH(x.tsn)} h · ${linhas}</small></div>`;
      const campoAv = (rot, campo, valor, extra) => `<label>${rot}<input data-cf-nova="${esc(k)}" data-campo="${campo}" value="${esc(valor ?? '')}"${extra || ''}></label>`;
      return `<div class="cf-av nova${semPosicao(x) ? ' falta' : ''}"><div class="cf-av-cab"><b>${esc(x.matricula)}</b><span class="cf-selo cf-novo">Nova</span><small>${linhas}</small></div>
        <div class="cf-av-campos">${campoAv('Modelo', 'modelo', x.modelo, ' placeholder="ex.: PA-46R-350T"')}
          ${campoAv('TSN da célula', 'tsn', x.tsn === null ? '' : R.fmtH(x.tsn), ' inputmode="decimal" placeholder="0,0"')}
          ${campoAv('Posição em', 'posicaoData', x.posicaoData, ' type="date"')}</div></div>`;
    };
    return `<div class="cf-avs"><div class="cf-avs-cab"><b>Aeronaves</b><span>${plural(lista.length, 'aeronave', 'aeronaves')} na planilha${nNovas ? ` · ${plural(nNovas, 'nova', 'novas')} (precisam de TSN e data da posição)` : ''}${imp.abaAv ? ` · dados lidos da aba “${esc(imp.abaAv)}”` : ''}</span></div>
      <div class="cf-avs-lista">${lista.map(cartao).join('')}</div></div>`;
  }
  function desenharConferencia(primeira) {
    const L = imp.linhas, ctx = ctxAtual();
    const n = { novo: 0, atualiza: 0, igual: 0, repetida: 0 }, porAv = {};
    L.forEach(l => { n[l.status]++; if (l.status !== 'repetida') porAv[l.it.aeronaveId] = (porAv[l.it.aeronaveId] || 0) + 1; });
    const nProb = imp.erros.length + n.repetida;
    const f = imp.filtro;
    const vis = (f === 'todos' ? L.filter(l => l.status !== 'repetida') : L.filter(l => l.status === f)).filter(l => !imp.filtroAv || l.it.aeronaveId === imp.filtroAv);
    const seg = (v, rot, q, cls) => `<button type="button" data-cf-filtro="${v}" aria-pressed="${f === v}">${rot}<span class="n${cls ? ' ' + cls : ''}">${q}</span></button>`;
    const abas = imp.abas.map((ab, i) => {
      const reconh = (ab.campos || []).filter(Boolean).length, total = (ab.res?.titulos || ab.linhas[0] || []).length;
      const semNome = ab.res && !ab.campos.includes('nomenclatura');
      return `<div class="cf-aba">
        <div class="cf-aba-cab"><b>${esc(ab.nome)}</b><span>${ab.res ? plural(ab.res.linhasLidas, 'linha', 'linhas') : 'fora da importação'}</span>
          <label>Mapa <select data-cf-aba="${i}">${imp.opcoesMapa.map(([id, rot]) => opt(id, rot, id === ab.mapa)).join('')}${imp.abas.length > 1 ? opt('', 'Não importar esta aba', !ab.mapa) : ''}</select></label></div>
        ${ab.res ? `<details${semNome ? ' open' : ''}><summary>Colunas: ${reconh} reconhecidas${total - reconh > 0 ? `, ${total - reconh} ignoradas` : ''} <em>conferir ou corrigir</em></summary>
          <div class="cf-colunas">${ab.res.titulos.map((t, j) => `<label><span>${esc(String(t).trim() || 'Coluna ' + (j + 1))}</span>
            <select data-cf-aba="${i}" data-cf-col="${j}">${opt('', 'Ignorar', !ab.campos[j])}${AC.planilha.CAMPOS.map(([k, rot]) => opt(k, rot, ab.campos[j] === k)).join('')}</select></label>`).join('')}</div></details>` : ''}
      </div>`;
    }).join('');
    const filtroAv = imp.frota && Object.keys(porAv).length > 1 ? `<select class="cf-filtro-av" data-cf-filtro-av aria-label="Filtrar por aeronave">${opt('', 'Todas as aeronaves', !imp.filtroAv)}${Object.keys(porAv).map(aeronaveDe).sort((x, y) => x.matricula.localeCompare(y.matricula)).map(x => opt(x.id, `${x.matricula} (${porAv[x.id]})`, imp.filtroAv === x.id)).join('')}</select>` : '';
    const corpoTabela = f === 'problemas'
      ? `<ul class="cf-problemas">${imp.erros.map(e => `<li>${ic('alerta')}${esc(e)}</li>`).join('')}${L.filter(l => l.status === 'repetida').map(l => `<li>${ic('alerta')}${imp.ctm || imp.abas.length > 1 ? esc(l.aba) + ' · ' : ''}Linha ${l.linha}: ${esc(l.it.nome)} repete a linha ${l.igualA} (mesmo nome, P/N e N/S) — fica de fora.</li>`).join('')}${nProb ? '' : '<li class="ok">Nenhum problema encontrado.</li>'}</ul>`
      : vis.length ? `<div class="cf-rolagem"><table class="cf-tabela"><thead><tr><th class="cf-marca">${vis.some(l => l.status === 'novo' || l.status === 'atualiza') ? `<input type="checkbox" data-cf-todos aria-label="Marcar todos" checked>` : ''}</th><th>Importação</th><th>Item</th><th>P/N · N/S</th><th>Controle</th><th>Vencimento</th></tr></thead>
          <tbody>${vis.slice(0, LIMITE_LINHAS).map(l => linhaConferencia(l, ctx)).join('')}</tbody></table></div>
          ${vis.length > LIMITE_LINHAS ? `<p class="cf-mais">Mostrando ${LIMITE_LINHAS} de ${vis.length} linhas — ${imp.frota ? 'escolha uma aeronave ou um filtro' : 'use os filtros'} para ver o resto. Todas entram ao aplicar.</p>` : ''}`
        : `<div class="vazio-bloco"><strong>Nada aqui</strong>Nenhuma linha neste filtro.</div>`;
    const qtd = aplicaveis().length;
    const html = U.moldura({
      titulo: imp.frota ? 'Conferir importação da frota' : imp.ctm ? 'Conferir planilha CTM' : 'Conferir importação',
      sub: `${esc(imp.arquivo)} → ${imp.frota ? plural(Object.keys(porAv).length, 'aeronave', 'aeronaves') : esc(imp.a.matricula)}. Nada foi gravado ainda: confira e aplique.`, form: 'conferencia',
      corpo: `${imp.frota || (imp.ctm && imp.ctm.nova) ? quadroAeronaves(porAv) : ''}${imp.ctm ? quadroCtm() : `<div class="cf-abas">${abas}</div>`}
        <div class="cf-filtros"><div class="segmentos" role="group" aria-label="Filtrar linhas">${seg('todos', 'Todos', n.novo + n.atualiza + n.igual)}${seg('novo', 'Novos', n.novo)}${seg('atualiza', 'Atualizam', n.atualiza)}${seg('igual', 'Iguais', n.igual)}${seg('problemas', 'Problemas', nProb, nProb ? 'n-venc' : '')}</div>${filtroAv}</div>
        ${corpoTabela}`,
      rodape: `<span class="esq cf-nota">${imp.frota || (imp.ctm && imp.ctm.nova) ? 'Aeronaves novas e itens são gravados juntos ao aplicar.' : 'Itens iguais não mudam nada. Os que já existem mantêm o histórico.'}</span>
        <button type="button" class="botao" data-acao="fecharDialogo">Cancelar</button>
        <button type="submit" class="botao primario" id="cf-aplicar"${qtd ? '' : ' disabled'}>${ic('ok')}Aplicar ${plural(qtd, 'item', 'itens')}</button>`
    });
    const dlg = document.getElementById('dlg');
    const rol = dlg.querySelector('.dlg-corpo')?.scrollTop || 0;
    if (primeira || !dlg.open) U.abrirDialogo(html, 'enorme'); else dlg.innerHTML = html;
    if (!primeira) dlg.querySelector('.dlg-corpo').scrollTop = rol;
    ligarConferencia(dlg.querySelector('form'));
  }
  function ligarConferencia(form) {
    const contar = () => { const q = aplicaveis().length, b = form.querySelector('#cf-aplicar'); b.disabled = !q; b.lastChild.textContent = `Aplicar ${plural(q, 'item', 'itens')}`; };
    form.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.cfMarca !== undefined) { if (t.checked) imp.desmarcados.delete(t.dataset.cfMarca); else imp.desmarcados.add(t.dataset.cfMarca); contar(); return; }
      if (t.dataset.cfTodos !== undefined) {
        form.querySelectorAll('[data-cf-marca]').forEach(c => { c.checked = t.checked; if (t.checked) imp.desmarcados.delete(c.dataset.cfMarca); else imp.desmarcados.add(c.dataset.cfMarca); });
        contar(); return;
      }
      if (t.dataset.cfFiltroAv !== undefined) { imp.filtroAv = t.value; desenharConferencia(); return; }
      if (t.dataset.cfNova !== undefined) {
        const av = imp.novas.get(t.dataset.cfNova), campo = t.dataset.campo;
        av[campo] = campo === 'tsn' ? R.lerNumero(t.value) : campo === 'modelo' ? t.value.trim().toUpperCase() : (t.value || null);
        recalcular(); desenharConferencia(); return;
      }
      if (t.dataset.cfAba !== undefined) {
        const ab = imp.abas[+t.dataset.cfAba];
        if (t.dataset.cfCol !== undefined) ab.campos[+t.dataset.cfCol] = t.value; else ab.mapa = t.value;
        recalcular(); desenharConferencia();
      }
    });
    form.addEventListener('click', e => {
      const b = e.target.closest('[data-cf-filtro]');
      if (b) { imp.filtro = b.dataset.cfFiltro; desenharConferencia(); }
    });
  }
  AC.forms.conferencia = async () => {
    const escolhidas = aplicaveis();
    if (!escolhidas.length) throw new Error('Nada para aplicar: marque ao menos um item novo ou que atualiza.');
    const usadas = new Set(escolhidas.map(l => l.it.aeronaveId));
    const novas = [...imp.novas.values()].filter(x => usadas.has(x.id));
    const faltam = novas.filter(x => semPosicao(x) || x.tsn < 0);
    if (faltam.length) throw new Error(`Informe o TSN da célula e a data da posição de ${juntar(faltam.map(x => x.matricula))} (quadro Aeronaves, no alto).`);
    const ordem = {}, chaveOrdem = i => `${i.aeronaveId}|${i.mapa}`;
    imp.existentes.forEach(i => { ordem[chaveOrdem(i)] = Math.max(ordem[chaveOrdem(i)] || 0, i.ordem || 0); });
    const novos = [], atualizados = [], antes = [], saem = [];   // saem = cumprimentos que a planilha substituiu por um mais novo: vão para o histórico
    for (const l of escolhidas) {
      const c = l.status !== 'novo' && R.cumprimentoSubstituido(l.antes, l.it, await D.cumprimentos.doItem(l.antes.id));
      if (c) saem.push(c);
    }
    escolhidas.forEach(l => {
      if (l.status === 'novo') { const k = chaveOrdem(l.it); ordem[k] = (ordem[k] || 0) + 10; novos.push(Object.assign({}, l.it, { id: D.novoId(), ordem: ordem[k] })); }
      else { atualizados.push(l.it); antes.push(l.antes); }
    });
    if (novas.length) await D.aeronaves.salvarVarias(novas);   // ids fixos: se os itens falharem, aplicar de novo não duplica
    let ctm = null;
    if (imp.ctm && !imp.ctm.nova && imp.ctm.mudouAv) {
      /* parte do registro de agora (horas lançadas durante a conferência não se perdem) e só traz o que o CTM completou */
      const agora = await D.aeronaves.obter(imp.a.id);
      const depois = Object.assign({}, agora, ['fabricante', 'modelo', 'sn', 'ano', 'manualRef', 'mapas', 'tabelas'].reduce((o, k) => (o[k] = imp.a[k], o), {}));
      if (vazioC(agora.ciclos) && !vazioC(imp.a.ciclos)) depois.ciclos = imp.a.ciclos;
      ctm = { depois, antes: agora };
      await D.aeronaves.salvar(depois);
    }              // mapas novos (ex.: ADs), dados vazios de motores/hélices e a aba Programa
    const guardados = await D.cumprimentos.registrarAnteriores(saem);
    try { await D.itens.trocar([], novos.concat(atualizados)); }
    catch (e) { await D.cumprimentos.removerAnteriores(guardados).catch(() => {}); throw e; }
    const idsNovas = new Set(novas.map(x => x.id));
    const titulo = imp.frota ? 'Frota' : imp.a.matricula;
    imp = null;
    U.fecharDialogo();
    const partes = [novas.length && plural(novas.length, 'aeronave nova', 'aeronaves novas'), novos.length && plural(novos.length, 'item novo', 'itens novos'), atualizados.length && plural(atualizados.length, 'atualizado', 'atualizados')].filter(Boolean);
    U.aviso(`${titulo}: ${juntar(partes)}.`, { acao: { rotulo: 'Desfazer', fn: async () => {
      for (const x of novas) await D.aeronaves.excluir(x.id);   // os itens delas saem junto
      if (ctm) await D.aeronaves.salvar(ctm.antes);
      await D.itens.trocar(novos.filter(i => !idsNovas.has(i.aeronaveId)).map(i => i.id), antes);
      await D.cumprimentos.removerAnteriores(guardados);
      U.aviso('Importação desfeita.'); await AC.redesenhar();
    } } });
    await AC.redesenhar();
  };

  /* =================== DATA DE REFERÊNCIA =================== */
  async function abrirRef() {
    const cfg = AC.cfg();
    const ctx = ctxAtual();
    U.abrirDialogo(U.moldura({
      titulo: 'Data de referência', sub: 'Todos os prazos em dias são contados a partir desta data. No uso normal ela é sempre hoje; mude para conferir um MICCA antigo ou simular uma data futura.',
      form: 'ref',
      corpo: `<div class="form-grade">${campo('Calcular a situação em', `<input id="rf-data" name="data" type="date" value="${ctx.ref}" required>`, 'c6')}
        <div class="campo c6"><div class="opcoes-radio" style="gap:6px">
          <button type="button" class="botao pequeno" data-acao="usarHoje">Hoje (${R.fmtData(R.hojeISO())})</button>
        </div></div></div>`,
      rodape: `<button type="button" class="botao" data-acao="fecharDialogo">Cancelar</button><button type="submit" class="botao primario">${ic('calendario')}Usar esta data</button>`
    }), 'estreito');
  }
  async function definirRef(data) {
    await D.config.salvar({ dataRef: !data || data === R.hojeISO() ? null : data });
    U.fecharDialogo();
    U.aviso(!data || data === R.hojeISO() ? 'Calculando com a data de hoje.' : `Situação calculada em ${R.fmtData(data)}.`);
    await AC.redesenhar();
  }
  AC.forms.ref = async f => { const d = val(f, 'data'); if (!d) throw new Error('Escolha uma data.'); await definirRef(d); };

  /* =================== CONFIGURAÇÕES =================== */
  async function config() {
    const cfg = AC.cfg();
    U.abrirDialogo(U.moldura({
      titulo: 'Configurações', form: 'config',
      corpo: `<div class="form-grade">
        <div class="sep-form" style="margin-top:0;padding-top:0;border:0">Alertas</div>
        ${campo('Avisar com antecedência de (dias)', `<input id="cf-dias" name="dias" inputmode="numeric" value="${cfg.alertaDias ?? 30}">`, 'meia')}
        ${campo('ou de (horas)', `<input id="cf-horas" name="horas" inputmode="decimal" value="${R.fmtH(cfg.alertaHoras ?? 25)}">`, 'meia')}
        <p class="dica" style="grid-column:1/-1;margin:-4px 0 0;font-size:12.5px;color:var(--tinta-3)">Para itens de intervalo curto (30 dias, 50 h) o alerta usa no máximo 25% do intervalo, para não ficar sempre amarelo.</p>
        <div class="sep-form">Backup</div>
        <div class="campo c6"><span class="dica">Os dados ficam no servidor, com acesso só para usuários autorizados. O backup baixa uma cópia de tudo; importar um backup substitui todos os dados do servidor.</span>
          <div class="opcoes-radio" style="gap:6px;margin-top:4px">
            <button type="button" class="botao pequeno" data-acao="exportarBackup">${ic('baixar')}Exportar backup</button>
            <label class="botao pequeno" style="cursor:pointer">${ic('subir')}Importar backup<input type="file" accept=".json,application/json" data-acao-arquivo="importarBackup" hidden></label>
          </div></div>
      </div>`,
      rodape: `<button type="button" class="botao" data-acao="fecharDialogo">Fechar</button><button type="submit" class="botao primario">${ic('ok')}Salvar alertas</button>`
    }), 'estreito');
    const arq = document.querySelector('[data-acao-arquivo="importarBackup"]');
    arq.addEventListener('change', async () => {
      const file = arq.files[0]; if (!file) return;
      const ok = await U.confirmar({ titulo: 'Importar backup?', texto: 'TODOS os dados do servidor (aeronaves, itens, horas e histórico) serão substituídos pelos do arquivo, para todos os usuários.', botao: 'Importar', perigo: true });
      if (!ok) return;
      try { await D.backup.importar(await file.text()); U.fecharDialogo(); U.aviso('Backup importado.'); location.hash = '#/painel'; await AC.redesenhar(); }
      catch (e) { U.aviso(e.message || 'Arquivo inválido.', { tipo: 'erro' }); }
    });
  }
  AC.forms.config = async f => {
    const dias = R.lerNumero(val(f, 'dias')), horas = R.lerNumero(val(f, 'horas'));
    if (dias === null || dias < 0 || horas === null || horas < 0) throw new Error('Informe dias e horas de antecedência (zero ou mais).');
    await D.config.salvar({ alertaDias: Math.round(dias), alertaHoras: horas });
    U.fecharDialogo(); U.aviso('Alertas atualizados.');
    await AC.redesenhar();
  };

  Object.assign(AC.acoes, {
    lancarHoras, cumprimento, cumprimentoOutro, desfazerCumprimento, desfazerLancamento,
    novoItem, editarItem, excluirItem,
    novaAeronave: async el => formAeronave({ utilMensal: 20, tsn: 0 }, el && el.dataset ? el.dataset.copiar : ''),
    editarAeronave: async el => formAeronave(await D.aeronaves.obter(el.dataset.id)),
    excluirAeronave, exportarCsv, importarCsv, importarFrota,
    abrirRef, usarHoje: () => definirRef(null),
    config,
    exportarBackup: async () => { U.baixar(`aerocontrol-backup-${R.hojeISO()}.json`, await D.backup.exportar(), 'application/json'); U.aviso('Backup exportado.'); }
  });
})();
