/* The panel inside Zoho Desk. The manifest lists the registries it may ask. */
window.Desk = {
  locale: 'en',
  ready: function () {
    return ZOHODESK.extension.onload().then(function (App) {
      var short = String(App.locale || 'en').slice(0, 2);
      window.Desk.locale = ['ar', 'fr'].indexOf(short) >= 0 ? short : 'en';
      // the panel opens without the customer's address rather than not at all
      var none = new Promise(function (resolve) { setTimeout(resolve, 8000, {}); });
      return Promise.race([none, ZOHODESK.get('ticket.email').catch(function () { return {}; })]);
    }).then(function (answer) { return { strings: STRINGS[window.Desk.locale], email: String(answer['ticket.email'] || '') }; });
  },
  fit: function () { /* the right panel scrolls by itself */ }
};
