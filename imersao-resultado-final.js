(() => {
  const view = document.getElementById('view-resultado-final');
  const content = document.getElementById('imersaoFinalContent');
  const status = document.getElementById('imersaoFinalStatus');
  const refreshButton = document.getElementById('imersaoFinalRefresh');
  const { adminKey, escape:esc, request } = Imersao;
  const { open:showDeliveries } = ImersaoEntregas;
  const resultsKey = 'imersao_2026_results_viewer';
  const score = new Intl.NumberFormat('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 });
  const stageLabels = {
    preparacao:'Banca em preparação',
    aberta:'Ranking parcial',
    encerrada:'Apuração encerrada',
  };
  let pending = false;
  let portraits;
  let portraitRequest;
  let photoDialog;
  let photoTeams = new Map();
  const expandedTeams = new Set();
  let adminTeams = new Map();

  function pointsLabel(points, max) {
    return `${score.format(points)} <span class="imersao-final-points-limit">/ ${max}</span>`;
  }

  function gradeCells(entry, criteria, weighted = true) {
    return criteria.map(({ weight }, index) => {
      const value = entry.scores?.[index];
      if (value == null) return '<td class="crit-td"><span class="res-faint">—</span></td>';
      if (!weighted) return `<td class="crit-td"><span class="res-criterion-score">${value}</span></td>`;
      return `<td class="crit-td"><div class="res-criterion-result">
        <span class="res-criterion-score">${pointsLabel(entry.criterionPoints[index],weight)}</span>
        <span class="res-criterion-calc" title="Média ÷ 4 × máximo do critério">Média ${score.format(value)} de 4</span></div></td>`;
    }).join('');
  }

  function resultMember(person) {
    return esc(contactReportTitleCase(person.name).replace(/\s+/g,' '));
  }

  const portraitCrop = button => button.dataset.finalPortrait.split(',').map(Number);

  function loadPortraits(token) {
    if (portraits) return portraits;
    portraitRequest ??= request('finalist-portraits',token,{ role:'results-viewer' })
      .then(data => {
        if (sessionStorage.getItem(resultsKey) !== token) return;
        portraits = { ...data, image:data.image ? `url("data:image/png;base64,${data.image}")` : '' };
        return portraits;
      })
      .finally(() => { portraitRequest = undefined; });
    return portraitRequest;
  }

  async function showTeamPhotos(team, token, memberIndex) {
    if (!photoDialog) {
      photoDialog = document.createElement('dialog');
      photoDialog.className = 'modal imersao-team-photos';
      photoDialog.setAttribute('aria-labelledby','imersaoTeamPhotosTitle');
      document.body.append(photoDialog);
    }
    photoDialog.innerHTML = `<header class="mh"><h2 class="mh-title" id="imersaoTeamPhotosTitle">${esc(team.label || `TRIO ${team.id}`)}</h2>
      <form method="dialog" class="mh-right"><button type="submit" class="close-btn" aria-label="Fechar fotos" autofocus><i class="ti ti-x" aria-hidden="true"></i></button></form></header>
      <div class="mb"><div class="imersao-team-gallery">
        <ul class="imersao-team-photo-list">${team.members.map((person,index) => {
          const name = resultMember(person);
          const photo = person.portrait ? `<button type="button" class="imersao-portrait-button" data-final-portrait="${esc(person.portrait.join(','))}"
            data-member-index="${index}" aria-label="Ampliar foto de ${name}" hidden><span></span></button>` : '';
          return `<li>${photo}<span>${name}</span></li>`;
        }).join('')}</ul><p class="imersao-team-photo-status" role="status"></p>
      </div><div class="imersao-team-photo-detail" hidden>
        <button class="btn btn-secondary btn-sm" type="button"><i class="ti ti-arrow-left" aria-hidden="true"></i>Voltar às fotos</button>
        <figure><div class="imersao-portrait-large" role="img"></div><figcaption></figcaption></figure>
      </div></div>`;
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
      if (!sprite?.image) throw new Error('Fotos indisponíveis');
      gallery.style.setProperty('--portrait-image',sprite.image);
      detail.style.setProperty('--portrait-image',sprite.image);
      for (const button of buttons) {
        Imersao.portraits.paint(button.firstElementChild,portraitCrop(button),sprite);
        button.hidden = false;
        const enlarge = () => {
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
        };
        button.addEventListener('click',enlarge);
        if (button.dataset.memberIndex === memberIndex && photoDialog.open && button.isConnected) enlarge();
      }
      message.textContent = '';
    } catch {
      message.textContent = 'As fotos não puderam ser carregadas.';
    }
  }

  function compactMember(person, index, teamId) {
    const name = contactReportTitleCase(person.name).trim();
    const firstName = name.split(/\s+/,1)[0];
    const details = [person.age,person.uf].filter(value => value != null && value !== '');
    const caption = [firstName,...details].join(' · ');
    const placeholder = '<i class="ti ti-user" aria-hidden="true"></i>';
    const portrait = person.portrait
      ? `<button type="button" class="imersao-portrait-button imersao-inline-photo" data-team-photos="${teamId}"
          data-member-index="${index}" data-final-portrait="${esc(person.portrait.join(','))}"
          aria-label="Ampliar foto de ${esc(name)}" aria-haspopup="dialog"><span></span>${placeholder}</button>`
      : `<div class="imersao-inline-photo">${placeholder}</div>`;
    return `<li>${portrait}<span class="imersao-roster-caption" title="${esc(caption)}"><strong>${esc(firstName)}</strong>${details.length ? `<span>· ${esc(details.join(' · '))}</span>` : ''}</span></li>`;
  }

  async function renderInlinePortraits(token) {
    if (!content.querySelector('.imersao-inline-photo[data-final-portrait]')) return;
    try {
      const sprite = await loadPortraits(token);
      if (!sprite?.image || sessionStorage.getItem(resultsKey) !== token) return;
      content.style.setProperty('--portrait-image',sprite.image);
      for (const button of content.querySelectorAll('.imersao-inline-photo[data-final-portrait]')) {
        Imersao.portraits.paint(button.firstElementChild,portraitCrop(button),sprite);
        button.classList.add('has-photo');
      }
    } catch { /* Keep the names and placeholders visible if the images are unavailable. */ }
  }

  function results(data, canViewDeliveries) {
    const { status:stage, criteria, teams, reviewerCount, rehearsal, rehearsalTeam, rehearsalReviewers } = data;
    const completed = teams.reduce((sum, team) => sum + team.done, 0);
    status.textContent = `${stageLabels[stage]} · ${completed} de ${teams.length * reviewerCount} fichas concluídas`;
    refreshButton.hidden = false;
    const rows = rehearsalTeam ? [...teams, { ...rehearsalTeam, ...rehearsal, reviews:rehearsalReviewers }] : teams;
    adminTeams = new Map(canViewDeliveries ? rows.map(team => [team.id,team]) : []);
    photoTeams = new Map(imersaoResultsShare ? teams.map(team => [team.id,team]) : []);
    const tableRows = rows.map(team => {
      const testRow = team.id === rehearsalTeam?.id;
      const id = esc(team.id);
      const label = team.label || `TRIO ${team.id}`;
      const count = `${team.done} de ${reviewerCount}`;
      const reviews = team.reviews || [];
      const expanded = expandedTeams.has(team.id);
      const reviewerRowsId = testRow ? 'imersaoFinalReviewerRows' : `imersaoFinalReviewerRows-${id}`;
      const toggle = reviews.length ? `data-review-team="${id}" aria-controls="${reviewerRowsId}"` : '';
      const partial = team.totalPoints != null && team.done < reviewerCount;
      const people = team.members.map((person,index) => imersaoResultsShare
        ? compactMember(person,index,id)
        : `<li class="team-member-line">${resultMember(person)}</li>`).join('');
      const hasRoster = imersaoResultsShare && Boolean(people);
      const actions = canViewDeliveries ? `<div class="res-name-actions">
        ${resultActionButton(`Ver entregas do ${label}`, 'ti-list-details', `data-deliveries="${id}" aria-haspopup="dialog"`)}
        ${resultActionButton(`Ver notas e anotações do ${label}`, 'ti-notes', `data-team-notes="${id}" aria-haspopup="dialog"`)}
        ${resultActionButton(team.hasVideo ? `Abrir vídeo do ${label}` : `Vídeo pendente do ${label}`, 'ti-player-play',
          `data-deliveries="${id}" data-open-video aria-haspopup="dialog" ${team.hasVideo ? '' : 'disabled'}`)}
      </div>` : '';
      const reviewerRows = reviews.map(reviewer => `<tr class="sub-row open">
        <td class="sticky s0"></td>
        <td class="sticky s5"><span class="imersao-final-reviewer">${esc(reviewer.name)}</span></td>
        <td>${reviewer.scores ? 'Avaliada' : 'Pendente'}</td>
        <td class="s7">${reviewer.totalPoints == null ? '' : pointsLabel(reviewer.totalPoints,100)}</td>
        ${gradeCells(reviewer, criteria, false)}
      </tr>`).join('');
      return `<tbody><tr${testRow ? ' data-final-test-team' : ''}>
        <td class="sticky s0"><div class="res-rank-line"><span class="res-primary-rank">${team.rank ?? '—'}</span></div></td>
        <td class="sticky s5"><div class="res-leader-head"><div class="res-leader-identity${hasRoster ? ' imersao-inline-trio' : ''}">
          <div class="res-leader-name">${esc(label)}${team.proposed ? ' <span class="badge b-pend">Em revisão</span>' : ''}</div>
          ${people ? `<ul class="${hasRoster ? 'imersao-final-roster' : 'team-members imersao-final-members'}">${people}</ul>` : '<div class="team-members team-member-line">Aguardando composição</div>'}
        </div>${actions}</div></td>
        <td>${count}<div class="imersao-final-progress">${resultReviewerProgressHTML(team.done, reviewerCount, `${count} fichas concluídas`, toggle, expanded)}</div></td>
        <td class="s7"><div class="nota-cell"><div class="nota-main">${team.totalPoints == null ? '<span class="res-faint">—</span>' : pointsLabel(team.totalPoints,100)}</div>
          ${partial ? '<span class="imersao-final-partial">Pontuação parcial</span>' : ''}</div></td>
        ${gradeCells(team, criteria)}
      </tr></tbody>${reviewerRows ? `<tbody id="${reviewerRowsId}" ${expanded ? '' : 'hidden'}>${reviewerRows}</tbody>` : ''}`;
    }).join('');
    const scrollLeft = content.querySelector('.tbl-scroll')?.scrollLeft || 0;
    content.classList.add('tbl-card');
    content.innerHTML = `
      <div class="tbl-scroll" tabindex="0" role="region" aria-label="Tabela da banca final">
        <div class="results-criteria-floating-label"><span>Critérios da Imersão</span></div>
        <table class="results-table${imersaoResultsShare ? ' imersao-results-with-portraits' : ''}">
          <colgroup><col style="width:5.5%"><col style="width:var(--imersao-trio-width,24.5%)"><col style="width:var(--imersao-sheets-width,10%)"><col style="width:var(--imersao-points-width,10%)">
            <col span="${criteria.length}" style="width:var(--imersao-criterion-width,10%)">
          </colgroup>
          <thead><tr>
            <th scope="col" class="sticky s0 rank-col-head"><span class="results-header-label">Ranking</span></th>
            <th scope="col" class="sticky s5"><span class="results-header-label">TRIO</span></th>
            <th scope="col"><span class="results-header-label">Fichas</span></th>
            <th scope="col" class="s7" style="text-align:center"><span class="results-header-label">Pontuação total</span></th>
            ${criteria.map(({ label, shortLabel, weight }) => `<th scope="col" class="crit" title="${esc(label)}" aria-label="${esc(label)}, até ${weight} pontos">
              <span class="results-header-label">${esc(shortLabel || label)}</span><span class="peso">Até ${weight} pts</span>
            </th>`).join('')}
          </tr></thead>
          ${tableRows}
        </table>
      </div>`;
    content.querySelector('.tbl-scroll').scrollLeft = scrollLeft;
  }

  function login(message = '') {
    adminTeams = new Map();
    photoTeams = new Map();
    portraits = undefined;
    content.style.removeProperty('--portrait-image');
    if (imersaoResultsShare) {
      photoDialog?.close();
      photoDialog?.replaceChildren();
    }
    status.textContent = '';
    refreshButton.hidden = true;
    content.classList.remove('tbl-card');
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
    const adminToken = !imersaoResultsShare && sessionStorage.getItem(adminKey);
    const token = adminToken || sessionStorage.getItem(resultsKey);
    if (!token) {
      login();
      return;
    }
    pending = true;
    if (refreshButton.hidden) status.textContent = 'Carregando a apuração…';
    refreshButton.disabled = true;
    try {
      results(await request(adminToken ? 'admin-final-results' : 'final-results', token), Boolean(adminToken));
      if (imersaoResultsShare) renderInlinePortraits(token);
    } catch (error) {
      if (error.status === 401) {
        sessionStorage.removeItem(adminToken ? adminKey : resultsKey);
        login(error.message);
      } else {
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
    const photos = event.target.closest('button[data-team-photos]');
    if (photos) {
      const token = sessionStorage.getItem(resultsKey);
      const team = photoTeams.get(photos.dataset.teamPhotos);
      if (token && team) return showTeamPhotos(team,token,photos.dataset.memberIndex);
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
      showResultNotes(team.label || `Trio ${team.id}`, team.members.map(person => contactReportTitleCase(person.name)).join(' · '),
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
      document.getElementById(toggle.getAttribute('aria-controls')).hidden = !expanded;
    }
  });
  window.addEventListener('focus', () => {
    const hasSession = sessionStorage.getItem(resultsKey) || (!imersaoResultsShare && sessionStorage.getItem(adminKey));
    if (view.classList.contains('active') && hasSession) load();
  });
  window.loadImersaoFinalResults = load;
  if (view.classList.contains('active')) load();
})();
