/* global location, document, URLSearchParams, URL, fetch */
// Counts visits to this site without cookies or anything that identifies a visitor (docs/modules.md, "Website visits"): the page,
// where the visit came from (a utm_source, or the referring site), the utm_campaign, and on For hauliers whether the video was
// played and which steps towards signing up were taken (a start-trial button, the form started, the form sent). Nothing is stored
// in the browser. A failure is silent and never holds the page up.
(function () {
  var PAGES = ['/', '/for-hauliers/', '/privacy/', '/delete-account/'];
  var path = location.pathname.replace(/index\.html$/, '');
  if (path.charAt(path.length - 1) !== '/') path += '/';
  if (PAGES.indexOf(path) < 0) return;

  var clean = function (value) {
    if (!value) return undefined;
    var v = String(value)
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 60);
    return v === '' ? undefined : v;
  };
  var params = new URLSearchParams(location.search);
  var source = clean(params.get('utm_source'));
  if (!source && document.referrer) {
    try {
      var host = new URL(document.referrer).hostname.replace(/^(www|m|l|lm|mobile)\./, '');
      if (host && host !== location.hostname.replace(/^www\./, '')) source = clean(host);
    } catch {
      // An unreadable referrer counts as direct.
    }
  }
  var campaign = clean(params.get('utm_campaign'));

  var send = function (kind) {
    var body = { kind: kind, page: path };
    if (source) body.source = source;
    if (campaign) body.campaign = campaign;
    try {
      fetch('/signups/visits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        keepalive: true,
      }).catch(function () {});
    } catch {
      // Not counted; the page carries on.
    }
  };

  send('view');
  var played = false;
  document.querySelectorAll('video').forEach(function (video) {
    video.addEventListener('play', function () {
      if (played) return;
      played = true;
      send('video_play');
    });
  });

  // Steps towards signing up, each counted at most once for each page opened. Only the step is sent: never the email, the role or
  // anything typed in the form, and nothing ties a step to the sign-up itself.
  var done = {};
  var step = function (kind) {
    if (done[kind]) return;
    done[kind] = true;
    send(kind);
  };
  document.addEventListener('click', function (event) {
    var link =
      event.target && event.target.closest ? event.target.closest('a[href="#register"]') : null;
    if (link) step('cta_click');
  });
  var form = document.getElementById('signup');
  if (form) {
    form.addEventListener('focusin', function () {
      step('form_start');
    });
  }
  document.addEventListener('wagonwise:signup-sent', function () {
    step('signup_sent');
  });
})();
