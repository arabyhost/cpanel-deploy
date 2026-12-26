/* The panel inside Freshdesk. The page stays open when the agent goes on to the next ticket. */
(function () {
  'use strict';
  let client = null, open = null;

  function read(name) {
    return client.data.get(name).then(function (data) { return data[name] || {}; }, function () { return {}; });
  }

  function ticket() {
    return Promise.all([read('ticket'), read('requester')]).then(function (all) {
      return { id: String(all[0].display_id || all[0].id || ''), email: String(all[1].email || '') };
    });
  }

  window.Desk = {
    locale: 'en',
    ready: function () {
      return app.initialized().then(function (given) {
        client = given;
        return Promise.all([read('loggedInUser'), ticket()]);
      }).then(function (all) {
        const user = all[0], short = String((user.contact || user).language || 'en').slice(0, 2).toLowerCase();
        window.Desk.locale = ['ar', 'fr'].indexOf(short) >= 0 ? short : 'en';
        open = all[1];
        client.events.on('app.activated', function () {
          ticket().then(function (next) {
            if (next.id === open.id) { return; }
            open = next;
            window.Desk.onTicket(next.email);
          });
        });
        return { strings: STRINGS[window.Desk.locale], email: open.email };
      });
    },
    onTicket: function () { /* the panel puts its own here */ },
    fit: function () { /* the sidebar scrolls by itself */ }
  };
})();
