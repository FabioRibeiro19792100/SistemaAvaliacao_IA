window.ImersaoEntregas = (() => {
  const { escape:e, date, titleCase, request, startPlayback } = Imersao;
  const deliveriesDrawer = document.createElement('dialog');
  deliveriesDrawer.className = 'imersao-deliveries-drawer';
  deliveriesDrawer.setAttribute('aria-labelledby','teamDeliveriesTitle');
  document.body.append(deliveriesDrawer);
  let drawerTrigger;
  let drawerToken;
  let activePlay;

  function mountPlayer(slot, notice, url, title, onError) {
    const youtube = imersaoYoutubeVideoId(url);
    const player = document.createElement(youtube ? 'iframe' : 'video');
    if (youtube) Object.assign(player,{
      src:`https://www.youtube-nocookie.com/embed/${youtube}?autoplay=1&playsinline=1`,
      title, allow:'autoplay; fullscreen', allowFullscreen:true,
    });
    else {
      Object.assign(player,{ src:url, controls:true, playsInline:true, preload:'metadata' });
      player.setAttribute('aria-label',title);
      player.addEventListener('error', () => {
        player.remove();
        notice.textContent = 'Não foi possível reproduzir o vídeo.';
        onError?.();
      }, { once:true });
    }
    slot.prepend(player);
    notice.textContent = '';
    if (!youtube) void startPlayback(player,notice);
  }

  function deliveriesButton(id, index = 0, iconOnly = false) {
    const label = id === 'mastertech' ? 'Ver entregas do Trio de teste · Mastertech' : `Ver entregas do Trio ${id}`;
    return `<button class="${iconOnly ? 'icon-btn' : 'imersao-deliveries-trigger'}" type="button" data-deliveries="${e(id)}"
      data-delivery-index="${index}" title="${e(label)}" aria-label="${e(label)}" aria-haspopup="dialog"
      >${iconOnly ? '<i class="ti ti-eye" aria-hidden="true"></i>' : 'Ver entregas'}</button>`;
  }

  function deliveryCard(team, title, delivery, index, isVideo) {
    let details = '';
    if (isVideo && delivery?.submittedAt) {
      details = `<button class="imersao-drawer-btn" type="button" data-play-delivery="${e(delivery.id)}" data-team="${e(team.id)}">Ver vídeo</button>
        <div class="imersao-drawer-player" hidden><p role="status"></p></div>
        ${delivery.toolUses?.length ? `<div class="imersao-drawer-answer"><h4>Ferramentas de IA</h4><dl class="imersao-drawer-tools">
          ${delivery.toolUses.map(tool => `<div><dt>${e(tool.name)}</dt><dd>${e(tool.use)}</dd></div>`).join('')}</dl></div>`
          : delivery.tools ? `<div class="imersao-drawer-answer"><h4>Ferramentas de IA</h4><p>${e(delivery.tools)}</p></div>` : ''}
        ${delivery.choices ? `<div class="imersao-drawer-answer"><h4>Escolhas criativas</h4><p>${e(delivery.choices)}</p></div>` : ''}
        ${delivery.checklist ? '<p class="imersao-drawer-check">Acessibilidade confirmada pelo trio</p>' : ''}`;
    } else if (!isVideo && delivery?.url) {
      details = `<a href="${e(delivery.url)}" target="_blank" rel="noopener noreferrer">Abrir apresentação</a>`;
    }
    const status = delivery?.submittedAt
      ? `<p class="imersao-drawer-check">Enviado em ${e(date(delivery.submittedAt))}</p>
        ${delivery.submittedBy ? `<p>${e(titleCase(delivery.submittedBy))}</p>` : ''}`
      : '<p>Pendente</p>';
    return `<article class="imersao-drawer-delivery" data-delivery-card="${index}">
      <h3>${e(title)}</h3><div>${status}</div>${details}</article>`;
  }

  async function showDeliveries(button, token) {
    const { deliveries:id, deliveryIndex:index, openVideo } = button.dataset;
    const team = await request('admin-team-deliveries', token, { team:id });
    if (deliveriesDrawer.open || !button.isConnected) return;
    const people = team.members.map(person => e(titleCase(person.name))).join(' · ');
    deliveriesDrawer.innerHTML = `<header><div><h2 id="teamDeliveriesTitle">Entregas do ${e(team.label || `Trio ${id}`)}</h2>
      ${people ? `<p>${people}</p>` : ''}</div>
      <form method="dialog"><button class="imersao-drawer-btn" autofocus>Fechar</button></form></header>
      <div class="imersao-drawer-body">
        ${team.driveFolder ? `<a href="${e(team.driveFolder)}" target="_blank" rel="noopener noreferrer">Abrir pasta do trio</a>` : ''}
        ${team.missions.map((mission,i) => deliveryCard(team,mission.title,team.videos[i],i,true)).join('')}
        ${team.presentationEnabled === false ? '' : deliveryCard(team,'Apresentação final',team.presentation,team.missions.length,false)}
      </div>`;
    drawerTrigger = button;
    drawerToken = token;
    deliveriesDrawer.showModal();
    deliveriesDrawer.scrollTop = 0;
    if (openVideo !== undefined) {
      const play = deliveriesDrawer.querySelector('[data-play-delivery]');
      play?.closest('[data-delivery-card]').scrollIntoView({ block:'start' });
      play?.click();
    } else if (Number(index)) {
      deliveriesDrawer.querySelector(`[data-delivery-card="${index}"]`)?.scrollIntoView({ block:'start' });
    }
  }

  deliveriesDrawer.addEventListener('click', async event => {
    const button = event.target.closest('[data-play-delivery]');
    if (!button) return;
    if (activePlay && activePlay !== button) {
      const previous = activePlay.nextElementSibling;
      previous.querySelector('video')?.pause();
      previous.querySelector('video, iframe')?.remove();
      previous.hidden = true;
      activePlay.disabled = false;
    }
    activePlay = button;
    const slot = button.nextElementSibling;
    const notice = slot.querySelector('[role=status]');
    button.disabled = true;
    slot.hidden = false;
    notice.textContent = 'Carregando vídeo…';
    try {
      const { url } = await request('play-video', drawerToken, {
        team:button.dataset.team, role:'admin', missionId:button.dataset.playDelivery, inline:true,
      });
      if (!deliveriesDrawer.open || !slot.isConnected || activePlay !== button) return;
      mountPlayer(slot,notice,url,'Vídeo da entrega',() => { button.disabled = false; });
    } catch (error) {
      if (!slot.isConnected || activePlay !== button) return;
      notice.textContent = error.message;
      button.disabled = false;
    }
  });

  deliveriesDrawer.addEventListener('close', () => {
    if (deliveriesDrawer.open) return;
    deliveriesDrawer.querySelector('video')?.pause();
    deliveriesDrawer.replaceChildren();
    activePlay = undefined;
    drawerToken = undefined;
    drawerTrigger?.focus({ preventScroll:true });
  });

  return { button:deliveriesButton, open:showDeliveries, mountPlayer };
})();
