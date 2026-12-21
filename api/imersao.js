const { createHmac, createHash, randomUUID, scryptSync, timingSafeEqual } = require('node:crypto');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const AI_TOOLS = require('../workshop-ai-tools.js');
const { workshopEvaluationView } = require('./workshop.js');
const youtubeVideoId = require('../imersao-youtube.js');
const driveFileUrl = require('../imersao-drive.js');
const makeDriveMedia = require('../imersao-drive-media.js');
const OTHER_TOOL = 'Outra ferramenta';

const missions = [
  { id:'campanha', title:'Campanha', day:15, summary:'Crie uma peça digital de divulgação da série.' },
  { id:'spin-off', title:'Spin-off', day:16, summary:'Crie uma narrativa inédita a partir do conteúdo original.' },
  { id:'novos-formatos', title:'Novos formatos', day:17, summary:'Reconte um acontecimento da série em uma linguagem próxima da Geração Z.' },
].map(mission => ({
  ...mission,
  opensAt:`2026-12-${mission.day}T10:30:00-03:00`,
  closesAt:`2026-12-${mission.day}T18:30:00-03:00`,
}));
const criteria = [
  { label:'Criatividade, ressignificação do acervo e força narrativa', shortLabel:'Criatividade e ressignificação', weight:55, hint:'Originalidade, acervo e narrativa para Gen Z.' },
  { label:'Uso criativo e relevante da IA', shortLabel:'Uso criativo de IA', weight:20, hint:'Como a IA transforma o conteúdo.' },
  { label:'Qualidade técnica e acabamento audiovisual', shortLabel:'Qualidade audiovisual', weight:15, hint:'Edição, imagem, som e integração da IA.' },
  { label:'Acessibilidade', shortLabel:'Acessibilidade', weight:5, hint:'Legendas, leitura, contraste e acesso.' },
  { label:'Apresentação do processo criativo', shortLabel:'Processo criativo', weight:5, hint:'Decisões, ferramentas, desafios e lições.' },
];
const teamIds = ['1', '2', '3', '4', '5'];
const portraitFileName = 'Retratos dos finalistas — Banca da Imersão 2026.png';
const portraitFileChecksum = '9c638f7a69c40bd0888baefff41370889e418a2a02aa20bbad5b71dc874d2bb2';
// Each crop is [center X, center Y, diameter] on the supplied 1600 × 893 sheet.
const finalistPortraits = new Map([
  ['526', [195, 200, 182]], ['690', [196, 450, 182]], ['290', [200, 717, 182]],
  ['689', [499, 211, 182]], ['712', [496, 464, 182]], ['164', [500, 717, 182]],
  ['354', [793, 209, 182]], ['672', [789, 469, 182]], ['693', [789, 725, 185]],
  ['304', [1090, 188, 181]], ['685', [1079, 465, 182]], ['699', [1086, 731, 182]],
  ['596', [1401, 189, 182]], ['695', [1407, 448, 183]], ['105', [1397, 723, 182]],
]);
const reviewerIds = ['1', '2', '3', '4', '5', '6'];
const presentationOpensAt = '2026-12-18T00:00:00-03:00';
const maxBytes = 50 * 1024 * 1024;
const bucket = 'imersao-2026';
const loginWindowMs = 15 * 60_000;
const maxFailedLogins = 5;
const editWindowMs = 3 * 60_000;
const presentationDelivery = 'apresentacao';
const accessClosesAt = Date.parse('2026-12-21T00:00:00-03:00');
const visitorObserverId = 'visitante-banca@acesso.invalid';
const rehearsalTeam = {
  id:'mastertech', label:'Trio de teste · Mastertech',
  members:['1','2','3'].map(id => ({ id, name:`Pessoa ${id}` })),
};
const rehearsalEnabled = state => state.rehearsal?.enabled !== false;

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function check(condition, status, message) {
  if (!condition) throw new RequestError(status, message);
}

function initialState(saved) {
  return {
    teams:{}, reviewers:{}, observers:{}, materials:{}, submissions:{}, presentations:{}, overrides:{}, grades:{}, teamLoginFailures:{},
    status:'preparacao', ...saved,
  };
}

function scheduledMission(state, mission) {
  const override = state.schedule?.[mission.id];
  return override ? { ...mission, ...override, day:Number(override.opensAt.slice(8,10)) } : mission;
}

function scheduledPresentation(state) {
  return state.schedule?.[presentationDelivery]?.opensAt ?? presentationOpensAt;
}

function releasedMissions(state, now, videos = []) {
  return missions.map((definition,index) => {
    const mission = scheduledMission(state,definition);
    return videos[index]?.submittedAt || now >= Date.parse(mission.opensAt) ? mission : {
      title:`Entrega ${index + 1}`, day:mission.day, opensAt:mission.opensAt, locked:true,
    };
  });
}

function brasiliaScheduleTime(value) {
  const valid = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value);
  const date = valid ? Date.parse(`${value}:00Z`) : NaN;
  check(Number.isFinite(date) && new Date(date).toISOString().slice(0,16) === value, 400, 'Informe uma data e um horário válidos.');
  return `${value}:00-03:00`;
}

function deliveryIsOpen(state, team, mission, now) {
  const { opensAt, closesAt } = scheduledMission(state,mission);
  if (state.status === 'encerrada' || now < Date.parse(opensAt)) return false;
  const cell = `${team}:${mission.id}`;
  if (now < Date.parse(state.overrides[cell])) return true;
  return !state.submissions[cell] && now < Date.parse(closesAt);
}

const brazilDate = new Intl.DateTimeFormat('pt-BR', { timeZone:'America/Sao_Paulo', day:'numeric', month:'numeric', year:'numeric' });

function participantAge(value, now) {
  const date = String(value ?? '').trim();
  const br = date.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:$|[ T])/);
  const iso = date.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[ T])/);
  if (!br && !iso) return null;
  const [year,month,day] = (iso ? iso.slice(1) : [br[3],br[2],br[1]]).map(Number);
  const birth = new Date(Date.UTC(year,month - 1,day));
  if (birth.getUTCDate() !== day || birth.getUTCMonth() + 1 !== month || birth.getUTCFullYear() !== year) return null;
  const today = Object.fromEntries(brazilDate.formatToParts(now).map(({type,value}) => [type,Number(value)]));
  const birthdayPassed = today.month > month || (today.month === month && today.day >= day);
  const age = today.year - year - (birthdayPassed ? 0 : 1);
  return age > 0 && age < 120 ? age : null;
}

function youtubeVideoUrl(value) {
  const id = youtubeVideoId(value);
  return id ? `https://www.youtube.com/watch?v=${id}` : null;
}

// A API já exigia a confirmação antes de passar a gravá-la explicitamente.
const confirmedVideoChecklist = delivery => delivery?.submittedAt ? (delivery.checklist ?? true) : undefined;

function httpsLink(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function averageScores(sheets) {
  // Fichas antigas já trazem a parcela ponderada na escala de 0 a 100.
  const sums = criteria.map(({ weight }, i) => sheets.reduce((sum, sheet) =>
    sum + (sheet.scores ? sheet.scores[i] * weight : sheet.points[i] * 4), 0));
  const weightedSum = sums.reduce((sum,value) => sum + value,0);
  const pointsDivisor = sheets.length * 4;
  return {
    scores:sums.map((sum,i) => sum / (sheets.length * criteria[i].weight)),
    total:weightedSum / (sheets.length * 100),
    criterionPoints:sums.map(sum => sum / pointsDivisor),
    totalPoints:weightedSum / pointsDivisor,
  };
}

function tally(state, includePartial = false) {
  return teamIds.map(id => {
    const sheets = reviewerIds.map(reviewer => state.grades[`${reviewer}:${id}`]).filter(Boolean);
    const done = sheets.length;
    return { id, done, ...(done === reviewerIds.length || (includePartial && done > 0) ? averageScores(sheets) : {
      scores:null, total:null, criterionPoints:null, totalPoints:null,
    }) };
  }).sort((a, b) => (b.total ?? -1) - (a.total ?? -1) || (b.scores?.[0] ?? -1) - (a.scores?.[0] ?? -1));
}

function juryResultsReady(state) {
  return state.status !== 'preparacao' && teamIds.every(team =>
    reviewerIds.every(reviewer => Boolean(state.grades[`${reviewer}:${team}`])));
}

function equalSecret(actual, expected) {
  if (typeof actual !== 'string' || typeof expected !== 'string') return false;
  const digest = input => createHash('sha256').update(input).digest();
  return timingSafeEqual(digest(actual), digest(expected));
}

function makeHandler(env = process.env, request = fetch, clock = Date.now) {
  const presentationEnabled = env.IMERSAO_PRESENTATION_ENABLED !== 'false';
  const presentationIsOpen = (state, now) =>
    presentationEnabled && state.status !== 'encerrada' && now >= Date.parse(scheduledPresentation(state));
  const environment = env.IMERSAO_ENVIRONMENT || 'homolog';
  const rosterEnvironment = env.IMERSAO_ROSTER_ENVIRONMENT || environment;
  const workshopEnvironment = env.WORKSHOP_ENVIRONMENT === 'homolog' ? 'homolog' : 'producao';
  const proposal = env.IMERSAO_PROPOSTA_TRIOS?.split(';').map(team => team.split(','));
  const folderIds = (env.IMERSAO_DRIVE_FOLDERS || '').split(',');
  const folderId = id => {
    const folder = folderIds[[...teamIds,rehearsalTeam.id].indexOf(id)];
    return /^[\w-]{10,128}$/.test(folder || '') ? folder : undefined;
  };
  const teamDriveFolder = id => folderId(id) ? `https://drive.google.com/drive/folders/${folderId(id)}` : undefined;
  const driveMedia = makeDriveMedia(env, request, check, clock);
  const portraitChecksum = env.IMERSAO_FINALIST_PORTRAITS_SHA256 || portraitFileChecksum;
  const oidcToken = req => req.headers?.['x-vercel-oidc-token'] || env.VERCEL_OIDC_TOKEN;
  let portraitImage;
  function loadPortraitImage(req) {
    portraitImage ??= (async () => {
      const identity = oidcToken(req);
      const file = await driveMedia.findSharedImage(identity, portraitFileName, portraitChecksum);
      const source = await driveMedia.stream(identity, file);
      check(source.ok && source.headers.get('content-type')?.split(';')[0] === 'image/png',
        503, 'Os retratos estão indisponíveis.');
      const bytes = Buffer.from(await source.arrayBuffer());
      check(bytes.length <= 2 * 1024 * 1024 && createHash('sha256').update(bytes).digest('hex') === portraitChecksum,
        503, 'A imagem dos retratos não corresponde à versão esperada.');
      return bytes.toString('base64');
    })().catch(error => {
      portraitImage = undefined;
      throw error;
    });
    return portraitImage;
  }
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const key = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '';
  const secret = env.IMERSAO_SESSION_SECRET || '';
  const adminKey = env.SYSTEM_ADMIN_PASSWORD || env.IMERSAO_ADMIN_KEY || '';
  const resultsPassword = env.IMERSAO_RESULTS_PASSWORD || '';
  const canShareResults = Boolean(resultsPassword && resultsPassword !== adminKey && resultsPassword !== env.SYSTEM_VIEWER_PASSWORD);
  const headers = { apikey:key, 'Content-Type':'application/json' };
  if (key && !key.startsWith('sb_secret_')) headers.Authorization = `Bearer ${key}`;
  const event = `/rest/v1/imersao_2026?environment=eq.${environment}`;
  const rehearsalEvent = '/rest/v1/imersao_2026?environment=eq.homolog';
  const storage = `${url}/storage/v1`;
  const sign = payload => createHmac('sha256', secret).update(payload).digest('base64url');
  function signAccess(payload, role, resultsKey) {
    const password = role === 'admin' ? adminKey : role === 'results-viewer' ? resultsKey : null;
    return password ? createHmac('sha256',secret).update(role).update('\0').update(password).update('\0').update(payload).digest('base64url')
      : sign(payload);
  }
  const ticket = (data, resultsKey) => {
    const payload = Buffer.from(JSON.stringify({ ...data, environment })).toString('base64url');
    return `${payload}.${signAccess(payload,data.role,resultsKey)}`;
  };
  function readTicket(value, role, resultsKey) {
    const parts = typeof value === 'string' ? value.split('.') : [];
    check(parts.length === 2 && parts[0].length <= 4096, 401, 'Acesso à Imersão inválido.');
    let data;
    try { data = JSON.parse(Buffer.from(parts[0], 'base64url')); }
    catch { throw new RequestError(401, 'Acesso à Imersão inválido.'); }
    const allowedRoles = Array.isArray(role) ? role : [role];
    check(data?.environment === environment && allowedRoles.includes(data.role) && data.expires > clock() &&
      equalSecret(parts[1],signAccess(parts[0],data.role,resultsKey)), 401, 'Acesso à Imersão expirado ou inválido.');
    return data;
  }

  async function prepareDrivePlayback(req, video, team) {
    check(driveMedia, 503, 'A reprodução pelo Drive ainda precisa ser ativada pela organização.');
    const file = await driveMedia.inspect(oidcToken(req), video.url, folderId(team));
    const playback = ticket({ role:'drive-video', file, expires:clock() + 30 * 60_000 });
    return { url:`./api/imersao?media=${encodeURIComponent(playback)}` };
  }

  async function streamDriveVideo(req, res) {
    const { file } = readTicket(req.query?.media, 'drive-video');
    check(driveMedia, 503, 'A reprodução pelo Drive está indisponível.');
    const range = req.headers?.range;
    check(!range || /^bytes=(?:\d{1,16}-\d{0,16}|-\d{1,16})$/.test(range), 416, 'Intervalo inválido.');
    const canceled = new AbortController();
    res.once('close', () => { if (!res.writableFinished) canceled.abort(); });
    const signal = AbortSignal.any([canceled.signal,AbortSignal.timeout(50000)]);
    const result = await driveMedia.stream(oidcToken(req), file, range, signal);
    if (result.status === 416) {
      const contentRange = result.headers.get('Content-Range');
      if (contentRange) res.setHeader('Content-Range',contentRange);
      return res.status(416).end();
    }
    check(result.ok && result.body, 502, 'O Drive não enviou o vídeo.');
    res.setHeader('Content-Type','video/mp4');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Disposition','inline');
    res.setHeader('Accept-Ranges','bytes');
    for (const header of ['Content-Length','Content-Range']) {
      const value = result.headers.get(header);
      if (value) res.setHeader(header,value);
    }
    res.status(result.status);
    return pipeline(Readable.fromWeb(result.body),res);
  }
  const accessLink = (role, id, version) => ticket({ role, id, version, expires:accessClosesAt });
  const addLink = (role, id, item) => ({ id, ...item, link:item.version ? accessLink(role, id, item.version) : null });

  async function upstream(path, options = {}) {
    const result = await request(`${url}${path}`, {
      ...options, headers:{ ...headers, ...options.headers }, signal:AbortSignal.timeout(12000),
    });
    if (!result.ok) {
      console.error('Imersão: operação da base indisponível', result.status);
      throw new RequestError(503, 'A base da Imersão está indisponível. Tente novamente.');
    }
    return result.status === 204 ? null : result.json();
  }

  async function load(recordPath = event) {
    const rows = await upstream(`${recordPath}&select=revision,state`);
    check(rows?.length === 1, 503, 'A Imersão ainda não está configurada neste ambiente.');
    return { revision:rows[0].revision, state:initialState(rows[0].state) };
  }

  // A revisão garante que dois pareceristas não sobrescrevam a ficha um do outro.
  async function update(change, recordPath = event) {
    for (let attempt = 0; attempt < reviewerIds.length + 2; attempt += 1) {
      const { revision, state } = await load(recordPath);
      const data = change(state);
      if (data?.unchanged) return data.result;
      const saved = await upstream(`${recordPath}&revision=eq.${revision}&select=revision`, {
        method:'PATCH', headers:{ Prefer:'return=representation' }, body:JSON.stringify({ state, revision:revision + 1 }),
      });
      if (saved?.length) return data;
    }
    throw new RequestError(409, 'Houve uma atualização simultânea. Tente novamente.');
  }

  async function finalists() {
    const config = await upstream(`/rest/v1/configuracoes_sistema?id=eq.${rosterEnvironment}&select=finalistas_selecionados`);
    const ids = [...new Set((config[0]?.finalistas_selecionados || []).map(value => String(value).split('-').pop()))];
    check(ids.length === 15 && ids.every(id => /^[a-z0-9_]+$/i.test(id)), 409, 'Grave os 15 finalistas na tela Os 15 mais antes de montar os trios.');
    const rows = await upstream(`/rest/v1/inscricoes?environment=eq.${rosterEnvironment}&ativo=eq.true&id_curto=in.(${ids.join(',')})&select=id_curto,lider`);
    check(rows.length === 15 && new Set(rows.map(row => row.id_curto)).size === 15, 409, 'Os 15 finalistas precisam corresponder a inscrições ativas.');
    return rows.map(row => ({ id:row.id_curto, name:row.lider })).sort((a,b) => a.name.localeCompare(b.name,'pt-BR'));
  }

  function proposedTeams(roster) {
    if (proposal?.length !== teamIds.length || !proposal.every(team => team.length === 3)) return null;
    const ids = new Set(proposal.flat());
    return ids.size === roster.length && roster.every(person => ids.has(person.id)) ? proposal : null;
  }

  async function proposedMembers(state) {
    if (!proposal || state.status !== 'preparacao' || teamIds.every(id => state.teams[id]?.members?.length)) return {};
    const roster = await finalists().catch(error => {
      if (!(error instanceof RequestError) || ![409,503].includes(error.status)) throw error;
      return [];
    });
    const groups = proposedTeams(roster);
    const byId = new Map(roster.map(person => [person.id,person]));
    return groups ? Object.fromEntries(teamIds.map((id,index) => [id,groups[index].map(key => byId.get(key))])) : {};
  }

  async function expandResultNames(teams) {
    const needsFullName = name => !/\s/u.test(name.trim()) || /(?:^|\s)\p{L}\.(?=\s|$)/u.test(name);
    const abbreviated = teams.flatMap(team => team.members).filter(person =>
      /^[a-z0-9_]+$/i.test(person.id) && needsFullName(person.name));
    const ids = [...new Set(abbreviated.map(person => person.id))];
    if (!ids.length) return teams;
    const externalIds = ids.flatMap(id => [id,`MARATONA-${id}`]).join(',');
    const roster = await upstream(`/rest/v1/workshop_participantes?environment=eq.${workshopEnvironment}&ativo=eq.true&inscricao_id_externo=in.(${externalIds})&select=inscricao_id_externo,nome`).catch(() => []);
    const fullNames = new Map(roster.filter(person => person.nome?.trim() && !needsFullName(person.nome))
      .map(person => [person.inscricao_id_externo.replace(/^MARATONA-/i,''),person.nome]));
    return teams.map(team => ({ ...team, members:team.members.map(person => {
      const name = needsFullName(person.name) && fullNames.get(person.id);
      return name ? { ...person, name } : person;
    }) }));
  }

  async function addResultRegistration(teams) {
    const ids = [...new Set(teams.flatMap(team => team.members.map(person => person.id)))].filter(id => /^[a-z0-9_]+$/i.test(id));
    if (!ids.length) return teams;
    const rows = await upstream(`/rest/v1/inscricoes?environment=eq.${rosterEnvironment}&ativo=eq.true&id_curto=in.(${ids.join(',')})&select=id_curto,instituicao,curso,uf,lider_email,raw_json`).catch(() => []);
    const byId = new Map(rows.map(row => {
      const raw = row.raw_json || {};
      const first = keys => keys.map(key => raw[key]).find(value =>
        typeof value === 'number' || (typeof value === 'string' && value.trim()));
      return [String(row.id_curto), {
        city:first(['Cidade','Cidade onde você mora','Cidade em que você reside','Município','Municipio']),
        uf:row.uf || raw.UF, institution:row.instituicao,
        course:row.curso || raw['Curso de graduação que você cursa'] || raw['Curso no qual você tem matrícula ativa?'] || raw.Curso,
        phone:first(['Telefone','Telefone celular','Celular','WhatsApp','Número de telefone','numero de telefone']),
        email:row.lider_email || first(['E-mail do líder','E-mail','Email','E-mail da inscrição']),
      }];
    }));
    return teams.map(team => ({ ...team, members:team.members.map(person => ({ ...person, registration:byId.get(person.id) })) }));
  }

  async function reviewerProfile(person) {
    const { id,name } = person;
    check(/^[a-z0-9_]+$/i.test(id), 400, 'Integrante inválido.');
    const [entries, workshop] = await Promise.allSettled([
      upstream(`/rest/v1/inscricoes?environment=eq.${rosterEnvironment}&ativo=eq.true&id_curto=eq.${id}&select=id_curto,instituicao,curso,ia_descricao,defesa_conceitual,video_url,roteiro_30_url,campanha_url,raw_json`),
      upstream(`/rest/v1/workshop_respostas?environment=eq.${workshopEnvironment}&workshop_participantes.environment=eq.${workshopEnvironment}&workshop_participantes.ativo=eq.true&workshop_participantes.inscricao_id_externo=in.(${id},MARATONA-${id})&select=atividade,enviado_at,respostas,workshop_participantes!inner(inscricao_id_externo)&order=enviado_at.asc`),
    ]);
    const row = (entries.status === 'fulfilled' && entries.value.find(item => item.id_curto === id)) || {};
    const raw = row.raw_json || {};
    const responses = workshop.status === 'fulfilled'
      ? workshopEvaluationView({ nome:name, inscricao_id_externo:id }, workshop.value).responses
      : null;
    const materials = [
      { label:'Vídeo da inscrição', url:httpsLink(row.video_url) || httpsLink(raw['Anexar vídeo criativo']) },
      { label:'Comprovante acadêmico', url:httpsLink(raw['Comprovante de vínculo estudantil (matrícula ou declaração escolar)']) },
      { label:'Anexo da inscrição', url:httpsLink(row.roteiro_30_url) },
      { label:'Roteiro da campanha', url:httpsLink(row.campanha_url) },
    ];
    const used = new Set();
    return {
      name, institution:row.instituicao, course:row.curso || raw['Curso de graduação que você cursa'],
      gender:String(raw['Como você se identifica?'] || raw['Gênero'] || raw['Genero'] || raw.genero || '').trim(),
      age:participantAge(raw['Data Nascimento'] || raw['Data de nascimento'] || raw.Nascimento, clock()),
      tools:row.ia_descricao, introduction:row.defesa_conceitual,
      period:raw['Qual período do curso você está cursando?'] || raw['Período do curso'] || raw.periodo || '',
      materials:materials.filter(item => {
        if (!item.url || used.has(item.url)) return false;
        used.add(item.url);
        return true;
      }), responses,
    };
  }

  function videoViews(state, team) {
    const now = clock();
    return missions.map(definition => {
      const mission = scheduledMission(state,definition);
      const submission = state.submissions[`${team}:${mission.id}`];
      const override = state.overrides[`${team}:${mission.id}`];
      return {
        id:mission.id, submittedAt:submission?.submittedAt || null,
        tools:submission?.tools, toolUses:submission?.toolUses, choices:submission?.choices, url:submission?.url,
        checklist:confirmedVideoChecklist(submission),
        submittedBy:state.teams[team]?.members.find(person => person.id === submission?.memberId)?.name,
        released:now >= Date.parse(mission.opensAt),
        open:deliveryIsOpen(state, team, mission, now),
        closesAt:now < Date.parse(override) ? override : mission.closesAt,
        materials:now >= Date.parse(mission.opensAt) ? state.materials[mission.id] : undefined,
      };
    });
  }

  function adminView(state) {
    const now = clock();
    const presentationOpensAt = scheduledPresentation(state);
    return {
      role:'admin', environment, hasDraft:Boolean(proposal), presentationEnabled, presentationOpensAt,
      presentationOpen:presentationIsOpen(state,now), presentationScheduled:presentationEnabled && now < Date.parse(presentationOpensAt),
      missions:missions.map(definition => scheduledMission(state,definition)).map(mission => ({
        ...mission,
        scheduled:now < Date.parse(mission.opensAt),
        accepting:state.status !== 'encerrada' && now >= Date.parse(mission.opensAt) && now < Date.parse(mission.closesAt),
      })), criteria, status:state.status, materials:state.materials, championTeamId:state.championTeamId ?? null,
      teams:teamIds.map(id => ({
        ...addLink('team', id, state.teams[id] || {}), videos:videoViews(state, id), driveFolder:teamDriveFolder(id),
        reviews:reviewerIds.map(reviewer => Boolean(state.grades[`${reviewer}:${id}`])),
        presentation:presentationView(state,id),
      })),
      reviewers:reviewerIds.map(id => addLink('reviewer', id, state.reviewers[id] || {})),
      results:tally(state),
    };
  }

  async function finalResults(state, { includeDraft = false, includeRegistration = false } = {}) {
    const draft = includeDraft ? await proposedMembers(state) : {};
    const showRanking = state.status === 'aberta' || state.status === 'encerrada';
    let rank = null;
    const result = tally(state, state.status === 'aberta');
    const namedTeams = await expandResultNames(result.map((entry,i) => {
      const ranked = showRanking && entry.total != null;
      if (ranked) {
        const previous = result[i - 1];
        if (!previous || previous.total !== entry.total || previous.scores?.[0] !== entry.scores?.[0]) rank = i + 1;
      }
      const members = state.teams[entry.id]?.members;
      const proposed = !members?.length && Boolean(draft[entry.id]);
      return {
        ...entry, rank:ranked ? rank : null, proposed, members:proposed ? draft[entry.id] : members || [],
        reviews:reviewerIds.map(id => resultReview(id, state.reviewers[id]?.name || `Parecerista ${id}`, state.grades[`${id}:${entry.id}`])),
        ...(includeDraft ? {
          hasVideo:missions.some(({ id }) => Boolean(state.submissions[`${entry.id}:${id}`])),
        } : {}),
      };
    }));
    const teams = includeRegistration && (includeDraft || showRanking) ? await addResultRegistration(namedTeams) : namedTeams;
    return { status:state.status, criteria, reviewerCount:reviewerIds.length, championTeamId:state.championTeamId ?? null,
      teams:includeDraft ? teams : teams.map(team => ({
        ...team, reviews:team.reviews.map(({ name,scores,totalPoints }) => ({ name,scores,totalPoints })),
        members:team.members.map(({ id,name,registration }) => {
          const portrait = finalistPortraits.get(id);
          return { name, ...(portrait ? { portrait } : {}), ...(registration ? { registration } : {}) };
        }),
      })),
    };
  }

  function access(state, role, token) {
    const data = readTicket(token, role);
    const item = (role === 'team' ? state.teams : state.reviewers)[data.id];
    check(item?.version && item.version === data.version, 401, 'Este link foi substituído. Solicite o link atualizado.');
    return data.id;
  }

  function observerAccount(state, access) {
    const observer = state.observers[access.id];
    check(observer?.version && observer.version === access.version, 401, 'Este link de observação foi substituído.');
    return observer;
  }

  function observerAccess(state, token) {
    const access = readTicket(token, ['observer','observer-session']);
    const observer = observerAccount(state, access);
    check(!observer.passwordHash || (access.role === 'observer-session' && access.passwordVersion === observer.passwordVersion),
      401, 'Entre com a senha de observador.');
    return { observer, session:access };
  }

  const passwordHash = (password, salt) => scryptSync(password,salt,32).toString('hex');
  const resultsSigningKey = state => state.resultsAccess?.digest || (canShareResults ? resultsPassword : null);
  function requireResultsViewer(state, token) {
    const signingKey = resultsSigningKey(state);
    check(signingKey, 503, 'A consulta do resultado está indisponível.');
    readTicket(token,'results-viewer',signingKey);
  }

  function requireResultsVideoAccess(state, token) {
    requireResultsViewer(state,token);
    check(state.status !== 'preparacao', 403, 'Os vídeos ficarão disponíveis quando a banca abrir.');
  }

  function teamSession(state, token) {
    const data = readTicket(token, 'team-session');
    const team = state.teams[data.id];
    const person = team?.members.find(member => member.id === data.memberId);
    check(team?.version === data.version && person, 401, 'A identificação expirou. Escolha seu nome novamente.');
    return { id:data.id, version:data.version, person };
  }

  function rehearsalTeamFor(run) {
    return run ? { ...rehearsalTeam, label:`Equipe de teste · ${run.student}`, members:[{ id:'1', name:run.student }] } : rehearsalTeam;
  }

  function rehearsalScope(state, run) {
    const rehearsal = state.rehearsal ||= {};
    return run ? ((rehearsal.runs ||= {})[run.id] ||= {}) : rehearsal;
  }

  function rehearsalSession(token) {
    const session = readTicket(token,'rehearsal-session');
    const person = rehearsalTeamFor(session.run).members.find(member => member.id === session.memberId);
    check(person, 401, 'Acesso ao trio de teste inválido.');
    return { ...session, person };
  }

  const editOwner = token => createHash('sha256').update(token).digest('hex');
  const deliveryKey = (team,delivery) => `${team.id}:${team.version}:${delivery}`;

  function assertDeliveryEdit(scope, key, token, editId) {
    const edit = scope.deliveryEdits?.[key];
    if (edit && edit.expiresAt > clock() && edit.owner !== editOwner(token)) {
      throw new RequestError(409, `${edit.name} está preenchendo esta entrega.`);
    }
    check(edit && edit.expiresAt > clock() && edit.id === editId && edit.owner === editOwner(token),
      409, 'Sua reserva de edição expirou. Abra a entrega novamente.');
  }

  function manageDeliveryEdit(token, body, releasing, rehearsal = false) {
    const { delivery,editId } = body;
    const mission = missions.find(item => item.id === delivery);
    check(mission || delivery === presentationDelivery, 400, 'Entrega inválida.');
    check(typeof editId === 'string' && /^[a-f0-9-]{36}$/i.test(editId), 400, 'Identificação da edição inválida.');
    return update(state => {
      const test = rehearsal ? rehearsalSession(token) : null;
      const team = test ? { id:rehearsalTeam.id, version:'teste', person:test.person } : teamSession(state,token);
      if (rehearsal && !releasing) assertRehearsalEnabled(state);
      const scope = test ? rehearsalScope(state,test.run) : state;
      const key = deliveryKey(team,delivery);
      const owner = editOwner(token);
      const edit = scope.deliveryEdits?.[key];
      if (releasing) {
        if (edit?.owner !== owner || edit.id !== editId) return { unchanged:true, result:{ released:false } };
        delete scope.deliveryEdits[key];
        return { released:true };
      }
      const now = clock();
      const open = rehearsal ? (mission ? !scope.videos?.[delivery] : presentationEnabled) :
        mission ? deliveryIsOpen(state,team.id,mission,now) : presentationIsOpen(state,now);
      check(open, 409, 'Esta entrega não está aberta para preenchimento.');
      check(!edit || edit.expiresAt <= now || edit.owner === owner, 409, `${edit?.name} está preenchendo esta entrega.`);
      (scope.deliveryEdits ||= {})[key] = { id:editId, owner, name:team.person.name, expiresAt:now + editWindowMs };
      return { validForMs:editWindowMs };
    }, rehearsal ? rehearsalEvent : event);
  }

  function presentationView(state, id) {
    const presentation = state.presentations[id];
    return presentation ? {
      url:presentation.url, submittedAt:presentation.submittedAt,
      submittedBy:state.teams[id]?.members.find(person => person.id === presentation.memberId)?.name,
    } : null;
  }

  function loginFailures(state, attemptKey) {
    const record = state.teamLoginFailures[attemptKey];
    return record && record.expires > clock() ? record : { count:0, expires:clock() + loginWindowMs };
  }

  function sharedAccessMembers(state) {
    check(clock() < accessClosesAt, 409, 'O acesso à Imersão foi encerrado.');
    check(teamIds.every(id => state.teams[id]?.version && state.teams[id].members?.length === 3),
      409, 'O acesso será liberado assim que a organização confirmar os trios.');
    return teamIds.flatMap(id => {
      const team = state.teams[id];
      return team.members.map(person => ({ id, person, choice:sign(`team-entry:${environment}:${team.version}:${person.id}`) }));
    });
  }

  async function identifyMember(state, token, memberId, year) {
    const invite = token ? readTicket(token, 'team') : null;
    const sharedMember = invite ? null : sharedAccessMembers(state).find(entry => entry.choice === memberId);
    const id = invite ? access(state, 'team', token) : sharedMember?.id;
    const team = state.teams[id];
    const person = invite ? team.members.find(member => member.id === memberId) : sharedMember?.person;
    check(person && Number.isInteger(year) && year >= 1900 && year <= 2100, 400, 'Escolha seu nome e informe o ano de nascimento.');
    const attemptKey = `${id}:${team.version}:${person.id}`;
    const limited = 'Muitas tentativas para este integrante. Aguarde 15 minutos e tente novamente.';
    const checkAssignment = current => check(current.teams[id]?.version === team.version,
      401, 'Os trios foram atualizados. Atualize a página e escolha seu nome novamente.');
    check(loginFailures(state, attemptKey).count < maxFailedLogins, 429, limited);
    const entries = await upstream(`/rest/v1/workshop_participantes?environment=eq.${workshopEnvironment}&ativo=eq.true&inscricao_id_externo=in.(${person.id},MARATONA-${person.id})&select=ano_nascimento`);
    if (entries.length !== 1 || entries[0].ano_nascimento !== year) {
      await update(current => {
        checkAssignment(current);
        const failures = loginFailures(current, attemptKey);
        check(failures.count < maxFailedLogins, 429, limited);
        current.teamLoginFailures[attemptKey] = { count:failures.count + 1, expires:failures.expires };
      });
      throw new RequestError(401, 'O ano informado não corresponde ao cadastro deste integrante.');
    }
    if (state.teamLoginFailures[attemptKey]) {
      await update(current => {
        checkAssignment(current);
        delete current.teamLoginFailures[attemptKey];
      });
    }
    return ticket({ role:'team-session', id, memberId:person.id, version:team.version, nonce:randomUUID(),
      expires:Math.min(invite?.expires ?? accessClosesAt, clock() + 8 * 3600_000) });
  }

  function stringField(value, max, label) {
    check(typeof value === 'string' && value.trim() && value.trim().length <= max, 400, `Confira o campo ${label}.`);
    return value.trim();
  }

  function videoAnswers(body) {
    check(body.checklist === true, 400, 'Confirme o checklist do vídeo.');
    let toolUses;
    if (body.toolUses !== undefined) {
      check(Array.isArray(body.toolUses) && body.toolUses.length > 0 &&
        body.toolUses.length <= AI_TOOLS.length + 1 &&
        new Set(body.toolUses.map(entry => entry?.tool)).size === body.toolUses.length,
        400, 'Selecione pelo menos uma ferramenta e descreva como ela foi usada.');
      toolUses = body.toolUses.map(entry => {
        const tool = entry?.tool;
        check(AI_TOOLS.includes(tool) || tool === OTHER_TOOL, 400, 'Selecione uma ferramenta válida.');
        const name = tool === OTHER_TOOL ? stringField(entry.name, 100, 'nome da outra ferramenta') : tool;
        return { tool, name, use:stringField(entry.use, 600, `uso de ${name}`) };
      });
    }
    const tools = toolUses ? toolUses.map(entry => `${entry.name} — ${entry.use}`).join('\n')
      : stringField(body.tools, 600, 'ferramentas de IA');
    return { tools, toolUses, choices:stringField(body.choices, 1600, 'escolhas criativas'), checklist:body.checklist };
  }

  function gradeSheet(body) {
    check(Array.isArray(body.scores) && body.scores.length === criteria.length &&
      body.scores.every(score => Number.isInteger(score) && score >= 1 && score <= 4),
      400, 'Selecione uma nota de 1 a 4 em cada critério.');
    const comment = String(body.comment || '').trim();
    check(comment.length <= 1600, 400, 'A observação aceita até 1.600 caracteres.');
    return { scores:body.scores, comment, savedAt:new Date(clock()).toISOString() };
  }

  function resultReview(id, name, sheet) {
    const average = sheet ? averageScores([sheet]) : null;
    return { id, name, savedAt:sheet?.savedAt || null, scores:sheet?.scores ?? average?.scores ?? null,
      totalPoints:average?.totalPoints ?? null, comment:sheet?.comment || '' };
  }

  function finalNotes(state, team) {
    check(teamIds.includes(team), 400, 'Trio inválido.');
    return reviewerIds.flatMap(id => {
      const comment = state.grades[`${id}:${team}`]?.comment?.trim();
      return comment ? [{ name:state.reviewers[id]?.name || `Parecerista ${id}`, comment }] : [];
    });
  }

  function rehearsalView(state, run) {
    const test = rehearsalScope(state,run);
    return { ...rehearsalTeamFor(run), presentation:presentationEnabled ? test.presentation || null : null,
      videos:missions.map(({ id,closesAt }) => {
        const saved = test.videos?.[id];
        return { id, ...(saved || {}), checklist:confirmedVideoChecklist(saved), open:!saved, closesAt };
      }),
    };
  }

  function assertRehearsalEnabled(state) {
    check(rehearsalEnabled(state), 403, 'O trio de teste está desativado.');
  }

  // Convites antigos e a ficha anterior correspondem ao primeiro parecerista.
  function rehearsalSheet(state, id, run) {
    const rehearsal = rehearsalScope(state,run);
    return rehearsal.sheets?.[id] ?? (id === '1' ? rehearsal.sheet : null);
  }
  const rehearsalReviewerName = id => `Parecerista de teste ${id}`;

  function rehearsalReviewerId(access) {
    const id = access.id ?? '1';
    check(reviewerIds.includes(id), 401, 'Acesso do parecerista de teste inválido.');
    return id;
  }

  function rehearsalReviewers(state, expires) {
    return reviewerIds.map(id => {
      const sheet = rehearsalSheet(state,id);
      return {
        id, name:rehearsalReviewerName(id), savedAt:sheet?.savedAt || null,
        ...(expires ? { link:ticket({ role:'rehearsal-reviewer', id, expires }) } : {}),
        scores:sheet?.scores ?? null,
      };
    });
  }

  function rehearsalAdminView(state) {
    if (!rehearsalEnabled(state)) return { rehearsalEnabled:false };
    const expires = clock() + 24 * 3600_000;
    const reviewers = rehearsalReviewers(state,expires);
    return {
      rehearsalEnabled:true,
      rehearsalAccess:ticket({ role:'rehearsal-invite', expires }),
      rehearsalReviewerAccess:reviewers[0].link,
      rehearsalReviewers:reviewers,
      rehearsalPreview:{ ...rehearsalView(state), driveFolder:teamDriveFolder(rehearsalTeam.id), sheet:rehearsalSheet(state,'1') || null },
    };
  }

  async function rehearse(action, token, body) {
    if (action === 'rehearsal-reviewer') {
      const access = readTicket(token,'rehearsal-reviewer');
      const { state } = await load(rehearsalEvent);
      assertRehearsalEnabled(state);
      const id = rehearsalReviewerId(access);
      return { missions, criteria, status:'aberta', presentationEnabled,
        name:access.run?.reviewer || rehearsalReviewerName(id), readOnly:false,
        teams:[{ ...rehearsalView(state,access.run), sheet:rehearsalSheet(state,id,access.run) || null }] };
    }
    if (action === 'rehearsal-save-grade') {
      const access = readTicket(token,'rehearsal-reviewer');
      const id = rehearsalReviewerId(access);
      check(body.team === rehearsalTeam.id, 400, 'Trio de teste inválido.');
      const sheet = gradeSheet(body);
      return update(state => {
        assertRehearsalEnabled(state);
        const rehearsal = rehearsalScope(state,access.run);
        (rehearsal.sheets ||= {})[id] = sheet;
        return { sheet };
      }, rehearsalEvent);
    }
    if (['rehearsal-access','rehearsal-login'].includes(action)) {
      const invite = readTicket(token,'rehearsal-invite');
      assertRehearsalEnabled((await load(rehearsalEvent)).state);
      const { members } = rehearsalTeamFor(invite.run);
      if (action === 'rehearsal-access') return { members };
      check(members.some(person => person.id === body.memberId), 400, 'Escolha um integrante do trio de teste.');
      check(Number(body.birthYear) === 2000, 401, 'Use o ano de teste 2000.');
      return { token:ticket({ role:'rehearsal-session', run:invite.run, memberId:body.memberId, nonce:randomUUID(), expires:Math.min(invite.expires,clock() + 8 * 3600_000) }) };
    }
    if (action === 'rehearsal-reserve-delivery' || action === 'rehearsal-release-delivery') {
      return manageDeliveryEdit(token,body,action === 'rehearsal-release-delivery',true);
    }
    const { person, run } = rehearsalSession(token);
    if (action === 'rehearsal-status') {
      const { state } = await load(rehearsalEvent);
      assertRehearsalEnabled(state);
      return { ...rehearsalView(state,run), missions, signedInMemberId:person.id, presentationEnabled, presentationOpen:presentationEnabled, presentationOpensAt,
        driveFolder:teamDriveFolder(rehearsalTeam.id) };
    }
    const presentation = action === 'rehearsal-submit-presentation';
    check(presentation || action === 'rehearsal-submit-video', 400, 'Ação inválida.');
    check(!presentation || presentationEnabled, 409, 'O envio da apresentação está fechado.');
    const mission = missions.find(item => item.id === body.missionId);
    check(presentation || mission, 400, 'Missão inválida.');
    const fields = presentation ? {} : videoAnswers(body);
    const driveUrl = presentation ? httpsLink(body.link) : driveFileUrl(body.videoUrl);
    const url = driveUrl || (!presentation && youtubeVideoUrl(body.videoUrl));
    const invalidLink = presentation ? 'Informe um link HTTPS para a apresentação.' : 'Cole o link do arquivo no Google Drive.';
    check(url, 400, invalidLink);
    return update(state => {
      readTicket(token,'rehearsal-session');
      assertRehearsalEnabled(state);
      const rehearsal = rehearsalScope(state,run);
      const videos = rehearsal.videos ||= {};
      const previous = presentation ? rehearsal.presentation : videos[mission.id];
      if (!presentation && previous) {
        check(driveUrl || previous.url === url, 400, invalidLink);
        check(previous.submittedBy === person.name && previous.url === url && previous.tools === fields.tools && previous.choices === fields.choices,
          409, 'O trio de teste já enviou esta missão.');
        return { unchanged:true, result:previous };
      }
      check(driveUrl, 400, invalidLink);
      const key = deliveryKey({ id:rehearsalTeam.id, version:'teste' },presentation ? presentationDelivery : mission.id);
      assertDeliveryEdit(rehearsal,key,token,body.editId);
      const saved = { ...fields,url,submittedBy:person.name,submittedAt:new Date(clock()).toISOString() };
      if (presentation) rehearsal.presentation = saved;
      else videos[mission.id] = saved;
      delete rehearsal.deliveryEdits[key];
      return saved;
    }, rehearsalEvent);
  }

  return async function imersao(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const send = (status, data) => res.status(status).json(data);
    if (req.method !== 'POST' && req.method !== 'GET') return send(405, { error:'Método inválido.' });
    if (!url || !key || secret.length < 32 || !adminKey ||
        !['homolog','producao'].includes(environment) || !['homolog','producao'].includes(rosterEnvironment)) {
      return send(503, { error:'O servidor da Imersão ainda precisa ser configurado.' });
    }
    const { action, token, team, reviewer, missionId } = req.body || {};
    const body = req.body || {};
    const mission = missions.find(item => item.id === missionId);
    try {
      if (req.method === 'GET') return await streamDriveVideo(req,res);
      if (action === 'rehearsal-play-video') {
        check(mission, 400, 'Missão inválida.');
        const access = readTicket(token,'rehearsal-reviewer');
        rehearsalReviewerId(access);
        const { state } = await load(rehearsalEvent);
        assertRehearsalEnabled(state);
        const video = rehearsalScope(state,access.run).videos?.[mission.id];
        check(video?.url, 404, 'O vídeo ainda não foi enviado.');
        return send(200, await prepareDrivePlayback(req,video,rehearsalTeam.id));
      }
      if (typeof action === 'string' && action.startsWith('rehearsal-')) return send(200, await rehearse(action,token,body));
      if (action === 'reserve-delivery' || action === 'release-delivery') {
        return send(200, await manageDeliveryEdit(token,body,action === 'release-delivery'));
      }
      if (action === 'admin-login') {
        check(equalSecret(body.password, adminKey), 401, 'Senha administrativa inválida.');
        return send(200, { token:ticket({ role:'admin', expires:clock() + 8 * 3600_000 }) });
      }
      if (action === 'final-results-login') {
        const expires = clock() + 8 * 3600_000;
        if (!body.shared && equalSecret(body.password,adminKey)) {
          return send(200, { token:ticket({ role:'admin',expires }), scope:'admin' });
        }
        const { state } = await load();
        const signingKey = resultsSigningKey(state);
        check(signingKey, 503, 'A senha de consulta do resultado ainda precisa ser configurada.');
        const password = body.password;
        check(typeof password === 'string' && password.length <= 128 &&
          !equalSecret(password,adminKey) && !equalSecret(password,env.SYSTEM_VIEWER_PASSWORD),
          401, 'Senha de acesso ao resultado inválida.');
        const configured = state.resultsAccess;
        const provided = configured ? passwordHash(password,configured.salt) : password;
        check(equalSecret(provided,signingKey), 401, 'Senha de acesso ao resultado inválida.');
        return send(200, { token:ticket({ role:'results-viewer',expires },signingKey), scope:'results' });
      }
      if (action === 'final-results' || action === 'reviewer-final-results') {
        const { state } = await load();
        if (action === 'reviewer-final-results') {
          access(state,'reviewer',token);
          if (!juryResultsReady(state)) return send(403, {
            error:'O resultado será liberado quando todos os pareceristas concluírem as avaliações dos cinco TRIOS.',
            preview:{ criteria, teamCount:teamIds.length },
          });
        } else requireResultsViewer(state,token);
        return send(200, await finalResults(state,{ includeRegistration:action === 'final-results' }));
      }
      if (action === 'final-results-notes') {
        const { state } = await load();
        requireResultsViewer(state,token);
        return send(200, { reviews:finalNotes(state,team) });
      }
      if (action === 'final-results-videos') {
        const { state } = await load();
        if (body.role === 'admin') readTicket(token,'admin');
        else requireResultsVideoAccess(state,token);
        check(teamIds.includes(team), 400, 'Trio inválido.');
        return send(200, { videos:missions.map(({ id,title }) => ({
          id, title, available:Boolean(state.submissions[`${team}:${id}`]),
        })) });
      }
      if (typeof action === 'string' && action.startsWith('admin-')) {
        readTicket(token, 'admin');
        if (action === 'admin-status') {
          const [{ state }, { state:test }] = await Promise.all([load(),load(rehearsalEvent)]);
          return send(200, { ...adminView(state), ...rehearsalAdminView(test) });
        }
        if (action === 'admin-results-password') {
          const password = stringField(body.password,128,'senha de consulta');
          check(!equalSecret(password,adminKey) && !equalSecret(password,env.SYSTEM_VIEWER_PASSWORD),
            400, 'Use uma senha exclusiva para a consulta do resultado.');
          const salt = randomUUID();
          const digest = passwordHash(password,salt);
          return send(200, await update(state => {
            const previous = state.resultsAccess;
            if (previous && equalSecret(passwordHash(password,previous.salt),previous.digest)) {
              return { unchanged:true, result:{ configured:true } };
            }
            state.resultsAccess = { salt,digest };
            return { configured:true };
          }));
        }
        if (action === 'admin-observer-link') {
          const name = stringField(body.name,120,'nome do observador');
          const email = stringField(body.email,254,'e-mail do observador').toLowerCase();
          check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 400, 'Informe um e-mail válido.');
          check(clock() < accessClosesAt, 409, 'O acesso à Imersão foi encerrado.');
          const version = randomUUID();
          return send(200, await update(state => {
            state.observers[email] = { ...state.observers[email], name, version };
            return { name, expires:accessClosesAt, token:accessLink('observer',email,version) };
          }));
        }
        if (action === 'admin-observer-password') {
          const email = stringField(body.email,254,'e-mail do observador').toLowerCase();
          const password = stringField(body.password,128,'senha do observador');
          const salt = randomUUID();
          const digest = passwordHash(password,salt);
          const passwordVersion = randomUUID();
          return send(200, await update(state => {
            const observer = state.observers[email];
            check(observer?.version, 404, 'Observador não encontrado.');
            Object.assign(observer,{ salt,passwordHash:digest,passwordVersion });
            delete observer.passwordFailures;
            return { name:observer.name, expires:accessClosesAt, token:accessLink('observer',email,observer.version) };
          }));
        }
        if (action === 'admin-team-deliveries') {
          const isTestTeam = team === rehearsalTeam.id;
          check(isTestTeam || teamIds.includes(team), 400, 'Trio inválido.');
          const { state } = await load(isTestTeam ? rehearsalEvent : event);
          if (isTestTeam) assertRehearsalEnabled(state);
          const details = isTestTeam ? rehearsalView(state) : {
            id:team, members:state.teams[team]?.members || [],
            videos:videoViews(state,team), presentation:presentationView(state,team),
          };
          return send(200, { ...details, presentationEnabled, driveFolder:teamDriveFolder(team),
            missions:isTestTeam ? missions : missions.map(mission => scheduledMission(state,mission)) });
        }
        if (action === 'admin-rehearsal-pair') {
          const student = stringField(body.student,80,'nome de quem envia');
          const reviewerName = stringField(body.reviewerName,80,'nome de quem avalia');
          assertRehearsalEnabled((await load(rehearsalEvent)).state);
          const run = { id:randomUUID(), student, reviewer:reviewerName };
          const expires = clock() + 72 * 3600_000;
          return send(200, { runId:run.id, expires,
            studentToken:ticket({ role:'rehearsal-invite', run, expires }),
            reviewerToken:ticket({ role:'rehearsal-reviewer', run, id:'1', expires }),
          });
        }
        if (action === 'admin-rehearsal') {
          check(typeof body.enabled === 'boolean', 400, 'Escolha ativar ou desativar o trio de teste.');
          return send(200, await update(state => {
            const test = state.rehearsal ||= {};
            if (rehearsalEnabled(state) === body.enabled) return { unchanged:true, result:rehearsalAdminView(state) };
            test.enabled = body.enabled;
            if (!test.enabled) {
              delete test.deliveryEdits;
              for (const run of Object.values(test.runs || {})) delete run.deliveryEdits;
            }
            return rehearsalAdminView(state);
          }, rehearsalEvent));
        }
        if (action === 'admin-final-results') {
          if (body.shared === true) return send(200, await finalResults((await load()).state,{ includeRegistration:true }));
          const [{ state }, { state:test }] = await Promise.all([load(),load(rehearsalEvent)]);
          const testEnabled = rehearsalEnabled(test);
          const testReviewers = testEnabled ? reviewerIds.map(id => resultReview(id,rehearsalReviewerName(id),rehearsalSheet(test,id))) : [];
          const testSheets = testEnabled ? reviewerIds.map(id => rehearsalSheet(test,id)).filter(Boolean) : [];
          const hasTestVideo = testEnabled && rehearsalView(test).videos.some(video => video.submittedAt);
          return send(200, { ...await finalResults(state,{ includeDraft:true, includeRegistration:true }),
            rehearsal:testSheets.length ? averageScores(testSheets) : null,
            rehearsalTeam:testEnabled ? { ...rehearsalTeam, done:testSheets.length, reviewerCount:reviewerIds.length, hasVideo:hasTestVideo } : null,
            rehearsalReviewers:testReviewers,
          });
        }
        if (action === 'admin-final-notes') {
          const { state } = await load();
          return send(200, { reviews:finalNotes(state,team) });
        }
        if (action === 'admin-declare-champion') {
          check(teamIds.includes(team), 400, 'Trio inválido.');
          return send(200, await update(state => {
            check(juryResultsReady(state), 409, 'A declaração do campeão exige as 30 avaliações concluídas.');
            const result = { championTeamId:team };
            if (state.championTeamId === team) return { unchanged:true, result };
            state.championTeamId = team;
            return result;
          }));
        }
        if (action === 'admin-finalists') {
          const roster = await finalists();
          return send(200, { finalists:roster, proposal:proposedTeams(roster) });
        }
        if (action === 'admin-preview-profile') {
          const person = (await finalists()).find(member => member.id === body.memberId);
          check(person, 404, 'Integrante não encontrado no grupo de finalistas.');
          return send(200, { profile:await reviewerProfile(person) });
        }
        if (action === 'admin-teams') {
          const roster = new Map((await finalists()).map(person => [person.id, person]));
          const assignments = body.assignments;
          check(Array.isArray(assignments) && assignments.length === 5 &&
            assignments.every(ids => Array.isArray(ids) && ids.length === 3), 400, 'Monte cinco trios com três pessoas cada.');
          const all = assignments.flat();
          check(new Set(all).size === 15 && all.every(id => roster.has(id)), 400, 'Distribua os 15 finalistas, sem repetir nomes.');
          return send(200, await update(state => {
            check(state.status === 'preparacao' && !Object.keys(state.submissions).length &&
              !Object.keys(state.presentations).length, 409, 'A composição está bloqueada porque a Imersão já recebeu entregas.');
            state.teams = Object.fromEntries(teamIds.map((id, i) => [id, {
              members:assignments[i].map(key => roster.get(key)),
              version:assignments[i].every(key => state.teams[id]?.members.some(person => person.id === key))
                ? state.teams[id].version : randomUUID(),
            }]));
            return adminView(state);
          }));
        }
        if (action === 'admin-reviewer') {
          check(reviewerIds.includes(reviewer), 400, 'Parecerista inválido.');
          const name = stringField(body.name, 120, 'nome');
          check(body.position == null || (typeof body.position === 'string' && body.position.trim().length <= 160),
            400, 'Confira o campo cargo.');
          return send(200, await update(state => {
            check(state.status !== 'encerrada', 409, 'A banca já foi encerrada.');
            check(!teamIds.some(id => state.grades[`${reviewer}:${id}`]), 409, 'Este parecerista já tem notas registradas.');
            const existing = state.reviewers[reviewer];
            state.reviewers[reviewer] = {
              name, position:body.position?.trim() ?? existing?.position ?? '',
              version:existing?.name === name ? existing.version : randomUUID(),
            };
            return adminView(state);
          }));
        }
        if (action === 'admin-materials') {
          check(mission, 400, 'Missão inválida.');
          const briefing = stringField(body.briefing, 6000, 'briefing');
          check(body.asset == null || typeof body.asset === 'string', 400, 'Informe um link HTTPS para os materiais.');
          const asset = body.asset?.trim() ? httpsLink(body.asset.trim()) : '';
          check(asset !== null, 400, 'Informe um link HTTPS para os materiais.');
          return send(200, await update(state => {
            state.materials[mission.id] = { briefing, asset };
            return adminView(state);
          }));
        }
        if (action === 'admin-stage-schedule') {
          check(mission || missionId === presentationDelivery, 400, 'Etapa inválida.');
          const opensAt = brasiliaScheduleTime(body.opensAt);
          const closesAt = mission ? brasiliaScheduleTime(body.closesAt) : null;
          check(!closesAt || Date.parse(closesAt) > Date.parse(opensAt), 400, 'O prazo de entrega deve ser posterior à liberação.');
          check(Date.parse(opensAt) < accessClosesAt && (!closesAt || Date.parse(closesAt) <= accessClosesAt),
            400, 'Escolha horários dentro do período de acesso dos participantes, até 21/12 às 00h.');
          return send(200, await update(state => {
            check(state.status === 'preparacao' || (mission && state.status === 'aberta'),
              409, 'A edição dos horários desta etapa está bloqueada.');
            (state.schedule ||= {})[missionId] = closesAt ? { opensAt,closesAt } : { opensAt };
            return adminView(state);
          }));
        }
        if (action === 'admin-reopen-delivery') {
          check(teamIds.includes(team) && mission, 400, 'Trio ou missão inválida.');
          return send(200, await update(state => {
            check(state.status !== 'encerrada' && state.teams[team], 409, 'Envio indisponível após o encerramento da banca.');
            check(clock() >= Date.parse(scheduledMission(state,mission).opensAt), 409, 'A missão ainda não foi aberta.');
            state.overrides[`${team}:${mission.id}`] = new Date(clock() + 30 * 60_000).toISOString();
            return adminView(state);
          }));
        }
        if (action === 'admin-banca') {
          check(typeof body.open === 'boolean', 400, 'Escolha abrir ou encerrar a banca.');
          return send(200, await update(state => {
            if (body.open === true) {
              check(state.status === 'preparacao' && body.rulesConfirmed === true, 409, 'Confirme as regras de apuração antes de abrir a banca.');
              check(reviewerIds.every(id => state.reviewers[id]?.version) &&
                teamIds.every(id => state.teams[id]?.members?.length),
                409, 'Cadastre os seis pareceristas e monte os cinco trios antes de abrir a banca.');
              state.status = 'aberta';
            } else {
              check(state.status === 'aberta' && juryResultsReady(state), 409, 'A banca só pode ser encerrada após as 30 fichas.');
              state.status = 'encerrada';
            }
            return adminView(state);
          }));
        }
      }
      const { state } = await load();
      if (action === 'team-access') {
        if (token) return send(200, { members:state.teams[access(state, 'team', token)].members });
        const members = sharedAccessMembers(state).map(({ choice,person,id }) => ({ id:choice, name:person.name, team:id }));
        return send(200, { members:members.sort((a,b) => Number(a.team) - Number(b.team) || a.name.localeCompare(b.name,'pt-BR')) });
      }
      if (action === 'team-login') {
        const session = await identifyMember(state, token, body.memberId, Number(body.birthYear));
        return send(200, { token:session });
      }
      if (action === 'team-status') {
        const { id,person } = teamSession(state, token);
        const now = clock();
        const videos = videoViews(state, id);
        const availableMissions = releasedMissions(state, now, videos);
        return send(200, {
          role:'team', id, members:state.teams[id].members, signedInAs:person.name, signedInMemberId:person.id, serverTime:now,
          missions:availableMissions,
          videos:videos.map((video, index) => availableMissions[index].locked ? null : video),
          presentationEnabled, presentation:presentationEnabled ? presentationView(state,id) : null, driveFolder:teamDriveFolder(id),
          presentationOpensAt:scheduledPresentation(state),
          presentationOpen:presentationIsOpen(state, now),
        });
      }
      if (action === 'submit-presentation') {
        const url = httpsLink(body.link);
        check(url, 400, 'Informe um link HTTPS para a apresentação.');
        return send(200, await update(current => {
          const team = teamSession(current,token);
          const now = clock();
          check(presentationIsOpen(current, now), 409, 'O envio da apresentação está fechado.');
          const key = deliveryKey(team,presentationDelivery);
          assertDeliveryEdit(current,key,token,body.editId);
          current.presentations[team.id] = { url, submittedAt:new Date(now).toISOString(), memberId:team.person.id };
          delete current.deliveryEdits[key];
          return presentationView(current,team.id);
        }));
      }
      if (action === 'upload-ticket' || action === 'submit-video') {
        const session = teamSession(state,token);
        const { id,person } = session;
        check(mission, 400, 'Missão inválida.');
        const cell = `${id}:${mission.id}`;
        const key = deliveryKey(session,mission.id);
        if (action === 'upload-ticket') {
          check(deliveryIsOpen(state, id, mission, clock()), 409, 'O envio desta missão está fechado ou já foi registrado.');
          assertDeliveryEdit(state,key,token,body.editId);
          check(Number.isInteger(body.bytes) && body.bytes > 0 && body.bytes <= maxBytes, 400, 'Selecione um MP4 de até 50 MB.');
          const path = `${environment}/${id}/${mission.id}/${randomUUID()}.mp4`;
          const signed = await upstream(`/storage/v1/object/upload/sign/${bucket}/${path}`, { method:'POST', body:'{}' });
          return send(200, {
            uploadUrl:`${storage}${signed.url}`,
            receipt:ticket({ role:'upload', id, memberId:person.id, mission:mission.id, path, bytes:body.bytes, version:state.teams[id].version, expires:clock() + 2 * 3600_000 }),
          });
        }
        const answers = videoAnswers(body);
        const { tools,choices } = answers;
        let source;
        let upload;
        let driveUrl;
        if (body.receipt) {
          upload = readTicket(body.receipt, 'upload');
          check(upload.id === id && upload.memberId === person.id && upload.mission === mission.id &&
            upload.version === state.teams[id].version, 403, 'O arquivo pertence a outro envio.');
          source = { path:upload.path };
        } else {
          driveUrl = driveFileUrl(body.videoUrl);
          const videoUrl = driveUrl || youtubeVideoUrl(body.videoUrl);
          check(videoUrl, 400, 'Cole o link do arquivo no Google Drive.');
          source = { url:videoUrl };
        }
        const alreadySaved = previous => previous?.memberId === person.id && (upload ? previous.path === source.path :
          previous.url === source.url && previous.tools === tools && previous.choices === choices);
        const previous = state.submissions[cell];
        if (alreadySaved(previous)) return send(200, { submittedAt:previous.submittedAt });
        check(upload || driveUrl, 400, 'Cole o link do arquivo no Google Drive.');
        check(deliveryIsOpen(state, id, mission, clock()), 409, 'O prazo de envio terminou.');
        if (upload) {
          const file = await upstream(`/storage/v1/object/info/authenticated/${bucket}/${upload.path}`);
          check(Number(file.size ?? file.metadata?.size) === upload.bytes &&
            (file.contentType ?? file.metadata?.mimetype) === 'video/mp4', 400, 'O arquivo recebido não corresponde ao MP4 selecionado.');
        }
        return send(200, await update(current => {
          teamSession(current, token);
          const previous = current.submissions[cell];
          if (alreadySaved(previous)) return { unchanged:true, result:{ submittedAt:previous.submittedAt } };
          check(deliveryIsOpen(current, id, mission, clock()), 409, 'O envio fechou ou outra pessoa do trio já enviou.');
          assertDeliveryEdit(current,key,token,body.editId);
          const submittedAt = new Date(clock()).toISOString();
          current.submissions[cell] = {
            ...source, ...answers, submittedAt, memberId:person.id,
            previousPaths:[...(previous?.previousPaths || []), ...(previous?.path ? [previous.path] : [])],
            previousUrls:[...(previous?.previousUrls || []), ...(previous?.url ? [previous.url] : [])],
          };
          delete current.overrides[cell];
          delete current.deliveryEdits[key];
          return { submittedAt };
        }));
      }
      if (action === 'observer-login') {
        let inviteToken = token;
        if (!inviteToken && typeof body.visitorCode === 'string') {
          const visitor = state.observers[visitorObserverId];
          check(visitor?.version && visitor.passwordHash, 401, 'Acesso de visitante indisponível.');
          inviteToken = accessLink('observer',visitorObserverId,visitor.version);
          check(equalSecret(body.visitorCode,inviteToken.split('.')[1].slice(0,24)), 401, 'Link de visitante inválido.');
        }
        const invite = readTicket(inviteToken,'observer');
        const observer = observerAccount(state,invite);
        check(observer.passwordHash, 401, 'Este link está indisponível para acesso por senha.');
        const password = stringField(body.password,128,'senha do observador');
        const failures = observer.passwordFailures;
        check(!(failures?.expires > clock() && failures.count >= maxFailedLogins), 429, 'Muitas tentativas. Aguarde 15 minutos.');
        const valid = equalSecret(passwordHash(password,observer.salt),observer.passwordHash);
        const authenticated = await update(current => {
          const account = observerAccount(current,invite);
          check(account.passwordVersion === observer.passwordVersion, 401, 'A senha mudou. Tente novamente.');
          const now = clock();
          const attempts = account.passwordFailures?.expires > now ? account.passwordFailures : { count:0, expires:now + loginWindowMs };
          check(attempts.count < maxFailedLogins, 429, 'Muitas tentativas. Aguarde 15 minutos.');
          if (!valid) {
            account.passwordFailures = { ...attempts, count:attempts.count + 1 };
            return false;
          }
          if (!account.passwordFailures) return { unchanged:true, result:true };
          delete account.passwordFailures;
          return true;
        });
        check(authenticated, 401, 'Senha de observador inválida.');
        return send(200, { token:ticket({
          role:'observer-session', id:invite.id, version:invite.version, passwordVersion:observer.passwordVersion,
          expires:Math.min(invite.expires,clock() + 8 * 3600_000),
        }) });
      }
      if (action === 'observer-status') {
        const { observer } = observerAccess(state, token);
        return send(200, { role:'observer', readOnly:true, name:observer.name, status:state.status, criteria, presentationEnabled,
          missions:missions.map(({ id,title }) => ({ id,title })),
          teams:teamIds.filter(id => state.teams[id]?.members?.length).map(id => ({
            id, members:state.teams[id].members.map(({ id,name }) => ({ id,name })),
            videos:videoViews(state,id).map(({ id,submittedAt,tools,toolUses,choices,checklist }) =>
              ({ id,submittedAt,tools,toolUses,choices,checklist })),
            presentation:presentationEnabled ? presentationView(state,id) : null,
          })),
        });
      }
      if (action === 'reviewer-profile' || action === 'observer-profile') {
        let visitor = false;
        if (action === 'observer-profile') {
          const { session } = observerAccess(state, token);
          visitor = session.id === visitorObserverId && session.role === 'observer-session';
        } else access(state, 'reviewer', token);
        check(visitor || state.status !== 'preparacao', 403, 'Os perfis ficam disponíveis quando a banca abrir.');
        const person = state.teams[team]?.members.find(member => member.id === body.memberId);
        check(person, 404, 'Integrante não encontrado neste trio.');
        return send(200, { profile:await reviewerProfile(person) });
      }
      if (action === 'finalist-portraits') {
        const resultsViewer = body.role === 'results-viewer';
        if (body.role === 'admin') readTicket(token, 'admin');
        else if (body.role === 'observer') observerAccess(state, token);
        else if (resultsViewer) requireResultsViewer(state,token);
        else {
          access(state, 'reviewer', token);
          check(state.status !== 'preparacao', 403, 'Os retratos ficam disponíveis quando a banca abrir.');
        }
        const crops = Object.fromEntries(teamIds.flatMap(id => (state.teams[id]?.members || [])
          .filter(member => finalistPortraits.has(member.id))
          .map(member => [member.id, finalistPortraits.get(member.id)])));
        if (!Object.keys(crops).length || !driveMedia) return send(200, { crops:{} });
        const image = await loadPortraitImage(req);
        return send(200, { image, width:1600, height:893, ...(resultsViewer ? {} : { crops }) });
      }
      if (action === 'reviewer-status' || action === 'save-grade') {
        const id = access(state, 'reviewer', token);
        if (action === 'reviewer-status') {
          const visibleMissions = state.status === 'preparacao' ? releasedMissions(state,clock())
            : missions.map(mission => scheduledMission(state,mission));
          return send(200, { role:'reviewer', name:state.reviewers[id].name, status:state.status, missions:visibleMissions, criteria, presentationEnabled,
            resultsAvailable:juryResultsReady(state),
            teams:state.status === 'preparacao' ? [] : teamIds.map(team => ({
              id:team, members:state.teams[team].members,
              videos:videoViews(state, team), presentation:presentationEnabled ? presentationView(state,team) : null,
              sheet:state.grades[`${id}:${team}`] || null,
            })),
          });
        }
        check(teamIds.includes(team), 400, 'Trio inválido.');
        const sheet = gradeSheet(body);
        return send(200, await update(current => {
          access(current, 'reviewer', token);
          check(current.status === 'aberta', 409, 'A banca não está recebendo avaliações.');
          current.grades[`${id}:${team}`] = sheet;
          return { sheet, resultsAvailable:juryResultsReady(current) };
        }));
      }
      if (action === 'play-video') {
        const isTestTeam = team === rehearsalTeam.id;
        check((isTestTeam || teamIds.includes(team)) && mission, 400, 'Trio ou missão inválida.');
        if (isTestTeam || body.role === 'admin') readTicket(token, 'admin');
        else if (body.role === 'results-viewer') requireResultsVideoAccess(state,token);
        else if (body.role === 'team') {
          check(teamSession(state, token).id === team, 403, 'Acesso restrito ao seu trio.');
          check(state.submissions[`${team}:${mission.id}`] || clock() >= Date.parse(scheduledMission(state,mission).opensAt),
            409, 'A missão ainda não foi aberta.');
        }
        else if (body.role === 'observer') {
          observerAccess(state, token);
          check(clock() >= Date.parse(scheduledMission(state,mission).opensAt), 403, 'A missão ainda não foi aberta.');
        }
        else {
          access(state, 'reviewer', token);
          check(state.status !== 'preparacao', 403, 'Os vídeos ficarão disponíveis quando a banca abrir.');
        }
        let video = state.submissions[`${team}:${mission.id}`];
        if (isTestTeam) {
          const { state:test } = await load(rehearsalEvent);
          assertRehearsalEnabled(test);
          video = rehearsalScope(test).videos?.[mission.id];
        }
        check(video, 404, 'O vídeo ainda não foi enviado.');
        if ((body.inline || ['observer','results-viewer'].includes(body.role)) && driveFileUrl(video.url)) {
          return send(200, await prepareDrivePlayback(req,video,team));
        }
        if (video.url) return send(200, { url:video.url });
        const signed = await upstream(`/storage/v1/object/sign/${bucket}/${video.path}`, {
          method:'POST', body:JSON.stringify({ expiresIn:1800 }),
        });
        return send(200, { url:`${storage}${signed.signedURL}` });
      }
      return send(400, { error:'Ação inválida.' });
    } catch (error) {
      if (res.headersSent || res.destroyed) return res.destroy();
      if (error instanceof RequestError) return send(error.status, { error:error.message });
      console.error('Imersão: erro na operação', error.name);
      return send(500, { error:'Não foi possível concluir a operação. Tente novamente.' });
    }
  };
}

module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
