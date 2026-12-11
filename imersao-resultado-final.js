(() => {
  const view = document.getElementById('view-resultado-final');
  const content = document.getElementById('imersaoFinalContent');
  const status = document.getElementById('imersaoFinalStatus');
  const refreshButton = document.getElementById('imersaoFinalRefresh');
  const { adminKey, escape:esc, link, request } = Imersao;
  const score = new Intl.NumberFormat('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 });
  const stageLabels = {
    preparacao:'Banca em preparação',
    aberta:'Apuração em andamento',
    encerrada:'Apuração encerrada',
  };
  let pending = false;

  function gradeCells(entry, criteria) {
    return criteria.map(({ weight }, index) => {
      const value = entry.scores?.[index];
      if (value == null) return '<td class="crit-td"><span class="res-faint">—</span></td>';
      return `<td class="crit-td"><div class="res-criterion-result"><span class="res-criterion-score">${score.format(value)}</span>
        <span class="res-criterion-calc">${score.format(value)} × ${weight}% = ${score.format(value * weight / 100)}</span></div></td>`;
    }).join('');
  }

  function results(data) {
    const { status:stage, criteria, teams, reviewerCount, rehearsal, rehearsalTeam, rehearsalReviewerAccess } = data;
    const completed = teams.reduce((sum, team) => sum + team.done, 0);
    status.textContent = `${stageLabels[stage]} · ${completed} de ${teams.length * reviewerCount} fichas concluídas`;
    refreshButton.hidden = false;
    const rows = rehearsalTeam ? [...teams, { ...rehearsalTeam, ...rehearsal }] : teams;
    const tableRows = rows.map(team => {
      const reviewerLink = team.id === rehearsalTeam?.id
        ? `<a class="imersao-final-reviewer" href="${esc(link('rehearsal-reviewer',rehearsalReviewerAccess))}"
            target="_blank" rel="noopener noreferrer">Parecerista de teste</a>`
        : '';
      return `<tr>
        <td class="sticky s0"><div class="res-rank-line"><span class="res-primary-rank">${team.rank ?? '—'}</span></div></td>
        <td class="sticky s5"><div class="res-leader-name">${esc(team.label || `Trio ${team.id}`)}</div>
          <div class="team-members">${team.members.map(person => `<div class="team-member-line">${esc(person.name)}</div>`).join('') ||
            '<span class="team-member-line">Aguardando composição</span>'}</div>
        </td>
        <td>${team.done} de ${team.reviewerCount ?? reviewerCount}${reviewerLink}</td>
        <td class="s7"><div class="nota-cell"><div class="nota-main">${team.total == null ? '<span class="res-faint">—</span>' : score.format(team.total)}</div></div></td>
        ${gradeCells(team, criteria)}
      </tr>`;
    }).join('');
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
            <th scope="col" class="s7" style="text-align:center"><span class="results-header-label">Nota geral</span></th>
            ${criteria.map(({ label, shortLabel, weight }) => `<th scope="col" class="crit" title="${esc(label)}" aria-label="${esc(label)}, peso ${weight}%">
              <span class="results-header-label">${esc(shortLabel || label)}</span><span class="peso">Peso ${weight}%</span>
            </th>`).join('')}
          </tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>`;
  }

  function login(message = '') {
    status.textContent = '';
    refreshButton.hidden = true;
    content.classList.remove('tbl-card');
    content.innerHTML = `<form class="imersao-final-access">
      <label for="imersaoFinalPassword">Senha administrativa da Imersão</label>
      <div class="imersao-final-actions">
        <input type="password" id="imersaoFinalPassword" name="password" class="finput" required autocomplete="current-password">
        <button class="btn btn-primary" type="submit">Acessar resultado</button>
      </div>
      <p class="auth-error" role="alert">${esc(message)}</p>
    </form>`;
  }

  async function load() {
    if (pending) return;
    const token = sessionStorage.getItem(adminKey);
    if (!token) {
      login();
      return;
    }
    pending = true;
    if (refreshButton.hidden) status.textContent = 'Carregando a apuração…';
    refreshButton.disabled = true;
    try {
      results(await request('admin-final-results', token));
    } catch (error) {
      if (error.status === 401) {
        sessionStorage.removeItem(adminKey);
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
      const { token } = await request('admin-login', null, { password });
      sessionStorage.setItem(adminKey, token);
      form.reset();
      await load();
    } catch (error) {
      form.querySelector('[role="alert"]').textContent = error.message;
      form.elements.password.focus();
    } finally {
      button.disabled = false;
    }
  });
  view.addEventListener('click', event => {
    if (event.target.closest('[data-refresh]')) load();
  });
  window.addEventListener('focus', () => {
    if (view.classList.contains('active') && sessionStorage.getItem(adminKey)) load();
  });
  window.loadImersaoFinalResults = load;
  if (view.classList.contains('active')) load();
})();
