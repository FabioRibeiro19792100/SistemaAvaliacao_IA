(() => {
  function youtubeVideoId(value) {
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    let id;
    if (url.hostname === 'youtu.be') id = url.pathname.match(/^\/([\w-]+)\/?$/)?.[1];
    if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) {
      id = url.pathname === '/watch' ? url.searchParams.get('v') :
        url.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)\/?$/)?.[1];
    }
    if (['youtube-nocookie.com','www.youtube-nocookie.com'].includes(url.hostname)) {
      id = url.pathname.match(/^\/embed\/([\w-]+)\/?$/)?.[1];
    }
    return /^[\w-]{11}$/.test(id || '') ? id : null;
  }

  if (typeof module === 'object' && module.exports) module.exports = youtubeVideoId;
  else window.imersaoYoutubeVideoId = youtubeVideoId;
})();
