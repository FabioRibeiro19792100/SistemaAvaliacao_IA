(() => {
  const view = document.getElementById('view-resultado-final');
  const content = document.getElementById('imersaoFinalContent');
  const status = document.getElementById('imersaoFinalStatus');
  const refreshButton = document.getElementById('imersaoFinalRefresh');
  const { adminKey, escape:esc, request } = Imersao;
  const { button:deliveriesButton, open:showDeliveries } = ImersaoEntregas;
  const resultsKey = 'imersao_2026_results_viewer';
  const score = new Intl.NumberFormat('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 });
  const stageLabels = {
    preparacao:'Banca em preparação',
    aberta:'Apuração em andamento',
    encerrada:'Apuração encerrada',
  };
  let pending = false;
  let reviewerDetailsOpen = false;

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

  function results(data, canViewDeliveries) {
    const { status:stage, criteria, teams, reviewerCount, rehearsal, rehearsalTeam, rehearsalReviewers } = data;
    const completed = teams.reduce((sum, team) => sum + team.done, 0);
    status.textContent = `${stageLabels[stage]} · ${completed} de ${teams.length * reviewerCount} fichas concluídas`;
    refreshButton.hidden = false;
    const rows = rehearsalTeam ? [...teams, { ...rehearsalTeam, ...rehearsal }] : teams;
    const tableRows = rows.map(team => {
      const testRow = team.id === rehearsalTeam?.id;
      const count = `${team.done} de ${reviewerCount}`;
      const partial = testRow && team.totalPoints != null && team.done < reviewerCount;
      const people = team.members.map(person => `<li class="team-member-line">${esc(contactReportTitleCase(person.name).replace(/\s+/g,' '))}</li>`).join('');
      return `<tr${testRow ? ' data-final-test-team' : ''}>
        <td class="sticky s0"><div class="res-rank-line"><span class="res-primary-rank">${team.rank ?? '—'}</span></div></td>
        <td class="sticky s5"><div class="res-leader-head"><div class="res-leader-identity">
          <div class="res-leader-name">${esc(team.label || `Trio ${team.id}`)}${team.proposed ? ' <span class="badge b-pend">Em revisão</span>' : ''}</div>
          ${people ? `<ul class="team-members imersao-final-members">${people}</ul>` : '<div class="team-members team-member-line">Aguardando composição</div>'}
        </div>${canViewDeliveries ? `<div class="res-name-actions">${deliveriesButton(team.id,0,true)}</div>` : ''}</div></td>
        <td>${testRow ? `<button class="imersao-final-fichas" type="button" data-test-reviewers="${count}" aria-expanded="${reviewerDetailsOpen}"
          aria-controls="imersaoFinalReviewerRows" aria-label="${count} fichas de teste · ${reviewerDetailsOpen ? 'Ocultar pareceristas' : 'Ver pareceristas'}"><span>${count} <i class="ti ti-chevron-down" aria-hidden="true"></i></span>
          <span class="imersao-final-fichas-label">${reviewerDetailsOpen ? 'Ocultar pareceristas' : 'Ver pareceristas'}</span></button>` : count}</td>
        <td class="s7"><div class="nota-cell"><div class="nota-main">${team.totalPoints == null ? '<span class="res-faint">—</span>' : pointsLabel(team.totalPoints,100)}</div>
          ${partial ? '<span class="imersao-final-partial">Pontuação parcial</span>' : ''}</div></td>
        ${gradeCells(team, criteria)}
      </tr>`;
    }).join('');
    const reviewerRows = rehearsalTeam ? rehearsalReviewers.map(reviewer => `<tr class="sub-row open">
      <td class="sticky s0"></td>
      <td class="sticky s5"><span class="imersao-final-reviewer">${esc(reviewer.name)}</span></td>
      <td>${reviewer.savedAt ? 'Avaliada' : 'Pendente'}</td>
      <td class="s7"></td>
      ${gradeCells(reviewer, criteria, false)}
    </tr>`).join('') : '';
    const scrollLeft = content.querySelector('.tbl-scroll')?.scrollLeft || 0;
    content.classList.add('tbl-card');
    content.innerHTML = `
      <div class="tbl-scroll" tabindex="0" role="region" aria-label="Tabela da banca final">
        <div class="results-criteria-floating-label"><span>Critérios da Imersão</span></div>
        <table class="results-table">
          <colgroup><col style="width:5.5%"><col style="width:24.5%"><col style="width:10%"><col style="width:10%">
            <col span="${criteria.length}" style="width:10%">
          </colgroup>
          <thead><tr>
            <th scope="col" class="sticky s0 rank-col-head"><span class="results-header-label">Ranking</span></th>
            <th scope="col" class="sticky s5"><span class="results-header-label">Trio</span></th>
            <th scope="col"><span class="results-header-label">Fichas</span></th>
            <th scope="col" class="s7" style="text-align:center"><span class="results-header-label">Pontuação total</span></th>
            ${criteria.map(({ label, shortLabel, weight }) => `<th scope="col" class="crit" title="${esc(label)}" aria-label="${esc(label)}, até ${weight} pontos">
              <span class="results-header-label">${esc(shortLabel || label)}</span><span class="peso">Até ${weight} pts</span>
            </th>`).join('')}
          </tr></thead>
          <tbody>${tableRows}</tbody>
          ${rehearsalTeam ? `<tbody id="imersaoFinalReviewerRows" ${reviewerDetailsOpen ? '' : 'hidden'}>${reviewerRows}</tbody>` : ''}
        </table>
      </div>`;
    content.querySelector('.tbl-scroll').scrollLeft = scrollLeft;
  }

  function login(message = '') {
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
    if (event.target.closest('[data-refresh]')) load();
    const toggle = event.target.closest('[data-final-test-team]')?.querySelector('[data-test-reviewers]');
    if (toggle) {
      reviewerDetailsOpen = !reviewerDetailsOpen;
      const label = reviewerDetailsOpen ? 'Ocultar pareceristas' : 'Ver pareceristas';
      toggle.setAttribute('aria-expanded',String(reviewerDetailsOpen));
      toggle.setAttribute('aria-label',`${toggle.dataset.testReviewers} fichas de teste · ${label}`);
      toggle.querySelector('.imersao-final-fichas-label').textContent = label;
      document.getElementById('imersaoFinalReviewerRows').hidden = !reviewerDetailsOpen;
    }
  });
  window.addEventListener('focus', () => {
    const hasSession = sessionStorage.getItem(resultsKey) || (!imersaoResultsShare && sessionStorage.getItem(adminKey));
    if (view.classList.contains('active') && hasSession) load();
  });
  window.loadImersaoFinalResults = load;
  if (view.classList.contains('active')) load();
})();
