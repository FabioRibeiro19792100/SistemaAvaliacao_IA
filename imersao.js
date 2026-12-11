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
  app.querySelector('.intro-avaliacao p').textContent = 'Atribua pontos para cada critério.';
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

  function profiles(team) {
    return `<section class="imersao-profiles"><h3 class="workshop-evidence-title">Perfis dos integrantes</h3>
      ${!team.members.length ? '<p>Formação do trio em revisão.</p>' : ''}
      ${team.members.map(person => {
        const profile = person.profile || {};
        const education = [profile.institution,profile.course,profile.period,profile.state].filter(Boolean).map(esc).join(' · ');
        return `<details class="workshop-evidence-stage"><summary><span class="workshop-stage-heading">
          <strong class="workshop-stage-title">${esc(person.name)}</strong>${education ? `<span class="workshop-stage-subtitle">${education}</span>` : ''}</span>
          <span></span></summary><div class="workshop-evidence-stage-body imersao-delivery">
            ${profile.tools ? `<p><strong>Uso de IA na inscrição</strong><br>${esc(profile.tools)}</p>` : ''}
            ${profile.workshopTitle ? `<p><strong>Projeto do Workshop</strong><br>${esc(profile.workshopTitle)}</p>` : ''}
            <div class="imersao-profile-links">${profile.originalVideo ? `<a class="btn btn-secondary btn-sm" href="${esc(profile.originalVideo)}" target="_blank" rel="noopener noreferrer">Vídeo da inscrição</a>` : ''}
              ${profile.prototype ? `<a class="btn btn-secondary btn-sm" href="${esc(profile.prototype)}" target="_blank" rel="noopener noreferrer">Protótipo do Workshop</a>` : ''}</div>
            ${!profile.tools && !profile.workshopTitle && !profile.originalVideo && !profile.prototype
              ? `<p>${preview ? 'Dados de trajetória disponíveis na ficha da banca.' : 'Sem outros dados de trajetória cadastrados.'}</p>` : ''}
          </div></details>`;
      }).join('')}</section>`;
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
        ${profiles(team)}
      </section>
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
    reviewerPage();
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
              members:team.members || (draft?.proposal?.[Number(team.id) - 1] || []).map(id => finalists.get(id)).filter(Boolean),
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
    const { action, team, mission } = button.dataset;
    if (action === 'select-team') return selectTeam(team);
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
      const points = current.criteria.map((_, i) => Number(fields.get(`point${i}`)));
      const team = form.dataset.team;
      const comment = fields.get('comment');
      const sheet = preview ? { points, comment, savedAt:new Date().toISOString() }
        : (await api('save-grade', { team, points, comment })).sheet;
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
