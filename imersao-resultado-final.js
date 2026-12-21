(() => {
  const view = document.getElementById('view-resultado-final');
  const content = document.getElementById('imersaoFinalContent');
  const status = document.getElementById('imersaoFinalStatus');
  const refreshButton = document.getElementById('imersaoFinalRefresh');
  const { adminKey, escape:esc, request, titleCase } = Imersao;
  const { open:showDeliveries, mountPlayer } = ImersaoEntregas;
  const mirror = imersaoResultsShare;
  const params = new URLSearchParams(location.search);
  const fromReviewer = mirror && params.get('origem') === 'parecerista';
  const adminPreview = fromReviewer && params.get('previa') === '1';
  const embedded = fromReviewer && window.parent !== window;
  const resultsKey = adminPreview ? adminKey : fromReviewer ? 'imersao_2026_reviewer' : 'imersao_2026_results_viewer';
  if (mirror) {
    view.classList.add('results-layout');
    view.classList.toggle('results-embedded',embedded);
    view.querySelector('.page-title').textContent = 'Resultado da Imersão';
    document.querySelector('#mainTopnav .topnav-brand-meta span:last-child').textContent = 'Imersão · 14 a 18 de dezembro de 2026';
  }
  const score = new Intl.NumberFormat('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 });
  const individualScore = new Intl.NumberFormat('pt-BR', { maximumFractionDigits:2 });
  const registrationColumns = [
    ['Finalista',220], ['Cidade / UF',140], ['Instituição',180], ['Curso',140], ['Telefone',140], ['E-mail',240],
  ];
  const stageLabels = {
    preparacao:'Banca em preparação',
    aberta:'Ranking parcial',
    encerrada:'Apuração encerrada',
  };
  let pending = false;
  let renderedResults;
  let registrationExpanded = false;
  let portraitRequest;
  let photoDialog;
  let videoDialog;
  let photoTeams = new Map();
  const expandedTeams = new Set();
  const openNotes = new Map();
  let adminTeams = new Map();

  function pointsLabel(points, max) {
    return mirror ? `<b>${score.format(points)}<small>/ ${max}</small></b>`
      : `${score.format(points)} <span class="imersao-final-points-limit">/ ${max}</span>`;
  }

  function pointsBar(points, max) {
    return `<span class="pb" aria-hidden="true"><i style="width:${points / max * 100}%"></i></span>`;
  }

  function reviewerCriterionMedians(reviews, criteria) {
    return criteria.map((_, index) => {
      const grades = reviews.map(reviewer => reviewer.scores?.[index])
        .filter(Number.isFinite).sort((a,b) => a - b);
      if (grades.length < 3) return null;
      const middle = (grades.length - 1) / 2;
      return (grades[Math.floor(middle)] + grades[Math.ceil(middle)]) / 2;
    });
  }

  function individualGrade(value, median) {
    const label = individualScore.format(value);
    const level = Math.max(1, Math.min(4, Math.round(value)));
    const divergent = median != null && Math.abs(value - median) >= 2;
    const hint = divergent ? `Nota ${value < median ? 'abaixo' : 'acima'} da mediana (${individualScore.format(median)})` : '';
    return `<b class="review-score" data-score="${level}"${divergent ? ` data-divergent title="${esc(hint)}"` : ''}>${label}${divergent ? `<span class="review-score-hint"> · ${esc(hint)}</span>` : ''}</b>`;
  }

  function mobileLabel(label) {
    return `<span class="res-mobile-label" aria-hidden="true">${esc(label)}</span>`;
  }

  function criterionPlaces(teams, criteria) {
    return criteria.map((_, index) => {
      const scored = teams.filter(team => Number.isFinite(team.criterionPoints?.[index]))
        .map(team => ({ id:team.id, points:Math.round(team.criterionPoints[index] * 100) }));
      return new Map(scored.map(({ id,points }) => [id,1 + scored.filter(team => team.points > points).length]));
    });
  }

  function criterionBadge(place) {
    const label = `${place}º lugar neste critério`;
    return `<span class="criterion-place" data-place="${place}" role="img" aria-label="${label}" title="${label}">
      <svg viewBox="0 0 24 24" aria-hidden="true"><use href="./vendor/lucide-badge.svg#badge"/></svg>
      <span class="criterion-place-number" aria-hidden="true">${place}</span>
    </span>`;
  }

  function gradeCells(entry, criteria, { weighted = true, medians, places, rowSpan = 1 } = {}) {
    const span = rowSpan > 1 ? ` rowspan="${rowSpan}"` : '';
    return criteria.map(({ label, shortLabel, weight }, index) => {
      const value = entry.scores?.[index];
      if (mirror) {
        const points = entry.criterionPoints?.[index];
        const place = places?.[index].get(entry.id);
        const cell = value == null ? '<span class="dash">—</span>' : !weighted ? individualGrade(value,medians[index])
          : `${pointsLabel(points,weight)}${pointsBar(points,weight)}
            <span class="calc" title="Média ÷ 4 × máximo do critério">Média ${score.format(value)} de 4</span>
            ${place <= 2 ? criterionBadge(place) : ''}`;
        return `<td class="cr" role="cell" headers="imersao-result-criterion-${index}"${span}>${mobileLabel(shortLabel || label)}<div class="n">${cell}</div></td>`;
      }
      if (value == null) return `<td class="crit-td"${span}><span class="res-faint">—</span></td>`;
      if (!weighted) return `<td class="crit-td"><span class="res-criterion-score">${value}</span></td>`;
      return `<td class="crit-td"${span}><div class="res-criterion-result">
        <span class="res-criterion-score">${pointsLabel(entry.criterionPoints[index],weight)}</span>
        <span class="res-criterion-calc" title="Média ÷ 4 × máximo do critério">Média ${score.format(value)} de 4</span></div></td>`;
    }).join('');
  }

  const memberName = person => titleCase(person.name).replace(/\s+/g,' ');
  const resultMember = person => esc(memberName(person));

  function registrationValues(person) {
    const { city,uf,institution,course,phone,email } = person?.registration || {};
    const state = uf ? compactUfLabel(String(uf).toLocaleUpperCase('pt-BR')) : '';
    const cityText = String(city ?? '').replace(/\s+/g,' ').trim();
    const suffix = cityText.match(/(?:\s*[/,–-]\s*([a-z]{2})|\s*\(([a-z]{2})\))$/i);
    const municipality = titleCase(suffix && (suffix[1] || suffix[2]).toUpperCase() === state ? cityText.slice(0,suffix.index) : cityText);
    return [[municipality,state].filter(Boolean).join(' / '),institution,course,phone,email];
  }

  function registrationCells(person, columnCount) {
    const name = person ? resultMember(person) : '—';
    const nameCell = `<th scope="row" class="imersao-result-contact res-registration-start${columnCount === 1 ? ' res-registration-end' : ''}">${name}</th>`;
    if (columnCount === 1) return nameCell;
    const values = registrationValues(person);
    return `${nameCell}
      ${values.slice(0,-1).map(value =>
        `<td class="imersao-result-contact">${esc(value || '—')}</td>`).join('')}
      <td class="imersao-result-contact res-registration-end">${esc(values.at(-1) || '—')}</td>`;
  }

  function mirrorRegistrationColumns(teams) {
    const context = document.createElement('canvas').getContext('2d');
    const fontFamily = getComputedStyle(view).fontFamily;
    const members = teams.flatMap(team => team.members.map(person => [memberName(person),...registrationValues(person)]));
    return registrationColumns.map(([label,minimum],index) => {
      context.font = `${index === 0 ? 600 : 400} 12px ${fontFamily}`;
      const textWidth = Math.max(0,...members.map(values => context.measureText(String(values[index] || '—')).width));
      return [label,Math.max(minimum,Math.ceil(textWidth) + 28)];
    });
  }

  function teamLabel(team) {
    return (team.label || `TRIO ${team.id}`).replace(/^trio\b/i,'TRIO');
  }

  function notePanels(state) {
    if (state?.error) return `<p class="res-note-message" role="status">${esc(state.error)}</p>`;
    if (!state?.reviews) return '<p class="res-note-message" role="status">Carregando observações…</p>';
    if (!state.reviews.length) return '<p class="res-note-message">Nenhuma observação registrada.</p>';
    return state.reviews.map(({ name, comment }) => `<div class="res-note-entry">
      <strong>${esc(name)}</strong><p>${esc(comment)}</p>
    </div>`).join('');
  }

  const portraitCrop = button => button.dataset.finalPortrait.split(',').map(Number);

  function loadPortraits(token) {
    if (portraitRequest?.token === token) return portraitRequest.promise;
    const role = adminPreview ? 'admin' : fromReviewer ? 'reviewer' : 'results-viewer';
    const promise = request('finalist-portraits',token,{ role }).then(async data => {
      if (!data.image) return null;
      const image = new Image();
      image.src = `data:image/png;base64,${data.image}`;
      await image.decode();
      return { width:data.width, height:data.height, image:`url("${image.src}")` };
    }).catch(error => {
      if (portraitRequest?.token === token) portraitRequest = undefined;
      throw error;
    });
    portraitRequest = { token,promise };
    return promise;
  }

  async function showTeamPhotos(team, token) {
    if (!photoDialog) {
      photoDialog = document.createElement('dialog');
      photoDialog.className = 'imersao-team-photos';
      photoDialog.setAttribute('aria-labelledby','imersaoTeamPhotosTitle');
      document.body.append(photoDialog);
    }
    photoDialog.innerHTML = `<header class="imersao-photos-head"><h2 id="imersaoTeamPhotosTitle">${esc(teamLabel(team))}</h2>
      <form method="dialog"><button type="submit" class="imersao-photos-close" aria-label="Fechar fotos" autofocus><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></form></header>
      <div class="imersao-team-gallery">
        <ul class="imersao-team-photo-list">${team.members.map(person => {
          const name = resultMember(person);
          const photo = person.portrait ? `<button type="button" class="imersao-portrait-button" data-final-portrait="${esc(person.portrait.join(','))}"
            aria-label="Ampliar foto de ${name}" disabled><span></span></button>` : '<span class="imersao-photo-missing">Foto</span>';
          return `<li>${photo}<span>${name}</span></li>`;
        }).join('')}</ul><p class="imersao-team-photo-status" role="status"></p>
      </div><div class="imersao-team-photo-detail" hidden>
        <button class="btn btn-secondary btn-sm" type="button"><i class="ti ti-arrow-left" aria-hidden="true"></i>Voltar às fotos</button>
        <figure><div class="imersao-portrait-large" role="img"></div><figcaption></figcaption></figure>
      </div>`;
    const gallery = photoDialog.querySelector('.imersao-team-gallery');
    const detail = photoDialog.querySelector('.imersao-team-photo-detail');
    const back = detail.querySelector('button');
    const image = detail.querySelector('[role="img"]');
    const caption = detail.querySelector('figcaption');
    const message = photoDialog.querySelector('[role="status"]');
    const buttons = gallery.querySelectorAll('[data-final-portrait]');
    photoDialog.showModal();
    if (!buttons.length) return;
    message.textContent = 'Carregando fotos…';
    try {
      const sprite = await loadPortraits(token);
      if (sessionStorage.getItem(resultsKey) !== token || !gallery.isConnected) return;
      if (!sprite?.image) throw new Error('Fotos indisponíveis');
      gallery.style.setProperty('--portrait-image',sprite.image);
      detail.style.setProperty('--portrait-image',sprite.image);
      for (const button of buttons) {
        Imersao.portraits.paint(button.firstElementChild,portraitCrop(button),sprite);
        button.disabled = false;
        button.addEventListener('click', () => {
          const name = button.nextElementSibling.textContent;
          caption.textContent = name;
          image.setAttribute('aria-label',`Retrato de ${name}`);
          Imersao.portraits.paint(image,portraitCrop(button),sprite);
          gallery.hidden = true;
          detail.hidden = false;
          back.focus();
          back.onclick = () => {
            detail.hidden = true;
            gallery.hidden = false;
            button.focus();
          };
        });
      }
      message.textContent = '';
    } catch {
      message.textContent = 'As fotos não puderam ser carregadas.';
    }
  }

  async function showTeamVideos(team, token, trigger) {
    if (videoDialog?.open) return;
    if (!videoDialog) {
      videoDialog = document.createElement('dialog');
      videoDialog.className = 'imersao-team-videos';
      videoDialog.setAttribute('aria-labelledby','imersaoTeamVideosTitle');
      document.body.append(videoDialog);
    }
    videoDialog.innerHTML = `<header class="imersao-photos-head">
      <h2 id="imersaoTeamVideosTitle">Vídeos do ${esc(teamLabel(team))}</h2>
      <form method="dialog"><button type="submit" class="imersao-photos-close" aria-label="Fechar vídeos" autofocus>×</button></form>
    </header><div class="imersao-video-queue"><p role="status">Carregando a fila de vídeos…</p></div>`;
    const queue = videoDialog.querySelector('.imersao-video-queue');
    const role = adminPreview ? 'admin' : 'results-viewer';
    videoDialog.onclose = () => {
      if (videoDialog.open) return;
      videoDialog.querySelector('video')?.pause();
      videoDialog.replaceChildren();
      const button = trigger.isConnected ? trigger : content.querySelector(`[data-team-videos="${CSS.escape(team.id)}"]`);
      button?.focus({ preventScroll:true });
    };
    videoDialog.showModal();
    try {
      const { videos } = await request('final-results-videos',token,{ team:team.id, role });
      if (!videoDialog.open || !queue.isConnected) return;
      queue.innerHTML = `<ol class="imersao-video-queue-list" aria-label="Fila de vídeos">${videos.map(({ id,title,available }) => `<li>
        <button type="button" data-queue-video="${esc(id)}" aria-pressed="false"${available ? '' : ' disabled'}>
          <span>${esc(title)}</span><span class="imersao-video-queue-action">${available ? 'Assistir' : 'Pendente'}</span>
        </button></li>`).join('')}</ol><div class="imersao-video-queue-player"></div>`;
    } catch (error) {
      if (queue.isConnected) queue.querySelector('[role="status"]').textContent = error.message;
      return;
    }
    const slot = queue.querySelector('.imersao-video-queue-player');
    queue.onclick = async event => {
      const button = event.target.closest('[data-queue-video]');
      if (!button) return;
      queue.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
      button.setAttribute('aria-pressed','true');
      slot.querySelector('video')?.pause();
      slot.innerHTML = '<p role="status">Carregando vídeo…</p>';
      const notice = slot.firstElementChild;
      const missionId = button.dataset.queueVideo;
      slot.classList.toggle('is-landscape',missionId === 'campanha');
      try {
        const { url } = await request('play-video',token,{ team:team.id, role, missionId, inline:true });
        if (videoDialog.open && notice.isConnected) mountPlayer(slot,notice,url,button.firstElementChild.textContent);
      } catch (error) {
        if (notice.isConnected) notice.textContent = error.message;
      }
    };
  }

  function resultsHeader(criteria, registration = []) {
    const registrationHeaders = registration.map(([label], index) => {
      const edge = `${index === 0 ? ' res-registration-start' : ''}${index === registration.length - 1 ? ' res-registration-end' : ''}`;
      return `<th scope="col" class="imersao-result-contact${edge}"><span class="${mirror ? 'h' : 'results-header-label'}">${esc(label)}</span></th>`;
    }).join('');
    const criterionHeaders = criteria.map(({ label, shortLabel, weight }, index) => {
      const text = `<span>${esc(shortLabel || label)}</span>${weight == null ? '' : `<span class="peso">Até ${weight} pts</span>`}`;
      return mirror
        ? `<th scope="col" role="columnheader" id="imersao-result-criterion-${index}" class="cr" title="${esc(label)}"><div class="h r">${text}</div></th>`
        : `<th scope="col" class="crit" title="${esc(label)}" aria-label="${esc(label)}, até ${weight} pontos"><span class="results-header-label">${esc(shortLabel || label)}</span><span class="peso">Até ${weight} pts</span></th>`;
    }).join('');
    if (!mirror) return `<tr>
      <th scope="col" class="sticky s0 rank-col-head"><span class="results-header-label">Ranking</span></th>
      <th scope="col" class="sticky s5"><span class="results-header-label">TRIO</span></th>
      <th scope="col"><span class="results-header-label">Fichas</span></th>
      <th scope="col" class="s7" style="text-align:center"><span class="results-header-label">Pontuação total</span></th>
      ${criterionHeaders}${registrationHeaders}</tr>`;
    const rankHeader = '<th scope="col" role="columnheader" rowspan="2" class="res-rank-head"><div class="h"><span>Ranking</span></div></th>';
    return `<tr role="row">
      ${rankHeader}
      <th scope="col" role="columnheader" rowspan="2" class="res-team-head"><div class="h"><span>TRIO</span></div></th>
      ${registration.length ? `<th scope="colgroup" colspan="${registration.length}" class="grp res-registration-group res-registration-start res-registration-end"><div class="h">
        <button type="button" class="res-registration-toggle" data-registration-toggle="true" aria-label="Dados cadastrais" aria-expanded="${registrationExpanded}">
          <span class="res-registration-full">Dados cadastrais</span><span class="res-registration-short">Cadastro</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button></div></th>` : ''}
      <th scope="col" role="columnheader" rowspan="2"><div class="h"><span>Avaliações</span></div></th>
      <th scope="col" role="columnheader" rowspan="2" class="tot"><div class="h r"><span>Pontuação total</span><span class="peso">Até 100 pts</span></div></th>
      <th scope="colgroup" role="columnheader" colspan="${criteria.length}" class="grp cr"><div class="h">Critérios da Imersão</div></th>
    </tr><tr role="row">${registrationHeaders}${criterionHeaders}</tr>`;
  }

  function resultColumns(criteriaCount, registration = []) {
    if (registration.length && mirror) {
      return `<colgroup><col class="res-col-rank"><col class="res-col-team"></colgroup>
        <colgroup>${registration.map(([,width]) => `<col style="width:${width}px">`).join('')}</colgroup>
        <colgroup><col class="res-col-count"><col class="res-col-total"></colgroup>
        <colgroup><col class="res-col-criterion" span="${criteriaCount}"></colgroup>`;
    }
    if (registration.length) return `<colgroup>${[66,294,120,120,...Array(criteriaCount).fill(120),...registration.map(([,width]) => width)]
      .map(width => `<col style="width:${width}px">`).join('')}</colgroup>`;
    return `<colgroup>${(mirror ? [6,20,10,11] : [5.5,24.5,10,10]).map(width => `<col style="width:${width}%">`).join('')}
      <col span="${criteriaCount}" style="width:${mirror ? 53 / criteriaCount : 10}%"></colgroup>`;
  }

  function showResultsPreview({ criteria, teamCount }) {
    if (content.querySelector('.results-locked-preview')) return;
    renderedResults = undefined;
    photoTeams.clear();
    photoDialog?.close();
    photoDialog?.replaceChildren();
    status.textContent = 'O ranking e as notas aparecem aqui quando todos os pareceristas concluírem as avaliações dos cinco TRIOS.';
    refreshButton.hidden = true;
    const rows = `<tr class="res-team-row">
      <td class="res-rank-cell">${mobileLabel('Ranking')}<span></span></td>
      <td class="res-team-cell">${mobileLabel('TRIO')}<span></span><span></span></td>
      <td class="fichas">${mobileLabel('Avaliações')}<span></span></td>
      <td class="tot">${mobileLabel('Pontuação total')}<span></span><span></span></td>
      ${criteria.map(({ label,shortLabel }) => `<td class="cr">${mobileLabel(shortLabel || label)}<span></span><span></span></td>`).join('')}
    </tr>`.repeat(teamCount);
    content.classList.add('tbl-card');
    content.innerHTML = `<div class="tbl-scroll res results-locked-preview" tabindex="0" role="region" aria-label="Prévia da tabela da banca">
      <table role="table">${resultColumns(criteria.length)}<thead role="rowgroup">${resultsHeader(criteria)}</thead><tbody aria-hidden="true">${rows}</tbody></table>
    </div>`;
  }

  function results(data, canViewDeliveries) {
    const { status:stage, criteria, teams, reviewerCount, championTeamId, rehearsal, rehearsalTeam, rehearsalReviewers } = data;
    const completed = teams.reduce((sum, team) => sum + team.done, 0);
    const total = teams.length * reviewerCount;
    const label = mirror && stage === 'aberta' && total > 0 && completed === total ? 'Resultado disponível' : stageLabels[stage];
    status.textContent = `${label} · ${completed} de ${total} ${mirror ? 'avaliações' : 'fichas'} concluídas`;
    refreshButton.hidden = mirror;
    const places = mirror ? criterionPlaces(teams,criteria) : undefined;
    const sharedMirror = mirror && (!fromReviewer || adminPreview);
    const showRegistration = (canViewDeliveries || (sharedMirror && stage !== 'preparacao')) && teams.some(team => team.members.length);
    const availableRegistration = showRegistration && mirror ? mirrorRegistrationColumns(teams) : registrationColumns;
    const registration = showRegistration ? availableRegistration.slice(0,mirror && !registrationExpanded ? 1 : undefined) : [];
    const registrationWidth = registration.reduce((sum,[,width]) => sum + width,0);
    const rows = rehearsalTeam ? [...teams, { ...rehearsalTeam, ...rehearsal, reviews:rehearsalReviewers }] : teams;
    adminTeams = new Map(canViewDeliveries ? rows.map(team => [team.id,team]) : []);
    photoTeams = new Map(mirror ? teams.map(team => [team.id,team]) : []);
    const tableRows = rows.map(team => {
      const testRow = team.id === rehearsalTeam?.id;
      const id = esc(team.id);
      const label = teamLabel(team);
      const [firstMember, ...otherMembers] = team.members;
      const rowSpan = showRegistration ? Math.max(1,team.members.length) : 1;
      const span = rowSpan > 1 ? ` rowspan="${rowSpan}"` : '';
      const firstRegistration = showRegistration ? registrationCells(firstMember,registration.length) : '';
      const remainingRegistrations = showRegistration ? otherMembers.map(person =>
        `<tr class="imersao-result-person">${registrationCells(person,registration.length)}</tr>`).join('') : '';
      const emptyRegistration = showRegistration ? `<td colspan="${registration.length}"></td>` : '';
      const champion = team.id === championTeamId;
      const championLabel = champion ? '<div class="imersao-champion-label" title="Campeão por decisão da banca">Campeão da banca</div>' : '';
      const mirrorRowGroup = [expanded ? 'open' : '',champion ? 'imersao-champion-team' : ''].filter(Boolean).join(' ');
      const count = `${team.done} de ${reviewerCount}`;
      const reviews = team.reviews || [];
      const medians = mirror ? reviewerCriterionMedians(reviews,criteria) : null;
      const expanded = expandedTeams.has(team.id);
      const reviewerRowsId = testRow ? 'imersaoFinalReviewerRows' : `imersaoFinalReviewerRows-${id}`;
      const toggleAttrs = reviews.length ? `data-review-team="${id}" aria-controls="${reviewerRowsId}"` : '';
      const toggle = reviews.length ? `<button type="button" class="tg" data-review-team="${id}"
        aria-expanded="${expanded}" aria-label="Notas de cada parecerista do ${esc(label)}">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>` : '';
      const photos = mirror && team.members.some(person => person.portrait) ? `<button type="button" class="cam" data-team-photos="${id}"
        aria-haspopup="dialog" aria-label="Ver fotos do ${esc(label)}" title="Ver fotos do ${esc(label)}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-2h6l2 2h3v12H4z"/><circle cx="12" cy="14" r="3.5"/></svg></button>` : '';
      const noteState = openNotes.get(team.id);
      const notePanelId = `imersaoFinalNotes-${id}`;
      const noteLabel = `Observações da banca do ${esc(label)}`;
      const noteButton = sharedMirror ? `<button type="button" class="note-toggle" data-mirror-note-toggle="${id}"
        aria-expanded="${Boolean(noteState)}" aria-controls="${notePanelId}" aria-label="${noteLabel}" title="${noteLabel}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="6" width="16" height="14" rx="2"/><path d="M8 10h8m-8 3h8m-8 3h5"/></svg></button>` : '';
      const videoButton = sharedMirror ? `<button type="button" data-team-videos="${id}" aria-haspopup="dialog"
        aria-label="Ver vídeos do ${esc(label)}" title="Ver vídeos do ${esc(label)}">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="6" width="16" height="14" rx="2"/><path d="m10 10 5 3-5 3z"/></svg></button>` : '';
      const teamActions = photos || noteButton || videoButton ? `<div class="res-team-actions">${photos}${noteButton}${videoButton}</div>` : '';
      const notePanel = sharedMirror ? `<div class="res-note-list" id="${notePanelId}"${noteState ? '' : ' hidden'}>${noteState ? notePanels(noteState) : ''}</div>` : '';
      const actions = canViewDeliveries ? `<div class="res-name-actions">
        ${resultActionButton(`Ver entregas do ${label}`, 'ti-list-details', `data-deliveries="${id}" aria-haspopup="dialog"`)}
        ${resultActionButton(`Ver notas e anotações do ${label}`, 'ti-notes', `data-team-notes="${id}" aria-haspopup="dialog"`)}
        ${resultActionButton(team.hasVideo ? `Abrir vídeo do ${label}` : `Vídeo pendente do ${label}`, 'ti-player-play',
          `data-deliveries="${id}" data-open-video aria-haspopup="dialog" ${team.hasVideo ? '' : 'disabled'}`)}
      </div>` : '';
      const reviewerRows = reviews.map(reviewer => {
        const state = reviewer.scores ? 'Avaliada' : 'Pendente';
        const total = reviewer.totalPoints == null ? '' : pointsLabel(reviewer.totalPoints,100);
        const cells = gradeCells(reviewer,criteria,{ weighted:false,medians });
        if (mirror) return `<tr class="sub" role="row">
          <td class="res-empty-rank" role="cell"></td><td class="pn" role="cell">${esc(reviewer.name)}</td>${emptyRegistration}
          <td class="st-col" role="cell"><span class="st ${reviewer.scores ? 'ok' : 'pe'}">${state}</span></td>
          <td class="tot" role="cell">${mobileLabel('Pontuação total')}<div class="n">${total || '<span class="dash">—</span>'}</div></td>
          ${cells}</tr>`;
        return `<tr class="sub-row open"><td class="sticky s0"></td>
          <td class="sticky s5"><span class="imersao-final-reviewer">${esc(reviewer.name)}</span></td>
          <td>${state}</td><td class="s7">${total}</td>${cells}${emptyRegistration}</tr>`;
      }).join('');
      const reviewBody = reviewerRows ? `<tbody id="${reviewerRowsId}" ${expanded ? '' : 'hidden'}>${reviewerRows}</tbody>` : '';
      const people = team.members.map(person => `<li class="team-member-line">${resultMember(person)}</li>`).join('');
      const members = people ? `<ul class="team-members imersao-final-members">${people}</ul>` : '<div class="team-members team-member-line">Aguardando composição</div>';
      if (mirror) return `<tbody role="rowgroup" class="${mirrorRowGroup}"><tr class="res-team-row" role="row">
        <td class="res-rank-cell" role="cell"${span}>${mobileLabel('Ranking')}<div class="rank">${team.rank ?? '—'}</div></td>
        <td class="res-team-cell" role="cell"${span}><div class="trio">${esc(label)}${teamActions}</div>${championLabel}${notePanel}${showRegistration ? '' : members}</td>
        ${firstRegistration}
        <td class="fichas" role="cell"${span}>${mobileLabel('Avaliações')}<div class="n"><span class="fi">${count} (${Math.round(100 * team.done / reviewerCount)}%)${toggle}</span></div></td>
        <td class="tot" role="cell"${span}>${mobileLabel('Pontuação total')}<div class="n">${team.totalPoints == null ? '<span class="dash">—</span>' : `${pointsLabel(team.totalPoints,100)}${pointsBar(team.totalPoints,100)}`}</div></td>
        ${gradeCells(team,criteria,{ places,rowSpan })}
      </tr>${remainingRegistrations}${reviewerRows}</tbody>`;
      const partial = team.totalPoints != null && team.done < reviewerCount;
      return `<tbody${champion ? ' class="imersao-champion-team"' : ''}><tr${testRow ? ' data-final-test-team' : ''}>
        <td class="sticky s0"${span}><div class="res-rank-line"><span class="res-primary-rank">${team.rank ?? '—'}</span></div></td>
        <td class="sticky s5"${span}><div class="res-leader-head"><div class="res-leader-identity">
          <div class="res-leader-name">${esc(label)}${team.proposed ? ' <span class="badge b-pend">Em revisão</span>' : ''}</div>
          ${championLabel}${members}
        </div>${actions}</div></td>
        <td${span}>${count}<div class="imersao-final-progress">${resultReviewerProgressHTML(team.done,reviewerCount,`${count} fichas concluídas`,toggleAttrs,expanded)}</div></td>
        <td class="s7"${span}><div class="nota-cell"><div class="nota-main">${team.totalPoints == null ? '<span class="res-faint">—</span>' : pointsLabel(team.totalPoints,100)}</div>
          ${partial ? '<span class="imersao-final-partial">Pontuação parcial</span>' : ''}</div></td>
        ${gradeCells(team,criteria,{ rowSpan })}${firstRegistration}
      </tr>${remainingRegistrations}</tbody>${reviewBody}`;
    }).join('');
    const scrollLeft = content.querySelector('.tbl-scroll')?.scrollLeft || 0;
    const active = document.activeElement;
    const focusAttribute = content.contains(active) && ['data-review-team','data-team-photos','data-mirror-note-toggle','data-team-videos','data-registration-toggle'].find(attribute => active.hasAttribute(attribute));
    const focusValue = focusAttribute && active.getAttribute(focusAttribute);
    content.classList.add('tbl-card');
    content.innerHTML = `
      <div class="tbl-scroll${mirror ? ' res' : ''}${mirror && showRegistration ? ' imersao-mirror-contacts' : ''}" tabindex="0" role="region" aria-label="Tabela da banca final">
        ${mirror || showRegistration ? '' : '<div class="results-criteria-floating-label"><span>Critérios da Imersão</span></div>'}
        <table${mirror ? ` role="table"${showRegistration ? ` class="imersao-results-contacts" style="--imersao-registration-width:${registrationWidth}px;--imersao-criteria-count:${criteria.length}"` : ''}` : ` class="results-table${showRegistration ? ' imersao-results-contacts' : ''}"`}>
          ${resultColumns(criteria.length,registration)}
          <thead${mirror ? ' role="rowgroup"' : ''}>${resultsHeader(criteria,registration)}</thead>
          ${tableRows}
        </table>
      </div>`;
    content.querySelector('.tbl-scroll').scrollLeft = scrollLeft;
    if (focusValue) content.querySelector(`[${focusAttribute}="${CSS.escape(focusValue)}"]`)?.focus({ preventScroll:true });
  }

  function login(message = '') {
    renderedResults = undefined;
    registrationExpanded = false;
    openNotes.clear();
    adminTeams = new Map();
    photoTeams = new Map();
    portraitRequest = undefined;
    photoDialog?.close();
    photoDialog?.replaceChildren();
    videoDialog?.close();
    status.textContent = '';
    refreshButton.hidden = true;
    content.classList.remove('tbl-card');
    if (fromReviewer) {
      const help = adminPreview ? 'Entre no Painel da Imersão para abrir o espelho nesta prévia.' : 'Abra o resultado pelo seu link individual de parecerista.';
      content.innerHTML = `<p role="status">${esc(message || help)}</p>
        ${embedded ? '' : '<a class="btn btn-secondary" href="./avaliacao.html?etapa=imersao-parecerista">Voltar à ficha</a>'}`;
      return;
    }
    content.innerHTML = `<form class="imersao-final-access admin-access-card">
      <header class="admin-access-head"><span class="admin-access-mark" aria-hidden="true"></span>
        <h3 class="admin-access-title">Acesse o Resultado Imersão</h3></header>
      <label class="admin-access-field-label" for="imersaoFinalPassword">Senha de acesso ao resultado
        <input type="password" id="imersaoFinalPassword" name="password" class="admin-access-field" required autocomplete="current-password">
      </label>
      <p class="auth-error" role="alert">${esc(message)}</p>
      <div class="admin-access-actions"><button class="btn admin-access-submit" type="submit">Entrar</button></div>
    </form>`;
  }

  async function load() {
    if (pending) return;
    const adminToken = (!mirror || adminPreview) && sessionStorage.getItem(adminKey);
    const token = adminToken || sessionStorage.getItem(resultsKey);
    if (!token) {
      login();
      return;
    }
    pending = true;
    if (renderedResults == null && !content.querySelector('.results-locked-preview')) status.textContent = 'Carregando a apuração…';
    refreshButton.disabled = true;
    try {
      if (mirror && !fromReviewer && !photoTeams.size) void loadPortraits(token).catch(() => {});
      const action = adminToken ? 'admin-final-results' : fromReviewer ? 'reviewer-final-results' : 'final-results';
      const data = await request(action,token,adminPreview ? { shared:true } : undefined);
      const snapshot = JSON.stringify(data);
      if (mirror && fromReviewer && !photoTeams.size) void loadPortraits(token).catch(() => {});
      if (snapshot !== renderedResults) {
        if (mirror && renderedResults == null) await document.fonts.ready;
        results(data,!mirror && Boolean(adminToken));
        renderedResults = snapshot;
      }
    } catch (error) {
      if (error.status === 401) {
        sessionStorage.removeItem(adminToken ? adminKey : resultsKey);
        login(error.message);
      } else if (fromReviewer && !adminPreview && error.status === 403 && error.preview) {
        showResultsPreview(error.preview);
      } else if (renderedResults == null) {
        status.textContent = error.message;
        refreshButton.hidden = true;
        content.classList.remove('tbl-card');
        content.innerHTML = '<button class="btn btn-secondary" type="button" data-refresh>Tentar novamente</button>';
      }
    } finally {
      pending = false;
      refreshButton.disabled = false;
    }
  }

  content.addEventListener('submit', async event => {
    if (!event.target.matches('.imersao-final-access')) return;
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const password = new FormData(form).get('password');
      const { token,scope } = await request('final-results-login', null, { password, shared:imersaoResultsShare });
      sessionStorage.setItem(scope === 'admin' ? adminKey : resultsKey, token);
      form.reset();
      await load();
    } catch (error) {
      form.querySelector('[role="alert"]').textContent = error.message;
      form.elements.password.focus();
    } finally {
      button.disabled = false;
    }
  });
  view.addEventListener('click', async event => {
    if (event.target.closest('[data-registration-toggle]') && renderedResults) {
      registrationExpanded = !registrationExpanded;
      results(JSON.parse(renderedResults),false);
      return;
    }
    const photos = event.target.closest('button[data-team-photos]');
    if (photos) {
      const token = sessionStorage.getItem(resultsKey);
      const team = photoTeams.get(photos.dataset.teamPhotos);
      if (token && team) return showTeamPhotos(team,token);
    }
    const videos = event.target.closest('button[data-team-videos]');
    if (videos) {
      const token = sessionStorage.getItem(resultsKey);
      const team = photoTeams.get(videos.dataset.teamVideos);
      if (token && team) return showTeamVideos(team,token,videos);
    }
    const deliveries = event.target.closest('button[data-deliveries]');
    if (deliveries) {
      const token = sessionStorage.getItem(adminKey);
      if (!token) return login();
      deliveries.disabled = true;
      try { await showDeliveries(deliveries, token); }
      catch (error) {
        if (error.status === 401) {
          sessionStorage.removeItem(adminKey);
          login(error.message);
        } else if (error.status === 403) await load();
        else status.textContent = error.message;
      } finally { deliveries.disabled = false; }
      return;
    }
    const notes = event.target.closest('[data-team-notes]');
    if (notes) {
      const team = adminTeams.get(notes.dataset.teamNotes);
      if (!team) return;
      showResultNotes(teamLabel(team), team.members.map(person => contactReportTitleCase(person.name)).join(' · '),
        (team.reviews || []).map(review => ({
          name:review.name,
          notes:review.comment?.trim() ? [{ label:'Parecer geral', text:review.comment }] : [],
        })));
      return;
    }
    if (event.target.closest('[data-refresh]')) load();
    const toggle = event.target.closest('[data-review-team]');
    if (toggle) {
      const id = toggle.dataset.reviewTeam;
      const expanded = !expandedTeams.has(id);
      if (expanded) expandedTeams.add(id);
      else expandedTeams.delete(id);
      toggle.setAttribute('aria-expanded', String(expanded));
      if (mirror) toggle.closest('tbody').classList.toggle('open',expanded);
      else document.getElementById(toggle.getAttribute('aria-controls')).hidden = !expanded;
    }
  });
  content.addEventListener('click', async event => {
    const button = event.target.closest('button[data-mirror-note-toggle]');
    if (!button) return;
    const team = button.dataset.mirrorNoteToggle;
    const panelId = button.getAttribute('aria-controls');
    const panel = document.getElementById(panelId);
    const expanded = !openNotes.has(team);
    button.setAttribute('aria-expanded', String(expanded));
    panel.hidden = !expanded;
    if (!expanded) {
      openNotes.delete(team);
      panel.replaceChildren();
      return;
    }
    const state = {};
    openNotes.set(team,state);
    panel.innerHTML = notePanels(state);
    try {
      const action = adminPreview ? 'admin-final-notes' : 'final-results-notes';
      ({ reviews:state.reviews } = await request(action,sessionStorage.getItem(resultsKey),{ team }));
    } catch (error) {
      state.error = error.message;
    }
    if (openNotes.get(team) === state) {
      const currentPanel = document.getElementById(panelId);
      if (currentPanel) currentPanel.innerHTML = notePanels(state);
    }
  });
  function refreshVisibleResults() {
    const hasSession = sessionStorage.getItem(resultsKey) || (!mirror && sessionStorage.getItem(adminKey));
    if (hasSession && !document.hidden && !photoDialog?.open && !videoDialog?.open && view.classList.contains('active')) load();
  }
  window.addEventListener('focus',refreshVisibleResults);
  if (mirror) {
    document.addEventListener('visibilitychange',refreshVisibleResults);
    setInterval(refreshVisibleResults,15_000);
  }
  window.loadImersaoFinalResults = load;
  if (view.classList.contains('active')) load();
})();
