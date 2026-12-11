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
  const draftFromLink = new URLSearchParams(location.hash.slice(1)).get('trios')?.split(';').map(group => group.split(','));
  let draftGroups;
  let draftReviewed = false;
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
      ? `<span class="st y"><i></i>Enviado em ${e(date(item.submittedAt))}</span>
        ${item.submittedBy ? `<span class="em">${e(item.submittedBy)}</span>` : ''}`
      : '<span class="st n"><i></i>Pendente</span>';
  }

  function count(index) {
    return current.teams.filter(team => team.videos[index]?.submittedAt).length;
  }

  function preview(index = 0) {
    return `./imersao.html?area=previa&missao=${index + 1}`;
  }

  function simulateAccess(team = '') {
    return `${preview()}&simular=1${team ? `&trio=${team}` : ''}`;
  }

  function reviewerPreview(id = '') {
    return `./avaliacao.html?etapa=imersao-parecerista&previa=1${id ? '&parecerista=' + id : ''}`;
  }

  function compositionSummary(groups) {
    return groups.map((group,index) => `<div class="colx"><h3>Trio ${index+1}</h3>
      ${group.map(id => `<span>${e(roster.find(person => person.id === id)?.name)}</span>`).join('')}
      ${group.length === 3 ? `<a class="alink" href="${preview()}&trio=${index+1}#integrantes=${encodeURIComponent(group.join(','))}">Ver formulário</a>
        <a class="alink" href="${simulateAccess(index+1)}#integrantes=${encodeURIComponent(group.join(','))}">Simular acesso</a>` : ''}</div>`).join('');
  }

  function readAssignments(form) {
    const fields = new FormData(form);
    return current.teams.map(team => roster.filter(person => fields.get(person.id) === team.id).map(person => person.id));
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
        <td data-l="Ações"><div class="acts"><a class="alink" href="${preview(index)}">Ver como participante</a>
          <button class="alink" type="button" data-missing="${index}">Ver quem falta (${5 - got})</button>
          <button class="alink" type="button" data-instructions="${mission.id}">Editar missão</button></div></td>
      </tr>`;
    }).join('');
    const prepared = current.teams.filter(team => team.link);
    const mayEdit = current.status === 'preparacao' && !current.teams.some(team => team.presentation || team.videos.some(video => video.submittedAt));
    return `<section><div class="row"><a class="btn ghost" href="#links">Links dos trios</a><a class="btn ghost" href="#pareceristas">Pareceristas</a></div>
      <h2>Liberação das etapas</h2><div class="tbl"><table class="ctl">
      <colgroup><col class="c-et"><col class="c-ch"><col class="c-en"><col class="c-ul"><col class="c-lk"><col class="c-ac"></colgroup>
      <thead><tr><th>Etapa</th><th>Situação</th><th>Envios</th><th>Último envio</th><th>Link para os trios</th><th>Ações</th></tr></thead><tbody>${rows}</tbody>
      </table></div></section>
      <section id="links"><h2>Links dos trios</h2><div class="row"><a class="btn ghost" href="${preview()}">Ver formulário do trio</a>
      <a class="btn ghost" href="${simulateAccess()}">Simular acesso do trio</a>
      ${mayEdit && !roster ? `<button class="btn" data-action="load-finalists" type="button">${prepared.length ? 'Editar trios' : 'Cadastrar a composição dos trios'}</button>` : ''}</div>
      ${prepared.length ? `<div class="imersao-link-list">${prepared.map(team => `<div class="row"><b>Trio ${team.id}</b><span class="cap">${members(team)}</span>
        <div class="link"><input type="url" readonly value="${e(link('team', team.link))}" aria-label="Link do Trio ${team.id}"><button class="btn sm" data-copy-team="${team.id}" type="button">Copiar</button></div>
        <a class="alink" href="${e(link('team', team.link))}" target="_blank" rel="noopener">Abrir formulário</a>
        <a class="alink" href="${simulateAccess(team.id)}">Simular acesso</a></div>`).join('')}</div>`
        : '<p class="cap">Cadastre quais finalistas pertencem a cada trio para gerar os cinco links.</p>'}
      ${prepared.length ? '<p class="cap">Envie o mesmo link aos três integrantes. Eles o usam para todas as entregas.</p>' : ''}
      ${roster ? `<form class="imersao-fields" data-form="teams">
        ${draftReviewed && !prepared.length ? `<div class="cols3" id="draftGroups">${compositionSummary(draftGroups)}</div>` : ''}
        <div class="imersao-lista">${roster.map(person => {
        const assigned = prepared.find(team => team.members.some(member => member.id === person.id))?.id ||
          (draftReviewed ? String(draftGroups.findIndex(group => group.includes(person.id)) + 1) : '');
        return `<label>${e(person.name)}<select name="${e(person.id)}" required><option value="">Selecione o trio</option>${current.teams.map(team =>
          `<option value="${team.id}" ${assigned === team.id ? 'selected' : ''}>Trio ${team.id}</option>`).join('')}</select></label>`;
      }).join('')}</div><div class="row"><button class="btn" type="submit">Salvar composição</button><button class="btn ghost" type="button" data-action="cancel-teams">Cancelar</button></div></form>` : ''}</section>
      ${reviewers()}`;
  }

  function reviewers() {
    return `<section id="pareceristas"><h2>Pareceristas</h2><div class="row"><p class="cap">Cada parecerista avalia os cinco trios.</p>
      <a class="btn ghost" href="${reviewerPreview()}">Ver prévia da ficha</a></div>
      <div class="tbl"><table><thead><tr><th>Parecerista</th><th>Link individual</th><th>Ações</th></tr></thead><tbody>
      ${current.reviewers.map((reviewer,index) => {
        const canEdit = current.status !== 'encerrada' && !current.teams.some(team => team.reviews[index]);
        return `<tr><td><b>${e(reviewer.name || `Parecerista ${index + 1}`)}</b>
          ${reviewer.name && reviewer.position ? `<span class="em">${e(reviewer.position)}</span>` : reviewer.name ? '' : '<span class="em">A cadastrar</span>'}</td>
          <td>${reviewer.link ? `<div class="link"><input type="url" readonly value="${e(link('reviewer',reviewer.link))}" aria-label="Link de ${e(reviewer.name)}">
          <button class="btn sm" type="button" data-copy-reviewer="${reviewer.id}">Copiar</button></div>` : '—'}</td>
          <td><div class="acts">${canEdit ? `<button class="alink" type="button" data-edit-reviewer="${reviewer.id}">${reviewer.link ? 'Editar' : 'Cadastrar'}</button>` : ''}
          ${reviewer.link ? `<a class="alink" href="${reviewerPreview(reviewer.id)}">Ver ficha</a>` : ''}</div></td></tr>`;
      }).join('')}</tbody></table></div></section>`;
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
    const reviewers = current.reviewers.length;
    const totalSheets = reviewers * current.teams.length;
    const formatScore = value => value.toLocaleString('pt-BR',{ minimumFractionDigits:2, maximumFractionDigits:2 });
    return `<section><h2>Estatísticas da Imersão</h2><div class="hl">${current.missions.map((mission,index) =>
      `<div><span class="v">${count(index)}<small> de 5</small></span><span class="c">${e(mission.title)}</span></div>`).join('')}
      <div><span class="v">${current.teams.filter(t => t.presentation).length}<small> de 5</small></span><span class="c">Apresentação final</span></div></div></section>
      <section><h2>Banca final</h2><p class="cap">${done} de ${totalSheets} fichas registradas</p>
      <div class="tbl"><table><thead><tr><th>Trio</th><th>Fichas</th><th>Nota geral / 4</th></tr></thead><tbody>${current.results.map(row =>
        `<tr><td>Trio ${row.id}</td><td>${row.done} de ${reviewers}</td><td>${row.total == null ? '—' : `<strong>${formatScore(row.total)}</strong>
          <details><summary>Composição da nota</summary><ul>${current.criteria.map(({label,weight},i) =>
            `<li>${e(label)} · ${formatScore(row.scores[i])} × ${weight}% = ${formatScore(row.scores[i] * weight / 100)}</li>`).join('')}</ul></details>`}</td></tr>`).join('')}</tbody></table></div>
      ${current.status === 'preparacao' ? `<form class="imersao-fields" data-form="open">
        <label><input type="checkbox" required> Confirmo a média das seis fichas por trio e o desempate pelo primeiro critério.</label>
        <div><button class="btn" type="submit" ${current.reviewers.every(r => r.link) && current.teams.every(team => team.videos.every(v => v.submittedAt)) ? '' : 'disabled'}>Abrir banca</button></div></form>`
      : current.status === 'aberta' ? `<div><button class="btn" data-action="close" type="button" ${done === totalSheets ? '' : 'disabled'}>Encerrar apuração</button></div>`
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
        if (dialog.open) dialog.close();
        render();
        view.querySelector('#loginError').textContent = error.message;
      } else if (dialog.open && dialog.querySelector('#dialogError')) {
        dialog.querySelector('#dialogError').textContent = error.message;
      } else notify(error.message, true);
    } finally { button.disabled = false; }
  }

  async function loadDraft() {
    if (current.teams.some(team => team.link) || (!draftFromLink && !current.hasDraft)) return;
    const { finalists, proposal } = await api('admin-finalists');
    draftGroups = draftFromLink || proposal;
    if (draftGroups?.length !== 5 || !draftGroups.every(group => group.length === 3)) return;
    const ids = new Set(draftGroups.flat());
    if (ids.size !== 15) return;
    if (!finalists.every(person => ids.has(person.id))) throw new Error('A composição do plano não corresponde aos 15 finalistas da base.');
    roster = finalists;
    draftReviewed = true;
  }

  function editMission(id) {
    const mission = current.missions.find(item => item.id === id);
    const material = current.materials[id];
    dialog.innerHTML = `<h2 id="detailsTitle">${e(mission.title)}</h2><p class="cap">Este conteúdo aparece no formulário do trio quando a missão abre.</p>
      <form class="imersao-fields" data-form="materials" data-mission="${id}">
        <label class="confirm-field">Instruções da missão<textarea name="briefing" maxlength="6000" required>${e(material?.briefing)}</textarea></label>
        <label class="confirm-field">Link dos materiais (opcional)<input type="url" name="asset" value="${e(material?.asset)}"></label>
        <p class="confirm-error" id="dialogError" role="status"></p>
        <div class="row"><button class="btn" type="submit">Salvar missão</button><button class="btn ghost" type="button" data-close-dialog>Cancelar</button></div>
      </form>`;
    dialog.showModal();
  }

  function editReviewer(id) {
    const person = current.reviewers.find(reviewer => reviewer.id === id);
    dialog.innerHTML = `<h2 id="detailsTitle">${person.link ? 'Editar parecerista' : 'Cadastrar parecerista'}</h2>
      <form class="imersao-fields" data-form="reviewer" data-reviewer="${id}">
        <label class="confirm-field">Nome<input name="name" maxlength="120" required value="${e(person.name)}"></label>
        <label class="confirm-field">Cargo<input name="position" maxlength="160" value="${e(person.position)}"></label>
        <p class="confirm-error" id="dialogError" role="status"></p>
        <div class="row"><button class="btn" type="submit">${person.link ? 'Salvar alterações' : 'Cadastrar e gerar link'}</button><button class="btn ghost" type="button" data-close-dialog>Cancelar</button></div>
      </form>`;
    dialog.showModal();
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || !current) return;
    const { screen:newScreen, action, copyTeam, copyReviewer, missing, filter:newFilter, stage:newStage,
      reopen, detail, play, instructions, editReviewer:reviewer, closeDialog } = button.dataset;
    if (closeDialog !== undefined) return dialog.close();
    if (instructions) return editMission(instructions);
    if (reviewer) return editReviewer(reviewer);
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

  view.addEventListener('change', event => {
    const summary = document.getElementById('draftGroups');
    if (summary && event.target.form?.dataset.form === 'teams') {
      summary.innerHTML = compositionSummary(readAssignments(event.target.form));
    }
  });

  document.addEventListener('submit', event => {
    const form = event.target;
    if (!form.dataset.form) return;
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    run(event.submitter || form.querySelector('[type=submit]'), async () => {
      if (form.dataset.form === 'login') {
        ({ token } = await api('admin-login', fields));
        current = await api('admin-status');
        sessionStorage.setItem(adminKey, token);
        try { await loadDraft(); }
        catch (error) { notify(error.message, true); }
      }
      if (form.dataset.form === 'teams') {
        const assignments = readAssignments(form);
        current = await api('admin-teams', { assignments });
        roster = null;
        if (draftReviewed) history.replaceState(null, '', location.pathname + location.search);
        draftReviewed = false;
        notify('Composição salva. Os links dos trios estão prontos.');
      }
      if (form.dataset.form === 'materials') {
        current = await api('admin-materials', { ...fields, missionId:form.dataset.mission });
        dialog.close();
        notify('Missão salva.');
      }
      if (form.dataset.form === 'reviewer') {
        current = await api('admin-reviewer', { ...fields, reviewer:form.dataset.reviewer });
        dialog.close();
        notify('Parecerista salvo. O link individual está no Controle.');
      }
      if (form.dataset.form === 'open' && confirm('Abrir as fichas para os seis pareceristas?')) {
        current = await api('admin-banca', { open:true, rulesConfirmed:true });
      }
      render();
      if (form.dataset.form === 'login' && draftReviewed && draftFromLink) document.getElementById('links').scrollIntoView();
    });
  });

  dialog.addEventListener('close', () => { dialog.replaceChildren(); });
  (async () => {
    try {
      if (token) {
        current = await api('admin-status');
        await loadDraft();
      }
    }
    catch (error) {
      if (error.status === 401) sessionStorage.removeItem(adminKey);
      else notify(error.message, true);
    }
    render();
    if (draftReviewed && draftFromLink) document.getElementById('links').scrollIntoView();
    else if (location.hash === '#pareceristas') document.getElementById('pareceristas')?.scrollIntoView();
  })();
})();
