/* The panel inside Zendesk Support. */
(function () {
  'use strict';
  var client = ZAFClient.init();
  window.Desk = {
    locale: 'en',
    ready: function () {
      client.on('app.activated', function () { window.Desk.fit(); });
      return client.get(['currentUser.locale', 'ticket.requester.email']).then(function (d) {
        var short = String(d['currentUser.locale'] || 'en').slice(0, 2).toLowerCase();
        window.Desk.locale = ['ar', 'fr'].indexOf(short) >= 0 ? short : 'en';
        return { strings: STRINGS[window.Desk.locale], email: String(d['ticket.requester.email'] || '') };
      });
    },
    fit: function () {
      requestAnimationFrame(function () {
        client.invoke('resize', { width: '100%', height: Math.min(document.getElementById('app').offsetHeight + 4, 640) + 'px' });
      });
    }
  };
})();
