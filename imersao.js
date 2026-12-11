(() => {
  'use strict';
  const search = new URLSearchParams(location.search);
  if (search.get('etapa') !== 'imersao-parecerista') return;
  const preview = search.get('previa') === '1';
  const params = new URLSearchParams(location.hash.slice(1));
  const app = document.getElementById('view-avaliacao');
  const tokenKey = preview ? 'imersao_2026_admin' : 'imersao_2026_reviewer';
  const directToken = !preview && params.get('role') === 'reviewer' ? params.get('acesso') : null;
  let token = directToken || sessionStorage.getItem(tokenKey);
  if (directToken) {
    sessionStorage.setItem(tokenKey, token);
    history.replaceState(null, '', '?etapa=imersao-parecerista');
  }
  app.classList.add('imersao-reviewer');
  app.querySelector('.reviewer-eval-topbar strong').textContent = 'MARATONA IA 2026 · Banca final da Imersão';
  if (preview) {
    const back = document.createElement('a');
    back.className = 'imersao-preview-back';
    back.href = './imersao-admin.html#pareceristas';
    back.textContent = '← Voltar ao painel';
    app.querySelector('.reviewer-eval-topbar').append(back);
  }
  app.querySelector('.intro-avaliacao p').textContent = 'Selecione uma nota de 1 a 4 para cada critério.';
  app.querySelector('#layoutSplit .parecer-box').hidden = true;
  app.querySelector('#layoutSplit .aval-progress-meta').hidden = true;
  const saveButton = document.getElementById('btnSalvarAvaliacao');
  saveButton.removeAttribute('onclick');
  saveButton.type = 'submit';
  saveButton.setAttribute('form', 'imersaoGradeForm');
  const nextButton = document.getElementById('btnProximaPendente');
  nextButton.removeAttribute('onclick');
  nextButton.addEventListener('click', () => {
    const pending = current?.teams.find(item => !item.sheet && item.id !== currentTeam);
    if (pending) selectTeam(pending.id);
  });

  let current;
  let currentTeam = '1';
  const drawer = document.createElement('dialog');
  drawer.className = 'results-stats-drawer imersao-member-drawer open';
  drawer.setAttribute('aria-labelledby','imersaoProfileName');
  document.body.append(drawer);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => (
    { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]
  ));
  const date = value => new Date(value).toLocaleString('pt-BR', {
    timeZone:'America/Sao_Paulo', day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit',
  });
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

  function videoCard(video, team, index) {
    const mission = current.missions.find(item => item.id === video.id);
    const action = preview ? '<span class="workshop-artifact-pending">Vídeo da missão</span>'
      : video.url ? `<a class="workshop-artifact-link" href="${esc(video.url)}" target="_blank" rel="noopener noreferrer">Abrir vídeo no YouTube</a>`
      : `<button type="button" class="btn btn-secondary btn-sm" data-action="play" data-team="${team}" data-mission="${video.id}">Carregar vídeo</button>`;
    return `<details class="workshop-evidence-stage ${index > 0 ? 'stage-fase' + index : ''}">
      <summary><span class="workshop-stage-heading"><strong class="workshop-stage-title">${esc(mission?.title)}</strong></span>
      <span class="workshop-stage-meta"><span class="workshop-stage-status ${video.submittedAt ? 'is-sent' : ''}">${video.submittedAt ? 'Entrega registrada' : 'Ainda não enviado'}</span></span></summary>
      <div class="workshop-evidence-stage-body imersao-delivery">
        ${video.submittedAt ? `${action}
          <p><strong>Ferramentas de IA</strong><br>${esc(video.toolUses?.map(entry => `${entry.name} — ${entry.use}`).join('\n') || video.tools)}</p>
          <p><strong>Escolhas criativas</strong><br>${esc(video.choices)}</p>` : '<p>Aguardando envio.</p>'}
      </div></details>`;
  }

  function memberList(team) {
    return `<ul class="imersao-member-list" id="imersao-members-${team.id}">
      ${team.members.map(person => `<li><button type="button" data-action="profile" data-team="${team.id}"
        data-member="${esc(person.id)}" aria-haspopup="dialog">${esc(person.name)}</button></li>`).join('')}
    </ul>`;
  }

  function profileBody(profile) {
    const fields = [
      ['Universidade',profile.institution], ['Curso',profile.course], ['Período',profile.period], ['UF',profile.state],
    ].filter(([,value]) => value);
    const link = (url,label) => typeof url === 'string' && url.startsWith('https://')
      ? `<a class="btn btn-secondary btn-sm" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>` : '';
    return `<section><h3>Inscrição</h3>
      ${fields.length ? `<dl class="imersao-profile-data">${fields.map(([label,value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>` : ''}
      ${profile.introduction ? `<p><strong>Apresentação pessoal</strong><br>${esc(profile.introduction)}</p>` : ''}
      ${profile.tools ? `<p><strong>Uso de IA</strong><br>${esc(profile.tools)}</p>` : ''}
      <div class="imersao-profile-links">${link(profile.originalVideo,'Vídeo da inscrição')}</div></section>
      <section><h3>Workshop</h3>
      ${profile.responses ? profile.responses.map(response => `<details class="workshop-evidence-stage">
        <summary><strong class="workshop-stage-title">${esc(response.label)}</strong>
          <span class="workshop-stage-status ${response.submitted ? 'is-sent' : ''}">${response.submitted ? 'Enviado' : 'Pendente'}</span></summary>
        <div class="workshop-evidence-stage-body">
          ${response.submitted ? workshopFieldsHTML(response) + response.fields.filter(field => field.type === 'url').map(field => link(field.value,'Abrir entrega')).join('')
            : '<p>Aguardando envio.</p>'}
        </div></details>`).join('') : '<p>As respostas do Workshop estão indisponíveis no momento.</p>'}
      </section>`;
  }

  async function showProfile(teamId, memberId) {
    const team = current.teams.find(item => item.id === teamId);
    const person = team?.members.find(item => item.id === memberId);
    if (!person) return;
    drawer.innerHTML = `<div class="results-drawer-head"><div><span class="workshop-evidence-sub">Trio ${teamId}</span>
      <h2 class="workshop-evidence-title" id="imersaoProfileName">${esc(person.name)}</h2></div>
      <form method="dialog"><button class="btn btn-secondary btn-sm" type="submit" autofocus>Fechar</button></form></div>
      <div class="results-drawer-body" aria-live="polite">Carregando perfil…</div>`;
    drawer.showModal();
    const body = drawer.querySelector('.results-drawer-body');
    try {
      const { profile } = await api(preview ? 'admin-preview-profile' : 'reviewer-profile',{ team:teamId, memberId });
      if (body.isConnected) body.innerHTML = profileBody(profile);
    } catch (error) { if (body.isConnected) body.textContent = error.message; }
  }
  drawer.addEventListener('close', () => drawer.replaceChildren());

  function reviewerPage() {
    const teams = current?.teams || [];
    const team = teams.find(item => item.id === currentTeam) || teams[0];
    const locked = current?.status !== 'aberta';
    const evidence = document.getElementById('avalGridSplit');
    const grade = document.getElementById('critGridSplit');
    document.querySelector('#reviewerEvalIdentity b').textContent = current?.name || 'Parecerista';
    document.getElementById('reviewerQueueProgress').textContent = team ? `${teams.filter(item => item.sheet).length} de ${teams.length} avaliados` : '';
    document.getElementById('reviewerQueueList').innerHTML = teams.map(item => `<div class="imersao-queue-trio"><button type="button"
      class="reviewer-queue-item${item.id === team.id ? ' active' : ''}${item.sheet ? ' completed' : ''}"
      data-action="select-team" data-team="${item.id}" aria-expanded="${item.id === team.id}">
      <span class="reviewer-queue-status" aria-hidden="true">${item.sheet ? '✓' : ''}</span>
      <span class="reviewer-queue-name">Trio ${item.id}${item.sheet ? ' · Avaliado' : ''}</span>
    </button>${item.id === team.id ? memberList(item) : ''}</div>`).join('');
    document.getElementById('footerBar').style.display = team && !locked ? 'flex' : 'none';
    nextButton.disabled = !teams.some(item => !item.sheet && item.id !== team?.id);
    if (!team) {
      const text = preview ? 'Entre no painel para abrir a prévia da ficha.' :
        current ? 'A banca ainda está em preparação.' : 'Abra o link individual enviado pela organização.';
      evidence.innerHTML = `<p class="goup-loading-state">${text}</p>${current ? '<button type="button" class="btn btn-secondary" data-action="refresh">Atualizar</button>' : ''}`;
      grade.innerHTML = '';
      return;
    }
    evidence.innerHTML = `<div class="imersao-review-content">
      ${preview ? '<p class="workshop-evidence-sub">Prévia da ficha · notas de exemplo</p>' : ''}
      <div class="goup-proposal-head"><h2 class="goup-candidate-name">Trio ${team.id}</h2></div>
      <section class="workshop-evidence">
        <div class="workshop-evidence-artifacts"><span class="workshop-evidence-artifacts-label">Apresentação final</span>
        ${preview ? '<span class="workshop-artifact-pending">Link da apresentação</span>'
          : team.presentation ? `<a class="workshop-artifact-link" href="${esc(team.presentation.url)}" target="_blank" rel="noopener noreferrer">Abrir apresentação</a>`
          : '<span class="workshop-artifact-pending">Aguardando envio</span>'}</div>
        ${team.videos.map((video,index) => videoCard(video, team.id, index)).join('')}
      </section>
    </div>`;
    grade.innerHTML = `${team.sheet ? `<p class="badge b-ok">Ficha registrada em ${date(team.sheet.savedAt)}</p>` : ''}
      <form id="imersaoGradeForm" data-action="grade" data-team="${team.id}">
        ${current.criteria.map((criterion, i) => `<section class="criterio crit" aria-labelledby="imersao-criterion-${i}">
          <div class="criterio-visivel">
            <div class="criterio-visivel-cab"><span class="crit-nome" id="imersao-criterion-${i}">${esc(criterion.label)}</span></div>
            <p class="crit-desc">${esc(criterion.hint)}</p>
          </div>
          ${evaluationScaleHTML({ name:`score${i}`,idPrefix:`imersao-nota-${i}-`,
            selected:REVIEWER_SCORE_LABELS[(team.sheet?.scores?.[i] ?? 0) - 1],disabled:locked,required:!locked })}
        </section>`).join('')}
        ${team.sheet?.points && !locked ? '<p class="workshop-evidence-sub">Ficha da escala anterior. Para editar, escolha as novas notas.</p>' : ''}
        <div class="parecer-box"><textarea aria-label="Observação opcional" placeholder="Registre uma observação complementar sobre esta avaliação." name="comment" maxlength="1600" ${locked ? 'disabled' : ''}>${esc(team.sheet?.comment)}</textarea></div>
        ${locked ? '<p>A banca foi encerrada.</p>' : ''}
      </form>`;
  }

  function selectTeam(id) {
    if (currentTeam === id) return;
    const form = document.getElementById('imersaoGradeForm');
    if (form?.dataset.dirty && !confirm('Trocar de trio sem salvar as alterações desta ficha?')) return;
    currentTeam = id;
    reviewerPage();
    app.querySelector(`[data-action="select-team"][data-team="${id}"]`)?.focus();
    app.querySelectorAll('.aval-side-scroll, .aval-main-scroll').forEach(panel => { panel.scrollTop = 0; });
    if (matchMedia('(max-width: 900px)').matches) document.getElementById('appScroll').scrollTop = 0;
  }

  async function refresh() {
    if (token) {
      try {
        const data = await api(preview ? 'admin-status' : 'reviewer-status');
        if (preview) {
          const reviewer = data.reviewers.find(item => item.id === search.get('parecerista'));
          const draft = data.hasDraft && data.teams.some(team => !team.members?.length) ? await api('admin-finalists') : null;
          const finalists = new Map(draft?.finalists.map(person => [person.id,person]) || []);
          current = {
            status:'aberta', name:reviewer?.name || 'Prévia da banca', missions:data.missions, criteria:data.criteria,
            teams:data.teams.map(team => ({
              id:team.id, sheet:null,
              members:team.members?.length ? team.members : (draft?.proposal?.[Number(team.id) - 1] || []).map(id => finalists.get(id)).filter(Boolean),
              videos:data.missions.map(mission => ({
                id:mission.id, submittedAt:true,
                toolUses:[{ name:'ChatGPT', use:'Rascunho e revisão do roteiro.' }],
                choices:'Escolhas criativas registradas pelo trio.',
              })),
            })),
          };
        } else current = data;
      }
      catch (error) {
        if (error.status !== 401) throw error;
        sessionStorage.removeItem(tokenKey);
        token = null;
        current = null;
        notify(error.message);
      }
    }
    reviewerPage();
  }

  app.addEventListener('input', event => {
    const form = event.target.closest('#imersaoGradeForm');
    if (form) form.dataset.dirty = '1';
  });

  app.addEventListener('click', async event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const { action, team, mission, member } = button.dataset;
    if (action === 'select-team') return selectTeam(team);
    if (action === 'profile') return showProfile(team,member);
    if (!['refresh','play'].includes(action)) return;
    button.disabled = true;
    try {
      if (action === 'refresh') await refresh();
      else {
        const { url } = await api('play-video', { team, role:'reviewer', missionId:mission });
        const video = document.createElement('video');
        Object.assign(video,{ src:url, controls:true, playsInline:true });
        video.className = 'imersao-player';
        button.replaceWith(video);
      }
    } catch (error) { notify(error.message); }
    finally { button.disabled = false; }
  });

  app.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id !== 'imersaoGradeForm') return;
    event.preventDefault();
    saveButton.disabled = true;
    const fields = new FormData(form);
    try {
      const scores = current.criteria.map((_, i) => REVIEWER_SCORE_LABELS.indexOf(fields.get(`score${i}`)) + 1);
      const team = form.dataset.team;
      const comment = fields.get('comment');
      const sheet = preview ? { scores, comment, savedAt:new Date().toISOString() }
        : (await api('save-grade', { team, scores, comment })).sheet;
      current.teams.find(item => item.id === team).sheet = sheet;
      delete form.dataset.dirty;
      reviewerPage();
      notify(preview ? 'Nota preenchida na prévia.' : `Avaliação do Trio ${team} registrada.`);
    } catch(error) { notify(error.message); }
    finally { saveButton.disabled = false; }
  });

  refresh().catch(error => {
    reviewerPage();
    document.getElementById('avalGridSplit').textContent = error.message;
    notify(error.message);
  });
})();
