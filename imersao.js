(() => {
  'use strict';
  const search = new URLSearchParams(location.search);
  if (search.get('etapa') !== 'imersao-parecerista') return;
  const rehearsal = search.get('teste') === 'mastertech';
  const preview = rehearsal || search.get('previa') === '1';
  const observer = !preview && search.get('observador') === '1';
  const visitorCode = observer ? search.get('convite') : null;
  const compactLayout = matchMedia('(max-width: 900px)');
  const compactObserver = observer ? compactLayout : null;
  const params = new URLSearchParams(location.hash.slice(1));
  const app = document.getElementById('view-avaliacao');
  const testReviewerId = search.get('parecerista');
  const runId = rehearsal ? search.get('ensaio') : null;
  const testSuffix = runId ? `:${runId}` : /^[2-6]$/.test(testReviewerId) ? `_${testReviewerId}` : '';
  const tokenKey = rehearsal ? `imersao_rehearsal_reviewer${testSuffix}`
    : preview ? 'imersao_2026_admin' : observer ? 'imersao_2026_observer' : 'imersao_2026_reviewer';
  const directRole = observer ? 'observer' : 'reviewer';
  const directToken = (rehearsal && params.get('role') === 'rehearsal-reviewer') ||
    (!preview && params.get('role') === directRole) ? params.get('acesso') : null;
  const observerSessionKey = visitorCode ? 'imersao_2026_visitor_session' : 'imersao_2026_observer_session';
  function readAccess(key) {
    try { return sessionStorage.getItem(key); } catch { return null; }
  }
  function rememberAccess(key, value) {
    try { sessionStorage.setItem(key, value); return true; } catch { return false; }
  }
  function forgetAccess(key) {
    try { sessionStorage.removeItem(key); } catch {}
  }
  if (directToken) {
    if (observer && directToken !== readAccess(tokenKey)) forgetAccess(observerSessionKey);
    if (rememberAccess(tokenKey, directToken)) history.replaceState(null, '', `?${search}`);
  }
  const invite = visitorCode ? null : directToken || readAccess(tokenKey);
  let token = (observer && readAccess(observerSessionKey)) || invite;
  const observerGate = document.getElementById('imersaoObserverGate');
  app.classList.add('imersao-reviewer');
  if (observer) app.classList.add('imersao-observer');
  app.querySelector('.reviewer-eval-topbar strong').textContent = 'Banca final da Imersão';
  const gradeIntro = app.querySelector('.intro-avaliacao p');
  gradeIntro.textContent = observer
    ? 'Acesso de observador · Somente leitura.'
    : 'Dê uma nota de 1 a 4 por critério.';
  const gradeStatus = document.createElement('span');
  gradeStatus.id = 'imersaoGradeStatus';
  gradeStatus.setAttribute('role', 'status');
  gradeStatus.hidden = true;
  gradeIntro.parentElement.after(gradeStatus);
  app.querySelector('#layoutSplit .parecer-box').hidden = true;
  app.querySelector('#layoutSplit .aval-progress-meta').hidden = true;
  for (const section of app.querySelectorAll('.aval-header-shell, #layoutSeq, #splitAttachmentWorkspace')) section.inert = true;
  for (const id of ['resultsStatsDrawer','resultsDrawerBackdrop','loadingNudge','btnReportarVideo','overlayVideoIssue','overlayVideoIssueConfirm']) {
    document.getElementById(id)?.remove();
  }
  const saveButton = document.getElementById('btnSalvarAvaliacao');
  saveButton.removeAttribute('onclick');
  saveButton.type = 'submit';
  saveButton.setAttribute('form', 'imersaoGradeForm');
  const nextButton = document.getElementById('btnProximaPendente');
  const trioPicker = document.getElementById('imersaoReviewerTrio');
  trioPicker.addEventListener('change', () => selectTeam(trioPicker.value));
  const resultsButton = document.getElementById('imersaoReviewerResults');
  const resultsLink = resultsButton.querySelector('a');
  const resultsLock = resultsLink.querySelector('i');
  const simulateNotice = resultsButton.querySelector('.imersao-reviewer-results-simulate');
  const completionDialog = document.getElementById('imersaoReviewerCompletion');
  const supportsCompletionNotice = typeof completionDialog.showModal === 'function';
  if (preview && !rehearsal) {
    const url = new URL(resultsLink.href);
    url.searchParams.set('previa','1');
    resultsLink.href = url.href;
  }
  const resultsDialog = document.getElementById('imersaoReviewerResultsDialog');
  const resultsContent = resultsDialog.querySelector('.imersao-reviewer-results-content');
  if (supportsCompletionNotice) {
    simulateNotice.addEventListener('click', () => {
      completionDialog.returnValue = '';
      completionDialog.showModal();
    });
    completionDialog.addEventListener('close', () => {
      if (completionDialog.returnValue === 'results' && !resultsButton.hidden && !compactLayout.matches) resultsLink.click();
    });
  }
  if (typeof resultsDialog.showModal === 'function') {
    resultsLink.setAttribute('aria-haspopup','dialog');
    resultsLink.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (resultsButton.hidden || resultsDialog.open || compactLayout.matches) return;
      const frame = document.createElement('iframe');
      frame.title = 'Tabela de resultados da Imersão';
      frame.src = resultsLink.href;
      frame.addEventListener('load', () => {
        const page = frame.contentDocument;
        page?.addEventListener('keydown', key => {
          if (key.key === 'Escape' && !key.defaultPrevented && !page.querySelector('dialog[open]')) {
            key.preventDefault();
            resultsDialog.close();
          }
        });
      });
      resultsContent.replaceChildren(frame);
      resultsDialog.showModal();
    });
    resultsDialog.addEventListener('close', () => {
      resultsContent.replaceChildren();
      if (!resultsButton.hidden) resultsLink.focus({ preventScroll:true });
    });
  }
  nextButton.removeAttribute('onclick');
  nextButton.addEventListener('click', () => {
    const pending = current?.teams.find(item => !item.sheet && item.id !== currentTeam);
    if (pending) selectTeam(pending.id);
  });

  let current;
  let disabledMessage = '';
  let currentTeam = rehearsal ? 'mastertech' : '1';
  let refreshTask;
  let saving = false;
  const completionNoticeKey = `${tokenKey}:results-notice:${token?.split('.')[1] || ''}`;
  let completionNotified = Boolean(readAccess(completionNoticeKey));
  const expandedDeliveries = new Set();
  const draftKey = `${tokenKey}:draft:${token?.split('.')[1] || ''}:${search.get('parecerista') || ''}`;
  let drafts = {};
  try { drafts = JSON.parse(sessionStorage.getItem(draftKey)) || {}; } catch {}
  function persistDrafts() {
    try {
      if (Object.keys(drafts).length) sessionStorage.setItem(draftKey,JSON.stringify(drafts));
      else sessionStorage.removeItem(draftKey);
    } catch {}
  }
  const drawer = document.createElement('dialog');
  drawer.className = 'imersao-member-drawer';
  drawer.setAttribute('aria-labelledby','imersaoProfileName');
  document.body.append(drawer);
  const { escape:esc, date, request, startPlayback } = Imersao;
  const deliveryDialog = document.createElement('dialog');
  deliveryDialog.className = 'imersao-delivery-dialog';
  deliveryDialog.setAttribute('aria-labelledby','imersaoDeliveryTitle');
  document.body.append(deliveryDialog);
  let portraits;
  let portraitRequest;
  let youtubeApi;
  let closePlayer;
  function api(action, { token:access = token, ...fields } = {}) {
    return request(action,access,fields);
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

  function deliveryCard(team, id, title, action, contents) {
    const key = `${team}:${id}`;
    const detailId = `imersao-respostas-${team}-${id}`;
    const expanded = Boolean(contents) && expandedDeliveries.has(key);
    const name = `<span class="imersao-mission-name">${esc(title)}</span>`;
    const label = id === 'apresentacao' ? 'detalhes' : 'respostas';
    const toggle = contents ? `data-action="toggle-delivery" data-key="${key}" aria-controls="${detailId}"` : 'disabled';
    const heading = `<button type="button" class="imersao-mission-toggle" ${toggle} aria-expanded="${expanded}">
      <span class="imersao-mission-chevron" aria-hidden="true"></span>
      <span class="imersao-mission-copy">${name}<span class="imersao-mission-label">
        <span class="imersao-mission-expand">Ver ${label}</span>
        <span class="imersao-mission-collapse">Recolher ${label}</span>
      </span></span></button>`;
    return `<article class="imersao-mission" data-mission="${id}">
      <header><h3>${heading}</h3>${action}</header>
      ${contents ? `<div id="${detailId}" class="imersao-delivery" ${expanded ? '' : 'hidden'}>${contents}</div>` : ''}</article>`;
  }

  function videoCard(video, team) {
    const mission = current.missions.find(item => item.id === video.id);
    const action = !video.submittedAt ? '<span class="imersao-media-pending">Vídeo pendente</span>'
      : `<button type="button" class="imersao-media-action" data-action="play" data-team="${team}" data-mission="${video.id}" aria-haspopup="dialog">Ver vídeo</button>`;
    const contents = video.submittedAt ? deliveryAnswers(video) + accessibilityStatus(video) : '';
    return deliveryCard(team,video.id,mission?.title,action,contents);
  }

  function accessibilityStatus(delivery) {
    return delivery.checklist === true
      ? '<span class="imersao-accessibility-confirmed"><i class="ti ti-check" aria-hidden="true"></i>Acessibilidade confirmada pelo TRIO</span>'
      : '';
  }

  function deliveryAnswers(video) {
    const pending = '<p class="imersao-pending">Aguardando resposta</p>';
    return `<section><h4>Escolhas criativas</h4>${video.choices ? `<p>${esc(video.choices)}</p>` : pending}</section>
      <section><h4>Ferramentas de IA</h4>
      ${video.toolUses?.length ? `<dl class="imersao-tool-uses">${video.toolUses.map(entry =>
        `<div><dt>${esc(entry.name)}</dt><dd>${esc(entry.use)}</dd></div>`).join('')}</dl>` :
        video.tools ? `<p>${esc(video.tools)}</p>` : pending}</section>`;
  }

  function loadYouTubeApi() {
    if (window.YT?.Player) return Promise.resolve(window.YT);
    if (!youtubeApi) {
      youtubeApi = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        const timeout = setTimeout(() => fail(),8000);
        function fail() {
          clearTimeout(timeout);
          script.remove();
          reject(new Error('Player do YouTube indisponível.'));
        }
        window.onYouTubeIframeAPIReady = () => {
          clearTimeout(timeout);
          resolve(window.YT);
        };
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        script.addEventListener('error',fail,{ once:true });
        document.head.append(script);
      }).catch(error => {
        youtubeApi = null;
        throw error;
      });
    }
    return youtubeApi;
  }

  async function embedYouTube(slot, notice, id, title) {
    const url = new URL(`https://www.youtube-nocookie.com/embed/${id}`);
    url.search = new URLSearchParams({ enablejsapi:'1', origin:location.origin, playsinline:'1', autoplay:'1' });
    const iframe = document.createElement('iframe');
    Object.assign(iframe,{ src:url.href, title, allow:'autoplay; encrypted-media; picture-in-picture; fullscreen',
      allowFullscreen:true, referrerPolicy:'strict-origin-when-cross-origin' });
    const showError = message => {
      if (notice.isConnected) notice.textContent = message;
    };
    try {
      const YT = await loadYouTubeApi();
      if (!slot.isConnected || !deliveryDialog.open) return;
      slot.prepend(iframe);
      const player = new YT.Player(iframe,{ events:{
        onReady:() => { if (notice.textContent === 'Carregando o vídeo…') notice.textContent = ''; },
        onError:({ data }) => showError([101,150].includes(data)
          ? 'O responsável pelo vídeo bloqueou a reprodução incorporada.'
          : 'O vídeo não pôde ser reproduzido aqui.'),
      } });
      closePlayer = () => player.destroy();
    } catch {
      if (slot.isConnected && deliveryDialog.open && !iframe.isConnected) slot.prepend(iframe);
      showError('O player do YouTube está indisponível. Você pode abrir o vídeo pelo link abaixo.');
    }
  }

  async function openDelivery(teamId, missionId) {
    const team = current?.teams.find(item => item.id === teamId);
    const delivery = team?.videos.find(video => video.id === missionId);
    if (!delivery?.submittedAt || deliveryDialog.open) return;
    clearDeliveryPlayer();
    deliveryDialog.classList.toggle('is-landscape', missionId === 'campanha');
    const title = current.missions.find(item => item.id === missionId).title;
    deliveryDialog.innerHTML = `<header class="imersao-delivery-head">
      <h2 id="imersaoDeliveryTitle">${esc(title)}</h2>
      <form method="dialog"><button type="submit" class="imersao-media-action" aria-label="Fechar" autofocus>×</button></form>
    </header>
    <div class="imersao-delivery-layout">
      <div class="imersao-delivery-visual">
        <div class="imersao-delivery-media"><div role="status">Carregando a entrega…</div></div>
        <section class="imersao-delivery-submission"><h4>Envio</h4>
          <p>${esc([delivery.submittedBy,date(delivery.submittedAt)].filter(Boolean).join(' · '))}</p>
          ${accessibilityStatus(delivery)}
        </section>
      </div>
      <div class="imersao-delivery imersao-delivery-answers">${deliveryAnswers(delivery)}</div>
    </div>`;
    deliveryDialog.showModal();
    const slot = deliveryDialog.querySelector('.imersao-delivery-media');
    const notice = slot.querySelector('[role=status]');
    try {
      const driveVideo = imersaoDriveFileUrl(delivery.url);
      const action = rehearsal ? 'rehearsal-play-video' : 'play-video';
      const url = driveVideo || !delivery.url ? (await api(action, {
        team:teamId, role:preview ? 'admin' : directRole, missionId, inline:Boolean(driveVideo),
      })).url : delivery.url;
      if (!slot.isConnected || !deliveryDialog.open) return;
      const id = imersaoYoutubeVideoId(url);
      if (id) {
        notice.textContent = 'Carregando o vídeo…';
        slot.insertAdjacentHTML('beforeend',mediaLink(`https://www.youtube.com/watch?v=${id}`,'Abrir no YouTube'));
        await embedYouTube(slot,notice,id,title);
      } else {
        notice.textContent = '';
        const video = videoPlayer(url);
        video.addEventListener('error',() => { notice.textContent = 'O vídeo não pôde ser reproduzido aqui.'; },{ once:true });
        slot.prepend(video);
        void startPlayback(video,notice);
      }
    } catch (error) { if (notice.isConnected) notice.textContent = error.message; }
  }

  let backdropPress = false;
  deliveryDialog.addEventListener('pointerdown',event => { backdropPress = event.target === deliveryDialog; });
  deliveryDialog.addEventListener('click',event => {
    if (backdropPress && event.target === deliveryDialog) deliveryDialog.close();
    backdropPress = false;
  });
  function clearDeliveryPlayer() {
    closePlayer?.();
    closePlayer = undefined;
  }
  deliveryDialog.addEventListener('close',() => {
    // A new delivery may already be open when the queued close event arrives.
    if (deliveryDialog.open) return;
    clearDeliveryPlayer();
    deliveryDialog.querySelector('video')?.pause();
    deliveryDialog.replaceChildren();
  });

  function renderPortraits(container) {
    if (!portraits) return;
    const buttons = container.querySelectorAll('button[data-action="portrait"]');
    if (!buttons.length) return;
    container.style.setProperty('--portrait-image', portraits.image);
    for (const button of buttons) {
      const crop = portraits.crops[button.dataset.member];
      if (!crop) continue;
      Imersao.portraits.paint(button.firstElementChild,crop,portraits);
      button.hidden = false;
      button.closest('.imersao-member-list li')?.classList.add('has-portrait');
    }
  }

  function loadPortraits(queue) {
    if (portraits) return renderPortraits(queue);
    if (portraitRequest || rehearsal || !current?.teams.some(team => team.id !== 'mastertech' && team.members.length)) return;
    const access = token;
    portraitRequest = api('finalist-portraits', { role:preview ? 'admin' : directRole })
      .then(data => {
        if (token !== access) return;
        portraits = { ...data, image:data.image ? `url("data:image/png;base64,${data.image}")` : 'none' };
        renderPortraits(queue);
        if (drawer.open) renderPortraits(drawer);
      })
      .catch(() => { /* The names remain available if the portraits cannot load. */ })
      .finally(() => { portraitRequest = undefined; });
  }

  function showPortrait(button) {
    const crop = portraits?.crops[button.dataset.member];
    if (!crop) return;
    Imersao.portraits.show(button.dataset.portraitName,crop,portraits);
  }

  function portraitButton(teamId, person) {
    if (teamId === 'mastertech' || rehearsal) return '';
    const name = esc(Imersao.titleCase(person.name));
    return `<button type="button" class="imersao-portrait-button" data-action="portrait" data-member="${esc(person.id)}"
      data-portrait-name="${name}" aria-label="Ampliar foto de ${name}" aria-haspopup="dialog" hidden><span></span></button>`;
  }

  function memberList(team) {
    const list = `<ul class="imersao-member-list" id="imersao-members-${team.id}">
      ${team.members.map(person => {
        const name = esc(Imersao.titleCase(person.name));
        return `<li>${portraitButton(team.id, person)}
          <button type="button" class="imersao-member-name" data-action="profile" data-team="${team.id}"
          data-member="${esc(person.id)}" aria-haspopup="dialog" title="${name}"><span>${name}</span></button></li>`;
      }).join('')}
    </ul>`;
    if (!compactObserver) return list;
    const wasOpen = app.querySelector(`.imersao-observer-members[data-team="${team.id}"]`)?.open;
    return `<details class="imersao-observer-members" data-team="${team.id}"${!compactObserver.matches || wasOpen ? ' open' : ''}>
      <summary>Integrantes</summary>${list}
    </details>`;
  }

  compactObserver?.addEventListener('change', ({ matches }) => {
    const members = app.querySelector('.imersao-observer-members');
    if (members) members.open = !matches;
  });

  function profileBody(profile) {
    const prototype = profile.responses?.find(response => response.activity === 'fase2');
    const format = prototype?.fields.find(field => field.id === 'q1')?.value;
    const prototypeUrl = prototype?.fields.find(field => field.id === 'link')?.value;
    const originalVideo = profile.materials?.find(item => item.label === 'Vídeo da inscrição');
    const highlights = [
      { kind:'inscricao', title:'Vídeo da inscrição', url:originalVideo?.url, action:'Ver vídeo',
        icon:'<rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 10 6-3v10l-6-3"/>' },
      { kind:'prototipo', title:'Protótipo do Workshop', url:prototypeUrl, action:/vídeo/i.test(format) ? 'Ver vídeo' : 'Abrir protótipo',
        icon:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>' },
    ];
    const attachments = (profile.materials || []).filter(item => item !== originalVideo);
    return `<section class="imersao-profile-highlights" aria-label="Vídeo e protótipo">
        ${highlights.map(item => `<article data-media="${item.kind}"><span class="imersao-profile-media-icon"><svg viewBox="0 0 24 24" aria-hidden="true">${item.icon}</svg></span>
          <h3>${item.title}</h3>
          ${mediaLink(item.url,item.action,item.action === 'Ver vídeo' ? 'ti-player-play' : 'ti-external-link',true) || '<span class="imersao-pending">Arquivo indisponível</span>'}</article>`).join('')}
        <div class="imersao-profile-player" hidden></div>
      </section>
      ${profile.introduction || profile.tools || attachments.length ? `<section class="imersao-profile-section imersao-profile-registration"><h3>Inscrição</h3>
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
    drawer.innerHTML = `<header class="imersao-delivery-head">
      <div class="imersao-profile-heading">${portraitButton(teamId, person)}
        <div><h2 id="imersaoProfileName">${esc(Imersao.titleCase(person.name))}</h2><div class="imersao-profile-meta"></div></div>
      </div>
      <form method="dialog"><button class="imersao-media-action" type="submit" aria-label="Fechar" autofocus>×</button></form></header>
      <div class="results-drawer-body" aria-live="polite">Carregando perfil…</div>`;
    renderPortraits(drawer);
    drawer.showModal();
    const body = drawer.querySelector('.results-drawer-body');
    if (teamId === 'mastertech') {
      body.textContent = runId ? 'Participante do ensaio da Imersão.' : 'Integrante fictício do TRIO de teste da Mastertech.';
      return;
    }
    try {
      const { profile } = await api(preview ? 'admin-preview-profile' : `${directRole}-profile`,{ team:teamId, memberId });
      if (body.isConnected) {
        const info = [profile.age ? `${profile.age} anos` : '', profile.gender, profile.course, profile.period].filter(Boolean);
        drawer.querySelector('.imersao-profile-meta').innerHTML = `${profile.institution ? `<p class="imersao-profile-institution">${esc(profile.institution)}</p>` : ''}
          ${info.length ? `<p>${info.map(esc).join(' · ')}</p>` : ''}`;
        body.innerHTML = profileBody(profile);
      }
    } catch (error) { if (body.isConnected) body.textContent = error.message; }
  }
  drawer.addEventListener('close', () => {
    if (drawer.open) return;
    drawer.querySelector('video')?.pause();
    drawer.replaceChildren();
    drawer.style.removeProperty('--portrait-image');
  });
  drawer.addEventListener('click', event => {
    const portrait = event.target.closest('button[data-action="portrait"]');
    if (portrait) return showPortrait(portrait);
    const source = event.target.closest('a[data-inline-video]');
    if (!source || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const slot = drawer.querySelector('.imersao-profile-player');
    const video = videoPlayer(source.href);
    slot.querySelector('video')?.pause();
    slot.innerHTML = mediaLink(source.href,'Abrir vídeo em outra aba');
    slot.prepend(video);
    slot.hidden = false;
    video.focus();
    void startPlayback(video);
  });

  function renderObserverGate() {
    app.classList.toggle('imersao-observer-locked', !current);
    observerGate.hidden = Boolean(current);
    if (current) {
      observerGate.replaceChildren();
      return;
    }
    if ((invite || visitorCode) && !token) {
      observerGate.innerHTML = `<form id="imersaoObserverLogin" class="admin-access-card">
        <span class="admin-access-mark" aria-hidden="true"></span>
        <h2 class="admin-access-title">Acesso de observador</h2>
        <label class="admin-access-field-label">Senha de observador
          <input class="admin-access-field" type="password" name="password" required maxlength="128" autocomplete="current-password">
        </label>
        <p class="auth-error" role="alert"></p>
        <div class="admin-access-actions"><button class="btn admin-access-submit" type="submit">Entrar</button></div>
      </form>`;
    } else {
      observerGate.textContent = invite || visitorCode ? 'Conferindo seu acesso…' : 'Abra o link enviado pela organização.';
    }
  }

  function reviewerPage() {
    if (observer) renderObserverGate();
    const teams = current?.teams || [];
    const team = teams.find(item => item.id === currentTeam) || teams[0];
    const locked = observer || current?.status !== 'aberta' || Boolean(current?.readOnly);
    const evidence = document.getElementById('avalGridSplit');
    const grade = document.getElementById('critGridSplit');
    const openForm = grade.querySelector('#imersaoGradeForm');
    const identity = document.getElementById('reviewerEvalIdentity');
    identity.querySelector('b').textContent = current?.name || '';
    identity.hidden = !current?.name;
    const officialReviewer = !preview && !observer && current?.role === 'reviewer';
    const reviewerPreview = preview && !rehearsal && Boolean(current?.name);
    const resultsAvailable = reviewerPreview || (officialReviewer && Boolean(current.resultsAvailable));
    resultsButton.hidden = !officialReviewer && !reviewerPreview;
    simulateNotice.hidden = !reviewerPreview || !supportsCompletionNotice;
    resultsLink.classList.toggle('is-preview',!resultsAvailable);
    resultsLock.hidden = resultsAvailable;
    const assignments = rehearsal ? teams : teams.filter(item => item.id !== 'mastertech');
    const completed = assignments.filter(item => item.sheet).length;
    const percentage = assignments.length ? Math.round(100 * completed / assignments.length) : 0;
    const queueProgress = document.getElementById('reviewerQueueProgress');
    queueProgress.textContent = team
      ? observer ? `${assignments.length} TRIOS em consulta` : `${completed} de ${assignments.length} avaliados (${percentage}%)`
      : '';
    const queue = document.getElementById('reviewerQueueList');
    const queueLabel = item => `${item.label ? item.label.replace(/^Trio\b/i,'TRIO') : `TRIO ${item.id}`}${item.sheet ? ' · Avaliado' : ''}`;
    if (!observer) {
      trioPicker.parentElement.hidden = !team;
      trioPicker.disabled = saving;
      trioPicker.innerHTML = teams.map(item => `<option value="${esc(item.id)}">${esc(queueLabel(item))}</option>`).join('');
      if (team) trioPicker.value = team.id;
    }
    queue.innerHTML = teams.map(item => `<div class="imersao-queue-trio"><button type="button"
      class="reviewer-queue-item${item.id === team.id ? ' active' : ''}${item.sheet ? ' completed' : ''}"
      data-action="select-team" data-team="${item.id}" aria-expanded="${item.id === team.id}">
      <span class="reviewer-queue-status" aria-hidden="true">${item.sheet ? '✓' : ''}</span>
      <span class="reviewer-queue-name">${esc(queueLabel(item))}</span>
    </button>${item.id === team.id ? memberList(item) : ''}</div>`).join('');
    loadPortraits(queue);
    document.getElementById('footerBar').style.display = team && !locked ? 'flex' : 'none';
    saveButton.disabled = !team || locked || saving;
    nextButton.disabled = observer || saving || !teams.some(item => !item.sheet && item.id !== team?.id);
    if (!team) {
      gradeStatus.hidden = true;
      const text = rehearsal ? disabledMessage || 'Abra o link da ficha de teste pelo painel da Imersão.' : preview ? 'Entre no painel para abrir a prévia da ficha.' :
        current ? (observer ? 'Os TRIOS ainda estão em preparação.' : 'A banca ainda está em preparação.') : 'Abra o link individual enviado pela organização.';
      evidence.innerHTML = !observer || current ? `<p class="goup-loading-state">${text}</p>` : '';
      grade.innerHTML = '';
      return;
    }
    const presentationAction = mediaLink(team.presentation?.url,'Abrir apresentação','ti-presentation') ||
      '<span class="imersao-media-pending">Apresentação pendente</span>';
    const presentationStatus = team.presentation?.submittedAt
      ? `<p>Enviada em ${esc(date(team.presentation.submittedAt))}</p>` : '';
    evidence.innerHTML = `<div class="imersao-review-content">
      <section class="imersao-team-evidence" aria-labelledby="imersao-deliveries">
        <h2 id="imersao-deliveries" class="titulo-coluna">Entregas do TRIO</h2>
        <div class="imersao-mission-list">
          ${team.videos.map(video => videoCard(video,team.id)).join('')}
          ${current.presentationEnabled === false ? '' : deliveryCard(team.id,'apresentacao','Apresentação final',presentationAction,presentationStatus)}
        </div>
      </section>
    </div>`;
    const draft = locked ? null : drafts[team.id];
    if (draft && openForm?.dataset.team === team.id && openForm.dataset.locked === 'false') {
      updateGradeStatus(team);
      return;
    }
    grade.innerHTML = `<form id="imersaoGradeForm" data-team="${team.id}" data-locked="${locked}" ${saving ? 'inert' : ''}>
        ${current.criteria.map((criterion, i) => {
          const heading = i === 0 && criterion.shortLabel ? criterion.shortLabel : criterion.label;
          return `<section class="criterio crit" aria-labelledby="imersao-criterion-${i}">
          <div class="criterio-visivel">
            <div class="criterio-visivel-cab"><span class="crit-nome" id="imersao-criterion-${i}"${heading !== criterion.label ? ` title="${esc(criterion.label)}"` : ''}>${esc(heading)}</span></div>
            <p class="crit-desc">${esc(criterion.hint)}</p>
          </div>
          ${evaluationScaleHTML({ name:`score${i}`,idPrefix:`imersao-nota-${i}-`,
            selected:draft ? draft[`score${i}`] : REVIEWER_SCORE_LABELS[(team.sheet?.scores?.[i] ?? 0) - 1],disabled:locked,required:!locked,showNames:true })}
        </section>`;
        }).join('')}
        ${team.sheet?.points && !locked ? '<p class="workshop-evidence-sub">Ficha da escala anterior. Para editar, escolha as novas notas.</p>' : ''}
        ${observer ? '' : `<div class="parecer-box"><label for="imersaoGradeComment">Observação opcional</label>
          <textarea id="imersaoGradeComment" name="comment" maxlength="1600" ${locked ? 'disabled' : ''}>${esc(draft ? draft.comment : team.sheet?.comment)}</textarea></div>`}
        ${observer ? '' : current.readOnly ? '<p>Ficha de teste disponível para consulta.</p>' : locked ? '<p>A banca foi encerrada.</p>' : ''}
      </form>`;
    updateGradeStatus(team);
  }

  function updateGradeStatus(team) {
    const form = document.getElementById('imersaoGradeForm');
    const dirty = form.dataset.locked === 'false' && Boolean(drafts[team.id]);
    gradeStatus.hidden = !dirty && !team.sheet;
    gradeStatus.className = dirty ? 'badge b-pend imersao-grade-draft' : 'badge b-ok';
    gradeStatus.textContent = dirty ? 'Alterações não salvas' : team.sheet ? `Ficha registrada em ${date(team.sheet.savedAt)}` : '';
  }

  function selectTeam(id) {
    if (saving || currentTeam === id) return;
    currentTeam = id;
    reviewerPage();
    if (compactLayout.matches && !observer) trioPicker.focus({ preventScroll:true });
    else app.querySelector(`[data-action="select-team"][data-team="${id}"]`)?.focus();
    app.querySelectorAll('.aval-side-scroll, .aval-main-scroll').forEach(panel => { panel.scrollTop = 0; });
    if (compactLayout.matches) document.getElementById('appScroll').scrollTop = 0;
  }

  function refresh() {
    refreshTask ||= loadReviewer().finally(() => { refreshTask = undefined; });
    return refreshTask;
  }

  function showCompletionNotice() {
    if (!supportsCompletionNotice || preview || observer || completionNotified || saving || document.hidden ||
        current?.role !== 'reviewer' || !current.resultsAvailable || document.querySelector('dialog[open]')) return;
    completionDialog.returnValue = '';
    completionDialog.showModal();
    completionNotified = true;
    rememberAccess(completionNoticeKey,'1');
  }

  async function loadReviewer() {
    const previous = current;
    if (token) {
      try {
        const action = rehearsal ? 'rehearsal-reviewer' : preview ? 'admin-status' : `${directRole}-status`;
        const data = await api(action);
        disabledMessage = '';
        if (preview && !rehearsal) {
          const reviewer = data.reviewers.find(item => item.id === search.get('parecerista'));
          const draft = data.hasDraft && data.teams.some(team => !team.members?.length) ? await api('admin-finalists') : null;
          const finalists = new Map(draft?.finalists.map(person => [person.id,person]) || []);
          current = {
            status:'aberta', name:reviewer?.name, missions:data.missions, criteria:data.criteria, presentationEnabled:data.presentationEnabled,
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
        forgetAccess(observer ? observerSessionKey : tokenKey);
        token = null;
        current = null;
        portraits = undefined;
        document.getElementById('reviewerQueueList').style.removeProperty('--portrait-image');
        Imersao.portraits.clear();
        if (drawer.open) drawer.close();
        drawer.style.removeProperty('--portrait-image');
        if (!observer) notify(error.message);
      }
    }
    if (!previous || !current || JSON.stringify(previous) !== JSON.stringify(current)) reviewerPage();
    showCompletionNotice();
  }

  app.addEventListener('input', event => {
    const form = event.target.closest('#imersaoGradeForm');
    if (!form || saving) return;
    drafts[form.dataset.team] = Object.fromEntries(new FormData(form));
    persistDrafts();
    updateGradeStatus(current.teams.find(team => team.id === form.dataset.team));
  });

  app.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const { action, team, mission, member } = button.dataset;
    if (action === 'select-team') return selectTeam(team);
    if (action === 'toggle-delivery') {
      const detail = document.getElementById(button.getAttribute('aria-controls'));
      const expanded = detail.hidden;
      detail.hidden = !expanded;
      button.setAttribute('aria-expanded',String(expanded));
      if (expanded) expandedDeliveries.add(button.dataset.key);
      else expandedDeliveries.delete(button.dataset.key);
      return;
    }
    if (action === 'portrait') return showPortrait(button);
    if (action === 'profile') return showProfile(team,member);
    if (action === 'play') return openDelivery(team,mission);
  });

  app.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id === 'imersaoObserverLogin') {
      event.preventDefault();
      const button = form.querySelector('button');
      button.disabled = true;
      try {
        const session = await api('observer-login',{ token:invite, visitorCode, password:new FormData(form).get('password') });
        token = session.token;
        rememberAccess(observerSessionKey,token);
        await refresh();
      } catch (error) {
        form.querySelector('[role=alert]').textContent = error.message;
      } finally { button.disabled = false; }
      return;
    }
    if (form.id !== 'imersaoGradeForm') return;
    event.preventDefault();
    if (observer || saving || current?.readOnly || current?.status !== 'aberta') return;
    saving = true;
    saveButton.disabled = nextButton.disabled = trioPicker.disabled = form.inert = true;
    const fields = new FormData(form);
    const team = form.dataset.team;
    let reload = false;
    try {
      await refreshTask?.catch(() => {});
      if (current?.readOnly || current?.status !== 'aberta' || !current.teams.some(item => item.id === team)) return;
      const scores = current.criteria.map((_, i) => REVIEWER_SCORE_LABELS.indexOf(fields.get(`score${i}`)) + 1);
      const comment = fields.get('comment');
      const testTeam = team === 'mastertech';
      const saved = testTeam
        ? await api('rehearsal-save-grade', { team, scores, comment, token:rehearsal ? token : current.rehearsalReviewerAccess })
        : preview ? { sheet:{ scores, comment, savedAt:new Date().toISOString() } } : await api('save-grade', { team, scores, comment });
      current.teams.find(item => item.id === team).sheet = saved.sheet;
      if (!preview) current.resultsAvailable = saved.resultsAvailable;
      delete drafts[team];
      persistDrafts();
      reviewerPage();
      notify(testTeam ? 'Avaliação de teste registrada.' : preview ? 'Nota preenchida na prévia.' : `Avaliação do TRIO ${team} registrada.`);
    } catch(error) {
      notify(error.message);
      reload = team === 'mastertech' && error.status === 403;
    }
    finally {
      saving = false;
      const activeForm = document.getElementById('imersaoGradeForm');
      if (activeForm) activeForm.inert = false;
      saveButton.disabled = !activeForm || activeForm.dataset.locked === 'true';
      trioPicker.disabled = false;
      nextButton.disabled = !current?.teams.some(item => !item.sheet && item.id !== currentTeam);
      showCompletionNotice();
    }
    if (reload) await refresh().catch(error => notify(error.message));
  });

  document.getElementById('critGridSplit').replaceChildren();
  document.getElementById('avalGridSplit').innerHTML = '<p class="goup-loading-state" role="status">Carregando a ficha…</p>';
  saveButton.disabled = nextButton.disabled = true;
  refresh().catch(error => {
    reviewerPage();
    if (observer && !current) {
      observerGate.textContent = error.message;
    } else {
      document.getElementById('avalGridSplit').textContent = error.message;
      notify(error.message);
    }
  });
  function refreshVisibleSheet() {
    if (!token || saving || document.hidden || deliveryDialog.open || drawer.open) return;
    void refresh().catch(() => {});
  }
  window.addEventListener('focus', refreshVisibleSheet);
  document.addEventListener('visibilitychange', refreshVisibleSheet);
  if (!preview || rehearsal) setInterval(refreshVisibleSheet, 15_000);
})();
