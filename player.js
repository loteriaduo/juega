/*
 * Lotería Duo · live game player page (https://juega.loteriaduo.com/?c=CODE).
 *
 * The host's app opens a Supabase Realtime room "live:<CODE>" (src/services/LiveService.ts) and
 * sends the same game snapshot the TV gets. This page joins the room, shows the game like the
 * app's History page, and sends "¡Lotería!" to the host. No account; the name is optional and
 * only the host sees it. Players keep their paper tablas.
 *
 * Messages: host → hello (deck, caller, host) · state (game) · end
 *           player → sync (send me everything) · claim ({ id, name })
 */
(function () {
  'use strict';

  // Public project URL and anon key (the same ones the app ships with; access is controlled by Supabase).
  var SUPABASE_URL = 'https://azooxefjospqtvtkrjua.supabase.co';
  var SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF6b294ZWZqb3NwcXR2dGtyanVhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI1MTQ0NzAsImV4cCI6MjA5ODA5MDQ3MH0.42arSwW3ZUvKnfO21LCftgbq_525zZl2trdUJICOn1Q';
  var CARD_ART = 'https://loteriaduo.github.io/cast/img/classic/';
  var ALPHABET = /[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]/g;
  var APP_STORE = 'https://apps.apple.com/app/id6786828475';
  // The Android app isn't in Google Play yet: Android phones go to the website until it is
  // (then set ANDROID_LIVE = true).
  var ANDROID_LIVE = false;
  var PLAY_STORE = ANDROID_LIVE ? 'https://play.google.com/store/apps/details?id=com.loteriaduo.app' : 'https://loteriaduo.com';
  var UA = navigator.userAgent || '';
  var IS_IOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && 'ontouchend' in document);
  var IS_ANDROID = /Android/.test(UA);
  var USER_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#FEB500" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';

  var T = {
    es: {
      joinTitle: 'Únete a un juego', joinSub: 'Escribe el código que ves en la TV o que te dio el anfitrión.',
      find: 'Buscar juego', noApp: 'No necesitas la app ni cuenta.', badCode: 'El código tiene 6 letras y números.',
      looking: 'Buscando el juego…', notFound: 'No encontramos ese juego. Revisa el código o pídele uno nuevo al anfitrión.',
      otherCode: 'Escribir otro código', host: function (h) { return h ? 'Lotería de ' + h : 'Lotería Duo'; },
      live: function (n) { return n === 1 ? '1 en vivo' : n + ' en vivo'; },
      namePh: 'Tu nombre (opcional)', nameHint: 'Solo el anfitrión lo ve.', joinBtn: 'Unirme al juego',
      paper: 'Tu tabla y tus frijolitos siguen siendo de papel.', waitingFirst: 'Esperando la primera carta…',
      latest: 'Última', of: function (n) { return 'de ' + n; }, paused: 'En pausa',
      search: '¿Ya salió? Busca una carta', yes: function (n) { return 'Sí salió · fue la ' + n + 'ª'; }, notYet: 'Todavía no sale',
      noMatch: 'No hay una carta con ese nombre.', calledTab: function (n) { return 'Cantadas (' + n + ')'; }, restTab: function (n) { return 'Faltan (' + n + ')'; },
      noneCalled: 'Todavía no sale ninguna carta.', allCalled: 'Ya salieron todas.',
      loteria: '¡Lotería!', told: 'Avisado', claimT: function (h) { return h ? '¡Le avisamos a ' + h + '!' : '¡Le avisamos al anfitrión!'; },
      showTabla: 'Muéstrale tu tabla para que la revise.', keepWatching: 'Seguir viendo',
      leaveT: '¿Salir del juego?', leaveS: 'Puedes volver con el mismo código mientras el juego siga en vivo.', stay: 'Seguir viendo', leave: 'Salir',
      webNote: 'Estás en la versión web ·', getApp: 'Descarga la app',
      reconnecting: function (h) { return 'Reconectando con ' + (h || 'el anfitrión') + '…'; },
      ended: function (h) { return h ? 'El juego de ' + h + ' terminó' : 'El juego terminó'; }, thanks: '¡Gracias por jugar!', otherGame: 'Unirme a otro juego',
      winner: '¡Tenemos ganador!', tieTitle: 'Desempate', tieSub: 'Gana la carta más alta',
      tieNext: function (n) { return n + ', elige una carta'; }, tieEach: 'Cada jugador elige una carta', tieAll: '¡Todos eligieron!',
      tieWins: function (n) { return '¡Gana ' + n + '!'; }, langBtn: 'English',
      fullTitle: 'Este juego está lleno', retry: 'Intentar de nuevo',
      fullText: function (h, l) { return (h ? 'Lotería de ' + h : 'Este juego') + ' tiene ' + l + ' de ' + l + ' lugares. Le avisamos al anfitrión que quieres entrar.'; },
      getOn: 'Descárgala en', soonOn: 'Próximamente en',
      meanwhile: 'Mientras tanto…', meanwhileSub: 'Descarga Lotería Duo y juega tu propia Lotería con tu familia.',
      ownGame: 'Juega tu propia Lotería', ownGameSub: 'Cantador con voz, 54 cartas, desempate y TV. Gratis en tu teléfono.',
    },
    en: {
      joinTitle: 'Join a game', joinSub: 'Enter the code on the TV or the one the host gave you.',
      find: 'Find game', noApp: "You don't need the app or an account.", badCode: 'The code has 6 letters and numbers.',
      looking: 'Looking for the game…', notFound: "We couldn't find that game. Check the code or ask the host for a new one.",
      otherCode: 'Enter another code', host: function (h) { return h ? h + "'s Lotería" : 'Lotería Duo'; },
      live: function (n) { return n + ' live'; },
      namePh: 'Your name (optional)', nameHint: 'Only the host sees it.', joinBtn: 'Join the game',
      paper: 'Your tabla and beans stay on paper.', waitingFirst: 'Waiting for the first card…',
      latest: 'Latest', of: function (n) { return 'of ' + n; }, paused: 'Paused',
      search: 'Was it called? Search a card', yes: function (n) { return 'Called · it was card ' + n + ' to come out'; }, notYet: 'Not called yet',
      noMatch: 'No card with that name.', calledTab: function (n) { return 'Called (' + n + ')'; }, restTab: function (n) { return 'Not called yet (' + n + ')'; },
      noneCalled: 'No cards called yet.', allCalled: 'Every card has been called.',
      loteria: '¡Lotería!', told: 'Sent', claimT: function (h) { return h ? 'We told ' + h + '!' : 'We told the host!'; },
      showTabla: 'Show them your tabla so they can check it.', keepWatching: 'Keep watching',
      leaveT: 'Leave the game?', leaveS: 'You can come back with the same code while the game is live.', stay: 'Keep watching', leave: 'Leave',
      webNote: "You're on the web version ·", getApp: 'Get the app',
      reconnecting: function (h) { return 'Reconnecting to ' + (h || 'the host') + '…'; },
      ended: function (h) { return h ? h + "'s game has ended" : 'The game has ended'; }, thanks: 'Thanks for playing!', otherGame: 'Join another game',
      winner: 'We have a winner!', tieTitle: 'Tie Breaker', tieSub: 'Highest card wins',
      tieNext: function (n) { return n + ', pick a card'; }, tieEach: 'Each player picks a card', tieAll: 'Everyone picked!',
      tieWins: function (n) { return n + ' wins!'; }, langBtn: 'Español',
      fullTitle: 'This game is full', retry: 'Try again',
      fullText: function (h, l) { return (h ? h + "'s game" : 'This game') + ' has ' + l + ' of ' + l + ' spots taken. We told the host you want to join.'; },
      getOn: 'Download on the', soonOn: 'Coming soon to',
      meanwhile: 'Meanwhile…', meanwhileSub: 'Get Lotería Duo and play your own Lotería with your family.',
      ownGame: 'Play your own Lotería', ownGameSub: 'Voice caller, 54 cards, tie breaker and TV. Free on your phone.',
    },
  };

  // ---------------------------------------------------------------- state
  var S = {
    lang: (localStorage.getItem('ld_lang') || (navigator.language || 'es')).slice(0, 2) === 'en' ? 'en' : 'es',
    langChosen: !!localStorage.getItem('ld_lang'),
    code: '', screen: 'code', joined: false,
    host: '', deck: null, caller: '', players: 0,
    sid: null, seq: -1, status: 'ready', current: null, called: [], total: 0, winners: [], tie: null,
    tab: 'called', query: '', lastMsg: 0, claimedAt: 0,
    seats: null,           // { admitted: [ids], limit, full, players } from the host (null until it says)
  };
  var pid = localStorage.getItem('ld_pid');
  if (!pid) { pid = 'p' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); localStorage.setItem('ld_pid', pid); }
  var sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  var channel = null, foundTimer = null, wakeLock = null;

  var $ = function (id) { return document.getElementById(id); };
  var app = $('app');
  function t() { return T[S.lang]; }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(); }

  function cardById(id) { if (!S.deck) return null; for (var i = 0; i < S.deck.cards.length; i++) if (S.deck.cards[i].id === id) return S.deck.cards[i]; return null; }
  function indexOf(id) { if (!S.deck) return -1; for (var i = 0; i < S.deck.cards.length; i++) if (S.deck.cards[i].id === id) return i; return -1; }
  function numFor(c) { return c ? String(S.deck && S.deck.type === 'custom' ? indexOf(c.id) + 1 : c.id) : ''; }
  function imgFor(c, full) {
    if (!c) return '';
    if (c.img === 'classic') return CARD_ART + (full ? 'full/' : 'thumb/') + c.id + '.jpg';
    if (c.img && /^https:\/\//.test(c.img)) return c.img;
    return ''; // custom pictures that only live on the host's phone: the card number is shown instead
  }
  function nameOf(c) { if (!c) return ''; return S.lang === 'en' ? (c.en || c.es) : (c.es || c.en); }
  function otherName(c) { if (!c) return ''; var a = nameOf(c), b = S.lang === 'en' ? c.es : c.en; return b && b !== a ? b : ''; }
  function cardFace(c, full) {
    var src = imgFor(c, full);
    return (src ? '<img src="' + esc(src) + '" alt="" loading="lazy">' : '') + '<span class="ph">' + esc(numFor(c)) + '</span>';
  }

  // ---------------------------------------------------------------- screens
  function show(screen) {
    S.screen = screen;
    app.className = 's-' + screen;
    if (screen === 'game') keepAwake(); else releaseAwake();
    render();
  }

  function applyStrings() {
    document.documentElement.lang = S.lang;
    var nodes = document.querySelectorAll('[data-t]');
    for (var i = 0; i < nodes.length; i++) { var v = t()[nodes[i].getAttribute('data-t')]; if (typeof v === 'string') nodes[i].textContent = v; }
    var langs = document.querySelectorAll('[data-lang]');
    for (var j = 0; j < langs.length; j++) langs[j].textContent = langs[j].classList.contains('small') ? (S.lang === 'en' ? 'ES' : 'EN') : t().langBtn;
    $('nameInput').placeholder = t().namePh;
    $('search').placeholder = t().search;
    $('joiningText').textContent = t().looking;
  }

  /** App Store and Google Play buttons (this phone's store first). Google Play says "coming soon" until the Android app is out. */
  var APPLE_ICON = '<svg class="ic" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.86-.76-1.47.02-2.83.86-3.59 2.17-1.53 2.66-.39 6.6 1.1 8.76.73 1.06 1.6 2.24 2.73 2.2 1.1-.04 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.14.84-1.23 1.18-2.42 1.2-2.48-.03-.01-2.3-.88-2.32-3.5zM14.2 6.13c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.31-.56.64-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.22z"/></svg>';
  var PLAY_ICON = '<svg class="ic" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">' +
    '<path fill="#00D7FE" d="M3.6 2.2c-.2.3-.3.6-.3 1v17.6c0 .4.1.7.3 1l10-9.8L3.6 2.2z"/>' +
    '<path fill="#FFCE00" d="M17 15.4 13.6 12 17 8.6l3.9 2.2c1.1.6 1.1 1.7 0 2.3L17 15.4z"/>' +
    '<path fill="#FF3A44" d="M17 15.4 13.6 12 3.6 22c.4.4 1 .4 1.7 0L17 15.4z"/>' +
    '<path fill="#00F076" d="M17 8.6 5.3 1.9c-.7-.4-1.3-.3-1.7.1l10 10L17 8.6z"/></svg>';
  function renderStores() {
    var ios = '<a class="st" href="' + APP_STORE + '" target="_blank" rel="noopener">' + APPLE_ICON + '<span><small>' + esc(t().getOn) + '</small><b>App Store</b></span></a>';
    var play = ANDROID_LIVE
      ? '<a class="st" href="' + PLAY_STORE + '" target="_blank" rel="noopener">' + PLAY_ICON + '<span><small>' + esc(t().getOn) + '</small><b>Google Play</b></span></a>'
      : '<span class="st soon" aria-disabled="true">' + PLAY_ICON + '<span><small>' + esc(t().soonOn) + '</small><b>Google Play</b></span></span>';
    var html = IS_ANDROID ? play + ios : ios + play;
    var boxes = document.querySelectorAll('[data-stores]');
    for (var i = 0; i < boxes.length; i++) if (boxes[i].innerHTML !== html) boxes[i].innerHTML = html;
  }

  function render() {
    applyStrings();
    renderStores();
    var host = t().host(S.host);
    $('joinHost').textContent = host;
    $('gameTitle').textContent = host;
    $('joinCount').textContent = t().live(S.players);
    $('gameCount').textContent = t().live(S.players);
    $('endedTitle').textContent = t().ended(S.host);
    var lim = S.seats && S.seats.limit ? S.seats.limit : 10;
    $('fullText').textContent = t().fullText(S.host, lim);
    var seats = ''; for (var i = 0; i < lim && i < 20; i++) seats += '<i>' + USER_SVG + '</i>';
    if ($('seats').getAttribute('data-n') !== String(lim)) { $('seats').innerHTML = seats; $('seats').setAttribute('data-n', String(lim)); }
    if (S.seats && typeof S.seats.players === 'number') { $('joinCount').textContent = t().live(S.seats.players); $('gameCount').textContent = t().live(S.seats.players); }
    $('claimTitle').textContent = t().claimT(S.host);
    if (S.screen === 'game') renderGame();
  }

  var shownCard = null;
  function renderGame() {
    var card = cardById(S.current);
    var total = S.total || (S.deck ? S.deck.cards.length : 0);
    var n = S.called.length;
    $('waiting').classList.toggle('hidden', !!card);
    $('cur').classList.toggle('hidden', !card);
    $('waitDeck').textContent = S.deck ? S.deck.name + (S.caller ? ' · ' + S.caller : '') : '';
    if (card) {
      var box = document.querySelector('.cur .c');
      var src = imgFor(card, true);
      var img = $('curImg');
      if (img.getAttribute('src') !== src) { if (src) img.setAttribute('src', src); else img.removeAttribute('src'); }
      box.classList.toggle('has-img', !!src);
      $('curPh').textContent = numFor(card);
      $('curNum').textContent = '#' + numFor(card);
      $('curName').textContent = nameOf(card);
      $('curSub').textContent = otherName(card);
      if (shownCard !== S.current) {
        box.classList.remove('flip'); void box.offsetWidth; box.classList.add('flip');
        if (shownCard !== null && navigator.vibrate) navigator.vibrate(40);
        shownCard = S.current;
      }
    }
    $('curCount').textContent = String(n);
    $('curOf').textContent = t().of(total);
    $('curFill').style.width = (total ? Math.min(100, n / total * 100) : 0) + '%';
    $('paused').classList.toggle('hidden', S.status !== 'paused');

    // Search: number or name (Spanish or English), like the app's History page.
    var ans = $('answer'), q = norm(S.query), found = null;
    if (q && S.deck) {
      if (/^\d+$/.test(q)) { var k = parseInt(q, 10); found = S.deck.type === 'custom' ? S.deck.cards[k - 1] || null : cardById(k); }
      else {
        var strip = function (s) { return norm(s).replace(/^(el|la|las|los|the) /, ''); };
        for (var i = 0; i < S.deck.cards.length && !found; i++) { var c = S.deck.cards[i]; if (norm(c.es).indexOf(q) >= 0 || strip(c.es).indexOf(q) === 0) found = c; }
        for (var j = 0; j < S.deck.cards.length && !found; j++) { var d = S.deck.cards[j]; if (norm(d.en).indexOf(q) >= 0) found = d; }
      }
    }
    var hitId = null;
    if (!q) ans.classList.add('hidden');
    else if (!found) { ans.className = 'answer none'; ans.innerHTML = '<div class="a2">' + esc(t().noMatch) + '</div>'; }
    else {
      var order = S.called.indexOf(found.id) + 1;
      hitId = found.id;
      ans.className = 'answer' + (order ? '' : ' no');
      var src2 = imgFor(found, false);
      ans.innerHTML = (src2 ? '<img src="' + esc(src2) + '" alt="">' : '') +
        '<div><div class="a1">' + esc(nameOf(found)) + ' #' + esc(numFor(found)) + '</div><div class="a2">' + esc(order ? t().yes(order) : t().notYet) + '</div></div>' +
        '<div class="dot">' + (order
          ? '<svg viewBox="0 0 24 24" fill="none" stroke="#062B2B" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
          : '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>') + '</div>';
    }

    // Called (newest first, with call order) / not called yet (deck order).
    var calledSet = {}; S.called.forEach(function (id) { calledSet[id] = true; });
    var rest = S.deck ? S.deck.cards.filter(function (c) { return !calledSet[c.id]; }) : [];
    $('tabCalled').textContent = t().calledTab(n);
    $('tabRest').textContent = t().restTab(rest.length);
    $('tabCalled').classList.toggle('on', S.tab === 'called');
    $('tabRest').classList.toggle('on', S.tab === 'rest');
    var grid = $('grid'), html = '';
    if (S.tab === 'called') {
      var newest = S.called.slice().reverse();
      newest.forEach(function (id, k) {
        var cc = cardById(id); if (!cc) return;
        html += '<div class="t' + (k === 0 ? ' latest' : '') + (id === hitId ? ' hit' : '') + '"><div class="f' + (imgFor(cc) ? ' has-img' : '') + '">' + cardFace(cc) + '</div>' +
          '<span class="o">' + (n - k) + '</span>' + (k === 0 ? '<span class="tag">' + esc(t().latest) + '</span>' : '') + '</div>';
      });
    } else {
      rest.forEach(function (cc) {
        html += '<div class="t' + (cc.id === hitId ? ' hit' : '') + '"><div class="f' + (imgFor(cc) ? ' has-img' : '') + '">' + cardFace(cc) + '</div></div>';
      });
    }
    if (grid.getAttribute('data-html') !== html) { grid.innerHTML = html; grid.setAttribute('data-html', html); }
    grid.classList.toggle('rest', S.tab === 'rest');
    var empty = $('gridEmpty');
    empty.classList.toggle('hidden', !!html);
    empty.textContent = S.tab === 'called' ? t().noneCalled : t().allCalled;

    // ¡Lotería! (one call per 15 s)
    var cooling = Date.now() - S.claimedAt < 15000;
    $('loteriaBtn').disabled = cooling;
    $('loteriaText').textContent = cooling ? t().told : t().loteria;

    $('offline').classList.toggle('hidden', !(S.joined && S.lastMsg && Date.now() - S.lastMsg > 40000));
    $('offline').textContent = t().reconnecting(S.host);

    renderWinner();
    renderTie();
  }

  function renderWinner() {
    var on = S.status === 'winner';
    $('winner').classList.toggle('hidden', !on);
    if (on) $('claimSheet').classList.add('hidden'); // the host decided: the winner screen takes over
    if (!on) { $('confetti').innerHTML = ''; return; }
    var named = (S.winners || []).filter(function (w) { return w && !/^(winner|ganador|manual winner)$/i.test(String(w).trim()); });
    $('winnerNames').textContent = named.length ? named.join(' · ') : t().winner;
    if (!$('confetti').innerHTML) {
      var colors = ['#FEB500', '#14B8B8', '#EB4C1B', '#8B5CF6', '#F9EFE7', '#2E9E6B'], h = '';
      for (var i = 0; i < 50; i++) h += '<i style="left:' + Math.random() * 100 + '%;background:' + colors[i % 6] + ';animation-duration:' + (3 + Math.random() * 3) + 's;animation-delay:' + (-Math.random() * 5) + 's"></i>';
      $('confetti').innerHTML = h;
    }
  }

  function renderTie() {
    var tie = S.status === 'tie' ? S.tie : null;
    $('tie').classList.toggle('hidden', !tie);
    if (!tie) return;
    var picks = tie.picks || [];
    var up = picks.filter(function (p) { return p.id != null; }).length;
    var st;
    if (tie.phase === 'done') { var top = picks.filter(function (p) { return p.top; })[0]; st = top && top.who ? t().tieWins(tie.winner || top.who) : t().winner; }
    else if (tie.phase === 'reveal') st = t().tieAll;
    else st = tie.next ? t().tieNext(tie.next) : t().tieEach;
    $('tieStatus').textContent = st;
    var h = '';
    picks.forEach(function (p) {
      var c = p.id != null ? cardById(p.id) : null, src = c ? imgFor(c) : '';
      h += '<div class="tt' + (p.top ? ' lead' : '') + '"><div class="f">' +
        (c ? (src ? '<img src="' + esc(src) + '" alt="">' : '<span class="ph" style="position:static;color:#fff">' + esc(numFor(c)) + '</span>') : '<img class="back" src="img/rooster.png" alt="">') +
        '</div><div class="who">' + esc(p.who || '') + '</div></div>';
    });
    $('tieGrid').innerHTML = h;
    void up;
  }

  // ---------------------------------------------------------------- room
  function connect(code) {
    disconnect();
    S.code = code; S.deck = null; S.host = ''; S.players = 0; S.sid = null; S.seq = -1; S.joined = false; S.lastMsg = 0;
    shownCard = null;
    history.replaceState(null, '', '?c=' + code);
    $('notFound').classList.add('hidden');
    show('joining');
    var ch = sb.channel('live:' + code, { config: { broadcast: { self: false }, presence: { key: pid } } });
    channel = ch;
    ch.on('broadcast', { event: 'hello' }, function (m) { if (channel === ch) onHello(m.payload || {}); });
    ch.on('broadcast', { event: 'state' }, function (m) { if (channel === ch) onState(m.payload || {}); });
    ch.on('broadcast', { event: 'seats' }, function (m) { if (channel === ch) onSeats(m.payload || {}); });
    ch.on('broadcast', { event: 'end' }, function () { if (channel === ch) { disconnect(); show('ended'); } });
    ch.on('presence', { event: 'sync' }, function () {
      if (channel !== ch) return;
      var st = ch.presenceState() || {};
      S.players = Object.keys(st).filter(function (k) { return k !== 'host'; }).length;
      if (S.seats && typeof S.seats.players === 'number') S.players = S.seats.players;
      render();
    });
    ch.subscribe(function (status) {
      if (channel !== ch) return;
      if (status === 'SUBSCRIBED') {
        if (S.joined) track();
        ch.send({ type: 'broadcast', event: 'sync', payload: {} });
      }
    });
    clearTimeout(foundTimer);
    foundTimer = setTimeout(function () { if (channel === ch && !S.deck) $('notFound').classList.remove('hidden'); }, 8000);
  }

  function disconnect() {
    clearTimeout(foundTimer);
    if (channel) { var ch = channel; channel = null; try { ch.untrack(); } catch (e) {} try { sb.removeChannel(ch); } catch (e) {} }
  }

  function track() {
    if (!channel) return;
    channel.track({ name: (localStorage.getItem('ld_name') || '').slice(0, 24) }).catch(function () {});
  }

  function onHello(m) {
    S.lastMsg = Date.now();
    if (m.deck) S.deck = m.deck;
    S.host = m.host || '';
    // "El Gallo (Spanish)" → "El Gallo", like the app shows it.
    S.caller = m.caller && m.caller.name ? String(m.caller.name).replace(/\s*\((Spanish|English|Bilingual|Español|Inglés|Bilingüe)\)\s*$/i, '') : '';
    if (m.lang && !S.langChosen) S.lang = m.lang === 'en' ? 'en' : 'es';
    if (S.screen === 'joining') { if (S.joined) placeJoined(); else show('join'); } else render();
  }

  /** Spots: free hosts let the first players in; the rest see "game is full" until a spot opens. */
  function onSeats(m) {
    S.seats = { admitted: m.admitted || [], limit: m.limit || null, full: !!m.full, players: m.players };
    if (typeof m.players === 'number') S.players = m.players;
    placeJoined();
  }
  function seated() { return !S.seats || S.seats.limit === null || S.seats.admitted.indexOf(pid) >= 0; }
  /** After joining: the game when there's a spot for this phone, else the "full" screen. */
  function placeJoined() {
    if (!S.joined) { render(); return; }
    var want = seated() ? 'game' : 'full';
    if (S.screen === 'game' || S.screen === 'full' || S.screen === 'joining') { if (S.screen !== want) show(want); else render(); }
    else render();
  }

  function onState(m) {
    S.lastMsg = Date.now();
    if (m.sid !== S.sid) { S.sid = m.sid; S.seq = -1; }
    if (typeof m.seq === 'number' && m.seq <= S.seq) return;
    if (typeof m.seq === 'number') S.seq = m.seq;
    if (m.status) S.status = m.status;
    if ('current' in m) S.current = m.current;
    if (m.called) S.called = m.called;
    if (m.total) S.total = m.total;
    S.winners = m.winners || [];
    S.tie = m.tie || null;
    if (!S.deck && channel) channel.send({ type: 'broadcast', event: 'sync', payload: {} });
    render();
  }

  // ---------------------------------------------------------------- actions
  function startWith(raw) {
    var code = String(raw || '').toUpperCase().replace(ALPHABET, '');
    if (code.length !== 6) { $('codeErr').textContent = t().badCode; return; }
    $('codeErr').textContent = '';
    connect(code);
  }

  $('codeForm').addEventListener('submit', function (e) { e.preventDefault(); startWith($('codeInput').value); });
  $('codeInput').addEventListener('input', function () {
    var v = this.value.toUpperCase().replace(ALPHABET, '').slice(0, 6);
    this.value = v.length > 3 ? v.slice(0, 3) + '-' + v.slice(3) : v;
  });
  $('tryOther').addEventListener('click', function () { disconnect(); show('code'); });
  $('nameForm').addEventListener('submit', function (e) {
    e.preventDefault();
    localStorage.setItem('ld_name', $('nameInput').value.replace(/\s+/g, ' ').trim().slice(0, 24));
    S.joined = true;
    track();
    // The host answers with who has a spot; until then show the game (the full screen replaces it if needed).
    show('game');
  });
  $('tabCalled').addEventListener('click', function () { S.tab = 'called'; render(); });
  $('tabRest').addEventListener('click', function () { S.tab = 'rest'; render(); });
  $('search').addEventListener('input', function () { S.query = this.value; render(); });
  $('loteriaBtn').addEventListener('click', function () {
    if (!channel || Date.now() - S.claimedAt < 15000) return;
    S.claimedAt = Date.now();
    channel.send({ type: 'broadcast', event: 'claim', payload: { id: pid, name: localStorage.getItem('ld_name') || '' } });
    if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
    $('claimSheet').classList.remove('hidden');
    render();
    setTimeout(render, 15100);
  });
  $('claimOk').addEventListener('click', function () { $('claimSheet').classList.add('hidden'); });
  $('leaveBtn').addEventListener('click', function () { $('leaveSheet').classList.remove('hidden'); });
  $('leaveNo').addEventListener('click', function () { $('leaveSheet').classList.add('hidden'); });
  $('leaveYes').addEventListener('click', function () { $('leaveSheet').classList.add('hidden'); disconnect(); S.joined = false; show('code'); });
  $('joinOther').addEventListener('click', function () { show('code'); });
  $('fullRetry').addEventListener('click', function () { if (channel) { track(); channel.send({ type: 'broadcast', event: 'sync', payload: {} }); } });
  // Download links go to this phone's store (both buttons on a computer).
  var storeUrl = IS_ANDROID ? PLAY_STORE : APP_STORE;
  var storeLinks = document.querySelectorAll('[data-store]');
  for (var si = 0; si < storeLinks.length; si++) storeLinks[si].setAttribute('href', storeUrl);

  var langBtns = document.querySelectorAll('[data-lang]');
  for (var i = 0; i < langBtns.length; i++) langBtns[i].addEventListener('click', function () {
    S.lang = S.lang === 'en' ? 'es' : 'en'; S.langChosen = true; localStorage.setItem('ld_lang', S.lang); render();
  });

  // Keep the screen on while following the game (supported on recent iPhone and Android browsers).
  function keepAwake() {
    if (wakeLock || !('wakeLock' in navigator)) return;
    navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; l.addEventListener('release', function () { wakeLock = null; }); }).catch(function () {});
  }
  function releaseAwake() { if (wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; } }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    if (S.screen === 'game') keepAwake();
    // Back from the background: ask for everything again in case messages were missed.
    if (channel) channel.send({ type: 'broadcast', event: 'sync', payload: {} });
  });
  setInterval(function () { if (S.screen === 'game') render(); }, 10000);

  // ---------------------------------------------------------------- start
  $('nameInput').value = localStorage.getItem('ld_name') || '';
  var fromLink = new URLSearchParams(location.search).get('c');
  if (fromLink) startWith(fromLink); else show('code');
})();
