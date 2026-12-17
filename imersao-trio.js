(() => {
  const { adminKey, escape:e, date, request, startPlayback, videoChecklistLabel } = Imersao;
  const params = new URLSearchParams(location.search);
  const preview = params.get('area') === 'previa';
  const simulateAccess = preview && params.get('simular') === '1';
  const rehearsal = !preview && params.get('teste') === 'mastertech';
  const runId = rehearsal ? params.get('ensaio') : null;
  const runSuffix = runId ? `:${runId}` : '';
  const simulatedYear = '2000';
  const inviteKey = rehearsal ? `imersao_rehearsal_team${runSuffix}` : 'imersao_2026_team';
  const sessionKey = rehearsal ? `imersao_rehearsal_session${runSuffix}` : 'imersao_2026_team_session';
  const direct = new URLSearchParams(location.hash.slice(1)).get('acesso');
  if (!preview && direct) {
    if (direct !== sessionStorage.getItem(inviteKey)) sessionStorage.removeItem(sessionKey);
    sessionStorage.setItem(inviteKey, direct);
    history.replaceState(null, '', rehearsal ? `?${params}` : '?area=trio&convite=1');
  }
  const invitation = !preview && (rehearsal || direct || params.get('convite') === '1') ? sessionStorage.getItem(inviteKey) : null;
  let token = sessionStorage.getItem(preview ? adminKey : sessionKey);
  const nav = document.getElementById('tabs');
  const teamNavigation = document.getElementById('teamNavigation');
  const formRoot = document.getElementById('form');
  const side = document.getElementById('side');
  const mobile = document.getElementById('mbar');
  const feedback = document.getElementById('feedback');
  const review = document.getElementById('review');
  const accessDialog = document.getElementById('teamAccess');
  const title = document.getElementById('title');
  const names = document.getElementById('teamMembers');
  const switchMember = document.getElementById('switchMember');
  const drafts = new Map();
  let current;
  let simulatedGroups;
  let simulatedDeliveries;
  let selected;
  let pending;
  let releaseTimer;
  let deliveryEdit;
  let editingPresentation = false;
  let accessPending = false;
  let activity = 0;
  const otherTool = 'Outra ferramenta';
  const toolOptions = [...WORKSHOP_AI_TOOLS, otherTool];
  const iconPaths = {
    campanha:'<path d="m3 10 15-5v14L3 14z"/><path d="M7 15l2 5h3l-2-4M21 9v6"/>',
    'spin-off':'<rect x="3" y="8" width="18" height="12" rx="2"/><path d="m3 8 2-5 16 2-1 3m-8 3-3 5h6"/>',
    'novos-formatos':'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 8h16M11 8v13m4-9h2m-2 4h2"/>',
    apresentacao:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4m-4 0h8M7 13l3-3 2 2 4-4"/>',
    fechada:'<rect x="6" y="10" width="12" height="10" rx="2"/><path d="M9 10V7a3 3 0 0 1 6 0v3m-3 4v2"/>',
    prazo:'<rect x="4" y="6" width="16" height="15" rx="2"/><path d="M8 3v6m8-6v6M4 11h16m-12 5h2"/>',
    videoHorizontal:'<rect x="3" y="6" width="18" height="12" rx="2"/><path d="m10 9 5 3-5 3z"/>',
    videoVertical:'<rect x="6" y="3" width="12" height="18" rx="2"/><path d="m11 9 4 3-4 3z"/>',
    duracao:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
    legendas:'<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M6 11h4m3 0h5M6 14h6m3 0h3"/>',
    pastaUpload:'<path d="M4 19h16V7h-8L9 4H4zM12 16v-6m-3 3 3-3 3 3"/>',
    copiar:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 4H6a2 2 0 0 0-2 2v10"/>',
    pessoa:'<circle cx="12" cy="8" r="3.25"/><path d="M5 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2"/>',
    trocar:'<path d="M5 7h14m-4-4 4 4-4 4M19 17H5m4-4-4 4 4 4"/>',
  };
  const deadlineFormatter = new Intl.DateTimeFormat('pt-BR', {
    timeZone:'America/Sao_Paulo', weekday:'long', day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23',
  });
  const dayFormatter = new Intl.DateTimeFormat('pt-BR', { timeZone:'America/Sao_Paulo', day:'2-digit', month:'2-digit' });
  const questions = [
    { key:'videoUrl', label:'Link do arquivo no Google Drive', short:'Link do arquivo', type:'url',
      requirements(missionId) {
        const format = missionId === 'campanha'
          ? { icon:'videoHorizontal', text:'MP4 em formato horizontal' }
          : { icon:'videoVertical', text:'MP4 em formato vertical' };
        return [
          format,
          { icon:'duracao', text:'Até 1 minuto' },
          { icon:'legendas', text:'Revise o contraste e confira a qualidade e a fluidez das legendas.' },
        ];
      },
      uploadHelp:'Faça o upload na pasta do trio, no Google Drive da Mastertech.',
      help:'Copie o link do arquivo e cole abaixo.' },
    { key:'tools', label:'Quais ferramentas de IA vocês usaram?', short:'Ferramentas de IA', type:'tools' },
    { key:'choices', label:'Quais foram as escolhas criativas do trio?', short:'Escolhas criativas', type:'textarea', max:1600 },
    { key:'checklist', label:videoChecklistLabel, short:'Conferência do vídeo', type:'checkbox' },
  ];
  const pitch = [{ key:'link', label:'Link da apresentação final', short:'Link da apresentação', type:'url',
    help:'Suba o arquivo ou os slides na pasta do trio e cole o link. Confira se a banca tem acesso.' }];
  const showsPresentation = () => current.presentationEnabled !== false;
  const isPitch = () => showsPresentation() && selected === current.missions.length;
  const fields = () => isPitch() ? pitch : questions;
  const deliveryName = () => isPitch() ? 'apresentacao' : current.missions[selected]?.id;
  const canEdit = () => isPitch() ? current.presentationOpen && (!current.presentation || editingPresentation) : current.videos[selected]?.open;
  const ownsEdit = () => preview || Boolean(deliveryEdit && deliveryEdit.delivery === deliveryName() && deliveryEdit.expiresAt > Date.now());
  const editAction = action => rehearsal ? `rehearsal-${action}` : action;

  function releaseEdit(edit = deliveryEdit) {
    if (!edit) return;
    if (edit === deliveryEdit) deliveryEdit = undefined;
    void request(editAction('release-delivery'), edit.token, { delivery:edit.delivery, editId:edit.id }, { keepalive:true }).catch(() => {});
  }

  async function reserveEdit(edit, initial) {
    if (edit.pending) return;
    edit.pending = true;
    const activityAtRequest = activity;
    try {
      const { validForMs } = await request(editAction('reserve-delivery'), edit.token, { delivery:edit.delivery, editId:edit.id });
      if (deliveryEdit !== edit) return releaseEdit(edit);
      edit.expiresAt = Date.now() + validForMs;
      edit.activity = activityAtRequest;
      edit.error = '';
    } catch (error) {
      if (deliveryEdit !== edit) return;
      if (hideDisabledRehearsal(error)) return;
      edit.error = error.message;
      edit.expiresAt = 0;
    } finally {
      edit.pending = false;
      if (deliveryEdit === edit && (initial || edit.error)) render();
    }
  }

  function openDelivery(retry = false) {
    if (preview) return render();
    const delivery = current && canEdit() && deliveryName();
    if (deliveryEdit && (!delivery || deliveryEdit.delivery !== delivery || deliveryEdit.token !== token)) releaseEdit();
    if (!delivery || (deliveryEdit && !retry)) return render();
    if (!deliveryEdit) deliveryEdit = { delivery, token, id:crypto.randomUUID() };
    deliveryEdit.error = '';
    const task = reserveEdit(deliveryEdit,true);
    render();
    return task;
  }

  for (const event of ['input','pointerdown','keydown']) document.addEventListener(event, () => { activity++; }, { passive:true });
  if (!preview) setInterval(() => {
    const edit = deliveryEdit;
    if (!edit || edit.pending || edit.error) return;
    if (edit.expiresAt <= Date.now()) {
      edit.error = 'A edição foi liberada por inatividade. Abra a entrega novamente para continuar.';
      render();
    } else if (!document.hidden && edit.activity !== activity) {
      void reserveEdit(edit,false);
    }
  }, 20_000);
  window.addEventListener('pagehide', () => releaseEdit());
  window.addEventListener('pageshow', event => {
    if (event.persisted && current) void openDelivery();
  });

  function message(text = '', error = false) {
    feedback.textContent = text;
    feedback.className = error ? 'errsum' : 'sentbar';
    feedback.hidden = !text;
  }

  function hideDisabledRehearsal(error) {
    if (!rehearsal || error.status !== 403) return false;
    releaseEdit();
    current = null;
    pending = null;
    if (accessDialog.open) accessDialog.close();
    if (review.open) review.close();
    render();
    formRoot.innerHTML = '';
    message(error.message,true);
    return true;
  }

  function icon(name) {
    return `<svg class="team-icon" viewBox="0 0 24 24" aria-hidden="true">${iconPaths[name]}</svg>`;
  }

  switchMember.innerHTML = `${icon('trocar')} Trocar integrante`;

  function deadline(value) {
    const parts = Object.fromEntries(deadlineFormatter.formatToParts(new Date(value)).map(({ type,value }) => [type,value]));
    const weekday = parts.weekday[0].toLocaleUpperCase('pt-BR') + parts.weekday.slice(1);
    return `<div class="team-deadline">
      <span class="team-deadline-icon">${icon('prazo')}</span>
      <div class="team-deadline-copy"><b>Prazo de entrega</b><span>${e(`${weekday}, ${parts.day}/${parts.month}`)}</span></div>
      <time class="team-deadline-time" datetime="${e(value)}"><b>${e(`${parts.hour}h${parts.minute}`)}</b><span>Horário de Brasília</span></time>
    </div>`;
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
    if (field.type === 'checkbox') return readonly ? `<div class="field" id="field-${field.key}">
      <div class="fh"><span class="fn">${i + 1}</span><span class="q">Conferência do vídeo</span></div>
      <div class="body"><p class="team-copy">${value ? e(Imersao.videoChecklist({ url:draft.videoUrl })) : 'Confirmação indisponível.'}</p></div></div>` :
      `<div class="field" id="field-${field.key}"><div class="fh">
      <span class="fn">${i + 1}</span><label class="o" for="${id}">
      <input id="${id}" type="checkbox" name="${field.key}" required ${value ? 'checked' : ''}>
      <span>${e(field.label)} <span class="req" aria-label="obrigatória">*</span></span></label></div></div>`;
    if (field.type === 'tools') return `<div class="field" id="field-tools"><div class="fh">
      <span class="fn">${i + 1}</span><span class="q" id="tools-label">${e(field.label)}${readonly ? '' : ' <span class="req" aria-label="obrigatória">*</span>'}</span></div>
      <div class="body">${readonly ? (draft.toolUses?.length
        ? `<dl class="team-tool-uses">${draft.toolUses.map(entry => `<div><dt>${e(entry.name)}</dt><dd class="team-copy">${e(entry.use)}</dd></div>`).join('')}</dl>`
        : `<p class="team-copy">${e(value)}</p>`) : `
        <div class="opts cols" role="group" aria-labelledby="tools-label">${toolOptions.map((tool,index) => `<label class="o"><input type="checkbox"
          name="tool-${index}" data-tool="${index}" ${draft[`tool-${index}`] ? 'checked' : ''}><span>${e(tool)}</span></label>`).join('')}</div>
        <div class="tool-uses" id="tool-uses">${usageFields(draft)}</div>`}</div></div>`;
    if (readonly) return `<div class="field" id="field-${field.key}">
      <div class="fh"><span class="fn">${i + 1}</span><span class="q">${e(field.label)}</span></div>
      <div class="body">${field.type === 'textarea' ? `<p class="team-copy">${e(value)}</p>`
        : value ? `<a class="linkbtn" href="${e(value)}" target="_blank" rel="noopener noreferrer">Abrir link enviado</a>`
        : '<button type="button" class="linkbtn" data-action="play">Reproduzir vídeo enviado</button>'}</div></div>`;
    const help = !readonly && field.help;
    const requirements = field.requirements?.(deliveryName());
    const uploadHelp = !readonly && field.uploadHelp;
    const folder = help && current.driveFolder;
    const folderLabel = simulateAccess ? 'Abrir pasta de teste' : uploadHelp ? 'Abrir pasta do trio' : 'Abrir pasta do trio no Drive';
    const folderLink = folder ? `<a class="linkbtn" href="${e(folder)}" target="_blank" rel="noopener noreferrer">${folderLabel}${uploadHelp ? ' <span aria-hidden="true">↗</span>' : ''}</a>` : '';
    const uploadInstructions = simulateAccess ? (folder ? 'Faça o upload na pasta de teste da Mastertech, no Google Drive.' :
      'Pasta de teste indisponível. Confira o trio de teste no painel.') : uploadHelp;
    const descriptions = [requirements && `${id}-requirements`,help && `${id}-help`].filter(Boolean).join(' ');
    const control = field.type === 'textarea'
      ? `<textarea id="${id}" name="${field.key}" maxlength="${field.max}" required>${e(value)}</textarea>`
      : `<input id="${id}" name="${field.key}" type="${field.type}" value="${e(value)}" ${field.max ? `maxlength="${field.max}"` : ''} ${descriptions ? `aria-describedby="${descriptions}"` : ''} ${readonly ? 'readonly' : 'required'}>`;
    return `<div class="field" id="field-${field.key}"><div class="fh"><span class="fn">${i + 1}</span>${label}</div>
      <div class="body">
      ${requirements ? `<ul class="help team-video-requirements" id="${id}-requirements">
        ${requirements.map(item => `<li>${icon(item.icon)}<span>${e(item.text)}</span></li>`).join('')}
        ${uploadHelp ? `<li>${icon('pastaUpload')}<div class="team-drive-upload">
          <p class="help">${e(uploadInstructions)}</p>
          ${!simulateAccess || folder ? `<div class="team-drive-permissions"><p class="help">Mantenha as permissões da pasta.</p>${folderLink}</div>` : ''}
        </div></li>` : ''}
      </ul>` : ''}
      ${help ? `<p class="help${uploadHelp ? ' team-drive-copy' : ''}" id="${id}-help">${uploadHelp ? icon('copiar') : ''}<span>${e(help)}</span></p>` : ''}
      ${!uploadHelp && folderLink ? `<div>${folderLink}</div>` : ''}${control}
      ${field.max ? `<div class="count"><span>Até ${field.max} caracteres</span><span class="n" data-count="${field.key}"></span></div>` : ''}</div></div>`;
  }

  function renderProgress() {
    const form = document.getElementById('deliveryForm');
    side.hidden = mobile.hidden = !form || Boolean(form?.dataset.readonly);
    if (!form || form.dataset.readonly) return;
    const values = Object.fromEntries(new FormData(form));
    for (const sink of form.querySelectorAll('[data-count]')) {
      const field = fields().find(item => item.key === sink.dataset.count);
      sink.textContent = `${String(values[field.key] || '').length} de ${field.max}`;
    }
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

  function render({ retryAccess = false } = {}) {
    teamNavigation.hidden = !current;
    switchMember.hidden = !current?.signedInMemberId;
    document.getElementById('back').hidden = !preview;
    if (!current) {
      title.textContent = 'Imersão';
      names.hidden = side.hidden = mobile.hidden = true;
      if (preview && !token) {
        formRoot.innerHTML = `<section class="intro team-entry">
          <h2>Prévia da Imersão</h2>
          <a class="btn" href="./imersao-admin.html#simular">Entrar no painel</a>
        </section>`;
      } else if (retryAccess) {
        formRoot.innerHTML = '<button type="button" class="btn" data-action="retry-access">Tentar novamente</button>';
      } else {
        formRoot.innerHTML = '<p role="status">Carregando acesso…</p>';
      }
      return;
    }
    title.textContent = current.label || (current.id ? `Trio ${current.id}` : 'Formulário do trio');
    names.innerHTML = current.members.map(person => {
      const active = current.signedInMemberId === person.id;
      return `<li class="team-member${active ? ' is-current' : ''}"${active ? ' aria-current="true"' : ''}>${icon('pessoa')}
        <span class="member-name">${e(person.name)}</span>${active ? '<span class="current-badge">Você</span>' : ''}</li>`;
    }).join('');
    names.hidden = !current.members.length;
    const presentationScheduled = current.serverTime < Date.parse(current.presentationOpensAt);
    const labels = current.missions.map((mission,i) => {
      const openDay = dayFormatter.format(new Date(mission.opensAt));
      return {
        title:`Entrega ${i + 1}`, sub:mission.locked ? `Disponível em ${openDay}` : current.videos[i]?.submittedAt ? 'Enviada' :
          current.videos[i]?.open ? (runId ? 'Disponível' : openDay) : 'Envio fechado',
        locked:!current.videos[i]?.open && !current.videos[i]?.submittedAt, icon:mission.id,
      };
    });
    if (showsPresentation()) {
      labels.push({ title:'Apresentação final', sub:current.presentation ? 'Enviada' : presentationScheduled ? `Disponível em ${dayFormatter.format(new Date(current.presentationOpensAt))}` : current.presentationOpen ? 'Disponível' : 'Envio fechado',
        locked:!current.presentationOpen && !current.presentation, icon:'apresentacao' });
    }
    nav.classList.toggle('has-presentation', showsPresentation());
    nav.innerHTML = labels.map((tab,i) => {
      const active = selected === i && !tab.locked;
      const iconName = tab.locked ? 'fechada' : tab.icon;
      return `<button type="button" data-tab="${i}" class="tab${active ? ' on' : ''}" ${active ? 'aria-current="page"' : ''} ${tab.locked ? 'disabled' : ''}>
        <span class="team-tab-icon" data-icon="${e(iconName)}">${icon(iconName)}</span>
        <span class="tt">${e(tab.title)}</span><span class="ts">${e(tab.sub)}</span></button>`;
    }).join('');
    const mission = current.missions[selected];
    const delivery = isPitch() ? current.presentation : current.videos[selected];
    const editable = canEdit();
    const open = editable && ownsEdit();
    const opensAt = isPitch() ? (presentationScheduled ? current.presentationOpensAt : null) : (mission.locked ? mission.opensAt : null);
    const intro = isPitch() ? (open ? 'Envie o link da apresentação que o trio vai usar na banca de sexta.' : '') : mission.summary;
    let html = `<section class="intro"><h2>${e(formName())}</h2>${intro ? `<p>${e(intro)}</p>` : ''}</section>`;
    if (mission && !mission.locked && open && !runId) {
      html += deadline(delivery?.closesAt || mission.closesAt);
    }
    if (delivery?.materials) {
      html += `<div class="attn"><b>Instruções da missão</b><p class="team-copy">${e(delivery.materials.briefing)}</p>
        ${delivery.materials.asset ? `<a class="linkbtn" href="${e(delivery.materials.asset)}" target="_blank" rel="noopener noreferrer">Abrir os materiais da missão</a>` : ''}</div>`;
    }
    if (delivery?.submittedAt) {
      html += `<div class="sentbar"><b>${preview ? 'Envio simulado' : rehearsal ? 'Entrega de teste registrada' : 'Entrega registrada'}</b><span>${e(date(delivery.submittedAt))} · horário de Brasília</span>
        ${delivery.submittedBy ? `<span>Enviada por ${e(delivery.submittedBy)}</span>` : ''}</div>`;
    }
    if (isPitch() && delivery?.submittedAt && current.presentationOpen && !editable) {
      html += '<button class="btn ghost" type="button" data-action="edit-presentation">Editar link da apresentação</button>';
    }
    if (editable && !open) {
      html += `<div class="attn" role="status"><b>${deliveryEdit?.error ? e(deliveryEdit.error) : 'Abrindo edição…'}</b>
        ${deliveryEdit?.error ? '<button class="linkbtn" data-action="retry-edit" type="button">Tentar novamente</button>' : ''}</div>`;
    }
    if (open || delivery?.submittedAt) {
      const savedData = isPitch() ? { link:delivery?.url } :
        { videoUrl:delivery?.url, choices:delivery?.choices, checklist:delivery?.checklist, ...toolDraft(delivery) };
      const data = open ? drafts.get(selected) || savedData : savedData;
      html += `<form id="deliveryForm" ${open ? '' : 'data-readonly="1"'}>${open ? '<p class="legend"><span class="req">*</span> Indica pergunta obrigatória.</p>' : ''}
        <div class="group"><h3>${isPitch() ? 'Apresentação do trio' : 'Entrega da missão'}</h3>
        ${fields().map((field,i) => fieldMarkup(field,i,data,!open)).join('')}</div>
        ${open ? '<div class="actions team-submit"><button class="btn" type="submit">Revisar e enviar</button><span class="legend">Conferir respostas antes do envio.</span></div>' : ''}</form>`;
    } else if (!editable) {
      html += `<div class="attn"><b>${opensAt ? 'Envio ainda não liberado' : 'Envio fechado'}</b>
        ${opensAt ? `<span>Disponível em ${e(date(opensAt))} · horário de Brasília</span>` : ''}
        <button class="linkbtn" data-action="refresh" type="button">Atualizar</button></div>`;
    }
    formRoot.innerHTML = html;
    renderProgress();
  }

  async function openAccess() {
    if (rehearsal && !invitation) throw new Error('Abra o acesso do trio de teste pelo painel da Imersão.');
    const { members } = await request(rehearsal ? 'rehearsal-access' : 'team-access', invitation);
    if (!members.some(person => person.team)) return renderAccess(members);
    const groups = new Map();
    for (const person of members) {
      if (!groups.has(person.team)) groups.set(person.team, { id:person.team, members:[] });
      groups.get(person.team).members.push(person);
    }
    renderAccess(members,[...groups.values()]);
  }

  function simulateLogin() {
    renderAccess([],simulatedGroups);
  }

  function renderAccess(members, groups) {
    const changing = Boolean(current?.signedInMemberId);
    const simulation = simulateAccess;
    const example = groups?.[0]?.members[0] || members[0];
    const memberOptions = people => people.map(member => `<option value="${e(member.id)}">${e(member.name)}</option>`).join('');
    const options = groups ? groups.map(group => `<optgroup label="Trio ${e(group.id)}">${memberOptions(group.members)}</optgroup>`).join('')
      : memberOptions(members);
    const markup = `<header class="admin-access-head${changing ? ' team-access-head' : ''}"><span class="admin-access-mark" aria-hidden="true"></span>
      ${changing ? '<button class="team-dialog-close" type="button" data-close-access aria-label="Fechar">×</button>' : ''}
      <h2 class="admin-access-title" id="teamAccessTitle">${changing ? 'Trocar integrante' : simulation ? 'Simular acesso do trio' : 'Acesso do trio'}</h2></header>
      <p>${simulation ? 'Escolha o integrante do trio que você quer simular.' : changing
        ? 'Escolha quem vai assumir o acesso. A troca acontece após a confirmação do ano de nascimento.'
        : 'Escolha seu nome e confirme seu ano de nascimento.'}</p>
      ${(simulation || rehearsal) && example ? `<p class="team-access-example">Para testar, escolha <strong>${e(example.name)}</strong> e informe <strong>${simulatedYear}</strong> no campo Ano de nascimento.</p>` : ''}
      <form id="teamAccessForm" class="admin-access-fields">
        <label class="admin-access-field-label">Seu nome<select class="admin-access-field" name="memberId" ${changing ? 'autofocus' : ''} required><option value="">Selecione seu nome</option>
          ${options}</select></label>
        <label class="admin-access-field-label" id="teamBirth" hidden>Ano de nascimento<input class="admin-access-field" name="birthYear" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="AAAA"></label>
        <p class="confirm-error" id="teamAccessError" role="status" hidden></p>
        <div class="admin-access-actions"><button class="btn admin-access-submit" type="submit" disabled>${changing ? 'Confirmar troca' : 'Entrar'}</button></div>
      </form>`;
    if (changing) {
      accessDialog.innerHTML = markup;
      if (!accessDialog.open) accessDialog.showModal();
      return;
    }
    accessDialog.replaceChildren();
    formRoot.innerHTML = `<section class="admin-access-card team-entry-card" aria-labelledby="teamAccessTitle">${markup}</section>`;
  }

  async function previewGroups(data) {
    const hash = new URLSearchParams(location.hash.slice(1));
    const selected = hash.get('integrantes')?.split(',');
    const draft = hash.get('trios')?.split(';').map(group => group.split(','));
    const needsDraft = data.teams.some(team => !team.members?.length) && (selected || draft || data.hasDraft);
    const { finalists, proposal } = needsDraft ? await request('admin-finalists', token) : {};
    const roster = new Map((finalists || []).map(person => [person.id,person]));
    return data.teams.map((team,i) => {
      if (team.members?.length) return team;
      const ids = team.id === params.get('trio') && selected ? selected : (draft || proposal)?.[i];
      const members = ids?.map(id => roster.get(id));
      return { ...team, members:members?.length === 3 && new Set(ids).size === 3 && members.every(Boolean) ? members : [] };
    });
  }

  async function refresh() {
    clearTimeout(releaseTimer);
    if (!token) {
      render();
      if (!preview) await openAccess();
      return;
    }
    let data;
    try { data = await request(preview ? 'admin-status' : rehearsal ? 'rehearsal-status' : 'team-status', token); }
    catch (error) {
      if (preview || error.status !== 401) throw error;
      sessionStorage.removeItem(sessionKey);
      releaseEdit();
      token = null;
      current = null;
      render();
      return openAccess();
    }
    const requested = Number(params.get('missao')) - 1;
    if (preview) {
      const teams = await previewGroups(data);
      if (simulateAccess) {
        if (!teams.every(team => team.members.length === 3) || new Set(teams.flatMap(team => team.members.map(person => person.id))).size !== 15) {
          render();
          throw new Error('Confira a composição dos cinco trios no painel para simular o acesso.');
        }
        simulatedGroups = teams;
        const firstMission = data.missions[0];
        simulatedDeliveries = {
          driveFolder:data.rehearsalPreview?.driveFolder,
          missions:data.missions.map((mission,i) => i ? {
            title:`Entrega ${i + 1}`, day:mission.day, opensAt:mission.opensAt, locked:true,
          } : firstMission),
          videos:[{ open:true, closesAt:firstMission.closesAt, materials:data.materials[firstMission.id] }, null, null],
          presentationEnabled:data.presentationEnabled,
          presentationOpensAt:data.presentationOpensAt,
          presentationOpen:false,
          serverTime:Date.parse(firstMission.opensAt),
        };
        if (!current) {
          document.getElementById('back').hidden = false;
          return simulateLogin();
        }
      } else {
        const team = teams.find(group => group.id === params.get('trio')) || teams[0];
        current = {
          id:team.members.length ? team.id : null, members:team.members, missions:data.missions, driveFolder:team.driveFolder,
          videos:data.missions.map(mission => ({ open:true, materials:data.materials[mission.id] })),
          presentationEnabled:data.presentationEnabled, presentationOpensAt:data.presentationOpensAt,
          presentationOpen:data.presentationEnabled !== false,
        };
      }
    } else current = data;
    const lastStage = current.missions.length - (showsPresentation() ? 0 : 1);
    if (selected === undefined || selected > lastStage) {
      const active = current.videos.findIndex(video => video?.open);
      selected = preview && requested >= 0 && requested <= lastStage ? requested :
        active >= 0 ? active : showsPresentation() && current.presentationOpen ? lastStage : 0;
    }
    await openDelivery();
    if (!preview && !rehearsal) {
      const upcoming = Math.min(...[
        ...current.missions.filter(mission => mission.locked).map(mission => mission.opensAt),
        ...(showsPresentation() ? [current.presentationOpensAt] : []),
      ].map(Date.parse).filter(time => time > data.serverTime));
      if (Number.isFinite(upcoming)) {
        const delay = upcoming - data.serverTime + 500;
        releaseTimer = setTimeout(() => refresh().catch(error => message(error.message,true)), Math.max(1000,delay));
      }
    }
  }

  accessDialog.addEventListener('cancel', event => {
    if (accessPending) event.preventDefault();
  });
  accessDialog.addEventListener('click', event => {
    if (event.target.closest('[data-close-access]') && !accessPending) accessDialog.close();
  });
  document.addEventListener('change', event => {
    const form = event.target.form;
    if (form?.id !== 'teamAccessForm' || event.target.name !== 'memberId') return;
    const chosen = Boolean(event.target.value);
    form.querySelector('#teamBirth').hidden = !chosen;
    form.elements.birthYear.required = chosen;
    form.elements.birthYear.value = '';
    form.querySelector('button').disabled = !chosen;
  });

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id !== 'teamAccessForm') return;
    event.preventDefault();
    if (accessPending) return;
    accessPending = true;
    const button = form.querySelector('button');
    const error = form.querySelector('#teamAccessError');
    button.disabled = true;
    error.hidden = true;
    try {
      const credentials = Object.fromEntries(new FormData(form));
      if (simulateAccess) {
        const team = simulatedGroups.find(group => group.members.some(person => person.id === credentials.memberId));
        const member = team?.members.find(person => person.id === credentials.memberId);
        if (!member || credentials.birthYear !== simulatedYear) throw new Error(`Para simular, confira o nome escolhido e use o ano ${simulatedYear}.`);
        drafts.clear();
        message();
        current = { ...team, ...simulatedDeliveries, videos:[...simulatedDeliveries.videos], signedInMemberId:member.id };
        selected = 0;
        if (accessDialog.open) accessDialog.close();
        render();
        return;
      }
      const result = await request(rehearsal ? 'rehearsal-login' : 'team-login', invitation, credentials);
      releaseEdit();
      current = null;
      selected = undefined;
      editingPresentation = false;
      drafts.clear();
      message();
      token = result.token;
      sessionStorage.setItem(sessionKey, token);
      if (accessDialog.open) accessDialog.close();
      render();
      await refresh();
    } catch (failure) {
      if (hideDisabledRehearsal(failure)) return;
      if (formRoot.contains(form) || accessDialog.open) {
        error.textContent = failure.message;
        error.hidden = false;
        form.elements.birthYear.select();
      } else {
        if (!current) render({ retryAccess:true });
        message(failure.message,true);
      }
    } finally { accessPending = false; button.disabled = false; }
  });

  switchMember.addEventListener('click', () => {
    if (simulateAccess) return simulateLogin();
    openAccess().catch(error => message(error.message,true));
  });

  nav.addEventListener('click', event => {
    const tab = event.target.closest('[data-tab]');
    if (!tab || tab.disabled || Number(tab.dataset.tab) === selected) return;
    selected = Number(tab.dataset.tab);
    editingPresentation = false;
    message();
    void openDelivery();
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
      if (button.dataset.action === 'retry-access') {
        message();
        await refresh();
      } else if (button.dataset.action === 'refresh') await refresh();
      else if (button.dataset.action === 'retry-edit') {
        await refresh();
        if (deliveryEdit?.error) await openDelivery(true);
      } else if (button.dataset.action === 'edit-presentation') {
        editingPresentation = true;
        await openDelivery(true);
      }
      else {
        const { url } = await request('play-video', token, { role:'team', team:current.id, missionId:current.missions[selected].id });
        if (!button.isConnected) return;
        const player = document.createElement('video');
        Object.assign(player,{ src:url, controls:true, playsInline:true });
        player.style.maxWidth = '100%';
        button.replaceWith(player);
        void startPlayback(player);
      }
    } catch (error) {
      if (!hideDisabledRehearsal(error)) {
        if (button.dataset.action === 'retry-access') render({ retryAccess:true });
        message(error.message,true);
      }
    }
    finally { button.disabled = false; }
  });

  formRoot.addEventListener('submit', event => {
    if (event.target.id !== 'deliveryForm') return;
    event.preventDefault();
    if (event.target.dataset.readonly || !ownsEdit()) return;
    const values = Object.fromEntries(new FormData(event.target));
    const link = values.link || values.videoUrl;
    if (!link?.startsWith('https://')) {
      message('Informe um link que comece com https://.', true);
      event.target.querySelector('input[type=url]').focus();
      return;
    }
    if (!isPitch() && !imersaoDriveFileUrl(link)) {
      message('Cole o link do arquivo no Google Drive.', true);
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
      if (!ownsEdit()) throw new Error('A edição foi liberada. Volte e abra a entrega novamente para continuar.');
      if (preview) {
        const item = { url:final ? values.link : values.videoUrl, submittedAt:new Date().toISOString(), toolUses, choices:values.choices, checklist:values.checklist === 'on' };
        if (final) current.presentation = item;
        else current.videos[index] = { ...current.videos[index], ...item, open:false };
      } else if (final) {
        await request(rehearsal ? 'rehearsal-submit-presentation' : 'submit-presentation', token, { link:values.link, editId:deliveryEdit.id });
      } else {
        await request(rehearsal ? 'rehearsal-submit-video' : 'submit-video', token, {
          videoUrl:values.videoUrl, choices:values.choices, toolUses, missionId:current.missions[index].id,
          checklist:values.checklist === 'on', editId:deliveryEdit.id,
        });
      }
      drafts.delete(index);
      pending = null;
      deliveryEdit = undefined;
      editingPresentation = false;
      review.close();
      if (preview) render();
      else await refresh();
      message(preview ? 'Envio simulado com sucesso.' : rehearsal ? 'Envio registrado no trio de teste.' : 'Entrega recebida com sucesso.');
    } catch (error) {
      if (hideDisabledRehearsal(error)) return;
      if (!preview && error.status === 409 && deliveryEdit) {
        deliveryEdit.expiresAt = 0;
        deliveryEdit.error = error.message;
        render();
      }
      if (review.open) review.querySelector('#reviewError').textContent = error.message;
      else message(error.message,true);
    } finally { buttons.forEach(item => { item.disabled = false; }); }
  });

  refresh().catch(error => {
    if (hideDisabledRehearsal(error)) return;
    render({ retryAccess:true });
    message(error.message,true);
  });
  if (rehearsal) window.addEventListener('focus', () => {
    if (!current && !formRoot.querySelector('#teamAccessForm')) return;
    void request(token ? 'rehearsal-status' : 'rehearsal-access', token || invitation).catch(hideDisabledRehearsal);
  });
})();
