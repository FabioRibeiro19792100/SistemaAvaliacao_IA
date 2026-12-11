(() => {
  'use strict';

  const integrated = document.getElementById('view-imersao');
  const search = new URLSearchParams(location.search);
  const params = new URLSearchParams(location.hash.slice(1));
  const role = integrated ? (search.get('etapa') === 'imersao-parecerista' ? 'reviewer' : 'admin') : 'team';
  if (role === 'team' && search.get('area') !== 'trio' && params.get('role') !== 'team') return;
  const app = document.getElementById({ team:'app', reviewer:'view-avaliacao', admin:'imersaoAdminApp' }[role]);
  const feedback = document.getElementById({ team:'feedback', reviewer:'notify', admin:'imersaoAdminFeedback' }[role]);
  const tokenKey = `imersao_2026_${role}`;
  const directToken = role !== 'admin' && params.get('role') === role ? params.get('acesso') : null;
  let token = directToken || sessionStorage.getItem(tokenKey);
  if (directToken) {
    sessionStorage.setItem(tokenKey, token);
    history.replaceState(null, '', role === 'reviewer' ? '?etapa=imersao-parecerista' : '?area=trio');
  }
  let saveButton;
  let nextButton;
  if (role === 'reviewer') {
    app.classList.add('imersao-reviewer');
    app.querySelector('.reviewer-eval-topbar strong').textContent = 'MARATONA IA 2026 · Banca final da Imersão';
    app.querySelector('.intro-avaliacao p').textContent = 'Atribua pontos para cada critério.';
    app.querySelector('#layoutSplit .parecer-box').hidden = true;
    app.querySelector('#layoutSplit .aval-progress-meta').hidden = true;
    saveButton = document.getElementById('btnSalvarAvaliacao');
    saveButton.removeAttribute('onclick');
    saveButton.type = 'submit';
    saveButton.setAttribute('form', 'imersaoGradeForm');
    nextButton = document.getElementById('btnProximaPendente');
    nextButton.removeAttribute('onclick');
    nextButton.addEventListener('click', () => {
      const pending = current?.teams.find(item => !item.sheet && item.id !== currentTeam);
      if (pending) selectTeam(pending.id);
    });
  } else if (role === 'team') document.getElementById('title').textContent = 'Meu trio';

  let current;
  let roster;
  let currentTeam = '1';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => (
    { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]
  ));
  const date = value => new Date(value).toLocaleString('pt-BR', {
    timeZone:'America/Sao_Paulo', day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit',
  });
  const score = value => value == null ? '—' : (value / 3).toLocaleString('pt-BR', {
    minimumFractionDigits:2, maximumFractionDigits:2,
  });
  const statusLabel = { preparacao:'Preparação', aberta:'Banca aberta', encerrada:'Banca encerrada' };

  function message(text, error = false) {
    if (role === 'reviewer') {
      if (text) notify(text);
      return;
    }
    feedback.textContent = text;
    feedback.classList.toggle('error', error);
  }

  async function api(action, body = {}) {
    const response = await fetch('./api/imersao', {
      method:'POST', headers:{ 'Content-Type':'application/json' },
      body:JSON.stringify({ action, token, ...body }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      const error = new Error(data?.error || 'A API da Imersão está indisponível.');
      error.status = response.status;
      throw error;
    }
    return data;
  }

  const members = team => team.members?.map(person => esc(person.name)).join(' · ') || 'Composição pendente';
  const badge = video => video.submittedAt
    ? `<span class="pill ok">Recebido · ${date(video.submittedAt)}</span>`
    : `<span class="pill ${video.open ? 'open' : ''}">${video.open ? 'Aceitando envios' : 'Aguardando envio'}</span>`;
  const missionTitle = id => current.missions.find(item => item.id === id)?.title || '';
  const videoAction = (video, team, label) => video.url
    ? `<a class="btn btn-secondary btn-sm" href="${esc(video.url)}" target="_blank" rel="noopener noreferrer">${label}</a>`
    : `<button type="button" class="btn btn-secondary btn-sm" data-action="play" data-team="${team}" data-mission="${video.id}">${label}</button>`;

  function videoCard(video, team) {
    return `<section class="video">
      <h3>${esc(missionTitle(video.id))}</h3>
      <div>${badge(video)}</div>
      ${video.submittedAt ? `${videoAction(video, team, video.url ? 'Abrir no YouTube' : 'Carregar vídeo')}
        <small><strong>Ferramentas de IA</strong> ${esc(video.tools)}</small>
        <small><strong>Escolhas criativas</strong> ${esc(video.choices)}</small>` : ''}
    </section>`;
  }

  function teamPage() {
    return `<section class="panel"><div class="row"><h2>Trio ${current.id}</h2><button data-action="refresh">Atualizar</button></div><p>${members(current)}</p></section>` +
      current.missions.map((mission, index) => {
        if (mission.locked) return `<section class="panel"><h2>${esc(mission.title)}</h2>
          <p class="subtle">Disponível em ${date(mission.opensAt)} · horário de Brasília</p></section>`;
        const video = current.videos[index];
        const materials = video.materials;
        return `<section class="panel">
          <div class="row"><div><h2>${mission.title}</h2><p class="subtle">${mission.day}/12, das 10h30 às 18h30 · Brasília</p></div>${badge(video)}</div>
          <p>${esc(mission.summary)}</p>
          ${materials ? `<p class="briefing">${esc(materials.briefing)}</p><a href="${esc(materials.asset)}" target="_blank" rel="noopener noreferrer">Abrir o acervo da missão</a>` : ''}
          ${video.open ? `<form class="stack" data-action="delivery" data-mission="${mission.id}">
            <label>Link do vídeo no YouTube <small>Publique como não listado. O vídeo deve ser vertical e ter até 1 minuto.</small><input name="videoUrl" type="url" value="${esc(video.url)}" placeholder="https://youtu.be/..." required></label>
            <label>Ferramentas de IA usadas<input name="tools" required maxlength="600"></label>
            <label>Escolhas criativas<textarea name="choices" required maxlength="1600"></textarea></label>
            <label class="check"><input type="checkbox" name="checklist" required><span>Conferi que o link abre sem login e que o vídeo inclui legendas e recursos de acessibilidade.</span></label>
            <div><button type="submit" class="primary">${video.submittedAt ? 'Enviar nova versão' : 'Enviar vídeo'}</button></div>
          </form>` : ''}
          ${video.submittedAt ? videoAction(video, current.id, 'Abrir vídeo enviado') : ''}
        </section>`;
      }).join('');
  }

  function reviewerPage() {
    const teams = current?.teams || [];
    const team = teams.find(item => item.id === currentTeam) || teams[0];
    const locked = current?.status !== 'aberta';
    const evidence = document.getElementById('avalGridSplit');
    const grade = document.getElementById('critGridSplit');
    document.querySelector('#reviewerEvalIdentity b').textContent = current?.name || 'Parecerista';
    document.getElementById('reviewerQueueProgress').textContent = team ? `${teams.filter(item => item.sheet).length} de ${teams.length} avaliados` : '';
    document.getElementById('reviewerQueueList').innerHTML = teams.map(item => `<button type="button"
      class="reviewer-queue-item${item.id === team.id ? ' active' : ''}${item.sheet ? ' completed' : ''}"
      data-action="select-team" data-team="${item.id}" aria-pressed="${item.id === team.id}">
      <span class="reviewer-queue-status" aria-hidden="true">${item.sheet ? '✓' : ''}</span>
      <span class="reviewer-queue-name">Trio ${item.id}${item.sheet ? ' · Avaliado' : ''}</span>
    </button>`).join('');
    document.getElementById('footerBar').style.display = team && !locked ? 'flex' : 'none';
    nextButton.disabled = !teams.some(item => !item.sheet && item.id !== team?.id);
    if (!team) {
      const text = current ? 'A banca ainda está em preparação.' : 'Abra o link individual enviado pela organização.';
      evidence.innerHTML = `<p class="goup-loading-state">${text}</p>${current ? '<button type="button" class="btn btn-secondary" data-action="refresh">Atualizar</button>' : ''}`;
      grade.innerHTML = '';
      return;
    }
    evidence.innerHTML = `<div class="imersao-review-content">
      <div class="goup-proposal-head"><h2 class="goup-candidate-name">Trio ${team.id}</h2></div>
      <p class="imersao-members">${members(team)}</p>
      <h3 class="titulo-coluna">Vídeos do trio</h3>
      <div class="imersao-video-list">${team.videos.map(video => videoCard(video, team.id)).join('')}</div>
    </div>`;
    grade.innerHTML = `${team.sheet ? `<p class="badge b-ok">Ficha registrada em ${date(team.sheet.savedAt)}</p>` : ''}
      <form id="imersaoGradeForm" data-action="grade" data-team="${team.id}">
        ${current.criteria.map((criterion, i) => `<div class="crit">
          <div class="criterio-visivel">
            <div class="criterio-visivel-cab"><label class="crit-nome" for="imersao-ponto-${i}">${esc(criterion.label)}</label>
              <span class="criterio-peso">Até ${criterion.max} pontos</span></div>
            <p class="crit-desc">${esc(criterion.hint)}</p>
          </div>
          <input class="imersao-points" id="imersao-ponto-${i}" type="number" name="point${i}" inputmode="numeric" min="0" max="${criterion.max}" step="1" value="${team.sheet?.points[i] ?? ''}" required ${locked ? 'disabled' : ''}>
        </div>`).join('')}
        <div class="parecer-box"><textarea aria-label="Observação opcional" placeholder="Registre uma observação complementar sobre esta avaliação." name="comment" maxlength="1600" ${locked ? 'disabled' : ''}>${esc(team.sheet?.comment)}</textarea></div>
        ${locked ? '<p>A banca foi encerrada.</p>' : ''}
      </form>`;
  }

  function selectTeam(id) {
    const form = document.getElementById('imersaoGradeForm');
    if (form?.dataset.dirty && !confirm('Trocar de trio sem salvar as alterações desta ficha?')) return;
    currentTeam = id;
    render();
    app.querySelectorAll('.aval-side-scroll, .aval-main-scroll').forEach(panel => { panel.scrollTop = 0; });
    if (matchMedia('(max-width: 900px)').matches) document.getElementById('appScroll').scrollTop = 0;
  }

  function adminPage() {
    const totals = current.teams.flatMap(team => team.videos).filter(video => video.submittedAt).length;
    const reviews = current.teams.flatMap(team => team.reviews).filter(Boolean).length;
    const existingTeam = id => current.teams.find(team => team.members?.some(person => person.id === id))?.id;
    return `<section class="panel">
      <div class="row"><h2>Controle da Imersão</h2><button data-action="refresh">Atualizar</button></div>
      <p><strong>${totals} de 15</strong> vídeos recebidos · <strong>${reviews} de 15</strong> fichas registradas</p>
      <span class="pill">${esc(statusLabel[current.status])}${current.environment === 'homolog' ? ' · Homologação' : ''}</span>
    </section>
    <section class="panel"><h2>Trios e entregas</h2>
      <div class="scroll"><table><thead><tr><th>Equipe</th>${current.missions.map(m => `<th>${m.title}</th>`).join('')}</tr></thead><tbody>
      ${current.teams.map(team => `<tr><th>Trio ${team.id}<br><small>${members(team)}</small>
        ${team.link ? `<br><button data-action="copy" data-team="${team.id}">Copiar link do trio</button>` : ''}</th>
        ${team.videos.map(video => `<td><div>${badge(video)}</div>
          ${video.submittedAt ? videoAction(video, team.id, 'Conferir vídeo') : ''}
          ${team.members && current.status === 'preparacao' && video.released ? `<button data-action="reopen" data-team="${team.id}" data-mission="${video.id}">Liberar por 30 min</button>` : ''}
        </td>`).join('')}</tr>`).join('')}
      </tbody></table></div>
      ${totals || current.status !== 'preparacao' ? '' : roster ? `<form class="stack" data-action="teams">
        <p>Distribua os finalistas de “Próxima fase” nos cinco trios. Salvar atualiza os links das equipes.</p>
        <div class="duo">${roster.map(person => `<label>${esc(person.name)}<select name="${esc(person.id)}" required>
          <option value="">Selecione o trio</option>${current.teams.map(team =>
            `<option value="${team.id}" ${existingTeam(person.id) === team.id ? 'selected' : ''}>Trio ${team.id}</option>`).join('')}
          </select></label>`).join('')}</div>
        <div><button class="primary" type="submit">Salvar composição</button></div>
      </form>` : '<button data-action="roster">Carregar 15 finalistas</button>'}
    </section>
    <section class="panel"><h2>Briefings e acervo</h2>${current.missions.map(mission => `<details>
      <summary>${mission.title} · ${mission.day}/12</summary>
      <form class="stack" data-action="materials" data-mission="${mission.id}">
        <label>Briefing<textarea name="briefing" maxlength="6000" required>${esc(current.materials[mission.id]?.briefing)}</textarea></label>
        <label>Endereço HTTPS do acervo<input name="asset" type="url" value="${esc(current.materials[mission.id]?.asset)}" required></label>
        <div><button type="submit">Salvar materiais</button></div>
      </form></details>`).join('')}</section>
    <section class="panel"><h2>Banca final</h2>
      <div class="cards">${current.reviewers.map(reviewer => `<form class="stack" data-action="reviewer" data-reviewer="${reviewer.id}">
        <label>Parecerista ${reviewer.id}<input name="name" maxlength="120" value="${esc(reviewer.name)}" required ${current.teams.some(team => team.reviews[Number(reviewer.id)-1]) || current.status === 'encerrada' ? 'readonly' : ''}></label>
        ${current.status !== 'encerrada' && !current.teams.some(team => team.reviews[Number(reviewer.id)-1]) ? `<button type="submit">${reviewer.link ? 'Atualizar e renovar link' : 'Cadastrar parecerista'}</button>` : ''}
        ${reviewer.link ? `<div class="imersao-reviewer-actions"><button type="button" data-action="copy" data-reviewer="${reviewer.id}">Copiar link individual</button>
          <button type="button" data-action="open-reviewer" data-reviewer="${reviewer.id}">Abrir ficha</button></div>` : ''}
      </form>`).join('')}</div>
      <div class="scroll"><table><thead><tr><th>Trio</th>${current.reviewers.map((r, i) => `<th>${esc(r.name || `Parecerista ${i + 1}`)}</th>`).join('')}<th>Total / 100</th></tr></thead><tbody>
        ${current.results.map(result => {
          const team = current.teams.find(item => item.id === result.id);
          return `<tr><th>Trio ${team.id}</th>${team.reviews.map(done => `<td><span class="pill ${done ? 'ok' : ''}">${done ? 'Registrada' : 'Pendente'}</span></td>`).join('')}
          <td>${score(result.total)}${result.points ? `<details><summary>Por critério</summary>${result.points.map((points, i) => `<p><small>${esc(current.criteria[i].label)}</small> ${score(points)} / ${current.criteria[i].max}</p>`).join('')}</details>` : ''}</td></tr>`;
        }).join('')}</tbody></table></div>
      ${current.status === 'preparacao' ? `<form class="stack" data-action="open-banca">
        <label class="check"><input name="confirmed" type="checkbox" required><span>A Globo validou uma ficha por trio, média simples das três fichas e desempate pelo primeiro critério.</span></label>
        <div><button class="primary" type="submit" ${totals !== 15 || !current.reviewers.every(r => r.link) ? 'disabled' : ''}>Abrir banca</button></div>
      </form>` : current.status === 'aberta' ? `<button class="primary" data-action="close-banca" ${reviews !== 15 ? 'disabled' : ''}>Encerrar apuração</button>` : '<p class="pill ok">Apuração encerrada</p>'}
    </section>`;
  }

  function render() {
    if (role === 'reviewer') return reviewerPage();
    if (current) app.innerHTML = { admin:adminPage, team:teamPage }[role]();
    else if (role === 'admin') app.innerHTML = '<div><button class="btn btn-primary" type="button" data-action="login">Entrar no controle da Imersão</button></div>';
    else app.innerHTML = '<section class="panel"><h2>Use o link de acesso à Imersão</h2><p>A equipe da Maratona envia os links dos trios e dos pareceristas.</p></section>';
  }

  function requestAdminLogin() {
    openAuthPrompt('imersao', {
      returnFocus:app.querySelector('[data-action="login"]'),
      async authenticate(password) {
        const access = await api('admin-login', { password });
        const status = await api('admin-status', { token:access.token });
        sessionStorage.setItem(tokenKey, access.token);
        token = access.token;
        current = status;
      },
      afterSuccess() {
        message('');
        render();
        const title = app.querySelector('h2');
        title.tabIndex = -1;
        title.focus();
      },
    });
  }

  async function refresh() {
    if (token) {
      try { current = await api(`${role}-status`); }
      catch (error) {
        if (error.status === 401) {
          sessionStorage.removeItem(tokenKey);
          token = null;
          current = null;
          message(error.message, true);
        } else throw error;
      }
    }
    render();
  }

  function accessUrl(kind, link) {
    const url = new URL(kind === 'reviewer' ? './avaliacao.html?etapa=imersao-parecerista' : './imersao.html?area=trio', location.href);
    url.hash = new URLSearchParams({ role:kind, acesso:link });
    return url.href;
  }

  async function run(control, operation) {
    control.disabled = true;
    message('');
    try { await operation(); }
    catch (error) { message(error.message, true); }
    finally { control.disabled = false; }
  }

  app.addEventListener('input', event => {
    const grade = event.target.closest('#imersaoGradeForm');
    if (grade) grade.dataset.dirty = '1';
  });

  app.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const { action, team, reviewer, mission } = button.dataset;
    if (action === 'login') return requestAdminLogin();
    if (action === 'select-team') return selectTeam(team);
    if (action === 'open-reviewer') {
      const item = current.reviewers.find(r => r.id === reviewer);
      if (item?.link) window.open(accessUrl('reviewer', item.link), '_blank', 'noopener,noreferrer');
      return;
    }
    run(button, async () => {
      if (action === 'refresh') return refresh();
      if (action === 'roster') {
        roster = (await api('admin-finalists')).finalists;
        return render();
      }
      if (action === 'copy') {
        const item = team ? current.teams.find(t => t.id === team) : current.reviewers.find(r => r.id === reviewer);
        const link = accessUrl(team ? 'team' : 'reviewer', item.link);
        await navigator.clipboard.writeText(link);
        return message('Link copiado.');
      }
      if (action === 'play') {
        const { url } = await api('play-video', { team, role, missionId:mission });
        const video = document.createElement('video');
        video.src = url;
        video.controls = true;
        video.playsInline = true;
        video.style.cssText = 'display:block;width:100%;max-height:52vh;background:#130e20';
        button.replaceWith(video);
        return;
      }
      if (action === 'reopen' && confirm(`Liberar o envio de ${missionTitle(mission)} para o Trio ${team} por 30 minutos?`)) {
        current = await api('admin-reopen-delivery', { team, missionId:mission });
        render();
      }
      if (action === 'close-banca' && confirm('Encerrar a apuração e bloquear novas alterações nas fichas?')) {
        current = await api('admin-banca', { open:false });
        render();
      }
    });
  });

  app.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    if (!form.dataset.action) return;
    const submit = event.submitter || form.querySelector('button[type=submit]') || saveButton;
    const fields = new FormData(form);
    const { action, mission, team, reviewer } = form.dataset;
    run(submit, async () => {
      if (action === 'delivery') {
        const { submittedAt } = await api('submit-video', {
          missionId:mission, videoUrl:fields.get('videoUrl'), tools:fields.get('tools'), choices:fields.get('choices'),
          checklist:fields.get('checklist') === 'on',
        });
        message(`Vídeo recebido em ${date(submittedAt)}.`);
        return refresh();
      }
      if (action === 'grade') {
        const points = current.criteria.map((_, i) => Number(fields.get(`point${i}`)));
        const { sheet } = await api('save-grade', { team, points, comment:fields.get('comment') });
        current.teams.find(item => item.id === team).sheet = sheet;
        delete form.dataset.dirty;
        message(`Avaliação do Trio ${team} registrada.`);
      }
      if (action === 'teams') {
        const assignments = current.teams.map(team => roster.filter(person => fields.get(person.id) === team.id).map(person => person.id));
        current = await api('admin-teams', { assignments });
        roster = null;
        message('Composição dos trios registrada.');
      }
      if (action === 'reviewer') {
        current = await api('admin-reviewer', { reviewer, name:fields.get('name') });
        message('Parecerista cadastrado. O link individual está pronto para copiar.');
      }
      if (action === 'materials') {
        current = await api('admin-materials', { missionId:mission, ...Object.fromEntries(fields) });
        message('Materiais salvos.');
      }
      if (action === 'open-banca') {
        if (!confirm('Abrir os vídeos e as fichas para os três pareceristas?')) return;
        current = await api('admin-banca', { open:true, rulesConfirmed:fields.get('confirmed') === 'on' });
        message('Banca aberta.');
      }
      render();
    });
  });

  const start = () => refresh().then(() => {
    if (role === 'admin' && !token && integrated.classList.contains('active')) requestAdminLogin();
  }).catch(error => {
    render();
    if (role === 'reviewer') document.getElementById('avalGridSplit').textContent = error.message;
    message(error.message, true);
  });
  if (role === 'admin') {
    window.openImersaoAdmin = start;
    if (integrated.classList.contains('active')) start();
  } else start();
})();
