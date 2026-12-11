import assert from 'node:assert/strict';
import { test } from 'node:test';
import imersao from '../api/imersao.js';

test('Imersão: trios, entregas privadas, fichas concorrentes e apuração', async () => {
  let now = Date.parse('2026-12-15T10:30:00-03:00');
  let row = { revision:0, state:{} };
  const objects = new Map();
  const roster = Array.from({ length:15 }, (_, i) => ({
    id_curto:String(i + 1), lider:`Finalista de teste ${i + 1}`, instituicao:'Universidade fictícia',
    curso:'Design', raw_json:{ periodo:'4º' },
  }));
  const db = async (address, options) => {
    const url = new URL(address);
    if (url.pathname.endsWith('/configuracoes_sistema')) {
      assert.equal(url.searchParams.get('id'), 'eq.homolog');
      return Response.json([{ finalistas_selecionados:roster.map(r => 'MARATONA-' + r.id_curto) }]);
    }
    if (url.pathname.endsWith('/inscricoes')) {
      assert.equal(url.searchParams.get('environment'), 'eq.homolog');
      return Response.json(roster);
    }
    if (url.pathname.endsWith('/workshop_respostas')) {
      return Response.json([{ atividade:'fase2', respostas:{ link:'https://example.test/prototipo' }, workshop_participantes:{ inscricao_id_externo:'1' } }]);
    }
    if (url.pathname.includes('/object/upload/sign/')) {
      objects.set(url.pathname.split('/sign/')[1], null);
      return Response.json({ url:url.pathname.replace('/storage/v1', '') + '?token=upload' });
    }
    if (url.pathname.includes('/object/info/authenticated/')) {
      const info = objects.get(url.pathname.split('/authenticated/')[1]);
      return info ? Response.json(info) : new Response(null, { status:404 });
    }
    if (url.pathname.includes('/object/sign/')) {
      const name = url.pathname.split('/sign/')[1];
      return Response.json({ signedURL:`/object/sign/${name}?token=player` });
    }
    assert.equal(url.pathname, '/rest/v1/imersao_2026');
    assert.equal(url.searchParams.get('environment'), 'eq.producao');
    if (options.method !== 'PATCH') return Response.json([row]);
    if (url.searchParams.get('revision') !== `eq.${row.revision}`) return Response.json([]);
    row = JSON.parse(options.body);
    return Response.json([{ revision:row.revision }]);
  };
  const password = 'qaSenha';
  const handler = imersao.makeHandler({
    SUPABASE_URL:'https://example.test', SUPABASE_SECRET_KEY:'sb_secret_example',
    IMERSAO_ADMIN_KEY:password, IMERSAO_SESSION_SECRET:'segredo-de-teste-exclusivo-de-integracao',
    IMERSAO_ENVIRONMENT:'producao', IMERSAO_ROSTER_ENVIRONMENT:'homolog',
  }, db, () => now);

  async function call(action, fields, expected = 200) {
    let status;
    let data;
    await handler({ method:'POST', body:{ ...fields, action } }, {
      setHeader() {}, status(code) { status = code; return this; },
      json(result) { data = result; },
    });
    assert.equal(status, expected, `${action}: ${JSON.stringify(data)}`);
    return data;
  }

  await call('admin-status', {}, 401);
  await call('admin-login', { password:'errada' }, 401);
  let { token } = await call('admin-login', { password });
  const admin = fields => ({ ...fields, token });
  assert.equal((await call('admin-finalists', admin())).finalists.length, 15);
  const ids = roster.map(r => r.id_curto);
  const assignments = Array.from({ length:5 }, (_, i) => ids.slice(i * 3, i * 3 + 3));
  await call('admin-teams', admin({ assignments:[...assignments.slice(0,4), assignments[0]] }), 400);
  const { teams } = await call('admin-teams', admin({ assignments }));
  for (const reviewer of ['1','2','3','4','5','6']) {
    await call('admin-reviewer', admin({ reviewer, name:`Parecerista ${reviewer}` }));
  }
  const beforeRole = (await call('admin-status', admin())).reviewers[5].link;
  const withRole = await call('admin-reviewer', admin({ reviewer:'6', name:'Parecerista 6', position:'Direção de criação' }));
  assert.equal(withRole.reviewers[5].position, 'Direção de criação');
  assert.equal(withRole.reviewers[5].link, beforeRole);
  const { reviewers } = await call('admin-status', admin());
  assert.deepEqual((await call('reviewer-status', { token:reviewers[0].link })).teams, []);
  await call('admin-banca', admin({ open:true, rulesConfirmed:true }), 409);
  await call('upload-ticket', { token:teams[0].link, bytes:2048, missionId:'spin-off' }, 409);
  await call('admin-materials', admin({
    missionId:'spin-off', briefing:'Briefing reservado', asset:'https://example.test/acervo',
  }));
  await call('admin-reopen-delivery', admin({ team:'1', missionId:'spin-off' }), 409);
  const firstDay = await call('team-status', { token:teams[0].link });
  assert.equal(firstDay.missions[0].title, 'Campanha');
  assert.deepEqual(firstDay.missions.slice(1).map(mission => mission.title), ['Missão 2', 'Missão 3']);
  assert.deepEqual(firstDay.videos.slice(1), [null,null]);
  assert.doesNotMatch(JSON.stringify(firstDay), /spin-off|novos-formatos|Briefing reservado|narrativa inédita/);
  assert.equal(firstDay.presentationOpen,true);
  await call('submit-presentation', { token:teams[0].link, link:'http://example.test/apresentacao' }, 400);
  await call('submit-presentation', { token:teams[0].link, link:'https://example.test/apresentacao' });
  assert.equal((await call('team-status',{ token:teams[0].link })).presentation.url, 'https://example.test/apresentacao');
  assert.equal((await call('team-status',{ token:teams[1].link })).presentation, null);
  const missions = ['campanha','spin-off','novos-formatos'];

  for (const [index, missionId] of missions.entries()) {
    now = Date.parse(`2026-12-${index + 15}T10:30:00-03:00`);
    if (missionId === 'spin-off') {
      const view = await call('team-status', { token:teams[0].link });
      assert.equal(view.missions[index].title, 'Spin-off');
      assert.equal(view.videos[index].materials.briefing, 'Briefing reservado');
    }
    for (const team of teams) {
      const data = { token:team.link, missionId };
      const fields = { ...data, checklist:true, choices:'Decisão de teste' };
      if (team.id === '1' && missionId === 'campanha') {
        const { uploadUrl, receipt } = await call('upload-ticket', { ...data, bytes:2048 });
        const path = new URL(uploadUrl).pathname.split('/sign/')[1];
        objects.set(path, { size:2048, contentType:'video/mp4' });
        fields.receipt = receipt;
        fields.tools = 'Ferramenta de teste';
      } else {
        fields.toolUses = [
          { tool:'ChatGPT', use:'Rascunho de roteiro' },
          { tool:'Outra ferramenta', name:'Editor local', use:'Montagem' },
        ];
        fields.videoUrl = 'https://youtu.be/abcdef12345?si=exemplo';
        await call('submit-video', { ...fields, videoUrl:'https://example.test/watch?v=abcdef12345' }, 400);
        await call('submit-video', { ...fields, toolUses:[{ tool:'ChatGPT', use:' ' }] }, 400);
      }
      const { submittedAt } = await call('submit-video', fields);
      assert.equal((await call('submit-video', fields)).submittedAt, submittedAt);
      await call('play-video', { token:teams[(Number(team.id) % 5)].link, role:'team', team:team.id, missionId }, 403);
    }
  }

  now = Date.parse('2026-12-18T10:30:00-03:00');
  ({ token } = await call('admin-login', { password }));
  await call('admin-banca', admin({ open:true }), 409);
  await call('admin-banca', admin({ open:true, rulesConfirmed:true }));
  await call('save-grade', { token:reviewers[0].link, team:'1', points:[56,0,0,0,0] }, 400);
  await call('admin-banca', admin({ open:false }), 409);
  const play = await call('play-video', { token:reviewers[0].link, role:'reviewer', team:'1', missionId:'campanha' });
  assert.match(play.url, /token=player$/);
  const youtube = await call('play-video', { token:reviewers[0].link, role:'reviewer', team:'2', missionId:'campanha' });
  assert.equal(youtube.url, 'https://www.youtube.com/watch?v=abcdef12345');
  for (const team of teams) {
    const points = team.id === '1' ? [48,20,15,5,5] : team.id === '2' ? [50,18,15,5,5] : [40,17,13,4,4];
    await Promise.all(reviewers.map(reviewer => call('save-grade', { token:reviewer.link, team:team.id, points })));
  }
  const result = await call('admin-banca', admin({ open:false }));
  assert.equal(result.status, 'encerrada');
  assert.deepEqual(result.results.map(r => r.done), [6,6,6,6,6]);
  assert.equal(result.results[0].id, '2');
  assert.equal(result.results[0].total / 6, 93);
  const view = await call('reviewer-status', { token:reviewers[0].link });
  assert.equal(view.teams[0].videos.length, 3);
  assert.equal(view.teams[0].presentation.url, 'https://example.test/apresentacao');
  assert.equal(view.teams[0].members[0].profile.course, 'Design');
  assert.equal(view.teams[0].members[0].profile.period, '4º');
  assert.equal(view.teams[0].members[0].profile.prototype, 'https://example.test/prototipo');
  assert.equal(view.teams[0].sheet.points[0], 48);
  assert.deepEqual(view.teams[1].videos[0].toolUses.map(({name,use}) => [name,use]), [
    ['ChatGPT','Rascunho de roteiro'],['Editor local','Montagem'],
  ]);
  assert.equal('results' in view, false);
  await call('save-grade', { token:reviewers[0].link, team:'1', points:[0,0,0,0,0] }, 409);
  await call('submit-presentation', { token:teams[0].link, link:'https://example.test/nova' }, 409);
});
