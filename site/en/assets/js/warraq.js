/* Warraq: five small helpers. Every page can be read without them. */
(function () {
    'use strict';
    var root = document.documentElement;
    var locale = root.lang || 'en';

    // 1. The menu on small screens
    var fold = document.querySelector('.fold');
    var menu = document.getElementById('menu');
    if (fold && menu) {
        fold.addEventListener('click', function () {
            var open = menu.classList.toggle('open');
            fold.setAttribute('aria-expanded', String(open));
        });
    }

    // 2. The Hijri date, from the calendar that browsers carry (Umm al-Qura)
    document.querySelectorAll('[data-hijri]').forEach(function (place) {
        if (!/^ar/.test(locale) && !place.hasAttribute('data-always')) { return; }
        try {
            place.textContent = new Intl.DateTimeFormat(locale + '-u-ca-islamic-umalqura-nu-latn', {
                day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
            }).format(new Date(place.dataset.hijri + 'T12:00:00Z'));
            place.classList.add('digits');
            place.hidden = false;
        } catch (e) { /* an old browser: the Gregorian date stays alone */ }
    });

    // 3. One kind of digits on a page. Ghost writes dates of an Arabic site as ٢٠ and other numbers as 20.
    var date = document.querySelector('time.digits');
    if (date && /[٠-٩]/.test(date.textContent)) {
        document.querySelectorAll('.digits').forEach(function (place) {
            var walk = document.createTreeWalker(place, NodeFilter.SHOW_TEXT);
            while (walk.nextNode()) {
                walk.currentNode.data = walk.currentNode.data.replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; });
            }
        });
    }

    // 4. The colophon: as many lines as the words need, each shorter than the one before
    var colophon = document.querySelector('.colophon');
    if (colophon && colophon.textContent.trim()) {
        var side = document.createElement('span');
        side.className = 'right';
        colophon.prepend(side);
        var words = document.createRange();
        words.setStartAfter(side);
        words.setEndAfter(colophon.lastChild);
        var fit = function () {
            var line = parseFloat(getComputedStyle(colophon).lineHeight);
            for (var rows = 2; rows < 16; rows++) {
                colophon.style.setProperty('--rows', rows);
                if (words.getBoundingClientRect().bottom - side.getBoundingClientRect().top <= rows * line + 2) { break; }
            }
        };
        fit();
        if (document.fonts) { document.fonts.ready.then(fit); }
        addEventListener('resize', fit);
    }

    // 5. Pictures of a gallery row share one height
    document.querySelectorAll('.kg-gallery-image img').forEach(function (picture) {
        var w = picture.getAttribute('width'), h = picture.getAttribute('height');
        if (w && h) { picture.closest('.kg-gallery-image').style.flex = (w / h) + ' 1 0%'; }
    });
}());
