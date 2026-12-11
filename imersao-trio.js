(() => {
  const { adminKey, escape:e, date, request } = Imersao;
  const params = new URLSearchParams(location.search);
  const preview = params.get('area') === 'previa';
  const key = 'imersao_2026_team';
  const direct = new URLSearchParams(location.hash.slice(1)).get('acesso');
  if (!preview && direct) {
    sessionStorage.setItem(key, direct);
    history.replaceState(null, '', '?area=trio');
  }
  const token = sessionStorage.getItem(preview ? adminKey : key);
  const nav = document.getElementById('tabs');
  const formRoot = document.getElementById('form');
  const side = document.getElementById('side');
  const mobile = document.getElementById('mbar');
  const feedback = document.getElementById('feedback');
  const review = document.getElementById('review');
  const title = document.getElementById('title');
  const names = document.getElementById('teamMembers');
  const drafts = new Map();
  let current;
  let selected;
  let pending;
  const otherTool = 'Outra ferramenta';
  const toolOptions = [...WORKSHOP_AI_TOOLS, otherTool];
  const questions = [
    { key:'videoUrl', label:'Link do vídeo no YouTube', short:'Link do vídeo', type:'url',
      help:'Publique como não listado. O vídeo deve ser vertical e ter até 1 minuto.' },
    { key:'tools', label:'Quais ferramentas de IA vocês usaram?', short:'Ferramentas de IA', type:'tools' },
    { key:'choices', label:'Quais foram as escolhas criativas do trio?', short:'Escolhas criativas', type:'textarea', max:1600 },
    { key:'checklist', label:'Confirmamos que o link abre sem login e que o vídeo inclui legendas e recursos de acessibilidade.', short:'Conferência do vídeo', type:'checkbox' },
  ];
  const pitch = [{ key:'link', label:'Link da apresentação final', short:'Link da apresentação', type:'url',
    help:'Confiram se a banca consegue abrir o link.' }];
  const isPitch = () => selected === current.missions.length;
  const fields = () => isPitch() ? pitch : questions;

  function message(text = '', error = false) {
    feedback.textContent = text;
    feedback.className = error ? 'errsum' : 'sentbar';
    feedback.hidden = !text;
  }

  function selectedTools(values) {
    return toolOptions.flatMap((tool,index) => values?.[`tool-${index}`] ? [{
      tool, index, name:tool === otherTool ? (values.otherToolName || '').trim() : tool,
      use:(values[`tool-use-${index}`] || '').trim(),
    }] : []);
  }

  function usageFields(values) {
    return selectedTools(values).map(({ tool,index,name,use }) => `<div class="tool-use">
      ${tool === otherTool ? `<label for="otherToolName">Nome da outra ferramenta</label><input id="otherToolName" type="text" name="otherToolName" maxlength="100" value="${e(name)}" required>` : ''}
      <label for="tool-use-${index}">Como usaram ${tool === otherTool ? 'essa ferramenta' : e(tool)}?</label>
      <textarea id="tool-use-${index}" name="tool-use-${index}" maxlength="600" required>${e(use)}</textarea></div>`).join('');
  }

  function toolSummary(entries, legacy = '') {
    return entries?.length ? entries.map(entry => `${entry.name} — ${entry.use}`).join('\n') : legacy;
  }

  function toolDraft(delivery) {
    const values = { tools:delivery?.tools, toolUses:delivery?.toolUses };
    for (const entry of delivery?.toolUses || []) {
      const index = toolOptions.indexOf(entry.tool);
      if (index < 0) continue;
      values[`tool-${index}`] = 'on';
      values[`tool-use-${index}`] = entry.use;
      if (entry.tool === otherTool) values.otherToolName = entry.name;
    }
    return values;
  }

  const formName = () => isPitch() ? 'Apresentação final' : current.missions[selected].title;
  function fieldMarkup(field, i, draft, readonly) {
    const value = draft?.[field.key] || '';
    const id = `delivery-${field.key}`;
    const label = `<label for="${id}">${e(field.label)}${readonly ? '' : ' <span class="req" aria-label="obrigatória">*</span>'}</label>`;
    if (field.type === 'checkbox') return readonly ? '' : `<div class="field" id="field-${field.key}"><div class="fh">
      <span class="fn">${i + 1}</span><label class="o" for="${id}">
      <input id="${id}" type="checkbox" name="${field.key}" required ${value ? 'checked' : ''}>
      <span>${e(field.label)} <span class="req" aria-label="obrigatória">*</span></span></label></div></div>`;
    if (field.type === 'tools') return `<div class="field" id="field-tools"><div class="fh">
      <span class="fn">${i + 1}</span><span class="q" id="tools-label">${e(field.label)}${readonly ? '' : ' <span class="req" aria-label="obrigatória">*</span>'}</span></div>
      <div class="body">${readonly ? `<p class="team-copy">${e(toolSummary(draft.toolUses,value))}</p>` : `
        <div class="opts cols" role="group" aria-labelledby="tools-label">${toolOptions.map((tool,index) => `<label class="o"><input type="checkbox"
          name="tool-${index}" data-tool="${index}" ${draft[`tool-${index}`] ? 'checked' : ''}><span>${e(tool)}</span></label>`).join('')}</div>
        <div class="tool-uses" id="tool-uses">${usageFields(draft)}</div>`}</div></div>`;
    const control = field.type === 'textarea'
      ? `<textarea id="${id}" name="${field.key}" maxlength="${field.max}" ${readonly ? 'readonly' : 'required'}>${e(value)}</textarea>`
      : `<input id="${id}" name="${field.key}" type="${field.type}" value="${e(value)}" ${field.max ? `maxlength="${field.max}"` : ''} ${readonly ? 'readonly' : 'required'}>`;
    return `<div class="field" id="field-${field.key}"><div class="fh"><span class="fn">${i + 1}</span>${label}</div>
      <div class="body">${field.help && !readonly ? `<p class="help">${e(field.help)}</p>` : ''}${control}
      ${field.max ? `<div class="count"><span>Até ${field.max} caracteres</span><span class="n" data-count="${field.key}"></span></div>` : ''}</div></div>`;
  }

  function renderProgress() {
    const form = document.getElementById('deliveryForm');
    side.hidden = mobile.hidden = !form || Boolean(form?.dataset.readonly);
    if (!form) return;
    const values = Object.fromEntries(new FormData(form));
    for (const sink of form.querySelectorAll('[data-count]')) {
      const field = fields().find(item => item.key === sink.dataset.count);
      sink.textContent = `${String(values[field.key] || '').length} de ${field.max}`;
    }
    if (form.dataset.readonly) return;
    const tools = selectedTools(values);
    const firstTool = form.querySelector('[data-tool="0"]');
    firstTool?.setCustomValidity(tools.length ? '' : 'Selecione pelo menos uma ferramenta.');
    const done = field => field.type === 'tools'
      ? tools.length && tools.every(entry => entry.name && entry.use)
      : form.elements[field.key].validity.valid && String(values[field.key] || '').trim();
    const total = fields().filter(done).length;
    const length = fields().length;
    const button = '<button class="btn" type="submit" form="deliveryForm">Revisar e enviar</button>';
    side.innerHTML = `<div class="prog"><span class="big">${total}<small> de ${length} obrigatórias</small></span><div class="bar"><i style="width:${100*total/length}%"></i></div></div>
      <ul class="plist">${fields().map((field,i) => `<li class="${done(field) ? 'done' : ''}"><a href="#field-${field.key}"><span class="pn">${i+1}</span><span class="pt">${e(field.short)}</span><span class="dot"></span></a></li>`).join('')}</ul>${button}`;
    mobile.innerHTML = `<span class="mp"><b>${total}</b> de ${length}</span>${button}`;
  }

  function render() {
    nav.hidden = !current;
    document.getElementById('back').hidden = !preview;
    if (!current) {
      formRoot.innerHTML = preview
        ? '<section class="intro"><h2>Prévia da Imersão</h2><p>Entre no painel e use “Ver formulário do trio” para abrir a prévia.</p><a href="./imersao-admin.html">Abrir painel</a></section>'
        : '<section class="intro"><h2>Acesso do trio</h2><p>Abra o link que a organização enviou para o seu trio.</p></section>';
      return;
    }
    title.textContent = `Trio ${current.id}`;
    names.textContent = current.members.map(person => person.name).join(' · ');
    names.hidden = false;
    const labels = [
      ...current.missions.map((m,i) => ({
        title:m.title, sub:m.locked ? `Disponível em ${m.day}/12` : current.videos[i]?.submittedAt ? 'Enviada' : `${m.day}/12`,
      })),
      { title:'Apresentação final', sub:current.presentation ? 'Enviada' : '18/12' },
    ];
    nav.innerHTML = labels.map((tab,i) => `<button type="button" data-tab="${i}" class="tab ${selected === i ? 'on' : ''}" ${selected === i ? 'aria-current="page"' : ''}>
      <span class="tn">${String(i+1).padStart(2,'0')}</span><span class="tt">${e(tab.title)}</span><span class="ts">${e(tab.sub)}</span></button>`).join('');
    const mission = current.missions[selected];
    const delivery = isPitch() ? current.presentation : current.videos[selected];
    const open = isPitch() ? current.presentationOpen : delivery?.open;
    const intro = isPitch() ? 'Envie o link da apresentação que o trio vai usar na banca de sexta.' : mission.summary;
    let html = `<section class="intro"><h2>${e(formName())}</h2>${intro ? `<p>${e(intro)}</p>` : ''}</section>`;
    if (mission && !mission.locked && open) {
      html += `<div class="attn team-deadline"><b>Prazo de entrega · ${e(date(delivery?.closesAt || mission.closesAt))}</b><span>Horário de Brasília</span></div>`;
    }
    if (delivery?.materials) {
      html += `<div class="attn"><b>Instruções da missão</b><p class="team-copy">${e(delivery.materials.briefing)}</p>
        ${delivery.materials.asset ? `<a class="linkbtn" href="${e(delivery.materials.asset)}" target="_blank" rel="noopener noreferrer">Abrir os materiais da missão</a>` : ''}</div>`;
    }
    if (delivery?.submittedAt) {
      html += `<div class="sentbar"><b>${preview ? 'Envio simulado' : 'Entrega registrada'}</b><span>${e(date(delivery.submittedAt))} · horário de Brasília</span>
        ${delivery.url ? `<a class="linkbtn" href="${e(delivery.url)}" target="_blank" rel="noopener noreferrer">Abrir link enviado</a>` : '<button type="button" class="linkbtn" data-action="play">Reproduzir vídeo enviado</button>'}</div>`;
    }
    if (open || delivery?.submittedAt) {
      const data = drafts.get(selected) || (isPitch() ? { link:delivery?.url } :
        { videoUrl:delivery?.url, choices:delivery?.choices, ...toolDraft(delivery) });
      html += `<form id="deliveryForm" ${open ? '' : 'data-readonly="1"'}>${open ? '<p class="legend"><span class="req">*</span> Indica pergunta obrigatória.</p>' : ''}
        <div class="group"><h3>${isPitch() ? 'Apresentação do trio' : 'Entrega da missão'}</h3>
        ${fields().map((field,i) => fieldMarkup(field,i,data,!open)).join('')}</div>
        ${open ? '<div class="actions team-submit"><button class="btn" type="submit">Revisar e enviar</button><span class="legend">Você confere todas as respostas antes do envio.</span></div>' : ''}</form>`;
    } else {
      html += `<div class="attn"><b>${mission?.locked ? 'Envio ainda não liberado' : 'Envio fechado'}</b>
        ${mission?.locked ? `<span>Disponível em ${e(date(mission.opensAt))} · horário de Brasília</span>` : ''}
        <button class="linkbtn" data-action="refresh" type="button">Atualizar</button></div>`;
    }
    formRoot.innerHTML = html;
    renderProgress();
  }

  async function refresh() {
    if (!token) return render();
    const data = await request(preview ? 'admin-status' : 'team-status', token);
    current = preview ? {
      id:'1', members:['Pessoa 1','Pessoa 2','Pessoa 3'].map(name => ({ name })), missions:data.missions,
      videos:data.missions.map(mission => ({ open:true, materials:data.materials[mission.id] })),
      presentationOpen:true,
    } : data;
    const requested = Number(params.get('missao')) - 1;
    if (selected === undefined) {
      const active = current.videos.findIndex(video => video?.open);
      selected = preview && requested >= 0 && requested <= current.missions.length ? requested : Math.max(active,0);
    }
    render();
  }

  nav.addEventListener('click', event => {
    const tab = event.target.closest('[data-tab]');
    if (!tab) return;
    selected = Number(tab.dataset.tab);
    message();
    render();
    nav.querySelector(`[data-tab="${selected}"]`).focus();
  });

  formRoot.addEventListener('input', event => {
    if (event.target.form?.id !== 'deliveryForm') return;
    const form = event.target.form;
    if (event.target.hasAttribute('data-tool')) {
      form.querySelector('#tool-uses').innerHTML = usageFields(Object.fromEntries(new FormData(form)));
    }
    drafts.set(selected, Object.fromEntries(new FormData(form)));
    renderProgress();
  });

  formRoot.addEventListener('click', async event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    button.disabled = true;
    try {
      if (button.dataset.action === 'refresh') await refresh();
      else {
        const { url } = await request('play-video', token, { role:'team', team:current.id, missionId:current.missions[selected].id });
        const player = document.createElement('video');
        Object.assign(player,{ src:url, controls:true, playsInline:true });
        player.style.maxWidth = '100%';
        button.replaceWith(player);
      }
    } catch (error) { message(error.message,true); }
    finally { button.disabled = false; }
  });

  formRoot.addEventListener('submit', event => {
    if (event.target.id !== 'deliveryForm') return;
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.target));
    const link = values.link || values.videoUrl;
    if (!link?.startsWith('https://')) {
      message('Informe um link que comece com https://.', true);
      event.target.querySelector('input[type=url]').focus();
      return;
    }
    message();
    const toolUses = selectedTools(values).map(({ tool,name,use }) => ({ tool,name,use }));
    if (!isPitch() && (!toolUses.length || toolUses.some(entry => !entry.name || !entry.use))) {
      message('Selecione uma ferramenta e descreva como cada uma foi usada.',true);
      event.target.querySelector('#field-tools').scrollIntoView({ block:'center' });
      return;
    }
    pending = { values, toolUses, pitch:isPitch(), index:selected };
    review.innerHTML = `<h2 id="reviewTitle">Revise antes de enviar</h2><div class="mb"><p>${e(formName())}</p><div class="rev">
      ${fields().map((field,i) => `<div><span class="rn">${i+1}</span><span class="rq">${e(field.short)}</span><span class="ra">${e(field.type === 'checkbox' ? 'Confirmado' : field.type === 'tools' ? toolSummary(toolUses) : values[field.key])}</span></div>`).join('')}</div></div>
      <p class="err" id="reviewError" role="status"></p><div class="ma"><button class="btn ghost" type="button" value="edit">Voltar e editar</button>
      <button class="btn" type="button" value="confirm">Confirmar envio</button></div>`;
    review.showModal();
  });

  review.addEventListener('cancel', event => {
    if (review.querySelector('[value=confirm]')?.disabled) event.preventDefault();
  });

  review.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button || !pending) return;
    if (button.value === 'edit') return review.close();
    const buttons = [...review.querySelectorAll('button')];
    buttons.forEach(item => { item.disabled = true; });
    try {
      const { values, toolUses, pitch:final, index } = pending;
      if (preview) {
        const item = { url:final ? values.link : values.videoUrl, submittedAt:new Date().toISOString(), toolUses, choices:values.choices };
        if (final) current.presentation = item;
        else current.videos[index] = { ...current.videos[index], ...item, open:false };
      } else if (final) {
        await request('submit-presentation', token, { link:values.link });
      } else {
        await request('submit-video', token, {
          videoUrl:values.videoUrl, choices:values.choices, toolUses, missionId:current.missions[index].id,
          checklist:values.checklist === 'on',
        });
      }
      drafts.delete(index);
      pending = null;
      review.close();
      if (preview) render();
      else await refresh();
      message(preview ? 'Envio simulado com sucesso.' : 'Entrega recebida com sucesso.');
    } catch (error) {
      if (review.open) review.querySelector('#reviewError').textContent = error.message;
      else message(error.message,true);
    } finally { buttons.forEach(item => { item.disabled = false; }); }
  });

  refresh().catch(error => { render(); message(error.message,true); });
})();
