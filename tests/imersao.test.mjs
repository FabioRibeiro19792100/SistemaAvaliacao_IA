import assert from 'node:assert/strict';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import imersao from '../api/imersao.js';
import youtubeVideoId from '../imersao-youtube.js';
import driveFileUrl from '../imersao-drive.js';

test('Extrai o ID dos links aceitos para o player da Imersão', () => {
  const id = 'abcdef12345';
  for (const url of [
    `https://www.youtube.com/watch?v=${id}&t=10`, `https://youtu.be/${id}?si=teste`,
    `https://m.youtube.com/shorts/${id}`, `https://www.youtube.com/live/${id}`,
    `https://www.youtube.com/embed/${id}`, `https://www.youtube-nocookie.com/embed/${id}`,
  ]) assert.equal(youtubeVideoId(url),id);
  for (const url of [
    `https://youtube.com.example.test/watch?v=${id}`, `https://example.test/shorts/${id}`,
    `https://alguem@youtube.com/watch?v=${id}`, 'https://youtu.be/curto',
  ]) assert.equal(youtubeVideoId(url),null);
});

test('Normaliza links de arquivos do Drive para entrega na Imersão', () => {
  const url = 'https://drive.google.com/file/d/ArquivoDeTeste-1/view';
  assert.equal(driveFileUrl(`${url}?usp=sharing`), url);
  assert.equal(driveFileUrl('https://drive.google.com/open?id=ArquivoDeTeste-1&resourcekey=0-chave'), `${url}?resourcekey=0-chave`);
  for (const value of ['https://drive.google.com/drive/folders/PastaDeTeste-1',
    'https://drive.google.com.example.test/file/d/ArquivoDeTeste-1/view', 'https://youtu.be/abcdef12345']) {
    assert.equal(driveFileUrl(value), null);
  }
});

test('Imersão: trios, entregas privadas, fichas concorrentes e apuração', async () => {
  let now = Date.parse('2026-12-15T10:30:00-03:00');
  let row = { revision:0, state:{} };
  let rehearsalRow = { revision:0, state:{ materials:{ preserved:true } } };
  const objects = new Map();
  let driveFolder = 'PastaTrioTeste2';
  const portraitFileId = 'ArquivoDeRetratos-Teste';
  const portraitFixture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64');
  const portraitChecksum = createHash('sha256').update(portraitFixture).digest('hex');
  let portraitDownloads = 0;
  const expandedName = 'Finalista Alice de Teste';
  const roster = Array.from({ length:15 }, (_, i) => ({
    id_curto:String(i + 1), lider:i === 0 ? 'Finalista A. de Teste' : `Finalista de teste ${i + 1}`, instituicao:'Universidade fictícia',
    curso:'Design', uf:'SP', lider_email:`finalista${i + 1}@example.test`, video_url:'https://example.test/inscricao.mp4', roteiro_30_url:'https://example.test/comprovante.pdf',
    campanha_url:'https://example.test/roteiro.pdf', raw_json:{ periodo:'4º', 'Comprovante de vínculo estudantil (matrícula ou declaração escolar)':'https://example.test/comprovante.pdf',
      'Data Nascimento':'31/12/2000', 'Como você se identifica?':'Feminino', Cidade:'São Paulo', Telefone:'11 00000-0000' },
  }));
  const db = async (address, options) => {
    const url = new URL(address);
    if (url.hostname === 'sts.googleapis.com') {
      assert.equal(options.body.get('subject_token'), 'vercel-teste');
      return Response.json({ access_token:'federacao-teste' });
    }
    if (url.hostname === 'iamcredentials.googleapis.com') {
      assert.equal(options.headers.Authorization, 'Bearer federacao-teste');
      assert.deepEqual(JSON.parse(options.body).scope,['https://www.googleapis.com/auth/drive.readonly']);
      return Response.json({ accessToken:'drive-teste', expireTime:new Date(now + 3600_000).toISOString() });
    }
    if (url.hostname === 'www.googleapis.com') {
      assert.equal(options.headers.Authorization,'Bearer drive-teste');
      if (url.pathname === '/drive/v3/files') {
        assert.match(url.searchParams.get('q'),/^sharedWithMe and trashed = false and mimeType = 'image\/png' and name = 'Retratos dos finalistas/);
        return Response.json({ files:[{ id:portraitFileId, sha256Checksum:portraitChecksum, size:portraitFixture.length }] });
      }
      if (url.pathname === `/drive/v3/files/${portraitFileId}`) {
        assert.equal(url.searchParams.get('alt'),'media');
        portraitDownloads++;
        return new Response(portraitFixture, { headers:{ 'Content-Type':'image/png' } });
      }
      assert.equal(url.pathname,'/drive/v3/files/ArquivoDeTeste-1');
      if (url.searchParams.get('alt') === 'media') {
        assert.equal(options.headers.Range,'bytes=0-2');
        return new Response('MP4', { status:206, headers:{ 'Content-Range':'bytes 0-2/30','Content-Length':'3' } });
      }
      return Response.json({ mimeType:'video/mp4', parents:[driveFolder], capabilities:{ canDownload:true } });
    }
    if (url.pathname.endsWith('/configuracoes_sistema')) {
      assert.equal(url.searchParams.get('id'), 'eq.homolog');
      return Response.json([{ finalistas_selecionados:roster.map(r => 'MARATONA-' + r.id_curto) }]);
    }
    if (url.pathname.endsWith('/inscricoes')) {
      assert.equal(url.searchParams.get('environment'), 'eq.homolog');
      return Response.json(roster);
    }
    if (url.pathname.endsWith('/workshop_respostas')) {
      assert.equal(url.searchParams.get('workshop_participantes.ativo'), 'eq.true');
      return Response.json([{ atividade:'fase2', respostas:{ q1:'Vídeo de até 30 segundos', link:'https://example.test/prototipo' }, workshop_participantes:{ inscricao_id_externo:'1' } }]);
    }
    if (url.pathname.endsWith('/workshop_participantes')) {
      assert.equal(url.searchParams.get('environment'), 'eq.producao');
      if (url.searchParams.get('select') === 'inscricao_id_externo,nome') {
        assert.equal(url.searchParams.get('inscricao_id_externo'), 'in.(1,MARATONA-1)');
        return Response.json([{ inscricao_id_externo:'MARATONA-1', nome:expandedName }]);
      }
      assert.equal(url.searchParams.get('select'), 'ano_nascimento');
      return Response.json([{ ano_nascimento:2001 }]);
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
    if (url.searchParams.get('environment') === 'eq.homolog') {
      if (options.method !== 'PATCH') return Response.json([rehearsalRow]);
      if (url.searchParams.get('revision') !== `eq.${rehearsalRow.revision}`) return Response.json([]);
      rehearsalRow = JSON.parse(options.body);
      return Response.json([{ revision:rehearsalRow.revision }]);
    }
    assert.equal(url.searchParams.get('environment'), 'eq.producao');
    if (options.method !== 'PATCH') return Response.json([row]);
    if (url.searchParams.get('revision') !== `eq.${row.revision}`) return Response.json([]);
    row = JSON.parse(options.body);
    return Response.json([{ revision:row.revision }]);
  };
  const password = 'qaSenha';
  const secret = 'segredo-de-teste-exclusivo-de-integracao';
  const resultsPassword = 'qa-consulta-imersao';
  const testEnv = {
    SUPABASE_URL:'https://example.test', SUPABASE_SECRET_KEY:'sb_secret_example',
    SYSTEM_ADMIN_PASSWORD:password, IMERSAO_ADMIN_KEY:'qa-senha-anterior', IMERSAO_SESSION_SECRET:secret,
    IMERSAO_RESULTS_PASSWORD:resultsPassword, SYSTEM_VIEWER_PASSWORD:'qa-visualizacao-geral',
    IMERSAO_ENVIRONMENT:'producao', IMERSAO_ROSTER_ENVIRONMENT:'homolog',
    IMERSAO_PROPOSTA_TRIOS:'1,2,3;4,5,6;7,8,9;10,11,12;13,14,15',
    IMERSAO_DRIVE_FOLDERS:'PastaTrioTeste1,PastaTrioTeste2,,,,PastaMastertechTeste',
    IMERSAO_DRIVE_GCP_AUDIENCE:'//iam.googleapis.com/projects/123/locations/global/workloadIdentityPools/teste/providers/vercel',
    IMERSAO_DRIVE_SERVICE_ACCOUNT:'leitor@projeto-teste.iam.gserviceaccount.com',
    IMERSAO_FINALIST_PORTRAITS_SHA256:portraitChecksum,
    VERCEL_OIDC_TOKEN:'vercel-teste',
  };
  const visibleHandler = imersao.makeHandler(testEnv, db, () => now);
  let handler = visibleHandler;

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
  await call('admin-login', { password:'qa-senha-anterior' }, 401);
  await call('admin-login', { password:resultsPassword }, 401);
  await call('final-results-login', { password, shared:true }, 401);
  await call('final-results-login', { password:'qa-visualizacao-geral', shared:true }, 401);
  const viewer = await call('final-results-login', { password:resultsPassword, shared:true });
  assert.equal(viewer.scope,'results');
  assert.equal((await call('final-results-login', { password })).scope,'admin');
  await call('admin-status', viewer, 401);
  await call('admin-final-results', viewer, 401);
  await call('final-results', {}, 401);
  await call('admin-team-deliveries', { ...viewer, team:'1' },401);
  await call('admin-declare-champion', { ...viewer, team:'1' },401);
  await call('play-video', { ...viewer, team:'1', missionId:'campanha', role:'admin' },401);
  await call('final-results-videos', { ...viewer, team:'1' },403);
  await call('play-video', { ...viewer, team:'1', missionId:'campanha', role:'results-viewer' },403);
  const resultsForViewer = await call('final-results', viewer);
  assert.equal(resultsForViewer.teams.length,5);
  assert.ok(resultsForViewer.teams.every(team => !team.members.length && !team.proposed));
  assert.ok(!('rehearsalTeam' in resultsForViewer) && !('rehearsalReviewers' in resultsForViewer));
  let { token } = await call('admin-login', { password });
  const admin = fields => ({ ...fields, token });
  await call('admin-declare-champion', admin({ team:'1' }),409);
  const ids = roster.map(r => r.id_curto);
  const assignments = Array.from({ length:5 }, (_, i) => ids.slice(i * 3, i * 3 + 3));
  const availableFinalists = await call('admin-finalists', admin());
  assert.equal(availableFinalists.finalists.length, 15);
  assert.deepEqual(availableFinalists.proposal, assignments);
  const configured = await call('admin-status', admin());
  assert.ok(configured.teams.every(team => !team.link));
  assert.equal(configured.teams[0].driveFolder, 'https://drive.google.com/drive/folders/PastaTrioTeste1');
  assert.equal(configured.rehearsalPreview.driveFolder, 'https://drive.google.com/drive/folders/PastaMastertechTeste');
  assert.equal(configured.rehearsalReviewers.length,6);
  assert.equal(new Set(configured.rehearsalReviewers.map(reviewer => reviewer.link)).size,6);
  const testInvite = { token:configured.rehearsalAccess };
  const { members:testMembers } = await call('rehearsal-access', testInvite);
  assert.deepEqual(testMembers.map(member => member.name), ['Pessoa 1','Pessoa 2','Pessoa 3']);
  await call('rehearsal-login', { ...testInvite, memberId:'2', birthYear:1999 }, 401);
  await call('rehearsal-access', admin(), 401);
  await call('team-access', testInvite, 401);
  await call('rehearsal-status', testInvite, 401);
  const testSession = await call('rehearsal-login', { ...testInvite, memberId:'2', birthYear:2000 });
  const otherTestSession = await call('rehearsal-login', { ...testInvite, memberId:'3', birthYear:2000 });
  const testTeam = await call('rehearsal-status', testSession);
  assert.equal(testTeam.driveFolder, 'https://drive.google.com/drive/folders/PastaMastertechTeste');
  assert.equal(testTeam.signedInMemberId,'2');
  assert.equal(testTeam.presentationOpen,true);
  assert.ok(testTeam.videos.every(video => video.open));
  await call('team-status',testSession,401);
  const testEditId = randomUUID();
  await call('rehearsal-reserve-delivery', { ...testSession, delivery:'spin-off', editId:testEditId });
  const conflict = await call('rehearsal-reserve-delivery', { ...otherTestSession, delivery:'spin-off', editId:randomUUID() },409);
  assert.match(conflict.error,/Pessoa 2 está preenchendo/);
  const testPitchId = randomUUID();
  await call('rehearsal-reserve-delivery', { ...otherTestSession, delivery:'apresentacao', editId:testPitchId });
  assert.equal((await call('rehearsal-release-delivery', { ...otherTestSession, delivery:'spin-off', editId:testEditId })).released,false);
  const sample = { ...testSession, editId:testEditId, missionId:'spin-off', videoUrl:'https://drive.google.com/file/d/ArquivoDeTeste-1/view',
    toolUses:[{tool:'ChatGPT',use:'Roteiro de demonstração'}], choices:'Teste da ficha', checklist:true };
  await call('rehearsal-submit-video', { ...sample, checklist:false }, 400);
  await call('rehearsal-submit-video', { ...sample, videoUrl:'https://youtu.be/abcdef12345' }, 400);
  const testSubmission = await call('rehearsal-submit-video', sample);
  assert.equal(testSubmission.checklist,true);
  assert.equal((await call('rehearsal-submit-video',sample)).submittedAt,testSubmission.submittedAt);
  await call('rehearsal-submit-video',{ ...sample, choices:'Sobrescrita inesperada' },409);
  await call('rehearsal-submit-presentation', { ...otherTestSession, editId:testPitchId, link:'https://example.test/apresentacao-de-teste' });
  await call('rehearsal-reviewer', testInvite,401);
  await call('rehearsal-reviewer',testSession,401);
  const testReviewer = { token:configured.rehearsalReviewerAccess };
  const testReview = await call('rehearsal-reviewer',testReviewer);
  assert.equal(testReview.teams[0].videos[1].choices,'Teste da ficha');
  assert.equal(testReview.teams[0].videos[1].checklist,true);
  assert.equal((await call('rehearsal-status',testSession)).videos[1].checklist,true);
  assert.equal(testReview.teams[0].videos[1].submittedBy,'Pessoa 2');
  assert.equal(testReview.teams[0].presentation.submittedBy,'Pessoa 3');
  await call('admin-team-deliveries',{ ...testReviewer, team:'mastertech' },401);
  const testDeliveries = await call('admin-team-deliveries',admin({ team:'mastertech' }));
  assert.equal(testDeliveries.videos[1].choices,'Teste da ficha');
  assert.equal(testDeliveries.presentation.submittedBy,'Pessoa 3');
  assert.equal(testDeliveries.driveFolder,'https://drive.google.com/drive/folders/PastaMastertechTeste');
  await call('play-video',{ ...testSession, team:'mastertech', missionId:'spin-off', role:'admin', inline:true },401);
  driveFolder = 'PastaMastertechTeste';
  const testPlayback = await call('play-video',admin({ team:'mastertech', missionId:'spin-off', role:'admin', inline:true }));
  assert.match(testPlayback.url,/^\.\/api\/imersao\?media=/);
  driveFolder = 'PastaTrioTeste2';
  await call('admin-final-results', {}, 401);
  await call('admin-final-results', testReviewer, 401);
  await call('rehearsal-access',testReviewer,401);
  const testGrade = { team:'mastertech', scores:[4,3,2,4,3], comment:'Ficha de teste' };
  const legacyPayload = Buffer.from(JSON.stringify({ role:'rehearsal-reviewer', expires:now + 3600_000, environment:'producao' })).toString('base64url');
  const legacyToken = `${legacyPayload}.${createHmac('sha256',secret).update(legacyPayload).digest('base64url')}`;
  const oldSheet = { scores:[1,2,3,4,1], comment:'Ficha anterior', savedAt:new Date(now).toISOString() };
  rehearsalRow.state.rehearsal.sheet = oldSheet;
  const legacyView = await call('rehearsal-reviewer', { token:legacyToken });
  assert.equal(legacyView.name,'Parecerista de teste 1');
  assert.deepEqual(legacyView.teams[0].sheet,oldSheet);
  assert.equal((await call('rehearsal-reviewer',{ token:configured.rehearsalReviewers[1].link })).teams[0].sheet,null);
  await call('rehearsal-save-grade', { ...testInvite, ...testGrade }, 401);
  await call('rehearsal-save-grade', { ...testReviewer, ...testGrade, team:'1' }, 400);
  await call('rehearsal-save-grade', { ...testReviewer, ...testGrade, scores:[4,3,2,4,5] }, 400);
  const { sheet:testSheet } = await call('rehearsal-save-grade', { ...testReviewer, ...testGrade });
  const resumedTest = await call('rehearsal-reviewer', testReviewer);
  assert.equal(resumedTest.readOnly,false);
  assert.deepEqual(resumedTest.teams[0].sheet,testSheet);
  const initialResults = await call('admin-final-results',admin());
  assert.ok(initialResults.teams.every(team => team.rank === null && team.total === null &&
    team.totalPoints === null && team.criterionPoints === null && team.done === 0));
  assert.deepEqual(initialResults.teams[0].members.map(person => person.name),[expandedName,...roster.slice(1,3).map(person => person.lider)]);
  assert.ok(initialResults.teams.every(team => team.proposed));
  assert.equal(initialResults.rehearsal.total,3.45);
  assert.equal(initialResults.rehearsal.totalPoints,86.25);
  assert.deepEqual(initialResults.rehearsal.criterionPoints,[55,15,7.5,5,3.75]);
  assert.equal(initialResults.rehearsalTeam.id,'mastertech');
  assert.equal(initialResults.rehearsalTeam.done,1);
  assert.equal(initialResults.rehearsalTeam.reviewerCount,6);
  assert.equal(initialResults.rehearsalReviewers.filter(reviewer => reviewer.savedAt).length,1);
  assert.equal(initialResults.rehearsalReviewerAccess,undefined);
  assert.ok(initialResults.rehearsalReviewers.every(reviewer => !('link' in reviewer)));
  await call('admin-rehearsal', { enabled:false, ...testReviewer },401);
  await call('admin-rehearsal', admin({ enabled:'false' }),400);
  assert.deepEqual(await call('admin-rehearsal',admin({ enabled:false })), { rehearsalEnabled:false });
  const hiddenPanel = await call('admin-status',admin());
  assert.equal(hiddenPanel.rehearsalEnabled,false);
  assert.equal(hiddenPanel.rehearsalPreview,undefined);
  assert.equal(hiddenPanel.rehearsalAccess,undefined);
  assert.equal(hiddenPanel.rehearsalReviewerAccess,undefined);
  const hiddenResults = await call('admin-final-results',admin());
  assert.equal(hiddenResults.rehearsalTeam,null);
  assert.equal(hiddenResults.rehearsal,null);
  assert.equal(hiddenResults.rehearsalReviewerAccess,undefined);
  assert.deepEqual(hiddenResults.rehearsalReviewers,[]);
  assert.deepEqual(hiddenResults.teams,initialResults.teams);
  await call('rehearsal-access', testInvite,403);
  await call('rehearsal-login', { ...testInvite, memberId:'2', birthYear:2000 },403);
  await call('rehearsal-status',testSession,403);
  await call('rehearsal-reviewer',testReviewer,403);
  await call('admin-team-deliveries',admin({ team:'mastertech' }),403);
  await call('play-video',admin({ team:'mastertech', missionId:'spin-off', role:'admin', inline:true }),403);
  await call('rehearsal-save-grade',{ ...testReviewer, ...testGrade },403);
  await call('rehearsal-reserve-delivery',{ ...testSession, delivery:'campanha', editId:randomUUID() },403);
  await call('rehearsal-submit-video',sample,403);
  await call('rehearsal-submit-presentation',{ ...otherTestSession, editId:testPitchId, link:'https://example.test/apresentacao-de-teste' },403);
  const enabledAgain = await call('admin-rehearsal',admin({ enabled:true }));
  assert.equal(enabledAgain.rehearsalEnabled,true);
  assert.deepEqual(enabledAgain.rehearsalPreview.sheet,testSheet);
  assert.equal((await call('rehearsal-status',testSession)).videos[1].submittedAt,testSubmission.submittedAt);
  const otherScores = [[1,1,1,1,1],[2,2,2,2,2],[3,3,3,3,3],[4,4,4,4,4],[2,3,4,1,4]];
  await Promise.all(enabledAgain.rehearsalReviewers.slice(1).map((reviewer,index) =>
    call('rehearsal-save-grade',{ ...testGrade, token:reviewer.link, reviewer:'1', scores:otherScores[index] })));
  const completeTest = await call('admin-final-results',admin());
  assert.deepEqual(completeTest.teams,initialResults.teams);
  assert.equal(completeTest.rehearsalTeam.done,6);
  assert.equal(completeTest.rehearsal.total,16 / 6);
  assert.deepEqual(completeTest.rehearsalReviewers.map(reviewer => reviewer.scores),[testGrade.scores,...otherScores]);
  assert.ok(completeTest.rehearsalReviewers.every(reviewer => !('total' in reviewer)));
  assert.deepEqual((await call('rehearsal-reviewer',{ token:legacyToken })).teams[0].sheet,testSheet);
  const mastertechBefore = structuredClone(rehearsalRow.state.rehearsal);
  const pairNames = { student:'Ju', reviewerName:'Thayna Bonsaver' };
  await call('admin-rehearsal-pair', { ...testReviewer, ...pairNames },401);
  const pair = await call('admin-rehearsal-pair',admin(pairNames));
  assert.equal(pair.expires,now + 72 * 3600_000);
  assert.deepEqual(rehearsalRow.state.rehearsal,mastertechBefore);
  const studentInvite = { token:pair.studentToken };
  const pairReviewer = { token:pair.reviewerToken };
  assert.deepEqual((await call('rehearsal-access',studentInvite)).members,[{ id:'1', name:'Ju' }]);
  await call('rehearsal-login',{ ...studentInvite, memberId:'2', birthYear:2000 },400);
  const pairSession = await call('rehearsal-login',{ ...studentInvite, memberId:'1', birthYear:2000 });
  await call('rehearsal-reviewer',studentInvite,401);
  await call('rehearsal-reviewer',pairSession,401);
  const emptyPair = await call('rehearsal-status',pairSession);
  assert.ok(emptyPair.videos.every(video => video.open));
  assert.equal(emptyPair.presentationOpen,true);
  assert.equal((await call('rehearsal-reviewer',pairReviewer)).teams[0].sheet,null);
  for (const mission of emptyPair.missions) {
    const editId = randomUUID();
    await call('rehearsal-reserve-delivery',{ ...pairSession, delivery:mission.id, editId });
    await call('rehearsal-submit-video',{ ...sample, ...pairSession, missionId:mission.id, editId });
  }
  const pairPitch = { ...pairSession, editId:randomUUID() };
  await call('rehearsal-reserve-delivery',{ ...pairPitch, delivery:'apresentacao' });
  await call('rehearsal-submit-presentation',{ ...pairPitch, link:'https://example.test/arquivo-demo.pdf' });
  const pairBeforeGrade = await call('rehearsal-reviewer',pairReviewer);
  assert.equal(pairBeforeGrade.name,'Thayna Bonsaver');
  assert.ok(pairBeforeGrade.teams[0].videos.every(video => video.submittedBy === 'Ju'));
  assert.equal(pairBeforeGrade.teams[0].presentation.submittedBy,'Ju');
  await call('rehearsal-save-grade',{ ...pairReviewer, ...testGrade, comment:'Ensaio da dupla' });
  const { runs, ...mastertechAfter } = rehearsalRow.state.rehearsal;
  assert.equal(runs[pair.runId].sheets['1'].comment,'Ensaio da dupla');
  assert.deepEqual(mastertechAfter,mastertechBefore);
  await call('admin-rehearsal',admin({ enabled:false }));
  await call('rehearsal-status',pairSession,403);
  await call('rehearsal-reviewer',pairReviewer,403);
  await call('admin-rehearsal',admin({ enabled:true }));
  assert.equal((await call('rehearsal-reviewer',pairReviewer)).teams[0].sheet.comment,'Ensaio da dupla');
  assert.deepEqual(row,{ revision:0, state:{} });
  assert.deepEqual(rehearsalRow.state.materials,{ preserved:true });
  await call('team-access', {}, 409);
  await call('admin-teams', admin({ assignments:[...assignments.slice(0,4), assignments[0]] }), 400);
  const { teams } = await call('admin-teams', admin({ assignments }));
  const { members:sharedMembers } = await call('team-access', {});
  assert.equal(sharedMembers.length, 15);
  assert.deepEqual(Object.keys(sharedMembers[0]).sort(), ['id','name','team']);
  assert.deepEqual(sharedMembers.map(member => member.team), assignments.flatMap((members,index) => members.map(() => String(index + 1))));
  const officialDeliveries = await call('admin-team-deliveries',admin({ team:'1' }));
  assert.equal(officialDeliveries.videos.length,3);
  assert.equal(officialDeliveries.members.length,3);
  assert.equal(officialDeliveries.presentation,null);
  const officialForViewer = await call('final-results',viewer);
  assert.deepEqual(officialForViewer.teams[0].members.map(person => Object.keys(person)), [['name'],['name'],['name']]);
  assert.equal(sharedMembers.every(member => !ids.includes(member.id)), true);
  const publicChoice = id => sharedMembers.find(member => member.name === roster[Number(id)-1].lider).id;
  await call('team-login', { memberId:'4', birthYear:2001 }, 400);
  await call('team-login', { memberId:publicChoice('4'), birthYear:2000 }, 401);
  const sharedSession = await call('team-login', { memberId:publicChoice('4'), birthYear:2001 });
  const sharedTeam = await call('team-status', { token:sharedSession.token });
  assert.equal(sharedTeam.id, '2');
  assert.deepEqual(sharedTeam.members.map(member => member.id), ['4','5','6']);
  for (let attempt = 0; attempt < 5; ++attempt) {
    await call('team-login', { memberId:publicChoice('15'), birthYear:2000 }, 401);
  }
  await call('team-login', { token:teams[4].link, memberId:'15', birthYear:2001 }, 429);
  const access = await call('team-access',{ token:teams[0].link });
  assert.deepEqual(access.members.map(person => person.id), ['1','2','3']);
  assert.doesNotMatch(JSON.stringify(access), /2001|ano_nascimento|Campanha/);
  await call('team-status',{ token:teams[0].link },401);
  await call('team-login',{ token:teams[0].link, memberId:'4', birthYear:2001 },400);
  await call('team-login',{ token:teams[0].link, memberId:'1', birthYear:2000 },401);
  const login = (team, memberId = team.members[0].id) =>
    call('team-login',{ token:team.link, memberId, birthYear:2001 });
  const { token:firstTeam } = await login(teams[0]);
  const { token:secondTeam } = await login(teams[1]);
  const { token:colleague } = await login(teams[0],'2');
  const campaign = { delivery:'campanha', editId:randomUUID() };
  const firstReservation = await call('reserve-delivery', { token:firstTeam, ...campaign });
  assert.equal((await call('team-status', { token:firstTeam })).driveFolder, 'https://drive.google.com/drive/folders/PastaTrioTeste1');
  assert.equal((await call('team-status', { token:secondTeam })).driveFolder, 'https://drive.google.com/drive/folders/PastaTrioTeste2');
  const denied = await call('reserve-delivery', { token:colleague, ...campaign, editId:randomUUID() },409);
  assert.equal(denied.error,`${roster[0].lider} está preenchendo esta entrega.`);
  await call('reserve-delivery', { token:secondTeam, ...campaign });
  await call('release-delivery', { token:secondTeam, ...campaign });
  const start = now;
  now += firstReservation.validForMs;
  const colleagueEdit = { ...campaign, editId:randomUUID() };
  await call('reserve-delivery', { token:colleague, ...colleagueEdit });
  await call('submit-video', { token:firstTeam, editId:campaign.editId, missionId:'campanha', videoUrl:sample.videoUrl,
    checklist:true, tools:'Ferramenta de teste', choices:'Rascunho anterior' },409);
  assert.equal((await call('release-delivery', { token:firstTeam, ...campaign })).released,false);
  assert.equal((await call('release-delivery', { token:colleague, ...colleagueEdit })).released,true);
  now = start;
  for (const reviewer of ['1','2','3','4','5','6']) {
    await call('admin-reviewer', admin({ reviewer, name:`Parecerista ${reviewer}` }));
  }
  const beforeRole = (await call('admin-status', admin())).reviewers[5].link;
  const withRole = await call('admin-reviewer', admin({ reviewer:'6', name:'Parecerista 6', position:'Direção de criação' }));
  assert.equal(withRole.reviewers[5].position, 'Direção de criação');
  assert.equal(withRole.reviewers[5].link, beforeRole);
  const { reviewers } = await call('admin-status', admin());
  assert.deepEqual((await call('reviewer-status', { token:reviewers[0].link })).teams, []);
  await call('reviewer-profile', { token:reviewers[0].link, team:'1', memberId:'1' }, 403);
  assert.equal((await call('admin-preview-profile', admin({ memberId:'1' }))).profile.course, 'Design');
  await call('admin-banca', admin({ open:true }), 409);
  await call('upload-ticket', { token:firstTeam, bytes:2048, missionId:'spin-off' }, 409);
  await call('admin-materials', admin({
    missionId:'spin-off', briefing:'Briefing reservado', asset:'https://example.test/acervo',
  }));
  await call('admin-reopen-delivery', admin({ team:'1', missionId:'spin-off' }), 409);
  const firstDay = await call('team-status', { token:firstTeam });
  assert.equal(firstDay.missions[0].title, 'Campanha');
  assert.equal(firstDay.signedInAs, roster[0].lider);
  assert.equal(firstDay.signedInMemberId,'1');
  assert.deepEqual(firstDay.missions.slice(1).map(mission => mission.title), ['Entrega 2', 'Entrega 3']);
  assert.deepEqual(firstDay.videos.slice(1), [null,null]);
  assert.doesNotMatch(JSON.stringify(firstDay), /spin-off|novos-formatos|Briefing reservado|narrativa inédita/);
  assert.equal(firstDay.presentationOpensAt,'2026-12-18T00:00:00-03:00');
  assert.equal(firstDay.presentationOpen,false);
  const schedule = { missionId:'spin-off', opensAt:'2026-12-15T11:00', closesAt:'2026-12-15T12:00' };
  await call('admin-stage-schedule',{ ...schedule, token:firstTeam },401);
  await call('admin-stage-schedule',admin({ ...schedule, closesAt:'2026-12-15T10:59' }),400);
  await call('admin-stage-schedule',admin({ ...schedule, opensAt:'2026-11-31T11:00' }),400);
  const changed = await call('admin-stage-schedule',admin(schedule));
  assert.equal(changed.missions[1].opensAt,'2026-12-15T11:00:00-03:00');
  const reserved = { token:firstTeam, delivery:'spin-off', editId:randomUUID() };
  await call('reserve-delivery',reserved,409);
  assert.equal((await call('team-status', { token:firstTeam })).missions[1].locked,true);
  now = Date.parse(changed.missions[1].opensAt);
  assert.equal((await call('team-status', { token:firstTeam })).missions[1].title,'Spin-off');
  await call('reserve-delivery',reserved);
  now = Date.parse(changed.missions[1].closesAt);
  await call('reserve-delivery',reserved,409);
  assert.equal((await call('team-status', { token:firstTeam })).videos[1].open,false);
  await call('admin-stage-schedule',admin({ missionId:'spin-off', opensAt:'2026-12-16T10:30', closesAt:'2026-12-16T18:30' }));
  await call('admin-stage-schedule',admin({ missionId:'apresentacao', opensAt:'2026-12-15T12:01' }));
  assert.equal((await call('team-status',{ token:firstTeam })).presentationOpen,false);
  now += 60_000;
  assert.equal((await call('team-status',{ token:firstTeam })).presentationOpen,true);
  await call('admin-stage-schedule',admin({ missionId:'apresentacao', opensAt:'2026-12-18T00:00' }));
  now = start;
  await call('submit-presentation', { token:teams[0].link, link:'https://example.test/apresentacao' }, 401);
  await call('submit-presentation', { token:firstTeam, link:'http://example.test/apresentacao' }, 400);
  await call('submit-presentation', { token:firstTeam, link:'https://example.test/apresentacao' }, 409);
  assert.equal((await call('team-status',{ token:secondTeam })).presentation, null);
  const beforeEarlyOpening = structuredClone(row);
  try {
    const earlyOpening = await call('admin-banca', admin({ open:true, rulesConfirmed:true }));
    assert.equal(earlyOpening.status, 'aberta');
    assert.equal(earlyOpening.teams[0].videos[0].open, true);
    assert.equal(earlyOpening.teams[0].videos[0].submittedAt, null);
    const extended = await call('admin-stage-schedule', admin({
      missionId:'campanha', opensAt:'2026-12-15T10:30', closesAt:'2026-12-15T19:00',
    }));
    assert.equal(extended.missions[0].closesAt, '2026-12-15T19:00:00-03:00');
    assert.equal((await call('team-status',{ token:firstTeam })).videos[0].closesAt, '2026-12-15T19:00:00-03:00');
    const reviewer = { token:reviewers[0].link };
    assert.equal((await call('reviewer-status', reviewer)).status, 'aberta');
    await call('save-grade', { ...reviewer, team:'1', scores:[3,4,3,2,2] });
    await call('reserve-delivery', { token:firstTeam, delivery:'spin-off', editId:randomUUID() }, 409);
    const editId = randomUUID();
    await call('reserve-delivery', { token:firstTeam, delivery:'campanha', editId });
    await call('submit-video', { token:firstTeam, missionId:'campanha', editId, videoUrl:sample.videoUrl,
      checklist:true, tools:'Ferramenta de teste', choices:'Decisão de teste' });
    assert.equal((await call('reviewer-status', reviewer)).teams[0].videos[0].url, sample.videoUrl);
    assert.equal((await call('team-status', { token:firstTeam })).presentationOpen, false);
    now = Date.parse('2026-12-18T00:00:00-03:00');
    const presenter = await login(teams[0]);
    const presentationEdit = randomUUID();
    await call('reserve-delivery', { ...presenter, delivery:'apresentacao', editId:presentationEdit });
    await call('submit-presentation', { ...presenter, editId:presentationEdit, link:'https://example.test/apresentacao' });
    assert.equal((await call('reviewer-status', reviewer)).teams[0].presentation.url, 'https://example.test/apresentacao');
  } finally {
    row = beforeEarlyOpening;
    now = start;
  }
  const missions = ['campanha','spin-off','novos-formatos'];

  for (const [index, missionId] of missions.entries()) {
    const opensAt = Date.parse(`2026-12-${index + 15}T10:30:00-03:00`);
    now = opensAt - 1;
    const early = await login(teams[0]);
    const before = await call('team-status',early);
    const reviewerBefore = await call('reviewer-status',{ token:reviewers[0].link });
    for (const response of [before,reviewerBefore]) {
      assert.equal(response.missions[index].title,`Entrega ${index + 1}`);
      assert.equal(response.missions[index].summary,undefined);
      assert.equal(response.missions[index].id,undefined);
    }
    assert.equal(before.videos[index],null);
    await call('reserve-delivery',{ ...early, delivery:missionId, editId:randomUUID() },409);
    now = opensAt;
    const sessions = await Promise.all(teams.map(team => login(team)));
    if (missionId === 'spin-off') {
      await call('team-status', { token:firstTeam },401);
      const view = await call('team-status', { token:sessions[0].token });
      assert.equal(view.missions[index].title, 'Spin-off');
      assert.equal(view.videos[index].materials.briefing, 'Briefing reservado');
    }
    for (const team of teams) {
      const data = { token:sessions[Number(team.id) - 1].token, missionId, editId:randomUUID() };
      await call('reserve-delivery',{ token:data.token,delivery:missionId,editId:data.editId });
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
        fields.videoUrl = `${sample.videoUrl}?usp=sharing`;
        await call('submit-video', { ...fields, videoUrl:'https://example.test/watch?v=abcdef12345' }, 400);
        await call('submit-video', { ...fields, videoUrl:'https://youtu.be/abcdef12345' }, 400);
        await call('submit-video', { ...fields, toolUses:[{ tool:'ChatGPT', use:' ' }] }, 400);
      }
      const { submittedAt } = await call('submit-video', fields);
      assert.equal((await call('submit-video', fields)).submittedAt, submittedAt);
      await call('play-video', { token:sessions[Number(team.id) % 5].token, role:'team', team:team.id, missionId }, 403);
    }
  }

  now = Date.parse('2026-12-17T23:59:59-03:00');
  const { token:pitchTeam } = await login(teams[0]);
  assert.equal((await call('team-status', { token:pitchTeam })).presentationOpen, false);
  await call('submit-presentation', { token:pitchTeam, link:'https://example.test/apresentacao' }, 409);
  now = Date.parse('2026-12-18T00:00:00-03:00');
  assert.equal((await call('team-status', { token:pitchTeam })).presentationOpen, true);
  const pitchEditId = randomUUID();
  await call('reserve-delivery',{ token:pitchTeam,delivery:'apresentacao',editId:pitchEditId });
  await call('submit-presentation', { token:pitchTeam, editId:pitchEditId, link:'https://example.test/apresentacao' });
  const savedPitch = (await call('team-status',{ token:pitchTeam })).presentation;
  assert.equal(row.state.submissions['1:campanha'].checklist,true);
  delete row.state.submissions['1:campanha'].checklist;
  assert.equal((await call('team-status',{ token:pitchTeam })).videos[0].checklist,true);
  assert.equal(savedPitch.url, 'https://example.test/apresentacao');
  assert.equal(savedPitch.submittedBy, roster[0].lider);

  ({ token } = await call('admin-login', { password }));
  const observerProfile = { name:'Observador de teste', email:'observador@example.test' };
  await call('admin-observer-link', { ...observerProfile, ...viewer }, 401);
  const priorObserver = await call('admin-observer-link', admin(observerProfile));
  const observerInvite = await call('admin-observer-link', admin(observerProfile));
  await call('observer-status', priorObserver, 401);
  const observerPassword = 'Consulta-QA';
  const protectedObserver = await call('admin-observer-password', admin({ email:observerProfile.email,password:observerPassword }));
  assert.equal(protectedObserver.token,observerInvite.token);
  await call('observer-status', observerInvite, 401);
  await call('observer-profile', { ...observerInvite, team:'1', memberId:'1' }, 401);
  await call('finalist-portraits', { ...observerInvite, role:'observer' }, 401);
  await call('play-video', { ...observerInvite, role:'observer', team:'1', missionId:'campanha' }, 401);
  await call('observer-login', { ...observerInvite, password:'incorreta' }, 401);
  const observer = await call('observer-login', { ...observerInvite, password:observerPassword });
  const observation = await call('observer-status', observer);
  assert.equal(observation.name, observerProfile.name);
  assert.equal(observation.teams.length, 5);
  assert.equal(observation.criteria.length, 5);
  assert.equal(observation.teams[0].videos[0].choices, 'Decisão de teste');
  assert.deepEqual(Object.keys(observation.teams[0].members[0]), ['id','name']);
  assert.ok(!('sheet' in observation.teams[0]) && !('url' in observation.teams[0].videos[0]));
  assert.equal((await call('admin-status', admin())).reviewers.length, 6);
  assert.match((await call('play-video', { ...observer, role:'observer', team:'1', missionId:'campanha' })).url, /token=player$/);
  await call('play-video', { ...observer, role:'observer', team:'mastertech', missionId:'campanha' }, 401);
  await call('reviewer-profile', { ...observer, team:'1', memberId:'1' }, 401);
  await call('observer-profile', { ...observer, team:'1', memberId:'1' }, 403);
  await call('reviewer-status', observer, 401);
  await call('admin-status', observer, 401);

  const visitorProfile = { name:'Visitante da banca', email:'visitante-banca@acesso.invalid' };
  await call('admin-observer-link', admin(visitorProfile));
  const visitorPassword = 'Visitante-QA';
  const visitorInvite = await call('admin-observer-password', admin({ email:visitorProfile.email,password:visitorPassword }));
  const visitorCode = visitorInvite.token.split('.')[1].slice(0,24);
  await call('observer-login', { password:visitorPassword }, 401);
  await call('observer-login', { visitorCode:observerInvite.token.split('.')[1].slice(0,24), password:visitorPassword }, 401);
  await call('observer-login', { visitorCode, password:'incorreta' }, 401);
  const visitor = await call('observer-login', { visitorCode, password:visitorPassword });
  const visitorView = await call('observer-status', visitor);
  assert.equal(visitorView.name, visitorProfile.name);
  assert.equal(visitorView.readOnly, true);
  assert.equal(visitorView.status, 'preparacao');
  await call('observer-profile', { ...visitorInvite, team:'1', memberId:'1' }, 401);
  const visitorMember = await call('observer-profile', { ...visitor, team:'1', memberId:'1' });
  assert.equal(visitorMember.profile.course, 'Design');
  await call('observer-profile', { ...visitor, team:'2', memberId:'1' }, 404);
  await call('save-grade', { ...visitor, team:'1', scores:[4,4,4,4,4] }, 401);
  await call('reviewer-status', visitor, 401);
  await call('admin-observer-link', admin(visitorProfile));
  await call('observer-login', { visitorCode, password:visitorPassword }, 401);

  now = Date.parse('2026-12-18T10:30:00-03:00');
  ({ token } = await call('admin-login', { password }));
  await call('admin-banca', admin({ open:true }), 409);
  await call('admin-banca', admin({ open:true, rulesConfirmed:true }));
  await call('observer-status', observer, 401);
  const refreshedObserver = await call('observer-login', { ...observerInvite, password:observerPassword });
  await call('save-grade', { ...refreshedObserver, team:'1', scores:[4,4,4,4,4] }, 401);
  const observedProfile = await call('observer-profile', { ...refreshedObserver, team:'1', memberId:'1' });
  assert.equal(observedProfile.profile.course,'Design');
  await call('admin-stage-schedule',admin({ missionId:'apresentacao', opensAt:'2026-12-18T11:00' }),409);
  await call('save-grade', { token:reviewers[0].link, team:'1', points:[56,0,0,0,0] }, 400);
  await call('save-grade', { token:reviewers[0].link, team:'1', scores:[5,2,2,2,2] }, 400);
  await call('admin-banca', admin({ open:false }), 409);
  const play = await call('play-video', { token:reviewers[0].link, role:'reviewer', team:'1', missionId:'campanha' });
  assert.match(play.url, /token=player$/);
  const drive = await call('play-video', { token:reviewers[0].link, role:'reviewer', team:'2', missionId:'campanha' });
  assert.equal(drive.url, sample.videoUrl);
  const playbackFields = { token:reviewers[0].link, role:'reviewer', team:'2', missionId:'campanha', inline:true };
  driveFolder = 'PastaTrioTeste1';
  await call('play-video',playbackFields,409);
  driveFolder = 'PastaTrioTeste2';
  const otherTeam = await login(teams[0]);
  handler = imersao.makeHandler({ ...testEnv, IMERSAO_PRESENTATION_ENABLED:'false' }, db, () => now);
  try {
    const savedPresentation = structuredClone(row.state.presentations['1']);
    const [hiddenTeam, hiddenReviewer, hiddenObserver, hiddenAdmin, hiddenDrawer] = await Promise.all([
      call('team-status',otherTeam),
      call('reviewer-status',{ token:reviewers[0].link }),
      call('observer-status',refreshedObserver),
      call('admin-status',admin()),
      call('admin-team-deliveries',admin({ team:'1' })),
    ]);
    assert.ok([hiddenTeam,hiddenReviewer,hiddenObserver,hiddenAdmin,hiddenDrawer].every(view=>view.presentationEnabled === false));
    assert.equal(hiddenTeam.presentationOpen,false);
    assert.equal(hiddenTeam.presentation,null);
    assert.equal(hiddenReviewer.teams[0].presentation,null);
    assert.equal(hiddenObserver.teams[0].presentation,null);
    assert.equal(hiddenReviewer.teams[0].videos.length,3);
    await call('reserve-delivery',{ ...otherTeam, delivery:'apresentacao', editId:randomUUID() },409);
    await call('submit-presentation',{ ...otherTeam, link:'https://example.test/nao-substituir' },409);
    assert.deepEqual(row.state.presentations['1'],savedPresentation);
  } finally {
    handler = visibleHandler;
  }
  await call('play-video',{ ...playbackFields, token:otherTeam.token, role:'team' },403);
  const playback = await call('play-video',playbackFields);
  const playbackUrl = new URL(playback.url,'https://example.test/');
  assert.equal(playbackUrl.pathname,'/api/imersao');
  const media = new PassThrough();
  const received = [];
  const responseHeaders = {};
  media.on('data',chunk => received.push(chunk));
  media.setHeader = (key,value) => { responseHeaders[key] = value; };
  media.status = code => { media.statusCode = code; return media; };
  await handler({ method:'GET', query:{ media:playbackUrl.searchParams.get('media') }, headers:{ range:'bytes=0-2' } },media);
  assert.equal(media.statusCode,206);
  assert.equal(responseHeaders['Cache-Control'],'no-store');
  assert.equal(responseHeaders['Content-Range'],'bytes 0-2/30');
  assert.equal(Buffer.concat(received).toString(),'MP4');
  row.state.submissions['2:campanha'].url = 'https://www.youtube.com/watch?v=abcdef12345';
  const youtube = await call('play-video', { token:reviewers[0].link, role:'reviewer', team:'2', missionId:'campanha' });
  assert.equal(youtube.url, 'https://www.youtube.com/watch?v=abcdef12345');
  await call('save-grade', { token:reviewers[0].link, team:'2', scores:[4,3,2,1,4] });
  const partialAdmin = await call('admin-final-results', admin());
  assert.deepEqual(partialAdmin.teams[0].criterionPoints,[55,15,7.5,1.25,5]);
  assert.equal(partialAdmin.teams[0].totalPoints,83.75);
  assert.equal(partialAdmin.teams[1].totalPoints,null);
  await call('save-grade', { token:reviewers[1].link, team:'2', scores:[2,1,4,3,2] });
  await call('save-grade', { token:reviewers[0].link, team:'4', scores:[2,2,2,2,2] });
  const partialAccess = await call('final-results-login', { password:resultsPassword, shared:true });
  const queue = await call('final-results-videos', { ...partialAccess, team:'2' });
  assert.deepEqual(queue.videos, [
    { id:'campanha', title:'Campanha', available:true },
    { id:'spin-off', title:'Spin-off', available:true },
    { id:'novos-formatos', title:'Novos formatos', available:true },
  ]);
  assert.deepEqual(await call('final-results-videos', admin({ team:'2', role:'admin' })),queue);
  await call('final-results-videos', { ...partialAccess, team:'mastertech' },400);
  await call('final-results-videos', { ...partialAccess, team:'2', role:'admin' },401);
  await call('final-results-videos', { ...refreshedObserver, team:'2' },401);
  const mirrorPlayback = { ...partialAccess, role:'results-viewer', team:'2' };
  assert.equal((await call('play-video', { ...mirrorPlayback, missionId:'campanha' })).url,youtube.url);
  assert.match((await call('play-video', { ...mirrorPlayback, missionId:'spin-off' })).url,/^\.\/api\/imersao\?media=/);
  await call('play-video', { ...mirrorPlayback, missionId:'apresentacao' },400);
  await call('play-video', { ...mirrorPlayback, token:reviewers[0].link, missionId:'spin-off' },401);
  const partialViewer = await call('final-results',partialAccess);
  assert.deepEqual(await call('admin-final-results', admin({ shared:true })),partialViewer);
  await call('admin-final-results', { ...partialAccess, shared:true },401);
  assert.deepEqual(partialViewer.teams.map(({ id,done,totalPoints,rank }) => [id,done,totalPoints,rank]), [
    ['2',2,68.75,1],['4',1,50,2],['1',0,null,null],['3',0,null,null],['5',0,null,null],
  ]);
  assert.deepEqual(partialViewer.teams[0].reviews.map(({ scores,totalPoints }) => [scores,totalPoints]), [
    [[4,3,2,1,4],83.75],[[2,1,4,3,2],53.75],[null,null],[null,null],[null,null],[null,null],
  ]);
  await call('admin-banca', admin({ open:false }), 409);
  const reviewerAccess = { token:reviewers[0].link };
  await call('reviewer-final-results',partialAccess,401);
  await call('reviewer-final-results',refreshedObserver,401);
  for (const team of teams) {
    const scores = team.id === '1' ? [3,4,3,2,2] : team.id === '2' ? [4,2,2,2,2] : [2,2,2,2,2];
    const submitting = team.id === '5' ? reviewers.slice(0,-1) : reviewers;
    await Promise.all(submitting.map(reviewer => call('save-grade', {
      token:reviewer.link, team:team.id, scores, comment:'Observação restrita à administração',
    })));
  }
  assert.equal((await call('reviewer-status',reviewerAccess)).resultsAvailable,false);
  const lockedResults = await call('reviewer-final-results',reviewerAccess,403);
  assert.deepEqual(Object.keys(lockedResults).sort(),['error','preview']);
  assert.deepEqual(lockedResults.preview,{ criteria:partialViewer.criteria, teamCount:5 });
  const lastGrade = await call('save-grade', { token:reviewers.at(-1).link, team:'5', scores:[2,2,2,2,2] });
  assert.equal(lastGrade.resultsAvailable,true);
  assert.equal((await call('reviewer-status',reviewerAccess)).resultsAvailable,true);
  await call('admin-final-notes', { ...reviewerAccess, team:'1' },401);
  await call('admin-final-notes', { ...partialAccess, team:'1' },401);
  const adminNotes = await call('admin-final-notes', admin({ team:'1' }));
  assert.equal(adminNotes.reviews.length,reviewers.length);
  assert.ok(adminNotes.reviews.every(review => review.comment === 'Observação restrita à administração'));
  assert.deepEqual(await call('final-results-notes', { ...partialAccess, team:'1' }),adminNotes);
  await call('final-results-notes', { ...reviewerAccess, team:'1' },401);
  await call('final-results-notes', { ...refreshedObserver, team:'1' },401);
  const reviewerResults = await call('reviewer-final-results',reviewerAccess);
  assert.ok(reviewerResults.teams.every(team => team.members.every(member => !('registration' in member))));
  await call('final-results',reviewerAccess,401);
  await call('final-results',refreshedObserver,401);
  const sharedWithRegistration = await call('final-results',partialAccess);
  assert.deepEqual(reviewerResults, { ...sharedWithRegistration, teams:sharedWithRegistration.teams.map(team => ({
    ...team, members:team.members.map(({ name,portrait }) => ({ name, ...(portrait ? { portrait } : {}) })),
  })) });
  assert.doesNotMatch(JSON.stringify(reviewerResults), /Observação restrita à administração/);
  const { scores:previousScores, ...legacyGrade } = row.state.grades['1:2'];
  assert.deepEqual(previousScores,[4,2,2,2,2]);
  row.state.grades['1:2'] = { ...legacyGrade, points:[55,10,7.5,2.5,2.5] };
  const provisionalResults = await call('admin-final-results', admin());
  assert.ok(provisionalResults.teams.every(team => team.done === 6));
  assert.deepEqual(provisionalResults.teams.map(({ id,rank }) => [id,rank]), [['2',1],['1',2],['3',3],['4',3],['5',3]]);
  assert.equal(provisionalResults.championTeamId,null);
  await call('admin-declare-champion', admin({ team:'mastertech' }),400);
  assert.deepEqual(await call('admin-declare-champion', admin({ team:'1' })),{ championTeamId:'1' });
  const championRevision = row.revision;
  await call('admin-declare-champion', admin({ team:'1' }));
  assert.equal(row.revision,championRevision);
  const result = await call('admin-banca', admin({ open:false }));
  assert.equal(result.status, 'encerrada');
  await call('admin-stage-schedule', admin({
    missionId:'campanha', opensAt:'2026-12-15T10:30', closesAt:'2026-12-15T19:00',
  }),409);
  assert.deepEqual(result.results.map(r => r.done), [6,6,6,6,6]);
  assert.equal(result.results[0].id, '2');
  assert.equal(result.results[0].total, 3.1);
  assert.equal(result.results[1].total, 3.1);
  assert.deepEqual(result.results[0].scores, [4,2,2,2,2]);
  const finalResults = await call('admin-final-results', admin());
  assert.deepEqual(finalResults.teams.find(team => team.id === '1').members[0].registration,
    { city:'São Paulo', uf:'SP', institution:'Universidade fictícia', course:'Design', phone:'11 00000-0000', email:'finalista1@example.test' });
  assert.equal(finalResults.teams[0].hasVideo,true);
  assert.equal(finalResults.teams[0].reviews.length,6);
  assert.deepEqual(finalResults.teams[0].reviews[0].scores,[4,2,2,2,2]);
  assert.equal(finalResults.teams[0].reviews[0].comment,'Observação restrita à administração');
  assert.deepEqual(finalResults.teams.map(team => [team.id,team.rank,team.total]), [
    ['2',1,3.1],['1',2,3.1],['3',3,2],['4',3,2],['5',3,2],
  ]);
  assert.deepEqual(finalResults.teams.map(team => team.totalPoints),[77.5,77.5,50,50,50]);
  assert.deepEqual(finalResults.teams[0].criterionPoints,[55,10,7.5,2.5,2.5]);
  assert.deepEqual(finalResults.teams[1].criterionPoints,[41.25,20,11.25,2.5,2.5]);
  const finalViewer = await call('final-results-login', { password:resultsPassword, shared:true });
  const sharedFinalResults = await call('final-results',finalViewer);
  assert.deepEqual(sharedFinalResults.teams.find(team => team.id === '1').members[0].registration,
    { city:'São Paulo', uf:'SP', institution:'Universidade fictícia', course:'Design', phone:'11 00000-0000', email:'finalista1@example.test' });
  assert.equal(finalResults.championTeamId,'1');
  assert.equal(sharedFinalResults.championTeamId,'1');
  assert.ok(sharedFinalResults.teams.every(team => !('hasVideo' in team)));
  assert.deepEqual(sharedFinalResults.teams[0].reviews, finalResults.teams[0].reviews.map(({ name,scores,totalPoints }) => ({ name,scores,totalPoints })));
  assert.doesNotMatch(JSON.stringify(sharedFinalResults), /Observação restrita à administração/);
  assert.deepEqual(sharedFinalResults.teams.map(({rank,totalPoints,criterionPoints}) => [rank,totalPoints,criterionPoints]),
    finalResults.teams.map(({rank,totalPoints,criterionPoints}) => [rank,totalPoints,criterionPoints]));
  const newResultsPassword = 'nova-consulta-qa';
  await call('admin-results-password', { ...finalViewer, password:newResultsPassword }, 401);
  await call('admin-results-password', admin({ password }), 400);
  await call('admin-results-password', admin({ password:'qa-visualizacao-geral' }), 400);
  assert.deepEqual(await call('admin-results-password', admin({ password:newResultsPassword })), { configured:true });
  await call('final-results-login', { password:resultsPassword, shared:true }, 401);
  await call('final-results', finalViewer, 401);
  await call('admin-login', { password:newResultsPassword }, 401);
  const newFinalViewer = await call('final-results-login', { password:newResultsPassword, shared:true });
  await call('admin-status', newFinalViewer, 401);
  await call('admin-final-results', newFinalViewer, 401);
  assert.deepEqual(await call('final-results', newFinalViewer), sharedFinalResults);
  const revisionAfterPassword = row.revision;
  await call('admin-results-password', admin({ password:newResultsPassword }));
  assert.equal(row.revision, revisionAfterPassword);
  assert.deepEqual(finalResults.teams[1].members.map(({ id,name }) => ({ id,name })),
    [{ id:'1', name:expandedName },...teams[0].members.slice(1)]);
  assert.equal(finalResults.rehearsal.total,16 / 6);
  const view = await call('reviewer-status', { token:reviewers[0].link });
  assert.equal(view.teams[0].videos.length, 3);
  assert.equal(view.teams[0].videos[0].submittedBy, roster[0].lider);
  assert.equal(view.teams[0].videos[0].checklist,true);
  assert.equal(view.teams[0].presentation.url, 'https://example.test/apresentacao');
  assert.deepEqual(view.teams[0].members[0], { id:'1', name:roster[0].lider });
  await call('reviewer-profile', { token:reviewers[0].link, team:'1', memberId:'4' }, 404);
  const { profile } = await call('reviewer-profile', { token:reviewers[0].link, team:'1', memberId:'1' });
  assert.equal(profile.course, 'Design');
  assert.equal(profile.period, '4º');
  assert.equal(profile.age,25);
  assert.equal(profile.gender,'Feminino');
  assert.doesNotMatch(JSON.stringify(profile), /31\/12\/2000/);
  assert.deepEqual(profile.materials.map(item => item.label), ['Vídeo da inscrição','Comprovante acadêmico','Roteiro da campanha']);
  assert.equal(profile.responses.find(response => response.activity === 'fase2').fields.find(field => field.id === 'link').value, 'https://example.test/prototipo');
  assert.deepEqual(view.teams[0].sheet.scores, [3,4,3,2,2]);
  assert.deepEqual(view.teams[1].videos[0].toolUses.map(({name,use}) => [name,use]), [
    ['ChatGPT','Rascunho de roteiro'],['Editor local','Montagem'],
  ]);
  assert.equal('results' in view, false);
  await call('save-grade', { token:reviewers[0].link, team:'1', scores:[2,2,2,2,2] }, 409);
  const { token:closedTeam } = await login(teams[0]);
  await call('submit-presentation', { token:closedTeam, link:'https://example.test/nova' }, 409);
  row.state.teams['1'].members[0].name = 'Finalista';
  const expandedResults = await call('final-results',newFinalViewer);
  assert.equal(expandedResults.teams.find(team => team.id === '1').members[0].name,expandedName);
  row.state.teams['1'].members[0].name = roster[0].lider;
  row.state.teams['1'].members[0].id = '526';
  await call('finalist-portraits', { role:'reviewer', token:closedTeam }, 401);
  await call('finalist-portraits', { role:'admin', ...refreshedObserver }, 401);
  await call('finalist-portraits', { role:'results-viewer' }, 401);
  await call('finalist-portraits', { role:'results-viewer', ...finalViewer }, 401);
  await call('finalist-portraits', { role:'admin', ...newFinalViewer }, 401);
  await call('observer-profile', { ...newFinalViewer, team:'1', memberId:'526' }, 401);
  const resultWithPortrait = await call('final-results',newFinalViewer);
  const resultMember = resultWithPortrait.teams.find(team => team.id === '1').members[0];
  assert.deepEqual(resultMember,{ name:roster[0].lider, portrait:[195,200,182] });
  const resultPortraits = await call('finalist-portraits', { role:'results-viewer', ...newFinalViewer });
  assert.ok(!('crops' in resultPortraits));
  assert.deepEqual(Buffer.from(resultPortraits.image,'base64'),portraitFixture);
  for (const credentials of [
    { role:'reviewer', token:reviewers[0].link },
    { role:'observer', ...refreshedObserver },
    { role:'admin', ...admin() },
  ]) {
    const portraits = await call('finalist-portraits',credentials);
    assert.deepEqual(portraits.crops, { '526':[195,200,182] });
    assert.deepEqual(Buffer.from(portraits.image,'base64'),portraitFixture);
  }
  assert.equal(portraitDownloads,1);
});
