window.Imersao = {
  adminKey: 'imersao_2026_admin',
  videoChecklistLabel: 'Confirmamos que o MP4 foi enviado na pasta do nosso trio e que o material inclui legendas e recursos de acessibilidade.',
  videoChecklist(delivery) {
    return window.imersaoDriveFileUrl?.(delivery?.url) ? this.videoChecklistLabel :
      'Confirmamos que o link abre sem login e que o vídeo inclui legendas e recursos de acessibilidade.';
  },
  escape(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
    }[char]));
  },
  titleCase(value) {
    const smallWords = new Set(['a','as','da','das','de','do','dos','e','em','na','nas','no','nos']);
    const source = String(value || '').trim();
    if (/^[A-Za-z]{2}$/.test(source)) return source.toUpperCase();
    return source.toLocaleLowerCase('pt-BR').split(/(\s+)/).map((part, index) => {
      return part.replace(/^([^\p{L}\p{N}]*)([\p{L}\p{N}])([\s\S]*)$/u, (_, prefix, initial, rest) => {
        const word = initial + rest;
        return prefix + (smallWords.has(word) && index > 0 ? word : initial.toLocaleUpperCase('pt-BR') + rest);
      });
    }).join('');
  },
  date(value) {
    return new Date(value).toLocaleString('pt-BR', {
      timeZone:'America/Sao_Paulo', day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit',
    });
  },
  async startPlayback(video, notice) {
    try {
      await video.play();
    } catch (error) {
      if (error.name !== 'NotAllowedError' || !video.isConnected) return;
      video.muted = true;
      try {
        await video.play();
        if (notice?.isConnected) notice.textContent = 'O vídeo começou sem som. Você pode ativar o áudio no player.';
      } catch {
        video.muted = false;
        if (notice?.isConnected) notice.textContent = 'Toque no botão de reprodução do player para começar.';
      }
    }
  },
  async request(action, token, fields = {}, { keepalive = false } = {}) {
    const response = await fetch('./api/imersao', {
      method:'POST', headers:{ 'Content-Type':'application/json' },
      body:JSON.stringify({ ...fields, action, token }),
      keepalive,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      const error = new Error(data?.error || 'A Imersão está indisponível. Tente novamente.');
      error.status = response.status;
      throw error;
    }
    return data;
  },
  link(role, token, reviewerId, runId) {
    const isTeam = role === 'team' || role === 'rehearsal-team';
    const url = new URL(isTeam ? './imersao.html?area=trio' : './avaliacao.html?etapa=imersao-parecerista', location.href);
    if (role === 'observer') url.searchParams.set('observador','1');
    if (role.startsWith('rehearsal-')) url.searchParams.set('teste','mastertech');
    if (role.startsWith('rehearsal-') && runId) url.searchParams.set('ensaio',runId);
    if (role === 'rehearsal-reviewer' && reviewerId) url.searchParams.set('parecerista',reviewerId);
    url.hash = new URLSearchParams({ role, acesso:token });
    return url.href;
  },
};

for (const rays of document.querySelectorAll('.burst g')) {
  const colors = ['#BCFF4D','#8464F3','#D400A8','#B893FD','#0B5A4C'];
  for (let i = 0; i < 36; i++) {
    const angle = i / 36 * Math.PI * 2;
    const tip = 52 + (i * 37 % 5) * 9;
    const points = [[angle,22], [angle - .05,tip], [angle + .05,tip]];
    const ray = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    ray.setAttribute('fill', colors[i % colors.length]);
    ray.setAttribute('points', points.map(([a,r]) => [Math.cos(a)*r, Math.sin(a)*r].map(n => n.toFixed(1)).join(',')).join(' '));
    rays.append(ray);
  }
}
