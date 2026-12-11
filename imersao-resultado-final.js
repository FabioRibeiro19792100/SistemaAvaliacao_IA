(() => {
  const view = document.getElementById('view-resultado-final');
  const content = document.getElementById('imersaoFinalContent');
  const status = document.getElementById('imersaoFinalStatus');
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
      if (value == null) return '<td class="imersao-final-criterion">—</td>';
      return `<td class="imersao-final-criterion"><strong>${score.format(value)}</strong>
        <small>${score.format(value)} × ${weight}% = ${score.format(value * weight / 100)}</small></td>`;
    }).join('');
  }

  function results(data) {
    const { status:stage, criteria, teams, reviewerCount, rehearsal, rehearsalReviewerAccess } = data;
    const completed = teams.reduce((sum, team) => sum + team.done, 0);
    status.textContent = `${stageLabels[stage]} · ${completed} de ${teams.length * reviewerCount} fichas concluídas`;
    const tableRows = teams.map(team => `<tr>
      <td>${team.rank ?? '—'}</td>
      <th scope="row">Trio ${esc(team.id)}
        ${team.members.map(person => `<small>${esc(person.name)}</small>`).join('') || '<small>Aguardando composição</small>'}
      </th>
      <td>${team.done} de ${reviewerCount}</td>
      <td class="imersao-final-total">${team.total == null ? '—' : score.format(team.total)}</td>
      ${gradeCells(team, criteria)}
    </tr>`).join('');
    content.innerHTML = `
      <div class="tbl-card"><div class="tbl-scroll" tabindex="0" role="region" aria-label="Tabela da banca final">
        <table class="imersao-final-table">
          <thead><tr>
            <th scope="col">Ranking</th><th scope="col">Trio</th><th scope="col">Fichas</th><th scope="col" class="imersao-final-total">Nota geral</th>
            ${criteria.map(({ label, weight }) => `<th scope="col" class="imersao-final-criterion">${esc(label)}<small>Peso ${weight}%</small></th>`).join('')}
          </tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div></div>
      <section class="imersao-final-test" aria-labelledby="imersao-final-test-title">
        <div><h3 id="imersao-final-test-title">Trio de teste · Mastertech</h3>
          <p>${rehearsal ? `Nota geral do teste <strong>${score.format(rehearsal.total)}</strong>` : 'Ficha de teste pendente.'}</p></div>
        <div class="imersao-final-actions">
          <a class="btn btn-secondary" href="${esc(link('rehearsal-reviewer', rehearsalReviewerAccess))}" target="_blank" rel="noopener noreferrer">Parecerista de teste</a>
          <button class="btn btn-secondary" type="button" data-refresh>Atualizar resultado</button>
        </div>
      </section>`;
  }

  function login(message = '') {
    status.textContent = '';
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
    status.textContent = 'Carregando a apuração…';
    try {
      results(await request('admin-final-results', token));
    } catch (error) {
      if (error.status === 401) {
        sessionStorage.removeItem(adminKey);
        login(error.message);
      } else {
        status.textContent = error.message;
        content.innerHTML = '<button class="btn btn-secondary" type="button" data-refresh>Tentar novamente</button>';
      }
    } finally {
      pending = false;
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
  content.addEventListener('click', event => {
    if (event.target.closest('[data-refresh]')) load();
  });
  window.loadImersaoFinalResults = load;
  if (view.classList.contains('active')) load();
})();
