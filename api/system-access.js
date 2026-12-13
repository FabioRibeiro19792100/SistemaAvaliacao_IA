const crypto = require('node:crypto');

const cookieName = '__Host-mia-viewer';
const sessionSeconds = 8 * 60 * 60;

function digest(value) {
  return crypto.createHash('sha256').update(value).digest();
}

function signature(key, expires) {
  return crypto.createHmac('sha256', key).update(expires).digest('base64url');
}

function hasSession(cookies, key) {
  const cookie = String(cookies || '').split(';').map(part => part.trim())
    .find(part => part.startsWith(cookieName + '='));
  const ticket = cookie?.slice(cookieName.length + 1) || '';
  const match = /^(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(ticket);
  return Boolean(match && Number(match[1]) > Date.now() &&
    crypto.timingSafeEqual(Buffer.from(match[2]), Buffer.from(signature(key,match[1]))));
}

module.exports = function systemAccess(req,res) {
  res.setHeader('Cache-Control','no-store');
  const password = process.env.SYSTEM_VIEWER_PASSWORD;
  const secret = process.env.SYSTEM_VIEWER_SESSION_SECRET;
  if (!password || !secret || secret.length < 32) {
    return res.status(503).json({error:'O acesso de visualização está indisponível.'});
  }
  // Include the current password in the signing key so a rotation ends old sessions.
  const key = crypto.createHmac('sha256',secret).update('system-viewer\0').update(password).digest();
  if (req.method === 'GET') {
    return hasSession(req.headers.cookie,key) ? res.status(200).json({ok:true})
      : res.status(401).json({error:'Sessão de visualização inválida ou expirada.'});
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow','GET, POST');
    return res.status(405).json({error:'Método não permitido.'});
  }
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '') ||
      (req.headers.origin && req.headers.origin !== `https://${req.headers.host}`)) {
    return res.status(403).json({error:'Solicitação não permitida.'});
  }
  const supplied = req.body?.password;
  if (typeof supplied !== 'string' || supplied.length > 512 ||
      !crypto.timingSafeEqual(digest(supplied),digest(password))) {
    return res.status(401).json({error:'Senha inválida.'});
  }
  const expires = String(Date.now() + sessionSeconds * 1000);
  res.setHeader('Set-Cookie',`${cookieName}=${expires}.${signature(key,expires)}; Path=/; Max-Age=${sessionSeconds}; HttpOnly; Secure; SameSite=Lax`);
  return res.status(200).json({ok:true});
};
