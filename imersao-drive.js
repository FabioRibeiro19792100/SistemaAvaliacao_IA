(() => {
  function driveFileUrl(value) {
    if (typeof value !== 'string' || value.length > 2048) return null;
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.origin !== 'https://drive.google.com' || url.username || url.password) return null;
    const id = url.pathname === '/open' ? url.searchParams.get('id') :
      url.pathname.match(/^\/file\/d\/([\w-]+)(?:\/(?:view|preview))?\/?$/)?.[1];
    if (!/^[\w-]{10,128}$/.test(id || '')) return null;
    const file = new URL(`https://drive.google.com/file/d/${id}/view`);
    const resourceKey = url.searchParams.get('resourcekey');
    if (resourceKey) file.searchParams.set('resourcekey', resourceKey);
    return file.href;
  }

  if (typeof module === 'object' && module.exports) module.exports = driveFileUrl;
  else window.imersaoDriveFileUrl = driveFileUrl;
})();
