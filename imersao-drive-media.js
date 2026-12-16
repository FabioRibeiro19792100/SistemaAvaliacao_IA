const driveFileUrl = require('./imersao-drive.js');

const driveScope = 'https://www.googleapis.com/auth/drive.readonly';

function makeDriveMedia(env, request, check, clock) {
  const audience = env.IMERSAO_DRIVE_GCP_AUDIENCE;
  const serviceAccount = env.IMERSAO_DRIVE_SERVICE_ACCOUNT;
  if (!audience || !serviceAccount) return null;

  let credential;
  let exchange;
  const call = (url, options) => request(url, {
    ...options, redirect:'error', signal:AbortSignal.timeout(12000),
  });

  async function authenticate(oidcToken) {
    check(typeof oidcToken === 'string' && oidcToken.length > 0, 503, 'A identidade do servidor da Imersão está indisponível.');
    const federation = await call('https://sts.googleapis.com/v1/token', {
      method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' },
      body:new URLSearchParams({
        audience,
        grant_type:'urn:ietf:params:oauth:grant-type:token-exchange',
        requested_token_type:'urn:ietf:params:oauth:token-type:access_token',
        subject_token_type:'urn:ietf:params:oauth:token-type:jwt',
        subject_token:oidcToken,
        scope:'https://www.googleapis.com/auth/cloud-platform',
      }),
    });
    check(federation.ok, 503, 'A identidade do servidor não foi reconhecida pelo Google Cloud.');
    const { access_token:identity } = await federation.json();
    check(identity, 503, 'O Google Cloud não retornou a credencial do servidor.');
    const url = `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(serviceAccount)}:generateAccessToken`;
    const response = await call(url, {
      method:'POST', headers:{ Authorization:`Bearer ${identity}`, 'Content-Type':'application/json' },
      body:JSON.stringify({ scope:[driveScope] }),
    });
    check(response.ok, 503, 'O Google Cloud não liberou a conta técnica da Imersão.');
    const { accessToken, expireTime } = await response.json();
    check(accessToken && Date.parse(expireTime) > clock(), 503, 'A credencial de leitura do Drive está indisponível.');
    credential = { token:accessToken, expiresAt:Date.parse(expireTime) };
    return accessToken;
  }

  async function fileRequest(oidcToken, file, query, extraHeaders = {}, signal) {
    if (!(credential?.expiresAt > clock() + 60000)) {
      exchange ||= authenticate(oidcToken).finally(() => { exchange = undefined; });
      await exchange;
    }
    const headers = { Authorization:`Bearer ${credential.token}`, ...extraHeaders };
    if (file?.resourceKey) headers['X-Goog-Drive-Resource-Keys'] = `${file.id}/${file.resourceKey}`;
    const path = file ? `/${encodeURIComponent(file.id)}` : '';
    return request(`https://www.googleapis.com/drive/v3/files${path}?${new URLSearchParams(query)}`, {
      headers, redirect:'error', signal:signal ?? AbortSignal.timeout(12000),
    });
  }

  return {
    async findSharedImage(oidcToken, name, sha256Checksum) {
      const exactName = name.replace(/[\\']/g, '\\$&');
      const result = await fileRequest(oidcToken, null, {
        q:`sharedWithMe and trashed = false and mimeType = 'image/png' and name = '${exactName}'`,
        fields:'nextPageToken,files(id,sha256Checksum,size)', spaces:'drive', pageSize:'100',
      });
      check(result.ok, 503, 'Os retratos estão indisponíveis.');
      const { files } = await result.json();
      const file = files?.find(item => item.sha256Checksum === sha256Checksum);
      check(file && Number(file.size) > 0 && Number(file.size) <= 2 * 1024 * 1024, 503, 'Os retratos estão indisponíveis.');
      return file;
    },
    async inspect(oidcToken, link, folder) {
      const normalized = driveFileUrl(link);
      check(normalized && folder, 409, 'A organização precisa vincular o arquivo à pasta do trio.');
      const source = new URL(normalized);
      const file = { id:source.pathname.split('/')[3], resourceKey:source.searchParams.get('resourcekey') || '' };
      check(/^[\w-]{0,128}$/.test(file.resourceKey), 400, 'O link informado tem uma chave do Drive inválida.');
      const result = await fileRequest(oidcToken, file, {
        fields:'mimeType,parents,trashed,capabilities(canDownload)', supportsAllDrives:'true',
      });
      check(result.ok, 409, 'A conta técnica ainda não consegue ler o arquivo na pasta do trio.');
      const metadata = await result.json();
      check(!metadata.trashed && metadata.parents?.includes(folder), 409, 'O arquivo precisa estar na pasta de entrega do próprio trio.');
      check(metadata.mimeType === 'video/mp4' && metadata.capabilities?.canDownload, 409, 'A organização precisa liberar a leitura do arquivo MP4 no Drive.');
      return file;
    },
    stream(oidcToken, file, range, signal) {
      return fileRequest(oidcToken, file, { alt:'media', supportsAllDrives:'true' }, range ? { Range:range } : {}, signal);
    },
  };
}

module.exports = makeDriveMedia;
