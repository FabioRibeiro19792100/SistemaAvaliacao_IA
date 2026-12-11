(() => {
  'use strict';
  const search = new URLSearchParams(location.search);
  if (search.get('etapa') !== 'imersao-parecerista') return;
  const rehearsal = search.get('teste') === 'mastertech';
  const preview = rehearsal || search.get('previa') === '1';
  const params = new URLSearchParams(location.hash.slice(1));
  const app = document.getElementById('view-avaliacao');
  const tokenKey = rehearsal ? 'imersao_rehearsal_reviewer' : preview ? 'imersao_2026_admin' : 'imersao_2026_reviewer';
  const directToken = (rehearsal && params.get('role') === 'rehearsal-reviewer') ||
    (!preview && params.get('role') === 'reviewer') ? params.get('acesso') : null;
  let token = directToken || sessionStorage.getItem(tokenKey);
  if (directToken) {
    sessionStorage.setItem(tokenKey, token);
    history.replaceState(null, '', rehearsal ? '?etapa=imersao-parecerista&teste=mastertech' : '?etapa=imersao-parecerista');
  }
  app.classList.add('imersao-reviewer');
  app.querySelector('.reviewer-eval-topbar strong').textContent = 'MARATONA IA 2026 · Banca final da Imersão';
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
  let disabledMessage = '';
  let currentTeam = rehearsal ? 'mastertech' : '1';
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

  function mediaLink(url, label, icon = 'ti-external-link', inline = false) {
    try {
      const parsed = new URL(url);
      if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) return '';
      const playable = inline && parsed.protocol === 'https:' && /\.(mp4|webm|ogv|m4v)$/i.test(parsed.pathname);
      return `<a class="imersao-media-action" href="${esc(parsed.href)}" target="_blank" rel="noopener noreferrer"${playable ? ' data-inline-video' : ''}><i class="ti ${icon}" aria-hidden="true"></i>${esc(label)}</a>`;
    } catch { return ''; }
  }

  function videoPlayer(url) {
    const video = document.createElement('video');
    Object.assign(video,{ src:url, controls:true, playsInline:true, preload:'metadata', tabIndex:0 });
    video.className = 'imersao-player';
    return video;
  }

  function videoCard(video, team) {
    const mission = current.missions.find(item => item.id === video.id);
    const action = !video.submittedAt ? '<button type="button" class="imersao-media-action" disabled><i class="ti ti-player-play" aria-hidden="true"></i>Vídeo pendente</button>'
      : video.url ? mediaLink(video.url,'Ver vídeo','ti-player-play')
      : `<button type="button" class="imersao-media-action" data-action="play" data-team="${team}" data-mission="${video.id}"><i class="ti ti-player-play" aria-hidden="true"></i>Ver vídeo</button>`;
    return `<article class="imersao-mission" data-mission="${video.id}">
      <header><div><h3>${esc(mission?.title)}</h3>${video.submittedBy ? `<p>${esc(video.submittedBy)}</p>` : ''}</div>
        ${action}</header>
      <div class="imersao-delivery" data-video-slot>
        <section><h4>Ferramentas de IA</h4>
          ${video.toolUses?.length ? `<dl class="imersao-tool-uses">${video.toolUses.map(entry =>
            `<div><dt>${esc(entry.name)}</dt><dd>${esc(entry.use)}</dd></div>`).join('')}</dl>` :
            video.tools ? `<p>${esc(video.tools)}</p>` : '<p class="imersao-pending">Aguardando resposta</p>'}</section>
        <section><h4>Escolhas criativas</h4>${video.choices ? `<p>${esc(video.choices)}</p>` : '<p class="imersao-pending">Aguardando resposta</p>'}</section>
      </div></article>`;
  }

  function memberList(team) {
    return `<ul class="imersao-member-list" id="imersao-members-${team.id}">
      ${team.members.map(person => `<li><button type="button" data-action="profile" data-team="${team.id}"
        data-member="${esc(person.id)}" aria-haspopup="dialog" title="${esc(person.name)}"><span>${esc(person.name)}</span></button></li>`).join('')}
    </ul>`;
  }

  function profileBody(profile) {
    const prototype = profile.responses?.find(response => response.activity === 'fase2');
    const format = prototype?.fields.find(field => field.id === 'q1')?.value;
    const prototypeUrl = prototype?.fields.find(field => field.id === 'link')?.value;
    const originalVideo = profile.materials?.find(item => item.label === 'Vídeo da inscrição');
    const highlights = [
      { kind:'inscricao', title:'Vídeo da inscrição', detail:'Seleção inicial', url:originalVideo?.url, action:'Ver vídeo',
        icon:'<rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 10 6-3v10l-6-3"/>' },
      { kind:'prototipo', title:'Protótipo do Workshop', detail:format, url:prototypeUrl, action:/vídeo/i.test(format) ? 'Ver vídeo' : 'Abrir protótipo',
        icon:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>' },
    ];
    const attachments = (profile.materials || []).filter(item => item !== originalVideo);
    return `<section class="imersao-profile-highlights" aria-label="Vídeo e protótipo">
        ${highlights.map(item => `<article data-media="${item.kind}"><span class="imersao-profile-media-icon"><svg viewBox="0 0 24 24" aria-hidden="true">${item.icon}</svg></span>
          <div><h3>${item.title}</h3>${item.detail ? `<p>${esc(item.detail)}</p>` : ''}
          ${mediaLink(item.url,item.action,item.action === 'Ver vídeo' ? 'ti-player-play' : 'ti-external-link',true) || '<span class="imersao-pending">Arquivo indisponível</span>'}</div></article>`).join('')}
        <div class="imersao-profile-player" hidden></div>
      </section>
      ${profile.introduction || profile.tools || attachments.length ? `<section class="imersao-profile-section"><h3>Inscrição</h3>
        ${profile.introduction ? `<div><h4>Apresentação pessoal</h4><p>${esc(profile.introduction)}</p></div>` : ''}
        ${profile.tools ? `<div><h4>Uso de IA</h4><p>${esc(profile.tools)}</p></div>` : ''}
        ${attachments.length ? `<details class="imersao-profile-attachments"><summary>Anexos da inscrição</summary><div>
          ${attachments.map(item => mediaLink(item.url,item.label,'ti-file')).join('')}</div></details>` : ''}</section>` : ''}
      <section class="imersao-profile-section imersao-profile-history"><header><h3>Histórico no desafio</h3><p>Participação no Workshop</p></header>
      ${profile.responses ? profile.responses.map(response => `<details class="workshop-evidence-stage">
        <summary><strong class="workshop-stage-title">${esc(response.label)}</strong>
          <span class="workshop-stage-status ${response.submitted ? 'is-sent' : ''}">${response.submitted ? 'Enviado' : 'Pendente'}</span></summary>
        <div class="workshop-evidence-stage-body">
          ${response.submitted ? workshopFieldsHTML(response) : '<p class="workshop-evidence-empty">Aguardando envio.</p>'}
        </div></details>`).join('') : '<p>As respostas do Workshop estão indisponíveis no momento.</p>'}
      </section>`;
  }

  async function showProfile(teamId, memberId) {
    const team = current.teams.find(item => item.id === teamId);
    const person = team?.members.find(item => item.id === memberId);
    if (!person) return;
    drawer.innerHTML = `<div class="results-drawer-head"><div><h2 class="workshop-evidence-title" id="imersaoProfileName">${esc(person.name)}</h2><div class="imersao-profile-meta"></div></div>
      <form method="dialog"><button class="btn btn-secondary btn-sm" type="submit" autofocus>Fechar</button></form></div>
      <div class="results-drawer-body" aria-live="polite">Carregando perfil…</div>`;
    drawer.showModal();
    const body = drawer.querySelector('.results-drawer-body');
    if (teamId === 'mastertech') {
      body.textContent = 'Integrante fictício do trio de teste da Mastertech.';
      return;
    }
    try {
      const { profile } = await api(preview ? 'admin-preview-profile' : 'reviewer-profile',{ team:teamId, memberId });
      if (body.isConnected) {
        const info = [profile.age ? `${profile.age} anos` : '', profile.gender, profile.course, profile.period].filter(Boolean);
        const institution = String(profile.institution || '').split(/\s+(?=\()/).filter(Boolean);
        drawer.querySelector('.imersao-profile-meta').innerHTML = `${institution.length ? `<p class="imersao-profile-institution">${institution.map(part => `<span>${esc(part)}</span>`).join('')}</p>` : ''}
          ${info.length ? `<p>${info.map(esc).join(' · ')}</p>` : ''}`;
        body.innerHTML = profileBody(profile);
      }
    } catch (error) { if (body.isConnected) body.textContent = error.message; }
  }
  drawer.addEventListener('close', () => drawer.replaceChildren());
  drawer.addEventListener('click', event => {
    const source = event.target.closest('a[data-inline-video]');
    if (!source || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const slot = drawer.querySelector('.imersao-profile-player');
    const video = videoPlayer(source.href);
    slot.innerHTML = mediaLink(source.href,'Abrir vídeo em outra aba');
    slot.prepend(video);
    slot.hidden = false;
    video.focus();
  });

  function reviewerPage() {
    const teams = current?.teams || [];
    const team = teams.find(item => item.id === currentTeam) || teams[0];
    const locked = current?.status !== 'aberta' || current.readOnly;
    const evidence = document.getElementById('avalGridSplit');
    const grade = document.getElementById('critGridSplit');
    const identity = document.getElementById('reviewerEvalIdentity');
    identity.querySelector('b').textContent = current?.name || '';
    identity.hidden = !current?.name;
    const assignments = rehearsal ? teams : teams.filter(item => item.id !== 'mastertech');
    document.getElementById('reviewerQueueProgress').textContent = team ? `${assignments.filter(item => item.sheet).length} de ${assignments.length} avaliados` : '';
    document.getElementById('reviewerQueueList').innerHTML = teams.map(item => `<div class="imersao-queue-trio"><button type="button"
      class="reviewer-queue-item${item.id === team.id ? ' active' : ''}${item.sheet ? ' completed' : ''}"
      data-action="select-team" data-team="${item.id}" aria-expanded="${item.id === team.id}">
      <span class="reviewer-queue-status" aria-hidden="true">${item.sheet ? '✓' : ''}</span>
      <span class="reviewer-queue-name">${item.label ? esc(item.label) : `Trio ${item.id}`}${item.sheet ? ' · Avaliado' : ''}</span>
    </button>${item.id === team.id ? memberList(item) : ''}</div>`).join('');
    document.getElementById('footerBar').style.display = team && !locked ? 'flex' : 'none';
    nextButton.disabled = !teams.some(item => !item.sheet && item.id !== team?.id);
    if (!team) {
      const text = rehearsal ? disabledMessage || 'Abra o link da ficha de teste pelo painel da Imersão.' : preview ? 'Entre no painel para abrir a prévia da ficha.' :
        current ? 'A banca ainda está em preparação.' : 'Abra o link individual enviado pela organização.';
      evidence.innerHTML = `<p class="goup-loading-state">${text}</p>${current ? '<button type="button" class="btn btn-secondary" data-action="refresh">Atualizar</button>' : ''}`;
      grade.innerHTML = '';
      return;
    }
    evidence.innerHTML = `<div class="imersao-review-content">
      <section class="imersao-team-evidence" aria-labelledby="imersao-deliveries">
        <div class="imersao-evidence-heading"><h2 id="imersao-deliveries">Entregas do trio</h2>
          ${rehearsal ? '<button type="button" class="imersao-media-action" data-action="refresh">Atualizar envios</button>' : ''}</div>
        ${team.videos.map(video => videoCard(video,team.id)).join('')}
        <div class="imersao-presentation"><div><h3>Apresentação final</h3>
          ${team.presentation?.submittedBy ? `<p>${esc(team.presentation.submittedBy)} · ${esc(date(team.presentation.submittedAt))}</p>` : ''}</div>
          ${mediaLink(team.presentation?.url,'Abrir apresentação') || '<button type="button" class="imersao-media-action" disabled><i class="ti ti-presentation" aria-hidden="true"></i>Apresentação pendente</button>'}</div>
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
        ${current.readOnly ? '<p>Ficha de teste disponível para consulta.</p>' : locked ? '<p>A banca foi encerrada.</p>' : ''}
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
        const data = await api(rehearsal ? 'rehearsal-reviewer' : preview ? 'admin-status' : 'reviewer-status');
        disabledMessage = '';
        if (preview && !rehearsal) {
          const reviewer = data.reviewers.find(item => item.id === search.get('parecerista'));
          const draft = data.hasDraft && data.teams.some(team => !team.members?.length) ? await api('admin-finalists') : null;
          const finalists = new Map(draft?.finalists.map(person => [person.id,person]) || []);
          current = {
            status:'aberta', name:reviewer?.name, missions:data.missions, criteria:data.criteria,
            rehearsalReviewerAccess:data.rehearsalReviewerAccess,
            teams:data.teams.map(team => ({
              id:team.id, sheet:null,
              members:team.members?.length ? team.members : (draft?.proposal?.[Number(team.id) - 1] || []).map(id => finalists.get(id)).filter(Boolean),
              videos:team.videos, presentation:team.presentation,
            })),
          };
          if (data.rehearsalPreview) current.teams.push(data.rehearsalPreview);
          if (!current.teams.some(team => team.id === currentTeam)) currentTeam = current.teams[0]?.id;
        } else current = data;
      }
      catch (error) {
        if (rehearsal && error.status === 403) {
          disabledMessage = error.message;
          current = null;
          reviewerPage();
          return;
        }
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
        const { url } = await api('play-video', { team, role:preview ? 'admin' : 'reviewer', missionId:mission });
        const video = videoPlayer(url);
        button.closest('.imersao-mission').querySelector('[data-video-slot]').prepend(video);
        button.hidden = true;
        video.focus();
      }
    } catch (error) { notify(error.message); }
    finally { button.disabled = false; }
  });

  app.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id !== 'imersaoGradeForm') return;
    event.preventDefault();
    if (current?.readOnly || current?.status !== 'aberta') return;
    saveButton.disabled = true;
    const fields = new FormData(form);
    try {
      const scores = current.criteria.map((_, i) => REVIEWER_SCORE_LABELS.indexOf(fields.get(`score${i}`)) + 1);
      const team = form.dataset.team;
      const comment = fields.get('comment');
      const testTeam = team === 'mastertech';
      const sheet = testTeam
        ? (await api('rehearsal-save-grade', { team, scores, comment, token:rehearsal ? token : current.rehearsalReviewerAccess })).sheet
        : preview ? { scores, comment, savedAt:new Date().toISOString() } : (await api('save-grade', { team, scores, comment })).sheet;
      current.teams.find(item => item.id === team).sheet = sheet;
      delete form.dataset.dirty;
      reviewerPage();
      notify(testTeam ? 'Avaliação de teste registrada.' : preview ? 'Nota preenchida na prévia.' : `Avaliação do Trio ${team} registrada.`);
    } catch(error) {
      notify(error.message);
      if (form.dataset.team === 'mastertech' && error.status === 403) await refresh().catch(failure => notify(failure.message));
    }
    finally { saveButton.disabled = false; }
  });

  refresh().catch(error => {
    reviewerPage();
    document.getElementById('avalGridSplit').textContent = error.message;
    notify(error.message);
  });
  if (preview) window.addEventListener('focus', () => {
    if (!document.getElementById('imersaoGradeForm')?.dataset.dirty) void refresh().catch(error => notify(error.message));
  });
})();
