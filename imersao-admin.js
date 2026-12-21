(() => {
  const { adminKey, escape:e, date, request, link, titleCase } = Imersao;
  const tabs = document.getElementById('tabs');
  const view = document.getElementById('view');
  const feedback = document.getElementById('feedback');
  const dialog = document.getElementById('deliveryDetail');
  const { button:deliveriesButton, open:showDeliveries } = ImersaoEntregas;
  const sections = { controle:'Controle', pessoas:'Pessoas', respostas:'Respostas', estatisticas:'Estatísticas' };
  let token = sessionStorage.getItem(adminKey);
  let current;
  let rehearsal;
  let roster;
  let screen = 'controle';
  let stage = 0;
  let filter = 'todos';
  let search = '';
  const draftFromLink = new URLSearchParams(location.hash.slice(1)).get('trios')?.split(';').map(group => group.split(','));
  let draftGroups;
  let editingAssignments;
  const participantLink = 'https://www.miaglobo2026.space/trio';
  const scheduleFormatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23',
  });
  async function api(action, fields) {
    const data = await request(action, token, fields);
    if (action === 'admin-status' || action === 'admin-rehearsal') rehearsal = data;
    return data;
  }

  function notify(message, error = false) {
    feedback.textContent = message;
    feedback.classList.toggle('confirm-error', error);
    feedback.hidden = !message;
  }

  function membersList(team) {
    const items = (team.members || []).map(person => `<li>${e(titleCase(person.name))}</li>`).join('');
    return items ? `<ul class="em imersao-table-members">${items}</ul>` : '';
  }

  function status(item) {
    return item?.submittedAt
      ? `<span class="st y"><i></i>Enviado em ${e(date(item.submittedAt))}</span>
        ${item.submittedBy ? `<span class="em">${e(titleCase(item.submittedBy))}</span>` : ''}`
      : '<span class="st n"><i></i>Pendente</span>';
  }

  function count(index) {
    return current.teams.filter(team => team.videos[index]?.submittedAt).length;
  }

  function countLabel(done, total) {
    return `${done} de ${total} (${total ? Math.round(100 * done / total) : 0}%)`;
  }

  const showsPresentation = () => current.presentationEnabled !== false;

  function preview(index = 0) {
    return `./imersao.html?area=previa&missao=${index + 1}`;
  }

  function simulateAccess() {
    const draft = draftGroups ? `#trios=${encodeURIComponent(draftGroups.map(group => group.join(',')).join(';'))}` : '';
    return `${preview()}&simular=1${draft}`;
  }

  function reviewerPreview(id = '') {
    return `./avaliacao.html?etapa=imersao-parecerista&previa=1${id ? '&parecerista=' + id : ''}`;
  }

  function composition() {
    return current.teams.map((team,i) => ({
      id:team.id,
      people:team.members?.length ? team.members : (draftGroups?.[i] || []).map(id => roster.find(person => person.id === id)),
    }));
  }

  function teamCards(groups, editing) {
    const cards = groups.map(({id,people}) => `<article><header><h3>${id ? `Trio ${id}` : 'Sem trio'}</h3>
      ${editing ? `<span>${id ? `${people.length}/3` : people.length}</span>` : deliveriesButton(id)}</header>
      <ul>${people.map(person => `<li><span>${e(titleCase(person.name))}</span>${editing ?
        `<select name="${e(person.id)}" aria-label="Trio de ${e(titleCase(person.name))}"><option value="" ${id ? 'disabled' : 'selected'}>Selecione</option>${current.teams.map(team =>
          `<option value="${team.id}" ${team.id === id ? 'selected' : ''}>Trio ${team.id}</option>`).join('')}</select>` : ''}</li>`).join('')}</ul></article>`);
    return `<div class="imersao-team-grid ${editing ? 'is-editing' : ''}">${cards.join('')}</div>`;
  }

  function teamEditor() {
    const groups = current.teams.map(team => ({ id:team.id, people:roster.filter(person => editingAssignments.get(person.id) === team.id) }));
    const unassigned = roster.filter(person => !editingAssignments.has(person.id));
    const valid = !unassigned.length && groups.every(team => team.people.length === 3);
    return `<form class="imersao-fields" data-form="teams">
      ${teamCards(unassigned.length ? [...groups,{ id:'',people:unassigned }] : groups, true)}
      <p class="cap" role="status">${valid ? 'Cada trio tem três integrantes.' : 'Distribua três integrantes por trio para salvar.'}</p>
      <div class="row"><button class="btn" type="submit" ${valid ? '' : 'disabled'}>Salvar composição</button>
      <button class="btn ghost" type="button" data-action="cancel-teams">Cancelar</button></div></form>`;
  }

  function teamsSection() {
    const confirmed = current.teams.every(team => team.members?.length === 3);
    const mayEdit = current.status === 'preparacao' && !current.teams.some(team => team.presentation || team.videos.some(video => video.submittedAt));
    const hasTeams = confirmed || Boolean(draftGroups);
    return `<section id="links"><h2>Trios</h2>
      ${editingAssignments ? teamEditor() : `${hasTeams ? teamCards(composition(), false) : '<p class="cap">Aguardando a composição dos trios.</p>'}
        <div class="row">
          ${draftGroups && mayEdit ? '<button class="btn" type="button" data-action="confirm-teams">Confirmar composição</button>' : ''}
          ${mayEdit ? `<button class="btn ghost" type="button" data-action="load-finalists">${hasTeams ? 'Editar composição' : 'Montar trios'}</button>` : ''}
        </div>`}
      <div class="imersao-shared-link"><div><h3>Acesso dos participantes</h3><p>${confirmed ?
        'Envie este endereço aos 15 finalistas. Depois da identificação, cada pessoa entra no próprio trio.' :
        'O mesmo endereço será usado pelos 15 finalistas. O acesso oficial abre quando você confirmar a composição.'}</p></div>
        ${confirmed ? `<div class="link"><input type="url" readonly value="${e(participantLink)}" aria-label="Endereço dos participantes">
        <button class="btn" type="button" data-copy-team>Copiar endereço</button></div>` : ''}
        ${hasTeams ? `<a class="btn ghost" href="${simulateAccess()}">Simular acesso</a>` : ''}</div>
      </section>`;
  }

  function readAssignments(form) {
    const fields = new FormData(form);
    return current.teams.map(team => roster.filter(person => fields.get(person.id) === team.id).map(person => person.id));
  }

  function rehearsalSection() {
    const enabled = rehearsal?.rehearsalEnabled === true;
    return `<section id="teste-mastertech">
      <div class="imersao-test-head"><h2>Trio de teste · Mastertech</h2>
        <button class="imersao-test-switch" type="button" role="switch" aria-label="Trio de teste · Mastertech"
          aria-checked="${enabled}" data-action="toggle-rehearsal"><span aria-hidden="true"></span>${enabled ? 'Ativo' : 'Desativado'}</button>
      </div>
      ${enabled ? `<p class="cap">Escolha Pessoa 1, Pessoa 2 ou Pessoa 3 e use o ano 2000.</p>
      <div class="row"><a class="btn" href="${e(link('rehearsal-team',rehearsal.rehearsalAccess))}" target="_blank" rel="noopener noreferrer">Abrir formulário de teste</a>
      <a class="btn ghost" href="./avaliacao.html?etapa=resultado-final">Ver resultado</a></div>
      ${rehearsalReviewerTable()}` : ''}</section>`;
  }

  function rehearsalReviewerTable() {
    return `<h3 id="pareceristas-teste">Pareceristas de teste</h3>
      <div class="tbl"><table><thead><tr><th>Parecerista</th><th>Link individual</th><th>Ficha</th></tr></thead><tbody>
      ${rehearsal.rehearsalReviewers.map(reviewer => {
        const address = e(link('rehearsal-reviewer',reviewer.link,reviewer.id));
        return `<tr><td><b>${e(reviewer.name)}</b></td>
          <td><div class="link"><input type="url" readonly value="${address}" aria-label="Link de ${e(reviewer.name)}">
          <button class="btn sm" type="button" data-copy-test-reviewer="${reviewer.id}">Copiar</button></div></td>
          <td><div class="imersao-reviewer-actions"><a class="alink" href="${address}" target="_blank" rel="noopener noreferrer"
            aria-label="Abrir ficha de ${e(reviewer.name)}">Abrir ficha</a>
            <span class="pill ${reviewer.savedAt ? 'on' : 'off'}">${reviewer.savedAt ? 'Avaliada' : 'Pendente'}</span></div></td></tr>`;
      }).join('')}</tbody></table></div>`;
  }

  function control() {
    const total = current.teams.length;
    const rows = current.missions.map((mission, index) => {
      const got = count(index);
      const latest = current.teams.map(team => team.videos[index].submittedAt).filter(Boolean).sort().at(-1);
      const available = mission.accepting || current.teams.some(team => team.videos[index].open);
      return `<tr>
        <td data-l="Etapa" class="et"><div><b>${e(mission.title)}</b><span>${e(date(mission.opensAt))} – ${e(date(mission.closesAt))}</span></div></td>
        <td data-l="Situação"><span class="pill ${available ? 'on' : 'off'}">${available ? 'Aberta' : mission.scheduled ? 'Programada' : 'Fechada'}</span></td>
        <td data-l="Envios"><div class="env"><span class="v">${countLabel(got,total)}</span><div class="bar"><i style="width:${total ? got / total * 100 : 0}%"></i></div></div></td>
        <td data-l="Último envio" class="num">${latest ? e(date(latest)) : '—'}</td>
        <td data-l="Ações"><div class="acts"><a class="alink" href="${preview(index)}">Prévia da etapa</a>
          <button class="alink" type="button" data-missing="${index}">Ver quem falta (${5 - got})</button>
          <button class="alink" type="button" data-instructions="${mission.id}">Editar missão</button></div></td>
      </tr>`;
    }).join('');
    const pitchDates = current.teams.map(team => team.presentation?.submittedAt).filter(Boolean).sort();
    const pitchLatest = pitchDates.at(-1);
    const pitchRow = showsPresentation() ? `<tr>
      <td data-l="Etapa" class="et"><div><b>Apresentação final</b><span>A partir de ${e(date(current.presentationOpensAt))}</span></div></td>
      <td data-l="Situação"><span class="pill ${current.presentationOpen ? 'on' : 'off'}">${current.presentationOpen ? 'Aberta' : current.presentationScheduled ? 'Programada' : 'Fechada'}</span></td>
      <td data-l="Envios"><div class="env"><span class="v">${countLabel(pitchDates.length,total)}</span><div class="bar"><i style="width:${total ? pitchDates.length / total * 100 : 0}%"></i></div></div></td>
      <td data-l="Último envio" class="num">${pitchLatest ? e(date(pitchLatest)) : '—'}</td>
      <td data-l="Ações"><div class="acts"><a class="alink" href="${preview(current.missions.length)}">Prévia da etapa</a>
        <button class="alink" type="button" data-missing="apresentacao">Ver quem falta (${total - pitchDates.length})</button>
        <button class="alink" type="button" data-instructions="apresentacao">Editar liberação</button></div></td>
    </tr>` : '';
    return `<section><div class="row"><a class="btn ghost" href="#links">Trios</a><a class="btn ghost" href="#pareceristas">Pareceristas</a><a class="btn ghost" href="#teste-mastertech">Trio de teste</a></div>
      <h2>Liberação das etapas</h2><div class="tbl"><table class="ctl">
      <colgroup><col class="c-et"><col class="c-ch"><col class="c-en"><col class="c-ul"><col class="c-ac"></colgroup>
      <thead><tr><th>Etapa</th><th>Situação</th><th>Envios</th><th>Último envio</th><th>Ações</th></tr></thead><tbody>${rows}${pitchRow}</tbody>
      </table></div></section>
      ${teamsSection()}
      ${reviewers()}
      ${rehearsalSection()}`;
  }

  function reviewers() {
    const expected = current.teams.length;
    const completed = current.results.reduce((sum,team) => sum + team.done,0);
    return `<section id="pareceristas"><h2>Pareceristas</h2><div class="row"><p class="cap">${completed} de ${expected * current.reviewers.length} avaliações concluídas</p>
      <a class="btn ghost" href="${reviewerPreview()}">Ver prévia da ficha</a>
      ${rehearsal?.rehearsalEnabled ? '<a class="btn ghost" href="#pareceristas-teste">Pareceristas de teste</a>' : ''}</div>
      <div class="tbl imersao-reviewers-table"><table>
      <colgroup><col style="width:28%"><col style="width:36%"><col style="width:14%"><col style="width:22%"></colgroup>
      <thead><tr><th>Parecerista</th><th>Link individual</th><th>Avaliações</th><th>Ações</th></tr></thead><tbody>
      ${current.reviewers.map((reviewer,index) => {
        const done = current.teams.filter(team => team.reviews[index]).length;
        const canEdit = current.status !== 'encerrada' && !done;
        return `<tr><td><b>${e(reviewer.name || `Parecerista ${index + 1}`)}</b>
          ${reviewer.name && reviewer.position ? `<span class="em">${e(reviewer.position)}</span>` : reviewer.name ? '' : '<span class="em">A cadastrar</span>'}</td>
          <td>${reviewer.link ? `<div class="link"><input type="url" readonly value="${e(link('reviewer',reviewer.link))}" aria-label="Link de ${e(reviewer.name)}">
          <button class="btn sm" type="button" data-copy-reviewer="${reviewer.id}">Copiar</button></div>` : '—'}</td>
          <td><span class="pill ${done === expected && expected ? 'on' : 'off'}">${done} de ${expected}</span></td>
          <td><div class="imersao-reviewer-actions">${canEdit ? `<button class="alink" type="button" data-edit-reviewer="${reviewer.id}">${reviewer.link ? 'Editar' : 'Cadastrar'}</button>` : ''}
          ${reviewer.link ? `<a class="alink" href="${reviewerPreview(reviewer.id)}">Abrir ficha</a>` : ''}</div></td></tr>`;
      }).join('')}</tbody></table></div></section>`;
  }

  function peopleRows() {
    const q = search.trim().toLocaleLowerCase('pt-BR');
    return current.teams.filter(team => {
      if (!team.link || (q && !`trio ${team.id} ${team.members.map(person => person.name).join(' ')}`.toLocaleLowerCase('pt-BR').includes(q))) return false;
      if (filter === 'completo') return team.videos.every(video => video.submittedAt);
      if (filter === 'apresentacao') return !team.presentation?.submittedAt;
      return filter === 'todos' || !team.videos[Number(filter)].submittedAt;
    }).map(team => `<tr><td><b>Trio ${team.id}</b>${membersList(team)}${deliveriesButton(team.id)}</td>
      ${team.videos.map(video => `<td>${status(video)}</td>`).join('')}${showsPresentation() ? `<td>${status(team.presentation)}</td>` : ''}</tr>`).join('') ||
      `<tr><td colspan="${1 + current.missions.length + Number(showsPresentation())}" class="empty">Nenhum trio neste filtro.</td></tr>`;
  }

  function people() {
    const filters = [['todos','Todos'],['completo','Completaram as três'],...current.missions.map((mission,i) => [String(i),`Falta ${mission.title}`])];
    if (showsPresentation()) filters.push(['apresentacao','Falta apresentação final']);
    else if (filter === 'apresentacao') filter = 'todos';
    return `<section><h2>Quem respondeu cada etapa</h2>
      <div class="row"><div class="filters">${filters.map(([id,label]) => `<button type="button" class="btn ${filter === id ? '' : 'ghost'} sm" data-filter="${id}">${e(label)}</button>`).join(' ')}</div>
      <input type="search" class="search" id="teamSearch" placeholder="Buscar por nome ou trio" aria-label="Buscar por nome ou trio" value="${e(search)}"></div>
      <div class="tbl"><table><thead><tr><th>Trio</th>${current.missions.map(m => `<th>${e(m.title)}</th>`).join('')}${showsPresentation() ? '<th>Apresentação final</th>' : ''}</tr></thead>
      <tbody id="peopleRows">${peopleRows()}</tbody></table></div></section>`;
  }

  function responseDetails(item, id) {
    const tools = item.toolUses?.length
      ? `<dl class="imersao-response-tools">${item.toolUses.map(tool => `<div><dt>${e(tool.name)}</dt>
        <dd class="imersao-text">${e(tool.use)}</dd></div>`).join('')}</dl>`
      : `<p class="imersao-text">${e(item.tools || '—')}</p>`;
    return `<tr id="${id}" class="imersao-response-details" hidden><td colspan="2">
      <div class="imersao-response-content">
        <section><h3>Ferramentas de IA</h3>${tools}</section>
        <section><h3>Escolhas criativas</h3><p class="imersao-text">${e(item.choices || '—')}</p>
          ${item.checklist ? '<p class="imersao-response-check">Acessibilidade confirmada pelo trio.</p>' : ''}</section>
      </div>
    </td></tr>`;
  }

  function responses() {
    const names = current.missions.map(m => m.title);
    if (showsPresentation()) names.push('Apresentação final');
    if (stage >= names.length) stage = 0;
    const presentation = stage === current.missions.length;
    const rows = current.teams.filter(team => team.link).map(team => {
      const item = presentation ? team.presentation : team.videos[stage];
      const label = `Trio ${team.id}`;
      const expandable = !presentation && !!item?.submittedAt;
      const detailsId = `resposta-${stage}-${e(team.id)}`;
      const heading = expandable
        ? `<button type="button" class="imersao-response-toggle" aria-label="Respostas do ${e(label)}" aria-expanded="false" aria-controls="${detailsId}">${e(label)}</button>`
        : `<b>${e(label)}</b>`;
      const controls = !presentation && item?.released && current.status !== 'encerrada'
        ? `<button class="alink imersao-response-reopen" data-reopen="${team.id}" type="button">Liberar por 30 min</button>` : '';
      return `<tr${expandable ? ' data-response-row' : ''}>
        <td>${heading}<div class="imersao-response-deliveries">${deliveriesButton(team.id, stage)}</div>${membersList(team)}</td>
        <td>${status(item)}${controls}</td></tr>
        ${expandable ? responseDetails(item, detailsId) : ''}`;
    }).join('');
    return `<section><h2>Respostas recebidas</h2><div class="sub">${names.map((name,index) => `<button type="button" data-stage="${index}" class="${stage === index ? 'on' : ''}">${e(name)}</button>`).join('')}</div>
      <div class="tbl imersao-responses"><table><thead><tr><th scope="col">Trio</th><th scope="col">Situação</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="2" class="empty">Aguardando a composição dos trios.</td></tr>'}</tbody></table></div></section>`;
  }

  function statistics() {
    const done = current.results.reduce((sum,row) => sum + row.done, 0);
    const reviewers = current.reviewers.length;
    const activeReviewers = current.reviewers.filter(reviewer => reviewer.link).length;
    const teams = current.teams.length;
    const totalSheets = reviewers * teams;
    const assignedTeams = current.teams.filter(team => team.members?.length).length;
    const setup = [];
    if (activeReviewers < reviewers) setup.push(`cadastro de pareceristas (${activeReviewers} de ${reviewers})`);
    if (assignedTeams < teams) setup.push(`composição dos trios (${assignedTeams} de ${teams})`);
    const stages = current.missions.map((mission,index) => ({ title:mission.title, received:count(index) }));
    if (showsPresentation()) stages.push({ title:'Apresentação final', received:current.teams.filter(team => team.presentation?.submittedAt).length });
    const pending = stages.filter(stage => stage.received < teams).map(({ title, received }) =>
      `${e(title)} (${received} de ${teams} envios)`);
    const champion = totalSheets > 0 && done === totalSheets ? `<form class="row" data-form="champion">
      <label for="imersaoChampion">Campeão da banca</label>
      <select id="imersaoChampion" name="team" required>
        <option value="" disabled${current.championTeamId ? '' : ' selected'}>Selecione o trio</option>
        ${current.teams.map(({ id }) => `<option value="${e(id)}"${id === current.championTeamId ? ' selected' : ''}>TRIO ${e(id)}</option>`).join('')}
      </select><button class="btn" type="submit">Declarar campeão</button></form>` : '';
    return `<section><h2>Estatísticas da Imersão</h2><div class="hl">${stages.map(({title,received}) =>
      `<div><span class="v">${countLabel(received,teams)}</span><span class="c">${e(title)}</span></div>`).join('')}</div></section>
      <section><h2>Banca final</h2><div class="row"><p class="cap">${countLabel(done,totalSheets)} fichas registradas</p>
      <a class="btn ghost" href="./avaliacao.html?etapa=resultado-final">Ver Resultado Imersão</a></div>
      ${current.status === 'preparacao' ? `<form class="imersao-fields" data-form="open">
        <label class="imersao-open-confirm"><input type="checkbox" required><span>Confirmo a média das seis fichas por trio e o desempate pelo primeiro critério.</span></label>
        ${setup.length ? `<p class="cap" id="imersaoBancaCadastro">A abertura da banca aguarda ${setup.join(' e ')}.</p>` : ''}
        ${pending.length ? `<p class="cap" id="imersaoBancaPendencias">Ainda faltam entregas de ${pending.join(' e ')}. Os envios seguem os horários da Imersão.</p>` : ''}
        <div class="row"><button class="btn" type="submit"${setup.length ? ' disabled aria-describedby="imersaoBancaCadastro"' : pending.length ? ' aria-describedby="imersaoBancaPendencias"' : ''}>Abrir banca</button>
        <button class="btn ghost" type="button" data-action="refresh-banca">Atualizar situação</button></div></form>`
      : current.status === 'aberta' ? `<div><button class="btn" data-action="close" type="button" ${done === totalSheets ? '' : 'disabled'}>Encerrar apuração</button></div>`
      : '<p class="cap">Apuração encerrada.</p>'}${champion}</section>`;
  }

  function render() {
    tabs.hidden = !current;
    if (!current) {
      view.innerHTML = `<div class="scrim"><section class="modal narrow admin-access-card" role="dialog" aria-modal="true" aria-labelledby="loginTitle">
        <header class="admin-access-head"><span class="admin-access-mark" aria-hidden="true"></span>
          <span class="admin-access-label">Área administrativa</span><h2 class="admin-access-title" id="loginTitle">Painel da Imersão</h2></header>
        <form class="admin-access-fields" data-form="login">
          <label class="confirm-field">Senha administrativa<input class="admin-access-field" type="password" name="password" autocomplete="current-password" required></label>
          <p class="confirm-error" id="loginError" role="status"></p>
          <div class="admin-access-actions"><button class="btn admin-access-submit" type="submit">Entrar</button><a class="btn ghost" href="./avaliacao.html">Voltar ao sistema</a></div>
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
    const groups = draftFromLink || proposal;
    if (groups?.length !== 5 || !groups.every(group => group.length === 3)) return;
    const ids = new Set(groups.flat());
    if (ids.size !== 15) return;
    if (!finalists.every(person => ids.has(person.id))) throw new Error('A composição do plano não corresponde aos 15 finalistas da base.');
    roster = finalists;
    draftGroups = groups;
  }

  async function saveTeams(assignments) {
    current = await api('admin-teams', { assignments });
    editingAssignments = undefined;
    draftGroups = null;
    history.replaceState(null, '', '#links');
    notify('Trios confirmados. O endereço para os participantes está disponível.');
    render();
  }

  function editMission(id) {
    const mission = current.missions.find(item => item.id === id);
    const opensAt = mission?.opensAt || current.presentationOpensAt;
    const canEditSchedule = current.status === 'preparacao' || (mission && current.status === 'aberta');
    const material = current.materials[id];
    const scheduleValue = value => scheduleFormatter.format(new Date(value)).replace(' ','T');
    dialog.innerHTML = `<h2 id="detailsTitle">${e(mission?.title || 'Apresentação final')}</h2>
      <form class="imersao-fields" data-form="schedule" data-mission="${id}">
        <h3>Liberação da etapa</h3>
        <p class="cap">Horário de Brasília</p>
        <div class="imersao-schedule-fields">
          <label class="confirm-field">Data e hora de liberação<input type="datetime-local" name="opensAt" value="${scheduleValue(opensAt)}" required></label>
          ${mission ? `<label class="confirm-field">Prazo de entrega<input type="datetime-local" name="closesAt" value="${scheduleValue(mission.closesAt)}" required></label>` : ''}
        </div>
        <div class="row"><button class="btn" type="submit" ${canEditSchedule ? '' : 'disabled'}>Salvar horários</button>
          ${mission ? '' : '<button class="btn ghost" type="button" data-close-dialog>Fechar</button>'}</div>
        <p class="cap" role="status" data-schedule-status></p>
      </form>
      <p class="confirm-error" id="dialogError" role="status"></p>
      ${mission ? `<form class="imersao-fields" data-form="materials" data-mission="${id}">
        <h3>Materiais da missão</h3>
        <label class="confirm-field">Instruções da missão<textarea name="briefing" maxlength="6000" required>${e(material?.briefing)}</textarea></label>
        <label class="confirm-field">Link dos materiais (opcional)<input type="url" name="asset" value="${e(material?.asset)}"></label>
        <div class="row"><button class="btn" type="submit">Salvar materiais</button><button class="btn ghost" type="button" data-close-dialog>Fechar</button></div>
      </form>` : ''}`;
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

  view.addEventListener('click', event => {
    const row = event.target.closest('[data-response-row]');
    if (!row) return;
    const toggle = row.querySelector('.imersao-response-toggle');
    const control = event.target.closest('button, a');
    if (control && control !== toggle) return;
    const details = document.getElementById(toggle.getAttribute('aria-controls'));
    const expanded = details.hidden;
    details.hidden = !expanded;
    toggle.setAttribute('aria-expanded', String(expanded));
  });

  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || !current) return;
    const { screen:newScreen, action, copyTeam, copyReviewer, copyTestReviewer, missing, filter:newFilter, stage:newStage,
      reopen, deliveries, instructions, editReviewer:reviewer, closeDialog } = button.dataset;
    if (closeDialog !== undefined) return dialog.close();
    if (instructions) return editMission(instructions);
    if (reviewer) return editReviewer(reviewer);
    if (deliveries) return run(button, () => showDeliveries(button, token));
    if (newScreen) { screen = newScreen; notify(''); return render(); }
    if (missing !== undefined) { screen = 'pessoas'; filter = missing; search = ''; return render(); }
    if (newFilter) { filter = newFilter; return render(); }
    if (newStage !== undefined) { stage = Number(newStage); return render(); }
    if (action === 'cancel-teams') { editingAssignments = undefined; return render(); }
    if (action === 'close' && !confirm('Encerrar a apuração e bloquear novas alterações nas fichas?')) return;
    if (reopen && !confirm(`Liberar ${current.missions[stage].title} para o Trio ${reopen} por 30 minutos?`)) return;
    if (!action && copyTeam === undefined && !copyReviewer && !copyTestReviewer && !reopen) return;
    run(button, async () => {
      if (action === 'toggle-rehearsal') {
        const { rehearsalEnabled } = await api('admin-rehearsal', { enabled:button.getAttribute('aria-checked') !== 'true' });
        render();
        view.querySelector('[data-action="toggle-rehearsal"]').focus({ preventScroll:true });
        return notify(rehearsalEnabled ? 'Trio de teste ativado.' : 'Trio de teste desativado.');
      }
      if (action === 'load-finalists') {
        if (!roster) roster = (await api('admin-finalists')).finalists;
        editingAssignments = new Map(composition().flatMap(team => team.people.map(person => [person.id,team.id])));
        render();
        return view.querySelector('[data-form=teams] select')?.focus();
      }
      if (action === 'confirm-teams') return saveTeams(draftGroups);
      if (action === 'refresh-banca') {
        current = await api('admin-status');
        render();
        view.querySelector('[data-action="refresh-banca"]')?.focus({ preventScroll:true });
        return notify('Situação da banca atualizada.');
      }
      if (action === 'close') { current = await api('admin-banca', { open:false }); return render(); }
      if (copyTeam !== undefined || copyReviewer || copyTestReviewer) {
        const input = button.parentElement.querySelector('input');
        const address = copyTeam !== undefined ? participantLink : input.value;
        try { await navigator.clipboard.writeText(address); notify('Link copiado.'); }
        catch {
          if (!input) throw new Error('Não foi possível copiar automaticamente. Use o link Abrir ficha.');
          input.focus(); input.select(); notify('Link selecionado. Use o comando Copiar.');
        }
        return;
      }
      if (reopen) {
        current = await api('admin-reopen-delivery', { team:reopen, missionId:current.missions[stage].id });
        render();
      }
    });
  });

  view.addEventListener('input', event => {
    if (event.target.id !== 'teamSearch') return;
    search = event.target.value;
    document.getElementById('peopleRows').innerHTML = peopleRows();
  });

  view.addEventListener('change', event => {
    const select = event.target;
    if (select.form?.dataset.form !== 'teams') return;
    editingAssignments.set(select.name,select.value);
    select.form.outerHTML = teamEditor();
    view.querySelector('[data-form=teams]').elements.namedItem(select.name)?.focus();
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
        return saveTeams(readAssignments(form));
      }
      if (form.dataset.form === 'materials') {
        current = await api('admin-materials', { ...fields, missionId:form.dataset.mission });
        dialog.close();
        notify('Missão salva.');
      }
      if (form.dataset.form === 'schedule') {
        form.querySelector('[data-schedule-status]').textContent = '';
        current = await api('admin-stage-schedule', { ...fields, missionId:form.dataset.mission });
        dialog.querySelector('#dialogError').textContent = '';
        form.querySelector('[data-schedule-status]').textContent = 'Horários salvos.';
        return render();
      }
      if (form.dataset.form === 'reviewer') {
        current = await api('admin-reviewer', { ...fields, reviewer:form.dataset.reviewer });
        dialog.close();
        notify('Parecerista salvo. O link individual está no Controle.');
      }
      if (form.dataset.form === 'open') {
        const message = form.querySelector('#imersaoBancaPendencias')
          ? 'Liberar as notas para os seis pareceristas mesmo com entregas pendentes? Os trios ainda poderão enviar nos horários previstos.'
          : 'Liberar as notas para os seis pareceristas?';
        if (!confirm(message)) return;
        current = await api('admin-banca', { open:true, rulesConfirmed:true });
        notify('Banca aberta. As notas estão liberadas.');
      }
      if (form.dataset.form === 'champion') {
        const { championTeamId } = await api('admin-declare-champion', fields);
        current.championTeamId = championTeamId;
        notify(`TRIO ${championTeamId} declarado campeão da banca.`);
      }
      render();
      if (form.dataset.form === 'login') scrollToSection();
    });
  });

  dialog.addEventListener('close', () => { dialog.replaceChildren(); });
  function scrollToSection() {
    if (location.hash === '#teste-mastertech') document.getElementById('teste-mastertech')?.scrollIntoView();
    if (location.hash === '#pareceristas-teste') document.getElementById('pareceristas-teste')?.scrollIntoView();
    if (location.hash === '#simular' && current) {
      if (draftGroups || current.teams.every(team => team.members?.length === 3)) {
        location.replace(simulateAccess());
        return;
      }
      document.getElementById('links')?.scrollIntoView();
    }
    if (location.hash === '#links' || (draftGroups && draftFromLink)) document.getElementById('links')?.scrollIntoView();
    if (location.hash === '#pareceristas') document.getElementById('pareceristas')?.scrollIntoView();
  }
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
    scrollToSection();
  })();
})();
