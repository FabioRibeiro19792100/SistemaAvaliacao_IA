(() => {
  const { adminKey, escape:e, date, request, link } = Imersao;
  const tabs = document.getElementById('tabs');
  const view = document.getElementById('view');
  const feedback = document.getElementById('feedback');
  const dialog = document.getElementById('deliveryDetail');
  const sections = { controle:'Controle', pessoas:'Pessoas', respostas:'Respostas', estatisticas:'Estatísticas' };
  let token = sessionStorage.getItem(adminKey);
  let current;
  let roster;
  let screen = 'controle';
  let stage = 0;
  let filter = 'todos';
  let search = '';
  const api = (action, fields) => request(action, token, fields);

  function notify(message, error = false) {
    feedback.textContent = message;
    feedback.classList.toggle('confirm-error', error);
    feedback.hidden = !message;
  }

  function members(team) {
    return (team.members || []).map(person => e(person.name)).join(' · ');
  }

  function status(item) {
    return item?.submittedAt
      ? `<span class="st y"><i></i>Enviado em ${e(date(item.submittedAt))}</span>`
      : '<span class="st n"><i></i>Pendente</span>';
  }

  function count(index) {
    return current.teams.filter(team => team.videos[index]?.submittedAt).length;
  }

  function preview(index = 0) {
    return `./imersao.html?area=previa&missao=${index + 1}`;
  }

  function control() {
    const rows = current.missions.map((mission, index) => {
      const got = count(index);
      const latest = current.teams.map(team => team.videos[index].submittedAt).filter(Boolean).sort().at(-1);
      const available = mission.accepting || current.teams.some(team => team.videos[index].open);
      return `<tr>
        <td data-l="Etapa" class="et"><div><b>${e(mission.title)}</b><span>${mission.day}/12 · 10h30–18h30</span></div></td>
        <td data-l="Situação"><span class="pill ${available ? 'on' : 'off'}">${available ? 'Aberta' : mission.scheduled ? 'Programada' : 'Fechada'}</span></td>
        <td data-l="Envios"><div class="env"><span class="v">${got} de 5 <small>(${got * 20}%)</small></span><div class="bar"><i style="width:${got * 20}%"></i></div></div></td>
        <td data-l="Último envio" class="num">${latest ? e(date(latest)) : '—'}</td>
        <td data-l="Link para os trios"><a class="alink" href="#links">Links por trio</a></td>
        <td data-l="Ações"><div class="acts"><a class="alink" href="${preview(index)}">Ver como participante</a><button class="alink" type="button" data-missing="${index}">Ver quem falta (${5 - got})</button></div></td>
      </tr>`;
    }).join('');
    const prepared = current.teams.filter(team => team.link);
    const mayEdit = current.status === 'preparacao' && !current.teams.some(team => team.presentation || team.videos.some(video => video.submittedAt));
    return `<section><h2>Liberação das etapas</h2><div class="tbl"><table class="ctl">
      <colgroup><col class="c-et"><col class="c-ch"><col class="c-en"><col class="c-ul"><col class="c-lk"><col class="c-ac"></colgroup>
      <thead><tr><th>Etapa</th><th>Situação</th><th>Envios</th><th>Último envio</th><th>Link para os trios</th><th>Ações</th></tr></thead><tbody>${rows}</tbody>
      </table></div></section>
      <section id="links"><h2>Links dos trios</h2><div class="row"><a class="btn ghost" href="${preview()}">Ver formulário do trio</a>
      ${mayEdit && !roster ? `<button class="btn" data-action="load-finalists" type="button">${prepared.length ? 'Editar composição' : 'Montar os cinco trios'}</button>` : ''}</div>
      ${prepared.length ? `<div class="imersao-link-list">${prepared.map(team => `<div class="row"><b>Trio ${team.id}</b><span class="cap">${members(team)}</span>
        <div class="link"><input type="url" readonly value="${e(link('team', team.link))}" aria-label="Link do Trio ${team.id}"><button class="btn sm" data-copy-team="${team.id}" type="button">Copiar</button></div>
        <a class="alink" href="${e(link('team', team.link))}" target="_blank" rel="noopener">Abrir formulário</a></div>`).join('')}</div>`
        : '<p class="cap">Os links aparecem aqui depois de salvar a composição dos cinco trios.</p>'}
      ${roster ? `<form class="imersao-fields" data-form="teams"><div class="imersao-lista">${roster.map(person => {
        const assigned = prepared.find(team => team.members.some(member => member.id === person.id));
        return `<label>${e(person.name)}<select name="${e(person.id)}" required><option value="">Selecione o trio</option>${current.teams.map(team =>
          `<option value="${team.id}" ${assigned?.id === team.id ? 'selected' : ''}>Trio ${team.id}</option>`).join('')}</select></label>`;
      }).join('')}</div><div class="row"><button class="btn" type="submit">Salvar composição</button><button class="btn ghost" type="button" data-action="cancel-teams">Cancelar</button></div></form>` : ''}</section>
      <section><h2>Briefings e acervo</h2>${current.missions.map(mission => `<details><summary>${e(mission.title)}</summary>
        <form class="imersao-fields" data-form="materials" data-mission="${mission.id}">
          <label class="confirm-field">Briefing<textarea name="briefing" maxlength="6000" required>${e(current.materials[mission.id]?.briefing)}</textarea></label>
          <label class="confirm-field">Link do acervo<input type="url" name="asset" value="${e(current.materials[mission.id]?.asset)}" required></label>
          <div><button class="btn" type="submit">Salvar materiais</button></div>
        </form></details>`).join('')}</section>`;
  }

  function peopleRows() {
    const q = search.trim().toLocaleLowerCase('pt-BR');
    return current.teams.filter(team => {
      if (!team.link || (q && !`trio ${team.id} ${team.members.map(person => person.name).join(' ')}`.toLocaleLowerCase('pt-BR').includes(q))) return false;
      if (filter === 'completo') return team.videos.every(video => video.submittedAt);
      return filter === 'todos' || !team.videos[Number(filter)].submittedAt;
    }).map(team => `<tr><td><b>Trio ${team.id}</b><span class="em">${members(team)}</span></td>
      ${team.videos.map(video => `<td>${status(video)}</td>`).join('')}<td>${status(team.presentation)}</td></tr>`).join('') ||
      '<tr><td colspan="5" class="empty">Nenhum trio neste filtro.</td></tr>';
  }

  function people() {
    const filters = [['todos','Todos'],['completo','Completaram as três'],...current.missions.map((mission,i) => [String(i),`Falta ${mission.title}`])];
    return `<section><h2>Quem respondeu cada etapa</h2>
      <div class="row"><div class="filters">${filters.map(([id,label]) => `<button type="button" class="btn ${filter === id ? '' : 'ghost'} sm" data-filter="${id}">${e(label)}</button>`).join(' ')}</div>
      <input type="search" class="search" id="teamSearch" placeholder="Buscar por nome ou trio" aria-label="Buscar por nome ou trio" value="${e(search)}"></div>
      <div class="tbl"><table><thead><tr><th>Trio</th>${current.missions.map(m => `<th>${e(m.title)}</th>`).join('')}<th>Apresentação final</th></tr></thead>
      <tbody id="peopleRows">${peopleRows()}</tbody></table></div></section>`;
  }

  function responses() {
    const names = [...current.missions.map(m => m.title), 'Apresentação final'];
    const presentation = stage === current.missions.length;
    const rows = current.teams.filter(team => team.link).map(team => {
      const item = presentation ? team.presentation : team.videos[stage];
      const play = item?.url ? `<a class="alink" href="${e(item.url)}" target="_blank" rel="noopener noreferrer">Abrir link</a>` :
        item?.submittedAt ? `<button class="btn sm" data-play="${team.id}" type="button">Abrir vídeo</button>` : '—';
      const controls = !presentation && item?.released && current.status === 'preparacao'
        ? `<br><button class="alink" data-reopen="${team.id}" type="button">Liberar por 30 min</button>` : '';
      return `<tr><td class="fix"><b>Trio ${team.id}</b><span class="em">${members(team)}</span></td><td>${status(item)}${controls}</td><td>${play}</td>
        ${presentation ? '' : `<td><span class="clamp">${e(item?.tools || '—')}</span></td><td><span class="clamp">${e(item?.choices || '—')}</span>
          ${item?.submittedAt ? `<button class="alink" data-detail="${team.id}" type="button">Ver resposta completa</button>` : ''}</td>`}</tr>`;
    }).join('');
    return `<section><h2>Respostas recebidas</h2><div class="sub">${names.map((name,index) => `<button type="button" data-stage="${index}" class="${stage === index ? 'on' : ''}">${e(name)}</button>`).join('')}</div>
      <div class="tbl resp"><table><thead><tr><th class="fix">Trio</th><th>Situação</th><th>Link</th>${presentation ? '' : '<th>Ferramentas de IA</th><th>Escolhas criativas</th>'}</tr></thead>
      <tbody>${rows || `<tr><td colspan="${presentation ? 3 : 5}" class="empty">Aguardando a composição dos trios.</td></tr>`}</tbody></table></div></section>`;
  }

  function statistics() {
    const done = current.results.reduce((sum,row) => sum + row.done, 0);
    return `<section><h2>Estatísticas da Imersão</h2><div class="hl">${current.missions.map((mission,index) =>
      `<div><span class="v">${count(index)}<small> de 5</small></span><span class="c">${e(mission.title)}</span></div>`).join('')}
      <div><span class="v">${current.teams.filter(t => t.presentation).length}<small> de 5</small></span><span class="c">Apresentação final</span></div></div></section>
      <section><h2>Banca final</h2><p class="cap">${done} de 15 fichas registradas</p>
      <div class="cols3">${current.reviewers.map((reviewer,index) => `<form class="imersao-fields colx" data-form="reviewer" data-reviewer="${reviewer.id}">
        <label class="confirm-field">Parecerista ${index + 1}<input name="name" maxlength="120" required value="${e(reviewer.name)}"></label>
        ${reviewer.link ? `<div class="row"><button class="btn sm ghost" type="button" data-copy-reviewer="${reviewer.id}">Copiar link</button>
        <a class="alink" href="${e(link('reviewer', reviewer.link))}" target="_blank" rel="noopener">Abrir ficha</a></div>` : ''}
        ${current.status !== 'encerrada' && !current.teams.some(team => team.reviews[index])
          ? `<div><button class="btn sm" type="submit">${reviewer.link ? 'Atualizar parecerista' : 'Cadastrar parecerista'}</button></div>` : ''}
      </form>`).join('')}</div>
      <div class="tbl"><table><thead><tr><th>Trio</th><th>Fichas</th><th>Nota geral / 100</th></tr></thead><tbody>${current.results.map(row =>
        `<tr><td>Trio ${row.id}</td><td>${row.done} de 3</td><td>${row.total == null ? '—' : (row.total / 3).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}</td></tr>`).join('')}</tbody></table></div>
      ${current.status === 'preparacao' ? `<form class="imersao-fields" data-form="open">
        <label><input type="checkbox" required> A Globo validou a ficha por trio, a média das três fichas e o desempate pelo primeiro critério.</label>
        <div><button class="btn" type="submit" ${current.reviewers.every(r => r.link) && current.teams.every(team => team.videos.every(v => v.submittedAt)) ? '' : 'disabled'}>Abrir banca</button></div></form>`
      : current.status === 'aberta' ? `<div><button class="btn" data-action="close" type="button" ${done === 15 ? '' : 'disabled'}>Encerrar apuração</button></div>`
      : '<p class="cap">Apuração encerrada.</p>'}</section>`;
  }

  function render() {
    tabs.hidden = !current;
    if (!current) {
      view.innerHTML = `<div class="scrim"><section class="modal narrow" role="dialog" aria-modal="true" aria-labelledby="loginTitle">
        <div class="mh"><div><span class="note">ÁREA ADMINISTRATIVA</span><h2 id="loginTitle">Acessar o painel</h2></div></div>
        <p class="cap">Digite a senha administrativa para acessar a Imersão.</p>
        <form class="imersao-fields" data-form="login">
          <label class="confirm-field">Senha administrativa<input type="password" name="password" autocomplete="current-password" required></label>
          <p class="confirm-error" id="loginError" role="status"></p>
          <div class="row"><button class="btn" type="submit">Entrar</button><a class="btn ghost" href="./avaliacao.html">Voltar ao sistema</a></div>
        </form></section></div>`;
      view.querySelector('input').focus();
      return;
    }
    tabs.innerHTML = Object.entries(sections).map(([id,label]) => `<button class="tab ${screen === id ? 'on' : ''}" type="button" data-screen="${id}" ${screen === id ? 'aria-current="page"' : ''}>${label}</button>`).join('');
    view.innerHTML = { controle:control, pessoas:people, respostas:responses, estatisticas:statistics }[screen]();
  }

  async function run(button, action) {
    button.disabled = true;
    try { await action(); }
    catch (error) {
      const loginError = view.querySelector('#loginError');
      if (loginError) loginError.textContent = error.message;
      else if (error.status === 401) {
        sessionStorage.removeItem(adminKey);
        current = null;
        render();
        view.querySelector('#loginError').textContent = error.message;
      } else notify(error.message, true);
    } finally { button.disabled = false; }
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || !current) return;
    const { screen:newScreen, action, copyTeam, copyReviewer, missing, filter:newFilter, stage:newStage, reopen, detail, play } = button.dataset;
    if (newScreen) { screen = newScreen; notify(''); return render(); }
    if (missing !== undefined) { screen = 'pessoas'; filter = missing; search = ''; return render(); }
    if (newFilter) { filter = newFilter; return render(); }
    if (newStage !== undefined) { stage = Number(newStage); return render(); }
    if (action === 'cancel-teams') { roster = null; return render(); }
    if (action === 'close' && !confirm('Encerrar a apuração e bloquear novas alterações nas fichas?')) return;
    if (reopen && !confirm(`Liberar ${current.missions[stage].title} para o Trio ${reopen} por 30 minutos?`)) return;
    if (!action && !copyTeam && !copyReviewer && !reopen && !detail && !play) return;
    run(button, async () => {
      if (action === 'load-finalists') { roster = (await api('admin-finalists')).finalists; return render(); }
      if (action === 'close') { current = await api('admin-banca', { open:false }); return render(); }
      if (copyTeam || copyReviewer) {
        const team = current.teams.find(t => t.id === copyTeam);
        const reviewer = current.reviewers.find(r => r.id === copyReviewer);
        const address = link(team ? 'team' : 'reviewer', (team || reviewer).link);
        try { await navigator.clipboard.writeText(address); notify('Link copiado.'); }
        catch {
          const input = button.parentElement.querySelector('input');
          if (!input) throw new Error('Não foi possível copiar automaticamente. Use o link Abrir ficha.');
          input.focus(); input.select(); notify('Link selecionado. Use o comando Copiar.');
        }
        return;
      }
      const mission = current.missions[stage];
      if (reopen) { current = await api('admin-reopen-delivery', { team:reopen, missionId:mission.id }); return render(); }
      const delivery = current.teams.find(team => team.id === (detail || play)).videos[stage];
      if (play) {
        const { url } = await api('play-video', { team:play, role:'admin', missionId:mission.id });
        dialog.innerHTML = `<h2 id="detailsTitle">${e(mission.title)} · Trio ${play}</h2><video src="${e(url)}" controls playsinline style="width:100%"></video><form method="dialog"><button class="btn" type="submit">Fechar</button></form>`;
      } else {
        dialog.innerHTML = `<h2 id="detailsTitle">${e(mission.title)} · Trio ${detail}</h2>
          <div class="qa"><span class="q">Ferramentas de IA</span><span class="a">${e(delivery.tools)}</span></div>
          <div class="qa"><span class="q">Escolhas criativas</span><span class="a">${e(delivery.choices)}</span></div>
          <form method="dialog"><button class="btn" type="submit">Fechar</button></form>`;
      }
      dialog.showModal();
    });
  });

  view.addEventListener('input', event => {
    if (event.target.id !== 'teamSearch') return;
    search = event.target.value;
    document.getElementById('peopleRows').innerHTML = peopleRows();
  });

  view.addEventListener('submit', event => {
    const form = event.target;
    if (!form.dataset.form) return;
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    run(event.submitter || form.querySelector('[type=submit]'), async () => {
      if (form.dataset.form === 'login') {
        ({ token } = await api('admin-login', fields));
        current = await api('admin-status');
        sessionStorage.setItem(adminKey, token);
      }
      if (form.dataset.form === 'teams') {
        const assignments = current.teams.map(team => roster.filter(person => fields[person.id] === team.id).map(person => person.id));
        current = await api('admin-teams', { assignments });
        roster = null;
        notify('Composição salva. Os links dos trios estão prontos.');
      }
      if (form.dataset.form === 'materials') {
        current = await api('admin-materials', { ...fields, missionId:form.dataset.mission });
        notify('Materiais salvos.');
      }
      if (form.dataset.form === 'reviewer') current = await api('admin-reviewer', { ...fields, reviewer:form.dataset.reviewer });
      if (form.dataset.form === 'open' && confirm('Abrir as fichas para os três pareceristas?')) {
        current = await api('admin-banca', { open:true, rulesConfirmed:true });
      }
      render();
    });
  });

  dialog.addEventListener('close', () => { dialog.replaceChildren(); });
  (async () => {
    try { if (token) current = await api('admin-status'); }
    catch (error) {
      if (error.status === 401) sessionStorage.removeItem(adminKey);
      else notify(error.message, true);
    }
    render();
  })();
})();
