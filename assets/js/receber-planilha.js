/* =====================================================================
   Gran Sabor · receber-planilha.js — recebimentos de DEZEMBRO em diante pela planilha "Fluxo de Caixa"
   Pedido do Alexandre (02/12/2026): até o PDV funcionar, o recebido de cada dia por loja sobe pela mesma
   planilha da consultoria (mesma estrutura do histórico até 30/11, historico.js), na tela Contas a receber.
   Regras:
   - Só o bloco RECEBIMENTO (pagamentos não entram: são lançados em Contas a pagar) e só dias a partir de
     01/12/2026 até hoje. Só valores digitados nas células (somas e colunas de total do mês ficam de fora).
   - Cada célula = um título a receber EM ABERTO (vencimento = dia da planilha), categoria 1.01, cliente
     "Consumidor final", forma = linha da planilha. Contas a receber é uma coisa; o fluxo de caixa é outra:
     o título só vira dinheiro no fluxo quando é BAIXADO na Conciliação, pela linha do extrato (data e conta
     do extrato). Até lá fica pendente na Conciliação e, vencido, em vermelho no fluxo (regra do Alexandre, 02/12/2026).
   - Chave 'plan|loja|dia|forma': importar de novo não duplica. Célula nova entra; título em aberto com valor
     diferente é ajustado para o valor da planilha; título já baixado com valor diferente NÃO muda sozinho
     (aparece na prévia: estorne a baixa e importe de novo). Nada se exclui.
   ===================================================================== */
const RPLAN = (() => {
  const PREFIXO = 'plan|';
  const lojas = () => FIN.unidades().filter(u => u.ativo !== false && u.tipo === 'loja');
  const catCodigo = cod => FIN.categorias().find(c => c.codigo === cod && c.ativo !== false);
  const chave = (cod, data, forma) => `${PREFIXO}${cod}|${data}|r|${HIST.chaveTxt(forma)}`;
  const daPlanilha = c => String(c.chave_importacao || '').startsWith(PREFIXO);

  let avisar = () => {};
  function abrir(aoAvisar) {
    if (aoAvisar) avisar = aoAvisar;
    const hoje = hojeISO(), de = HIST.CORTE;
    // Resumo do que já entrou pela planilha, por loja
    const por = {};
    FIN.L('contas_receber').filter(daPlanilha).forEach(c => { const u = por[c.unidade_id] ||= { v: 0, n: 0, de: c.vencimento, ate: c.vencimento };
      u.v += Number(c.valor || 0); u.n++; if (c.recebido_em) u.b = (u.b || 0) + 1; if (c.vencimento < u.de) u.de = c.vencimento; if (c.vencimento > u.ate) u.ate = c.vencimento; });
    const ids = Object.keys(por);
    janela('Importar recebimentos pela planilha', `<p class="sub">Até o PDV funcionar, o recebido de cada dia sobe pela planilha <b>Fluxo de Caixa</b> (uma aba por loja, a mesma do histórico).
        Entra só o bloco <b>RECEBIMENTO</b>, de ${FIN.dataBRIso(de)} até hoje: cada célula vira uma conta a receber <b>em aberto</b> com vencimento no dia,
        categoria 1.01, forma = linha da planilha. A baixa é na Conciliação, pela linha do extrato. Importar de novo não duplica: só entram os dias novos.</p>
      ${ids.length ? `<div class="rolagem"><table class="tabela"><thead><tr><th>Loja</th><th>Período</th><th class="num">Valor</th><th class="num">Títulos</th><th class="num">Baixados</th></tr></thead><tbody>
        ${ids.map(id => { const u = por[id]; return `<tr><td>${esc(FIN.unidade(id).nome || '—')}</td><td class="mono">${FIN.dataBRIso(u.de)} a ${FIN.dataBRIso(u.ate)}</td>
          <td class="num">${reais(u.v)}</td><td class="num">${numero(u.n)}</td><td class="num">${numero(u.b || 0)}</td></tr>`; }).join('')}</tbody></table></div>` : '<p>Nada importado pela planilha ainda.</p>'}
      <label class="c12">Planilha (.xlsx)<input class="campo" type="file" name="arq" accept=".xlsx,.xls"></label>`, 'Ler planilha', async f => {
      const arq = f.elements.arq.files[0]; if (!arq) return 'Escolha a planilha.';
      let abas; try { abas = await HIST.ler(arq, de, hoje); } catch (e) { return 'Não foi possível ler a planilha: ' + e.message + '.'; }
      abas.forEach(a => { a.itens = a.itens.filter(i => i.tipo === 'receita'); });
      abas = abas.filter(a => a.itens.length);
      if (!abas.length) return `A planilha não tem recebimentos de ${FIN.dataBRIso(de)} até hoje.`;
      setTimeout(() => previa(arq, abas), 0);
    });
  }

  // Compara cada célula com o que já está no banco: nova, ajusta (em aberto com outro valor), igual, diferente (já baixada)
  function classificar(aba, unidadeId) {
    const cod = FIN.codUnidade(unidadeId), atuais = new Map(FIN.L('contas_receber').filter(daPlanilha).map(c => [c.chave_importacao, c]));
    const r = { novas: [], voltam: [], iguais: [], difer: [] };
    // a mesma forma pode aparecer duas vezes no dia (linha repetida): soma numa célula só
    const porChave = new Map();
    aba.itens.forEach(i => { const k = chave(cod, i.data, i.rotulo), x = porChave.get(k) || { ...i, valor: 0 }; x.valor = FIN.centavos(x.valor + i.valor); porChave.set(k, x); });
    porChave.forEach((i, k) => { const c = atuais.get(k);
      if (!c) r.novas.push({ k, i }); else if (Math.abs(Number(c.valor) - i.valor) < 0.005) r.iguais.push({ k, i, c });
      else if (!c.recebido_em) r.voltam.push({ k, i, c }); else r.difer.push({ k, i, c }); });
    return r;
  }

  function previa(arquivo, abas) {
    const padrao = a => { if (a.consolidado) return ''; const n = (/(\d+)\s*$/.exec(a.nome) || [])[1]; return (lojas().find(u => u.codigo === 'loja' + n) || {}).id || ''; };
    const soma = l => FIN.centavos(l.reduce((s, x) => s + x.i.valor, 0));
    const linhaAba = (a, k) => `<tr><td><b>${esc(a.nome)}</b>${a.consolidado ? '<br><small class="sub">soma das lojas: importar duplicaria</small>' : ''}</td>
      <td><select class="campo" name="un_${k}" data-aba="${k}"><option value="">Não importar</option>${lojas().map(u => `<option value="${u.id}"${u.id === padrao(a) ? ' selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></td>
      <td class="mono">${FIN.dataBRIso(a.de)} a ${FIN.dataBRIso(a.ate)}</td><td class="num">${reais(a.itens.reduce((s, i) => s + i.valor, 0))}</td><td id="sit_${k}"></td></tr>`;
    const v = janela(`Importar recebimentos · ${arquivo.name}`, `
      <div class="rolagem"><table class="tabela"><thead><tr><th>Aba</th><th>Loja</th><th>Período</th><th class="num">Recebido na planilha</th><th>O que acontece</th></tr></thead><tbody>
        ${abas.map(linhaAba).join('')}</tbody></table></div>
      <div id="formas"></div><div id="difer"></div>
      <div class="form-nota">Cada célula vira uma conta a receber em aberto (vencimento no dia, categoria 1.01, cliente "Consumidor final", forma = linha). Aparece na hora em Recebimentos,
        no Resultado e na Conciliação (pendente até ser baixada pela linha do extrato). Título já baixado com valor diferente não muda sozinho: estorne a baixa e importe de novo.</div>
      <div class="form-nota" id="planProg"></div>`, 'Importar', async f => {
      const escolhidas = abas.map((a, k) => ({ a, un: f.elements['un_' + k].value })).filter(x => x.un);
      if (!escolhidas.length) return 'Escolha a loja de pelo menos uma aba.';
      if (new Set(escolhidas.map(x => x.un)).size !== escolhidas.length) return 'Duas abas estão indo para a mesma loja. Confira.';
      const rec1 = catCodigo('1.01'); if (!rec1) return 'Falta a categoria 1.01 (Vendas nas lojas) no plano. Crie em Cadastros › Categorias financeiras.';
      const prog = t => { v.querySelector('#planProg').textContent = t; };
      let n = 0, nv = 0;
      try {
        for (const { a, un } of escolhidas) {
          const r = classificar(a, un);   // relê o banco na hora de gravar (outra pessoa pode ter importado antes)
          const linha = ({ k, i }) => ({ unidade_id: un, categoria_id: rec1.id, cliente: 'Consumidor final', forma: HIST.tidy(i.rotulo) || 'Outros', documento: 'Planilha (recebido do dia)',
            valor: i.valor, vencimento: i.data, origem: 'fluxo',
            competencia: i.data.slice(0, 8) + '01', obs: `Planilha ${arquivo.name}, aba ${a.nome}`, chave_importacao: k });
          for (let j = 0; j < r.novas.length; j += 500) {
            const { error } = await db.from('contas_receber').upsert(r.novas.slice(j, j + 500).map(linha), { onConflict: 'chave_importacao', ignoreDuplicates: true });
            if (error) throw new Error(`${a.nome}: ${error.message}`);
            prog(`${a.nome}: ${numero(Math.min(j + 500, r.novas.length))} de ${numero(r.novas.length)}…`);
          }
          n += r.novas.length;
          // ainda em aberto com outro valor (a planilha foi corrigida): ajusta (só se continua em aberto: conferência por atualizado_em)
          for (const x of r.voltam) {
            const { data, error } = await db.from('contas_receber').update({ valor: x.i.valor })
              .eq('id', x.c.id).eq('atualizado_em', x.c.atualizado_em).is('recebido_em', null).select('id');
            if (error) throw new Error(`${a.nome}: ${error.message}`);
            nv += data.length;
          }
        }
        prog('Atualizando as telas…');
        await FIN.gravou('contas_receber');
        avisar(`Planilha importada: ${numero(n)} título(s) a receber novo(s)${nv ? ` e ${numero(nv)} com o valor ajustado` : ''} (${escolhidas.map(x => FIN.unidade(x.un).nome).join(', ')}).`);
      } catch (e) {
        await FIN.gravou('contas_receber').catch(() => {});
        return 'Parou no meio: ' + e.message + '. O que entrou já aparece nas telas; importe de novo para completar (não duplica).';
      }
    }, x => {
      x.querySelector('.janela').style.width = 'min(1000px, 100%)';
      const f = x.querySelector('form');
      const mostrar = () => {
        const formas = {}, difer = [];
        abas.forEach((a, k) => {
          const un = f.elements['un_' + k].value, td = x.querySelector('#sit_' + k);
          if (!un) { td.innerHTML = '<span class="sub">não importa</span>'; return; }
          const r = classificar(a, un);
          td.innerHTML = `<b>${numero(r.novas.length)}</b> nova(s) · ${reais(soma(r.novas))}${r.voltam.length ? `<br>${numero(r.voltam.length)} em aberto com valor ajustado` : ''}${r.iguais.length ? `<br><small class="sub">${numero(r.iguais.length)} já no sistema</small>` : ''}${r.difer.length ? `<br><b class="desce">${numero(r.difer.length)} com valor diferente</b>` : ''}`;
          r.novas.forEach(({ i }) => { const fo = HIST.tidy(i.rotulo) || 'Outros'; formas[fo] = (formas[fo] || 0) + i.valor; });
          r.difer.forEach(d => difer.push({ ...d, loja: FIN.unidade(un).nome }));
        });
        const fs = Object.entries(formas).sort((a, b) => b[1] - a[1]);
        x.querySelector('#formas').innerHTML = fs.length ? `<h3 style="margin:10px 0 4px">Títulos novos, por forma</h3><div class="rolagem" style="max-height:30vh"><table class="tabela"><tbody>
          ${fs.map(([fo, val]) => `<tr><td>${esc(fo)}</td><td class="num">${reais(val)}</td></tr>`).join('')}</tbody><tfoot><tr><td>Total</td><td class="num">${reais(fs.reduce((s, [, val]) => s + val, 0))}</td></tr></tfoot></table></div>`
          : '<p class="sub" style="margin-top:8px">Nada novo para importar: tudo já está no sistema.</p>';
        x.querySelector('#difer').innerHTML = difer.length ? `<div class="aviso perigo" style="margin-top:8px">Já baixado com valor diferente da planilha (não muda sozinho; desfaça a conciliação, estorne a baixa em Recebimentos e importe de novo):<br>
          ${difer.slice(0, 20).map(d => `${esc(d.loja)} · ${FIN.dataBRIso(d.i.data)} · ${esc(HIST.tidy(d.i.rotulo))}: sistema ${reais(Number(d.c.valor))}, planilha ${reais(d.i.valor)}`).join('<br>')}${difer.length > 20 ? `<br>… e mais ${difer.length - 20}` : ''}</div>` : '';
      };
      f.addEventListener('change', mostrar); mostrar();
    });
  }

  return { abrir, PREFIXO };
})();
