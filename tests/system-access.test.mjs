import assert from 'node:assert/strict';
import test from 'node:test';
import systemAccess from '../api/system-access.js';

const host = 'system.example.test';
const productionLikeHeaders = { host, origin:`https://${host}`, 'content-type':'application/json' };
const password = 'test-only-viewer-password';
const key = 'test-only-signing-secret-with-32-bytes';

function request(method, { supplied, headers = {} } = {}) {
  const response = { headers:{} };
  systemAccess({
    method, headers:{ ...productionLikeHeaders, ...headers }, body:supplied === undefined ? {} : { password:supplied },
  }, {
    setHeader(name,value) { response.headers[name] = value; },
    status(code) { response.code = code; return this; },
    json(payload) { response.payload = payload; },
  });
  return response;
}

test('Protege a visualização com sessão assinada e encerra sessões após trocar a senha', t => {
  const previous = [process.env.SYSTEM_VIEWER_PASSWORD,process.env.SYSTEM_VIEWER_SESSION_SECRET];
  t.after(() => ['SYSTEM_VIEWER_PASSWORD','SYSTEM_VIEWER_SESSION_SECRET'].forEach((name,i) => {
    if (previous[i] === undefined) delete process.env[name];
    else process.env[name] = previous[i];
  }));
  process.env.SYSTEM_VIEWER_PASSWORD = password;
  process.env.SYSTEM_VIEWER_SESSION_SECRET = key;
  assert.equal(request('GET').code,401);
  assert.equal(request('POST',{ supplied:'incorreta' }).code,401);
  assert.equal(request('POST',{ supplied:password, headers:{ origin:'https://other.example.test' } }).code,403);

  const authenticated = request('POST',{ supplied:password });
  assert.equal(authenticated.code,200);
  assert.deepEqual(authenticated.payload,{ok:true});
  assert.equal(authenticated.headers['Cache-Control'],'no-store');
  const setCookie = authenticated.headers['Set-Cookie'];
  assert.match(setCookie,/^__Host-mia-viewer=[^;]+; Path=\/; Max-Age=28800; HttpOnly; Secure; SameSite=Lax$/);
  const cookie = setCookie.split(';')[0];
  assert.equal(request('GET',{headers:{cookie}}).code,200);
  assert.equal(request('GET',{headers:{cookie:cookie + 'x'}}).code,401);

  process.env.SYSTEM_VIEWER_PASSWORD = 'different-test-only-password';
  assert.equal(request('GET',{headers:{cookie}}).code,401);
  assert.equal(request('POST',{supplied:password}).code,401);
});

test('Workshop usa a senha geral e rejeita sessões administrativas anteriores à troca', async t => {
  const values = {
    SUPABASE_URL:'https://workshop.example.test', SUPABASE_SECRET_KEY:'sb_secret_test',
    WORKSHOP_SESSION_SECRET:key, WORKSHOP_ADMIN_KEY:'senha-administrativa-anterior',
    SYSTEM_ADMIN_PASSWORD:'senha-geral-de-teste',
  };
  const previous = Object.fromEntries(Object.keys(values).map(name => [name,process.env[name]]));
  t.after(() => Object.entries(previous).forEach(([name,value]) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }));
  Object.assign(process.env,values);
  const { default:workshop } = await import('../api/workshop.js');
  async function workshopRequest(body) {
    const result = {};
    await workshop({method:'POST',body}, {
      setHeader() {},
      status(code) { result.code = code; return this; },
      json(payload) { result.payload = payload; },
    });
    return result;
  }
  const login = adminKey => workshopRequest({action:'admin-login',adminKey});
  assert.equal((await login(values.WORKSHOP_ADMIN_KEY)).code,401);
  assert.equal((await login('senha-de-consulta')).code,401);
  const { code,payload:{ adminToken } } = await login(values.SYSTEM_ADMIN_PASSWORD);
  assert.equal(code,200);
  const resume = () => workshopRequest({action:'admin-session',adminToken});
  assert.equal((await resume()).code,200);
  process.env.SYSTEM_ADMIN_PASSWORD = 'senha-geral-alterada-para-teste';
  assert.equal((await resume()).code,401);
});
