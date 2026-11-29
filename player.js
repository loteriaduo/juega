/*
 * Lotería Duo · live game player page (https://juega.loteriaduo.com/?c=CODE).
 *
 * The host's app opens a Supabase Realtime room "live:<CODE>" (src/services/LiveService.ts) and
 * sends the same game snapshot the TV gets. This page joins the room, shows the game like the
 * app's History page, and sends "¡Lotería!" to the host. No account. Each player types a name and
 * picks a character (characters.js); everyone in the game sees who joined. Paper tablas stay.
 *
 * Messages: host → hello (deck, caller, host) · state (game + live: players, calls, vote, false
 *                  alarms) · seats · kick · end
 *           player → sync · claim ({ id, name, ch }) · unclaim · vote ({ id, choice }) · tiepick ({ id, slot })
 *           presence: { name, ch }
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
      joinTitle: 'Únete a un juego', joinSub: 'Escribe el código del juego. Lo ves en la pantalla del anfitrión o en el mensaje que te mandó.',
      find: 'Buscar juego', noApp: 'No necesitas la app ni cuenta.', badCode: 'El código tiene 6 letras y números.',
      looking: 'Buscando el juego…', notFound: 'No encontramos ese juego. Revisa el código o pídele uno nuevo al anfitrión.',
      otherCode: 'Escribir otro código', host: function (h) { return h ? 'Lotería de ' + h : 'Lotería Duo'; },
      live: function (n) { return n === 1 ? '1 en vivo' : n + ' en vivo'; },
      livePlayers: function (n) { return n === 1 ? '1 jugador en vivo' : n + ' jugadores en vivo'; },
      namePh: 'Tu nombre', nameHint: 'Así te verán los demás jugadores.', joinBtn: 'Unirme al juego',
      paper: 'Tu tabla y tus frijolitos siguen siendo de papel.', waitingFirst: 'Esperando la primera carta…',
      nameLabel: '¿Cómo te llamas?', pickLabel: 'Elige tu personaje', needName: 'Escribe tu nombre para unirte.', needCh: 'Elige un personaje para unirte.',
      nameTaken: function (n) { return 'Ya hay alguien llamado ' + n + ' en el juego. Agrega tu inicial, por ejemplo "' + n + ' G."'; },
      tapOther: 'Toca otro para cambiarlo', pickOne: 'Elige uno', nChars: function (n) { return n + ' personajes'; },
      meIn: function (n) { return '¡Ya estás dentro, ' + n + '!'; },
      waitStart: function (h) { return 'El juego empieza cuando ' + (h || 'el anfitrión') + ' toque Jugar. Aquí en tu teléfono vas a ver cada carta.'; },
      tvLine: function (h) { return h ? 'También se ve en la TV de ' + h + '.' : 'También se ve en la TV.'; },
      listenTip: '¿Juegas desde lejos sin llamada? Activa Escuchar las cartas.',
      lMute: 'Silenciar', lUnmute: 'Activar sonido', lRepeat: 'Repetir', lEs: 'Español', lEn: 'English', lBoth: 'Ambos',
      lNormal: 'Normal', lSlow: 'Lento', lHint: 'Para el volumen, usa los botones de tu teléfono.', lLangL: 'Idioma', lRateL: 'Velocidad',
      lCaller: function (n) { return n ? 'Escuchas a ' + n + ', el cantor de este juego.' : 'Escuchas al cantor de este juego.'; },
      newBy: function (h) { return (h || 'El anfitrión') + ' empezó un juego nuevo.'; }, letsPlay: '¡A jugar!',
      alsoCalled: function (w, n, h) { return w + (n > 1 ? ' también cantaron' : ' también cantó') + ' Lotería. ' + (h || 'El anfitrión') + ' revisa las tablas y decide: desempate o dividir el bote.'; },
      voteWait: function (w, n) { return 'Esperando a que ' + w + (n > 1 ? ' decidan…' : ' decida…'); }, voteDone: function (h) { return 'Ya votaron. ' + (h || 'El anfitrión') + ' decide.'; },
      winPot: function (v) { return 'Bote: ' + v; }, winEach: function (v) { return v + ' para cada uno'; }, winYou: function (v) { return 'Te tocan ' + v; },
      loteriaWait: '¡Lotería! · cuando salga la primera carta', playersT: 'Jugadores', editMe: 'Cambiar nombre o personaje', you: 'Tú',
      boardsQ: '¿Cuántas tablas juegas?', typeHint: 'Toca el número para escribirlo', lessB: 'Menos tablas', moreB: 'Más tablas',
      board: function (n) { return n === 1 ? 'tabla' : 'tablas'; }, payMine: function (per, mine) { return per + ' por tabla · pones ' + mine; },
      inPlay: function (n) { return n + (n === 1 ? ' tabla en juego' : ' tablas en juego'); }, potBy: function (per) { return 'Bote · ' + per + ' por tabla'; },
      noPot: 'Sin bote en este juego', yourBoards: 'Tus tablas', lockedB: 'Fijas durante este juego',
      newGame: '¡Juego nuevo!', newQ: '¿Cuántas tablas en este juego?', lastTime: function (n) { return 'El juego pasado jugaste ' + n + '.'; }, doneB: 'Listo',
      listenT: 'Escuchar las cartas', listenS: '· Tu teléfono lee cada carta. Para jugar desde lejos.',
      sentT: '¡Lotería enviada!', claimText: function (h) { return 'Avisamos a ' + (h || 'el anfitrión') + '. Ten tu tabla lista para que la revise.'; },
      fxSound: 'Sonido', fxVib: 'Vibra', cancelClaim: 'Falsa alarma', and: 'y',
      says: function (n) { return '¡' + n + ' dice Lotería!'; }, sayMany: function (n) { return '¡' + n + ' dicen Lotería!'; },
      checking: function (h) { return (h || 'El anfitrión') + ' está revisando su tabla'; }, checkingMany: function (h) { return (h || 'El anfitrión') + ' revisa sus tablas y decide: desempate o dividir el bote'; },
      falseT: 'Falsa alarma', falseS: function (n) { return 'A ' + n + ' le faltó una carta. ¡El juego sigue!'; }, falseMine: 'No era Lotería esta vez. ¡El juego sigue!',
      voteTitle: function (n) { return '¡Tienes Lotería, ' + n + '!'; }, voteSub: function (o) { return o + ' también. ¿Qué prefieres?'; },
      voteTieT: 'Desempate', voteTieS: function (p) { return p ? 'Gana la carta más alta y se lleva ' + p.total : 'Gana la carta más alta'; },
      voteSplitT: 'Dividir el pozo', voteSplitS: function (p) { return p ? p.each + ' para cada uno' : 'Todos ganan'; },
      voteTap: 'Toca una opción para votar', voted: function (c, w) { return 'Votaste por ' + (c === 'split' ? 'dividir' : 'desempate') + (w ? '. Esperando a ' + w + '…' : '.'); },
      allVoted: function (h) { return 'Todos votaron. ' + (h || 'El anfitrión') + ' decide.'; },
      voting: function (n) { return n + ' votan: ¿desempate o dividir el pozo?'; },
      yourTurn: function (n) { return '¡Tu turno, ' + n + '! Elige una carta.'; }, turnOf: function (n) { return n + ' está eligiendo desde su teléfono'; },
      tapFlip: 'Toca para voltear', secs: function (n) { return n + ' s'; },
      kicked: function (h) { return (h || 'El anfitrión') + ' te quitó del juego. Puedes volver a entrar con otro nombre.'; },
      backApp: 'Volver a Lotería Duo', leaveToApp: 'Salir y volver a la app',
      youWon: '¡Ganaste!',
      latest: 'Última', of: function (n) { return 'de ' + n; }, paused: 'En pausa', nextIn: 'Siguiente carta',
      search: '¿Ya salió? Busca una carta', yes: function (n) { return 'Sí salió · fue la ' + n + 'ª'; }, notYet: 'Todavía no sale',
      noMatch: 'No hay una carta con ese nombre.', calledTab: function (n) { return 'Cantadas (' + n + ')'; }, restTab: function (n) { return 'Faltan (' + n + ')'; },
      noneCalled: 'Todavía no sale ninguna carta.', allCalled: 'Ya salieron todas.',
      loteria: '¡Lotería!', told: 'Avisado', claimT: function (h) { return h ? '¡Le avisamos a ' + h + '!' : '¡Le avisamos al anfitrión!'; },
      showTabla: 'Muéstrale tu tabla para que la revise.', keepWatching: 'Seguir viendo',
      decTie: '¡Desempate!', decSplit: '¡Dividen el bote!', decTieS: function (n) { return n + ' juegan desempate: gana la carta más alta'; },
      decSplitS: function (n, each) { return each ? n + ' · ' + each + ' para cada uno' : n + ' comparten el premio'; }, decYouSplit: function (each) { return each ? '¡Ganaste! Te tocan ' + each + '.' : '¡Ganaste! Compartes el premio.'; },
      decNext: 'En un momento…',
      leaveT: '¿Salir del juego?', leaveS: 'Le avisamos al anfitrión y a los demás. Puedes volver con el mismo código mientras el juego siga en vivo.', leaveGame: 'Salir del juego', leftS: function (n) { return n + ' salió del juego'; }, stay: 'Seguir viendo', leave: 'Salir',
      webNote: 'Estás en la versión web ·', getApp: 'Descarga la app',
      reconnecting: function (h) { return 'Reconectando con ' + (h || 'el anfitrión') + '…'; },
      ended: function (h) { return h ? 'El juego de ' + h + ' terminó' : 'El juego terminó'; }, thanks: '¡Gracias por jugar!', otherGame: 'Unirme a otro juego',
      winner: '¡Tenemos ganador!', tieTitle: 'Desempate', tieSub: 'Gana la carta más alta',
      tieWho: function (n) { return n + ' empataron · gana la carta más alta'; }, tieReveal: '¡Todos eligieron! A ver cuál es la más alta…',
      tieYouWon: '¡Ganaste el desempate!', tieWinCard: function (name, num) { return 'Carta más alta: ' + name + ' (#' + num + ')'; },
      tieWinNext: function (h) { return (h ? h : 'El anfitrión') + ' sigue con el juego en un momento.'; },
      tieNext: function (n) { return n + ', elige una carta'; }, tieEach: 'Cada jugador elige una carta', tieAll: '¡Todos eligieron!',
      tieWins: function (n) { return '¡Gana ' + n + '!'; }, langBtn: 'English', langOffer: ['Prefer English?', 'Tap here'],
      fullTitle: 'Este juego está lleno', retry: 'Intentar de nuevo',
      fullText: function (h, l) { return (h ? 'Lotería de ' + h : 'Este juego') + ' tiene ' + l + ' de ' + l + ' lugares. Le avisamos al anfitrión que quieres entrar.'; },
      getOn: 'Descárgala en', soonOn: 'Próximamente en',
      meanwhile: 'Mientras tanto…', meanwhileSub: 'Descarga Lotería Duo y juega tu propia Lotería con tu familia.',
      ownGame: 'Juega tu propia Lotería', ownGameSub: 'Cantador con voz, 54 cartas, desempate y TV. Gratis en tu teléfono.',
    },
    en: {
      joinTitle: 'Join a game', joinSub: "Enter the game code. It's on the host's screen or in the message they sent you.",
      find: 'Find game', noApp: "You don't need the app or an account.", badCode: 'The code has 6 letters and numbers.',
      looking: 'Looking for the game…', notFound: "We couldn't find that game. Check the code or ask the host for a new one.",
      otherCode: 'Enter another code', host: function (h) { return h ? h + "'s Lotería" : 'Lotería Duo'; },
      live: function (n) { return n + ' live'; },
      livePlayers: function (n) { return n === 1 ? '1 live player' : n + ' live players'; },
      namePh: 'Your name', nameHint: 'This is how the other players will see you.', joinBtn: 'Join the game',
      paper: 'Your tabla and beans stay on paper.', waitingFirst: 'Waiting for the first card…',
      nameLabel: "What's your name?", pickLabel: 'Pick your character', needName: 'Type your name to join.', needCh: 'Pick a character to join.',
      nameTaken: function (n) { return 'Someone in the game is already called ' + n + '. Add your initial, like "' + n + ' G."'; },
      tapOther: 'Tap another to change it', pickOne: 'Pick one', nChars: function (n) { return n + ' characters'; },
      meIn: function (n) { return "You're in, " + n + '!'; },
      waitStart: function (h) { return 'The game starts when ' + (h || 'the host') + " taps Play. You'll see every card right here on your phone."; },
      tvLine: function (h) { return h ? "You can also watch it on " + h + "'s TV." : 'You can also watch it on the TV.'; },
      listenTip: 'Playing from far away without a call? Turn on Hear the cards.',
      lMute: 'Mute', lUnmute: 'Unmute', lRepeat: 'Repeat', lEs: 'Español', lEn: 'English', lBoth: 'Both',
      lNormal: 'Normal', lSlow: 'Slow', lHint: "For volume, use your phone's volume buttons.", lLangL: 'Language', lRateL: 'Speed',
      lCaller: function (n) { return n ? "You're hearing " + n + ", this game's caller." : "You're hearing this game's caller."; },
      newBy: function (h) { return (h || 'The host') + ' started a new game.'; }, letsPlay: "Let's play!",
      alsoCalled: function (w, n, h) { return w + ' also called Lotería. ' + (h || 'The host') + ' is checking the tablas, then decides: tie breaker or split the pot.'; },
      voteWait: function (w) { return 'Waiting for ' + w + ' to decide…'; }, voteDone: function (h) { return 'They voted. ' + (h || 'The host') + ' decides.'; },
      winPot: function (v) { return 'Pot: ' + v; }, winEach: function (v) { return v + ' each'; }, winYou: function (v) { return 'You get ' + v; },
      loteriaWait: '¡Lotería! · once the first card is called', playersT: 'Players', editMe: 'Change name or character', you: 'You',
      boardsQ: 'How many boards are you playing?', typeHint: 'Tap the number to type it', lessB: 'Fewer boards', moreB: 'More boards',
      board: function (n) { return n === 1 ? 'board' : 'boards'; }, payMine: function (per, mine) { return per + ' per board · you put in ' + mine; },
      inPlay: function (n) { return n + (n === 1 ? ' board in play' : ' boards in play'); }, potBy: function (per) { return 'Pot · ' + per + ' per board'; },
      noPot: 'No pot this game', yourBoards: 'Your boards', lockedB: 'Locked for this game',
      newGame: 'New game!', newQ: 'How many boards this game?', lastTime: function (n) { return 'Last game you played ' + n + '.'; }, doneB: 'Done',
      listenT: 'Hear the cards', listenS: '· Your phone reads each card aloud. For playing from far away.',
      sentT: '¡Lotería! sent', claimText: function (h) { return 'We told ' + (h || 'the host') + '. Have your tabla ready to check.'; },
      fxSound: 'Sound', fxVib: 'Vibrate', cancelClaim: 'False alarm', and: 'and',
      says: function (n) { return n + ' says ¡Lotería!'; }, sayMany: function (n) { return n + ' say ¡Lotería!'; },
      checking: function (h) { return (h || 'The host') + ' is checking their tabla'; }, checkingMany: function (h) { return (h || 'The host') + ' is checking their tablas, then decides: tie breaker or split the pot'; },
      falseT: 'False alarm', falseS: function (n) { return n + ' was missing a card. The game goes on!'; }, falseMine: 'Not a Lotería this time. The game goes on!',
      voteTitle: function (n) { return 'You have Lotería, ' + n + '!'; }, voteSub: function (o) { return o + ' too. What would you like?'; },
      voteTieT: 'Tie Breaker', voteTieS: function (p) { return p ? 'Highest card takes it all: ' + p.total : 'Highest card wins'; },
      voteSplitT: 'Split the pot', voteSplitS: function (p) { return p ? p.each + ' each' : 'Everyone wins'; },
      voteTap: 'Tap an option to vote', voted: function (c, w) { return 'You voted to ' + (c === 'split' ? 'split' : 'play a tie breaker') + (w ? '. Waiting for ' + w + '…' : '.'); },
      allVoted: function (h) { return 'Everyone voted. ' + (h || 'The host') + ' decides.'; },
      voting: function (n) { return n + ' are voting: tie breaker or split the pot?'; },
      yourTurn: function (n) { return 'Your turn, ' + n + '! Pick a card.'; }, turnOf: function (n) { return n + ' is picking on their phone'; },
      tapFlip: 'Tap to flip', secs: function (n) { return n + 's'; },
      kicked: function (h) { return (h || 'The host') + ' removed you from the game. You can join again with another name.'; },
      backApp: 'Back to Lotería Duo', leaveToApp: 'Leave and go back to the app',
      youWon: 'You won!',
      latest: 'Latest', of: function (n) { return 'of ' + n; }, paused: 'Paused', nextIn: 'Next card',
      search: 'Was it called? Search a card', yes: function (n) { return 'Called · it was card ' + n + ' to come out'; }, notYet: 'Not called yet',
      noMatch: 'No card with that name.', calledTab: function (n) { return 'Called (' + n + ')'; }, restTab: function (n) { return 'Not called yet (' + n + ')'; },
      noneCalled: 'No cards called yet.', allCalled: 'Every card has been called.',
      loteria: '¡Lotería!', told: 'Sent', claimT: function (h) { return h ? 'We told ' + h + '!' : 'We told the host!'; },
      showTabla: 'Show them your tabla so they can check it.', keepWatching: 'Keep watching',
      decTie: 'Tie breaker!', decSplit: 'They split the pot!', decTieS: function (n) { return n + ' play a tie breaker: highest card wins'; },
      decSplitS: function (n, each) { return each ? n + ' · ' + each + ' each' : n + ' share the prize'; }, decYouSplit: function (each) { return each ? 'You won! Your share: ' + each + '.' : 'You won! You share the prize.'; },
      decNext: 'In a moment…',
      leaveT: 'Leave the game?', leaveS: "We'll let the host and everyone know. You can come back with the same code while the game is live.", leaveGame: 'Leave the game', leftS: function (n) { return n + ' left the game'; }, stay: 'Keep watching', leave: 'Leave',
      webNote: "You're on the web version ·", getApp: 'Get the app',
      reconnecting: function (h) { return 'Reconnecting to ' + (h || 'the host') + '…'; },
      ended: function (h) { return h ? h + "'s game has ended" : 'The game has ended'; }, thanks: 'Thanks for playing!', otherGame: 'Join another game',
      winner: 'We have a winner!', tieTitle: 'Tie Breaker', tieSub: 'Highest card wins',
      tieWho: function (n) { return n + ' are tied · highest card wins'; }, tieReveal: 'Everyone picked! Finding the highest card…',
      tieYouWon: 'You won the tie breaker!', tieWinCard: function (name, num) { return 'Highest card: ' + name + ' (#' + num + ')'; },
      tieWinNext: function (h) { return (h ? h : 'The host') + ' will continue the game in a moment.'; },
      tieNext: function (n) { return n + ', pick a card'; }, tieEach: 'Each player picks a card', tieAll: 'Everyone picked!',
      tieWins: function (n) { return n + ' wins!'; }, langBtn: 'Español', langOffer: ['¿Prefieres español?', 'Toca aquí'],
      fullTitle: 'This game is full', retry: 'Try again',
      fullText: function (h, l) { return (h ? h + "'s game" : 'This game') + ' has ' + l + ' of ' + l + ' spots taken. We told the host you want to join.'; },
      getOn: 'Download on the', soonOn: 'Coming soon to',
      meanwhile: 'Meanwhile…', meanwhileSub: 'Get Lotería Duo and play your own Lotería with your family.',
      ownGame: 'Play your own Lotería', ownGameSub: 'Voice caller, 54 cards, tie breaker and TV. Free on your phone.',
    },
  };

  // ---------------------------------------------------------------- state
  // 'es' or 'en' from the phone's language list (the first one of the two it finds), else ''.
  var PHONE_LANG = (function () {
    var list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']);
    for (var i = 0; i < list.length; i++) { var l = String(list[i] || '').slice(0, 2).toLowerCase(); if (l === 'es' || l === 'en') return l; }
    return '';
  })();
  var GLOBE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/></svg>';
  var MAX_BOARDS = 50; // most boards one person can play (same as the app)
  var S = {
    // The phone's own language first (a Spanish phone sees Spanish, even if the host's app is in English).
    lang: localStorage.getItem('ld_lang') || PHONE_LANG || 'es',
    langChosen: !!localStorage.getItem('ld_lang') || !!PHONE_LANG,
    code: '', screen: 'code', joined: false,
    host: '', deck: null, caller: '', players: 0,
    sid: null, seq: -1, status: 'ready', current: null, called: [], total: 0, winners: [], tie: null,
    tab: 'called', query: '', lastMsg: 0, claimedAt: 0,
    seats: null,           // { admitted: [ids], limit, full, players } from the host (null until it says)
    live: null,            // { roster, claims, vote, result } from the host (older apps send none)
    myName: (localStorage.getItem('ld_name') || '').slice(0, 20),
    myCh: localStorage.getItem('ld_ch') || '',
    myBoards: clampB(localStorage.getItem('ld_boards') || 1), // how many tablas this phone plays
    pickTab: 0, listen: sessionStorage.getItem('ld_listen') === '1', // off each time the page opens
    // "Hear the cards": muted for now, which names to read, and how fast (kept for next time).
    lMuted: false, lLang: localStorage.getItem('ld_llang') || 'auto', lRate: localStorage.getItem('ld_lrate') === 'slow' ? 'slow' : 'normal',
    kickedMsg: '', myClaimAt: 0,
    // Opened from the Lotería Duo app ("Unirse a un juego"): offer the way back, skip download prompts.
    fromApp: new URLSearchParams(location.search).get('app') === '1' || sessionStorage.getItem('ld_fromapp') === '1',
  };
  if (S.fromApp) { sessionStorage.setItem('ld_fromapp', '1'); document.documentElement.classList.add('from-app'); }
  var CH = window.LD_CHARS || { chars: {}, cats: [], order: [], tile: '#2F2468' };
  if (S.myCh && !CH.chars[S.myCh]) S.myCh = '';
  /** A character on its round tile (first letter of the name when there is no character). */
  function avHtml(ch, name, size, cls) {
    var c = ch && CH.chars[ch];
    return '<span class="av' + (cls ? ' ' + cls : '') + '" style="width:' + size + 'px;height:' + size + 'px">' +
      (c ? c.svg : '<b style="font-size:' + Math.round(size * 0.42) + 'px">' + esc((String(name || '?').trim()[0] || '?').toUpperCase()) + '</b>') + '</span>';
  }
  function chName(ch) { var c = CH.chars[ch]; return c ? (S.lang === 'en' ? c.en : c.es) : ''; }
  function andList(names) { return names.length <= 1 ? names.join('') : names.slice(0, -1).join(', ') + ' ' + t().and + ' ' + names[names.length - 1]; }
  function roster() { return (S.live && S.live.roster) || []; }
  function playerName(id) { var r = roster(); for (var i = 0; i < r.length; i++) if (r[i].id === id) return r[i].name; return ''; }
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
    for (var j = 0; j < langs.length; j++) {
      if (langs[j].classList.contains('offer')) { var o = t().langOffer; if (langs[j].getAttribute('data-k') !== S.lang) { langs[j].innerHTML = GLOBE_SVG + '<span>' + esc(o[0]) + ' <b>' + esc(o[1]) + '</b></span>'; langs[j].setAttribute('data-k', S.lang); } }
      else langs[j].textContent = langs[j].classList.contains('small') ? (S.lang === 'en' ? 'ES' : 'EN') : t().langBtn;
    }
    $('nameInput').placeholder = t().namePh;
    var tl = document.querySelectorAll('[data-tl]');
    for (var q = 0; q < tl.length; q++) { var lv = t()[tl[q].getAttribute('data-tl')]; if (typeof lv === 'string') tl[q].setAttribute('aria-label', lv); }
    $('leaveYes').textContent = S.fromApp ? t().leaveToApp : t().leave;
    if (!CH.cats.length) $('pick').parentNode && ($('ctabs').style.display = 'none');
    $('search').placeholder = t().search;
    $('joiningText').textContent = t().looking;
    // A message already on screen follows the language too.
    var ek = $('codeErr').getAttribute('data-k'); if (ek && typeof t()[ek] === 'string') $('codeErr').textContent = t()[ek];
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
    $('joinCount').textContent = t().livePlayers(S.players);
    $('gameCount').textContent = t().live(S.players);
    $('endedTitle').textContent = t().ended(S.host);
    var lim = S.seats && S.seats.limit ? S.seats.limit : 10;
    $('fullText').textContent = t().fullText(S.host, lim);
    var seats = ''; for (var i = 0; i < lim && i < 20; i++) seats += '<i>' + USER_SVG + '</i>';
    if ($('seats').getAttribute('data-n') !== String(lim)) { $('seats').innerHTML = seats; $('seats').setAttribute('data-n', String(lim)); }
    if (S.seats && typeof S.seats.players === 'number') { $('joinCount').textContent = t().livePlayers(S.seats.players); $('gameCount').textContent = t().live(S.seats.players); }
    var alsoC = ((S.live && S.live.claims) || []).filter(function (c) { return c.id !== pid; });
    $('claimText').textContent = alsoC.length ? t().alsoCalled(andList(alsoC.map(function (c) { return c.name || '?'; })), alsoC.length, S.host) : t().claimText(S.host);
    $('claimAv').innerHTML = avHtml(S.myCh, S.myName, 96, 'ring');
    $('nameHint').textContent = S.kickedMsg || t().nameHint;
    $('nameHint').classList.toggle('warn', !!S.kickedMsg);
    if (S.screen === 'join') renderPicker();
    renderBoards();
    if (S.screen === 'game') renderGame();
    renderLive();
    renderDecide();
  }

  var shownCard = null, sawLobby = false;
  function renderGame() {
    var card = cardById(S.current);
    var total = S.total || (S.deck ? S.deck.cards.length : 0);
    var n = S.called.length;
    $('waiting').classList.toggle('hidden', !!card);
    $('cur').classList.toggle('hidden', !card);
    if (!card) { renderLobby(); if (S.joined) sawLobby = true; }
    renderGameRoster(!!card);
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
        // Read cards that arrive while watching (not the one already showing when the page opens).
        if (shownCard !== null || sawLobby) speakCard(card);
        shownCard = S.current;
      }
    }
    $('curCount').textContent = String(n);
    $('curOf').textContent = t().of(total);
    $('curFill').style.width = (total ? Math.min(100, n / total * 100) : 0) + '%';
    $('paused').classList.toggle('hidden', S.status !== 'paused');
    renderNext();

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

    // ¡Lotería! (one call per 20 s, like the host's app)
    var cooling = Date.now() - S.claimedAt < 20000;
    // Nothing to win before the first card.
    $('loteriaBtn').disabled = cooling || !card;
    $('loteriaText').textContent = cooling ? t().told : !card ? t().loteriaWait : t().loteria;
    $('loteriaBtn').classList.toggle('wait', !card);
    // Before the first card: a tip for players far away (on a call they hear the caller already).
    $('listenTip').textContent = t().listenTip;
    $('listenTip').classList.toggle('hidden', !!card || S.listen);
    renderListenBar();

    $('offline').classList.toggle('hidden', !(S.joined && S.lastMsg && Date.now() - S.lastMsg > 40000));
    $('offline').textContent = t().reconnecting(S.host);

    renderWinner();
    renderTie();
  }

  // Auto-play countdown sent by the host: counted on this phone's clock from when it arrived.
  var nextTimer = null;
  function renderNext() {
    var left = S.nextAt ? Math.ceil((S.nextAt - Date.now()) / 1000) : 0;
    var on = left > 0 && S.status === 'playing' && S.current != null;
    $('nextIn').classList.toggle('hidden', !on);
    clearTimeout(nextTimer);
    if (!on) return;
    $('nextSecs').textContent = String(left);
    $('nextText').textContent = t().nextIn;
    nextTimer = setTimeout(renderNext, Math.max(50, (S.nextAt - Date.now()) % 1000 || 1000));
  }

  function renderWinner() {
    var on = S.status === 'winner';
    $('winner').classList.toggle('hidden', !on);
    if (on) $('claimSheet').classList.add('hidden'); // the host decided: the winner screen takes over
    if (!on) { $('confetti').innerHTML = ''; return; }
    var named = (S.winners || []).filter(function (w) { return w && !/^(winner|ganador|manual winner)$/i.test(String(w).trim()); });
    $('winnerNames').textContent = named.length ? named.join(' · ') : t().winner;
    // Winners who are players here show with their characters.
    var faces = '', iWon = false;
    named.forEach(function (n) {
      var p = roster().filter(function (x) { return norm(x.name) === norm(n); })[0];
      if (p) { faces += avHtml(p.ch, p.name, named.length > 2 ? 84 : 120, 'ring'); if (p.id === pid) iWon = true; }
    });
    $('winnerFaces').innerHTML = faces;
    $('winnerFaces').classList.toggle('hidden', !faces);
    $('winnerRooster').classList.toggle('hidden', !!faces);
    if (iWon) $('winnerNames').textContent = t().youWon + ' ' + named.join(' · ');
    var wp = pot(), wTotal = wp && wp.total ? wp.total : '', wn = named.length || (S.winners || []).length || 1;
    var wEach = wTotal && wn > 1 ? share(wTotal, wn) : '';
    var wHtml = wTotal ? '<b>' + esc(t().winPot(wTotal)) + '</b>' + (wEach ? '<span>' + esc(iWon ? t().winYou(wEach) : t().winEach(wEach)) + '</span>' : (iWon ? '<span>' + esc(t().winYou(wTotal)) + '</span>' : '')) : '';
    if ($('winnerPot').innerHTML !== wHtml) $('winnerPot').innerHTML = wHtml;
    $('winnerPot').classList.toggle('hidden', !wHtml);
    if (!$('confetti').innerHTML) {
      var colors = ['#FEB500', '#14B8B8', '#EB4C1B', '#8B5CF6', '#F9EFE7', '#2E9E6B'], h = '';
      for (var i = 0; i < 50; i++) h += '<i style="left:' + Math.random() * 100 + '%;background:' + colors[i % 6] + ';animation-duration:' + (3 + Math.random() * 3) + 's;animation-delay:' + (-Math.random() * 5) + 's"></i>';
      $('confetti').innerHTML = h;
    }
  }

  function renderTie() {
    var tie = S.status === 'tie' ? S.tie : null;
    $('tie').classList.toggle('hidden', !tie);
    if (!tie) { if (tieWinKey) { tieWinKey = ''; $('tieConfetti').innerHTML = ''; } return; }
    var picks = tie.picks || [];
    var up = picks.filter(function (p) { return p.id != null; }).length;
    // Who is in the tie (everyone watching knows what's going on, not just the tied players).
    var tied = tie.players && tie.players.length ? tie.players : picks.map(function (p) { return { name: p.who, pid: p.pid }; });
    var meFirst = tied.filter(function (p) { return p.pid && p.pid === pid; }).concat(tied.filter(function (p) { return !(p.pid && p.pid === pid); }));
    var names = meFirst.map(function (p) { return p.pid && p.pid === pid ? t().you : p.name; }).filter(Boolean);
    $('tieWho').textContent = names.length >= 2 ? t().tieWho(andList(names)) : t().tieSub;
    var st;
    if (tie.phase === 'done') { var top = picks.filter(function (p) { return p.top; })[0]; st = top && top.who ? t().tieWins(tie.winner || top.who) : t().winner; }
    else if (tie.phase === 'reveal') st = t().tieReveal;
    else st = tie.next ? t().tieNext(tie.next) : t().tieEach;
    renderTieWin(tie, picks);
    $('tieStatus').classList.toggle('reveal', tie.phase === 'reveal');
    $('tieStatus').classList.toggle('hidden', tie.phase === 'done');
    // Live tie breaker: the player whose turn it is taps their own face-down card here.
    var turn = tie.phase === 'pick' ? tie.turn : null, myTurn = !!(turn && turn.pid === pid);
    var left = turn && turn.endsAt ? Math.max(0, Math.ceil((turn.endsAt - Date.now()) / 1000)) : 0;
    if (myTurn && !S.turnSeen) { S.turnSeen = true; soundTurn(); if (navigator.vibrate) navigator.vibrate([80, 60, 80]); }
    if (!myTurn) S.turnSeen = false;
    if (turn) st = myTurn ? t().yourTurn(turn.name || S.myName) : t().turnOf(turn.name);
    $('tieStatus').textContent = st;
    var tt = $('tieTurn');
    tt.classList.toggle('hidden', !turn);
    if (turn) tt.innerHTML = avHtml(turn.ch, turn.name, 40, myTurn ? 'ring' : '') + '<span class="bar"><i style="width:' + Math.min(100, left / 20 * 100) + '%"></i></span><b>' + esc(t().secs(left)) + '</b>';
    var h = '';
    picks.forEach(function (p, i) {
      var c = p.id != null ? cardById(p.id) : null, src = c ? imgFor(c, true) : ''; // full size: these cards are big
      var tap = myTurn && p.id == null && !p.who;
      h += '<div class="tt' + (p.top ? ' lead' : '') + (tap ? ' tap' : '') + '"' + (tap ? ' data-slot="' + i + '" role="button" tabindex="0"' : '') + '><div class="f">' +
        (c ? (src ? '<img src="' + esc(src) + '" alt="">' : '<span class="ph" style="position:static;color:#fff">' + esc(numFor(c)) + '</span>') : '<img class="back" src="img/rooster.png" alt="">') +
        '</div><div class="who">' + (p.ch ? avHtml(p.ch, p.who, 22) : '') + esc(tap ? t().tapFlip : (p.who || '')) + '</div></div>';
    });
    if ($('tieGrid').getAttribute('data-h') !== h) { $('tieGrid').innerHTML = h; $('tieGrid').setAttribute('data-h', h); }
    if (turn) setTimeout(function () { if (S.screen === 'game' && S.status === 'tie') renderGame(); }, 1000);
    void up;
  }
  /** The tie breaker's result, big: the winner's character, "You won!" on the winner's phone, the card, confetti. */
  var tieWinKey = '';
  function renderTieWin(tie, picks) {
    var top = tie.phase === 'done' ? picks.filter(function (p) { return p.top && p.id != null; })[0] : null;
    $('tieWin').classList.toggle('hidden', !top);
    if (!top) { tieWinKey = ''; $('tieConfetti').innerHTML = ''; return; }
    var mine = !!top.pid && top.pid === pid, card = cardById(top.id);
    var key = S.sid + ':' + top.id + ':' + top.who + ':' + S.lang;
    if (key === tieWinKey) return;
    var firstTime = tieWinKey === '';
    tieWinKey = key;
    var p = top.pid ? roster().filter(function (x) { return x.id === top.pid; })[0] : null;
    $('tieWinFace').innerHTML = avHtml(top.ch || (p && p.ch), top.who, 96, 'ring');
    $('tieWinTitle').textContent = mine ? t().tieYouWon : t().tieWins(tie.winner || top.who);
    $('tieWinSub').textContent = card ? t().tieWinCard(nameOf(card), numFor(card)) : '';
    $('tieWinNext').textContent = t().tieWinNext(S.host);
    var colors = ['#FEB500', '#14B8B8', '#EB4C1B', '#8B5CF6', '#F9EFE7', '#2E9E6B'], h = '';
    for (var i = 0; i < 40; i++) h += '<i style="left:' + Math.random() * 100 + '%;background:' + colors[i % 6] + ';animation-duration:' + (3 + Math.random() * 3) + 's;animation-delay:' + (-Math.random() * 5) + 's"></i>';
    $('tieConfetti').innerHTML = h;
    if (firstTime) {
      if (mine) { soundSent(); if (navigator.vibrate) navigator.vibrate([100, 60, 100, 60, 200]); }
      else { soundSoft(); if (navigator.vibrate) navigator.vibrate(60); }
    }
  }
  $('tieGrid').addEventListener('click', function (e) {
    var b = e.target.closest('[data-slot]'); if (!b || !channel) return;
    channel.send({ type: 'broadcast', event: 'tiepick', payload: { id: pid, slot: +b.getAttribute('data-slot') } });
    b.classList.remove('tap'); b.classList.add('sent');
    if (navigator.vibrate) navigator.vibrate(40);
  });


  // ---------------------------------------------------------------- sounds (made in the browser, plus the claim sound)
  var actx = null;
  function audio() {
    // iPhone: play like a media app (the silent switch doesn't mute the caller), as the app does.
    try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) {}
    try { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { actx = null; }
    return actx;
  }
  /** notes: [[frequency, start s, length s, volume]] */
  function tones(notes) {
    var ctx = audio(); if (!ctx) return;
    notes.forEach(function (n) {
      var o = ctx.createOscillator(), g = ctx.createGain(), t0 = ctx.currentTime + n[1];
      o.type = 'triangle'; o.frequency.value = n[0];
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(n[3], t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + n[2]);
      o.connect(g); g.connect(ctx.destination); o.start(t0); o.stop(t0 + n[2] + 0.05);
    });
  }
  // The game's own sounds, loaded once the page can play sound: "¡Buenas! Bingo!" for your claim,
  // "Falsa alarma" when you take it back. Tones until they're ready.
  var fx = { claim: { url: 'sounds/buenas.m4a?v=1' }, falseAlarm: { url: 'sounds/falsa_alarma.m4a?v=1' } };
  var fxPlaying = null;
  function loadFx() {
    var ctx = audio(); if (!ctx || !window.fetch) return;
    Object.keys(fx).forEach(function (k) {
      var f = fx[k]; if (f.buf || f.loading) return;
      f.loading = true;
      fetch(f.url).then(function (r) { return r.arrayBuffer(); }).then(function (ab) {
        ctx.decodeAudioData(ab, function (buf) { f.buf = buf; }, function () { f.loading = false; });
      }).catch(function () { f.loading = false; });
    });
  }
  /** Plays one of the game's sounds (stopping the other one); false while it isn't loaded yet. */
  function playFx(k) {
    var ctx = audio(), f = fx[k];
    if (!ctx || !f || !f.buf) { loadFx(); return false; }
    if (fxPlaying) { try { fxPlaying.stop(); } catch (e) {} }
    var src = ctx.createBufferSource(); src.buffer = f.buf; src.connect(ctx.destination); src.start(0);
    fxPlaying = src; src.onended = function () { if (fxPlaying === src) fxPlaying = null; };
    return true;
  }
  function soundSent() {
    if (playFx('claim')) return;
    tones([[784, 0, 0.18, 0.25], [988, 0.12, 0.2, 0.25], [1319, 0.24, 0.45, 0.22]]);
  }
  function soundFalseAlarm() {
    if (playFx('falseAlarm')) return;
    tones([[660, 0, 0.2, 0.2], [523, 0.18, 0.35, 0.2]]);
  }
  function soundSoft() { tones([[880, 0, 0.3, 0.12], [1175, 0.1, 0.4, 0.1]]); }
  function soundTurn() { tones([[660, 0, 0.15, 0.2], [880, 0.12, 0.3, 0.2]]); }

  // ---------------------------------------------------------------- join: name and character
  function renderPicker() {
    var cats = CH.cats; if (!cats.length) { $('ctabs').innerHTML = ''; $('cgrid').innerHTML = ''; $('pick').innerHTML = ''; return; }
    if (S.myCh) for (var c = 0; c < cats.length; c++) if (cats[c].keys.indexOf(S.myCh) >= 0 && S.pickTabAuto !== false) { S.pickTab = c; S.pickTabAuto = false; }
    var tabs = '';
    cats.forEach(function (cat, i) { tabs += '<button type="button" role="tab" class="' + (i === S.pickTab ? 'on' : '') + '" data-tab="' + i + '">' + esc(S.lang === 'en' ? cat.en : cat.es) + '</button>'; });
    if ($('ctabs').innerHTML !== tabs) $('ctabs').innerHTML = tabs;
    var grid = '';
    cats[S.pickTab].keys.forEach(function (k) {
      grid += '<button type="button" class="cb' + (k === S.myCh ? ' on' : '') + '" data-ch="' + k + '" aria-label="' + esc(chName(k)) + '" aria-pressed="' + (k === S.myCh) + '">' + avHtml(k, '', 48) + '</button>';
    });
    if ($('cgrid').innerHTML !== grid) $('cgrid').innerHTML = grid;
    var pick = S.myCh
      ? avHtml(S.myCh, '', 60, 'ring') + '<span><b>' + esc(chName(S.myCh)) + '</b><span>' + esc(t().tapOther) + '</span></span>'
      : '<span class="av empty" style="width:60px;height:60px"></span><span><b class="muted">' + esc(t().pickOne) + '</b><span>' + esc(t().nChars(CH.order.length)) + '</span></span>';
    if ($('pick').innerHTML !== pick) $('pick').innerHTML = pick;
    var ready = !!$('nameInput').value.trim() && !!S.myCh;
    $('joinBtn').classList.toggle('off', !ready);
  }
  $('ctabs').addEventListener('click', function (e) { var b = e.target.closest('[data-tab]'); if (!b) return; S.pickTab = +b.getAttribute('data-tab'); renderPicker(); });
  $('cgrid').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ch]'); if (!b) return;
    S.myCh = b.getAttribute('data-ch'); localStorage.setItem('ld_ch', S.myCh); $('joinErr').textContent = ''; renderPicker();
  });
  $('nameInput').addEventListener('input', function () { $('joinErr').textContent = ''; $('nameInput').classList.remove('bad'); renderPicker(); });
  /** Another player already uses this name (not counting this phone). */
  function nameTaken(name) {
    var n = norm(name);
    return roster().some(function (p) { return p.id !== pid && norm(p.name) === n; });
  }

  // ---------------------------------------------------------------- lobby (before the first card)
  function renderLobby() {
    $('meAv').innerHTML = avHtml(S.myCh, S.myName, 112, 'ring');
    $('meTitle').textContent = S.myName ? t().meIn(S.myName) : '';
    // Works anywhere: the TV is mentioned only while the host's game is on one.
    $('waitText').textContent = t().waitStart(S.host);
    $('tvLine').textContent = t().tvLine(S.host);
    $('tvLine').classList.toggle('hidden', !S.tv);
    var p = rosterChips();
    if ($('rosterChips').innerHTML !== p.html) $('rosterChips').innerHTML = p.html;
    $('rosterCount').textContent = t().live(p.count);
  }
  /** Everyone who joined as chips: this phone first, then the others in the order they joined. */
  function rosterChips() {
    var r = roster(), h = '';
    var mine = r.filter(function (p) { return p.id === pid; }), others = r.filter(function (p) { return p.id !== pid; });
    if (!mine.length && S.joined) mine = [{ id: pid, name: S.myName, ch: S.myCh }];
    mine.concat(others).forEach(function (p) {
      var b = p.id === pid ? S.myBoards : p.boards;
      h += '<span class="chip' + (p.id === pid ? ' you' : '') + '">' + avHtml(p.ch, p.name, 30) + esc(p.id === pid ? t().you : (p.name || '?')) + (b ? '<em>×' + b + '</em>' : '') + '</span>';
    });
    return { html: h, count: Math.max(r.length, mine.length) };
  }
  /** During the game: the same players in one row that scrolls sideways (only when the host sends them). */
  function renderGameRoster(show) {
    var has = show && roster().length > 0;
    $('gameRoster').classList.toggle('hidden', !has);
    if (!has) return;
    var p = rosterChips();
    if ($('gameChips').innerHTML !== p.html) $('gameChips').innerHTML = p.html;
    $('gameRosterCount').textContent = String(p.count);
  }

  // ---------------------------------------------------------------- boards and the pot
  function clampB(v) { var n = Math.round(Number(v)); return isFinite(n) && n >= 1 ? Math.min(MAX_BOARDS, n) : 1; }
  /** Boards can change until the first card of this game; then they're locked so the pot doesn't move. */
  function boardsLocked() { return S.current != null || (S.called && S.called.length > 0); }
  function setMyBoards(v, force) {
    var n = clampB(v);
    if (!force && boardsLocked()) return;
    var changed = n !== S.myBoards;
    S.myBoards = n;
    try { localStorage.setItem('ld_boards', String(n)); } catch (e) {}
    if (changed && S.joined) track();
    render();
  }
  function pot() { return (S.live && S.live.pot) || null; }
  /** "$5" × 3 → "$15" (keeps the host's money format: "$", "pts"...). */
  function times(per, n) {
    var m = String(per).match(/[0-9]+(?:\.[0-9]+)?/);
    if (!m) return per;
    var v = parseFloat(m[0]) * n;
    return String(per).replace(m[0], v % 1 === 0 ? String(v) : v.toFixed(2));
  }
  /** "$45" ÷ 2 → "$22.50" (same money format as the host). */
  function share(total, n) {
    var m = String(total).match(/[0-9]+(?:\.[0-9]+)?/);
    if (!m || n < 1) return total;
    var v = parseFloat(m[0].replace(/,/g, '')) / n;
    return String(total).replace(m[0], v % 1 === 0 ? String(v) : v.toFixed(2));
  }
  /** Boards in play: what the host counts, with this phone's latest number right away. */
  function boardsTotal() {
    var p = pot(); if (!p) return 0;
    var mine = roster().filter(function (x) { return x.id === pid; })[0];
    return p.boards - (mine ? (mine.boards || 1) : 0) + (mine || S.joined ? S.myBoards : 0);
  }
  function readStep(id) { var i = document.querySelector('#' + id + ' input'); return i ? i.value : S.myBoards; }
  function fillStep(id, n, disabled) {
    var box = $(id); if (!box) return;
    var inp = box.querySelector('input');
    if (document.activeElement !== inp) inp.value = String(n);
    box.querySelector('.bunit').textContent = t().board(n);
    box.querySelector('[data-d="-1"]').disabled = disabled || n <= 1;
    box.querySelector('[data-d="1"]').disabled = disabled || n >= MAX_BOARDS;
    inp.disabled = !!disabled;
  }
  // The join stepper and the new-game stepper hold a draft; the lobby one changes right away.
  var draft = { joinBoards: null, ngBoards: null };
  function stepVal(id) { return id === 'myBoards' ? S.myBoards : (draft[id] != null ? draft[id] : S.myBoards); }
  function stepSet(id, n) {
    n = clampB(n);
    if (id === 'myBoards') setMyBoards(n); else { draft[id] = n; renderBoards(); }
  }
  ['joinBoards', 'myBoards', 'ngBoards'].forEach(function (id) {
    var box = $(id); if (!box) return;
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-d]'); if (!b || b.disabled) return;
      stepSet(id, stepVal(id) + Number(b.getAttribute('data-d')));
      if (navigator.vibrate) navigator.vibrate(10);
    });
    var inp = box.querySelector('input');
    inp.addEventListener('focus', function () { this.select(); });
    inp.addEventListener('input', function () {
      var v = this.value.replace(/[^0-9]/g, '').slice(0, 2); this.value = v;
      if (v && +v >= 1) stepSet(id, +v);
    });
    inp.addEventListener('blur', function () { this.value = String(stepVal(id)); });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); this.blur(); } });
  });
  $('ngOk').addEventListener('click', function () {
    S.askBoards = false;
    if (pot()) setMyBoards(draft.ngBoards != null ? draft.ngBoards : S.myBoards, true);
    else render();
    draft.ngBoards = null;
  });
  // Not playing this one: the same "Leave the game?" question (the host and everyone are told).
  $('ngLeave').addEventListener('click', function () { $('leaveSheet').classList.remove('hidden'); });
  function payLine(el, n) {
    var p = pot();
    el.classList.toggle('hidden', !(p && p.perBoard));
    if (p && p.perBoard) el.textContent = t().payMine(p.perBoard, times(p.perBoard, n));
  }
  var POT_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7"/><path d="M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/></svg>';
  function renderBoards() {
    var p = pot(), locked = boardsLocked();
    // Join form
    var jn = stepVal('joinBoards');
    fillStep('joinBoards', jn, false);
    payLine($('joinPay'), jn);
    // Lobby / game: boards in play, the pot, and this phone's boards (only when the host sends them).
    var box = $('boardsBox');
    var show = !!p && S.screen === 'game' && S.joined;
    box.classList.toggle('hidden', !show);
    if (show) {
      var total = boardsTotal();
      var amt = p.perBoard ? times(p.perBoard, total) : '';
      var html = '<span class="pi">' + POT_SVG + '</span><div><b>' + esc(t().inPlay(total)) + '</b><div class="ps">' + esc(p.perBoard ? t().potBy(p.perBoard) : t().noPot) + '</div></div>' + (amt ? '<span class="pa">' + esc(amt) + '</span>' : '');
      if ($('potStrip').innerHTML !== html) $('potStrip').innerHTML = html;
      $('mineB').classList.toggle('locked', locked);
      fillStep('myBoards', S.myBoards, locked);
      $('myBoardsLocked').classList.toggle('hidden', !locked);
      $('myBoardsLocked').innerHTML = '<b>' + S.myBoards + '</b>' + LOCK_SVG + esc(t().lockedB);
      // Lobby: above the players list; during the game: under the current card.
      var target = S.current != null ? $('gameRoster') : $('waiting').querySelector('.roster');
      if (target && box.nextElementSibling !== target) target.parentNode.insertBefore(box, target);
    }
    // New game sheet
    var ask = !!S.askBoards && S.joined && S.screen === 'game' && !locked;
    $('boardsSheet').classList.toggle('hidden', !ask);
    if (ask) {
      if (draft.ngBoards == null) draft.ngBoards = S.myBoards;
      $('ngAv').innerHTML = avHtml(S.myCh, S.myName, 64, 'ring');
      $('ngBy').textContent = t().newBy(S.host);
      // Without a pot it's just the notice: no boards question.
      $('ngQ').classList.toggle('hidden', !p);
      $('ngBoards').classList.toggle('hidden', !p);
      $('ngHint').classList.toggle('hidden', !p);
      $('ngLast').classList.toggle('hidden', !p);
      $('ngOk').textContent = p ? t().doneB : t().letsPlay;
      if (p) {
        fillStep('ngBoards', draft.ngBoards, false);
        $('ngLast').textContent = t().lastTime(S.myBoards);
        payLine($('ngPay'), draft.ngBoards);
      } else $('ngPay').classList.add('hidden');
    }
    if (locked && S.askBoards) S.askBoards = false; // the game started: keep last game's number
  }
  var LOCK_SVG = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>';

  // ---------------------------------------------------------------- the host's decision for a tie
  var DECIDE_MS = 4500, decideKey = '', decideTimer = null;
  var TIE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="8" height="12" rx="1.5" transform="rotate(-8 7 11)"/><rect x="13" y="5" width="8" height="12" rx="1.5" transform="rotate(8 17 11)"/><path d="M12 3v18"/></svg>';
  var SPLIT_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="12" r="5"/><circle cx="16" cy="12" r="5"/></svg>';
  function renderDecide() {
    var d = S.live && S.live.decision, el = $('decide');
    var on = !!d && S.screen === 'game' && S.joined && Date.now() - d.at < DECIDE_MS;
    el.classList.toggle('hidden', !on);
    if (!on) { if (decideKey) { decideKey = ''; $('decideConfetti').innerHTML = ''; } return; }
    var key = d.kind + d.at + S.lang;
    clearTimeout(decideTimer);
    decideTimer = setTimeout(render, Math.max(50, DECIDE_MS - (Date.now() - d.at)) + 30);
    if (key === decideKey) return;
    var first = !decideKey; decideKey = key;
    var mine = d.ids.indexOf(pid) >= 0;
    var names = d.names.map(function (n, i) { return d.ids[i] === pid ? t().you : (n || '?'); });
    if (mine) { var me = names.splice(d.ids.indexOf(pid), 1); names = me.concat(names); }
    $('decideFaces').innerHTML = d.ids.map(function (id, i) { return avHtml(d.chs[i], d.names[i], d.ids.length > 3 ? 56 : 76, id === pid ? 'ring' : ''); }).join('');
    $('decideIc').innerHTML = d.kind === 'tie' ? TIE_SVG : SPLIT_SVG;
    $('decideTitle').textContent = d.kind === 'tie' ? t().decTie : t().decSplit;
    $('decideSub').textContent = d.kind === 'tie' ? t().decTieS(andList(names)) : (mine ? t().decYouSplit(d.each) : t().decSplitS(andList(names), d.each));
    $('decideNext').textContent = t().decNext;
    if (d.kind === 'split') {
      var colors = ['#FEB500', '#14B8B8', '#EB4C1B', '#8B5CF6', '#F9EFE7', '#2E9E6B'], h = '';
      for (var i = 0; i < 36; i++) h += '<i style="left:' + Math.random() * 100 + '%;background:' + colors[i % 6] + ';animation-duration:' + (3 + Math.random() * 3) + 's;animation-delay:' + (-Math.random() * 5) + 's"></i>';
      $('decideConfetti').innerHTML = h;
    } else $('decideConfetti').innerHTML = '';
    if (first) { if (mine && d.kind === 'split') soundSent(); else soundSoft(); if (navigator.vibrate) navigator.vibrate(mine ? [80, 50, 80] : 40); }
  }

  // ---------------------------------------------------------------- calls, false alarms and the vote
  var seenClaims = {}, toastKey = '';
  function renderLive() {
    var L = S.live || {}, claims = L.claims || [], now = Date.now();
    var mineActive = claims.some(function (c) { return c.id === pid; });
    // My call was answered (false alarm) or withdrawn: the "sent" sheet goes away.
    if (S.live && !mineActive && now - S.myClaimAt > 4000) $('claimSheet').classList.add('hidden');
    // A new call from someone else: a soft chime (the "¡Buenas!" plays on the host's phone and TV).
    claims.forEach(function (c) { if (!seenClaims[c.id + ':' + c.at]) { seenClaims[c.id + ':' + c.at] = true; if (c.id !== pid && S.screen === 'game') { soundSoft(); if (navigator.vibrate) navigator.vibrate(30); } } });

    var html = '', cls = '', r = L.result, others = claims.filter(function (c) { return c.id !== pid; });
    var vote = L.vote, inVote = vote && vote.ids.indexOf(pid) >= 0;
    if (r && r.kind === 'false') {
      var mine = r.ids.indexOf(pid) >= 0;
      var who = r.ids.map(function (id, i) { return r.names[i] || playerName(id) || '?'; }).filter(function (n, i) { return r.ids[i] !== pid; });
      cls = 'soft';
      html = '<div class="tx"><b>' + esc(t().falseT) + '</b><span>' + esc(mine ? t().falseMine : t().falseS(andList(who))) + '</span></div>';
    } else if (S.newGameAt && now - S.newGameAt < 6000 && $('boardsSheet').classList.contains('hidden')) {
      cls = 'soft';
      html = '<div class="tx"><b>' + esc(t().newGame) + '</b><span>' + esc(t().newBy(S.host)) + '</span></div>';
      setTimeout(renderLive, 6100 - (now - S.newGameAt));
    } else if (L.left && L.left.id !== pid && now - L.left.at < 8000) {
      cls = 'soft';
      html = '<div class="faces">' + avHtml(L.left.ch, L.left.name, 40) + '</div><div class="tx"><b>' + esc(t().leftS(L.left.name || '?')) + '</b></div>';
    } else if (vote && !inVote) {
      var vWait = vote.ids.filter(function (id) { return !(vote.votes || {})[id]; }).map(function (id) { return vote.names[vote.ids.indexOf(id)] || '?'; });
      html = '<div class="faces">' + vote.ids.map(function (id, i) { return avHtml(vote.chs[i], vote.names[i], 44); }).join('') + '</div><div class="tx"><b>' + esc(t().voting(andList(vote.names))) + '</b><span>' + esc(vWait.length ? t().voteWait(andList(vWait), vWait.length) : t().voteDone(S.host)) + '</span></div>';
    } else if (others.length && !inVote) {
      var names = others.map(function (c) { return c.name || '?'; });
      html = '<div class="faces">' + others.slice(0, 3).map(function (c) { return avHtml(c.ch, c.name, 48); }).join('') + '</div>' +
        '<div class="tx"><b>' + esc(others.length > 1 ? t().sayMany(andList(names)) : t().says(names[0])) + '</b><span>' + esc(others.length > 1 ? t().checkingMany(S.host) : t().checking(S.host)) + '</span></div>';
    }
    var toast = $('toast');
    var showToast = !!html && S.screen === 'game' && S.status !== 'winner' && S.status !== 'tie';
    toast.classList.toggle('hidden', !showToast);
    toast.className = 'toast' + (cls ? ' ' + cls : '') + (showToast ? '' : ' hidden');
    if (html !== toastKey) { toast.innerHTML = html; toastKey = html; }

    // The tied players vote: tie breaker or split the pot.
    var vs = $('voteSheet');
    vs.classList.toggle('hidden', !(inVote && S.screen === 'game' && S.status !== 'winner' && S.status !== 'tie'));
    if (inVote) {
      var me = vote.ids.indexOf(pid), mineVote = vote.votes[pid];
      var otherNames = vote.names.filter(function (n, i) { return i !== me; });
      $('voteAv').innerHTML = avHtml(vote.chs[me], vote.names[me], 56, 'ring');
      $('voteTitle').textContent = t().voteTitle(vote.names[me] || S.myName);
      $('voteSub').textContent = t().voteSub(andList(otherNames));
      $('voteTieS').textContent = t().voteTieS(vote.pot);
      $('voteSplitS').textContent = t().voteSplitS(vote.pot);
      $('voteTie').classList.toggle('on', mineVote === 'tie');
      $('voteSplit').classList.toggle('on', mineVote === 'split');
      var waiting = vote.ids.filter(function (id) { return !vote.votes[id]; }).map(function (id) { return vote.names[vote.ids.indexOf(id)]; });
      $('voteNote').textContent = !mineVote ? t().voteTap : waiting.length ? t().voted(mineVote, andList(waiting)) : t().allVoted(S.host);
      $('voteNote').classList.toggle('done', !!mineVote);
    }
  }
  function sendVote(choice) {
    if (!channel || !S.live || !S.live.vote) return;
    channel.send({ type: 'broadcast', event: 'vote', payload: { id: pid, choice: choice } });
    S.live.vote.votes = S.live.vote.votes || {}; S.live.vote.votes[pid] = choice; // show it right away
    if (navigator.vibrate) navigator.vibrate(20);
    renderLive();
  }
  $('voteTie').addEventListener('click', function () { sendVote('tie'); });
  $('voteSplit').addEventListener('click', function () { sendVote('split'); });

  // ---------------------------------------------------------------- "Hear the cards" (the phone's own voice)
  /** Which names to read: the page's language by default, or the player's pick. */
  function listenLangs() {
    var l = S.lLang === 'auto' ? (S.lang === 'en' ? 'en' : 'es') : S.lLang;
    return l === 'both' ? ['es', 'en'] : [l];
  }
  var voiceFor = {};
  function pickVoice(lang) {
    if (voiceFor[lang] !== undefined) return voiceFor[lang];
    var vs = ('speechSynthesis' in window && window.speechSynthesis.getVoices()) || [];
    var want = lang === 'es' ? ['es-MX', 'es-US', 'es'] : ['en-US', 'en'];
    var v = null;
    for (var i = 0; i < want.length && !v; i++) for (var j = 0; j < vs.length && !v; j++) if (String(vs[j].lang).replace('_', '-').indexOf(want[i]) === 0) v = vs[j];
    if (vs.length) voiceFor[lang] = v;
    return v;
  }
  if ('speechSynthesis' in window && window.speechSynthesis.addEventListener) window.speechSynthesis.addEventListener('voiceschanged', function () { voiceFor = {}; });
  // ---- The host's own caller (built-in voices): recordings arrive card by card from the host's phone.
  var clips = {}, clipSid = null, pendingClip = null, pendingTimer = null, playing = null;
  function b64ToBuf(b64) { var bin = atob(b64), n = bin.length, u = new Uint8Array(n); for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
  function onClip(m) {
    if (!m.data || m.card == null) return;
    if (m.sid !== clipSid) { clips = {}; clipSid = m.sid; }
    var ctx = audio(); if (!ctx) return;
    try {
      ctx.decodeAudioData(b64ToBuf(m.data), function (buf) {
        clips[m.card] = buf;
        if (pendingClip === m.card) { clearTimeout(pendingTimer); pendingClip = null; playBuf(buf); }
      }, function () {});
    } catch (e) {}
  }
  function stopCaller() { if (playing) { try { playing.stop(); } catch (e) {} playing = null; } }
  function playBuf(buf) {
    var ctx = audio(); if (!ctx) return;
    stopCaller();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    var src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.start(0); playing = src;
    src.onended = function () { if (playing === src) playing = null; };
  }
  /** Plays the host's caller for this card; asks the host again if it hasn't arrived, and falls back to the phone's voice. */
  function playCaller(card) {
    if (clips[card.id]) { playBuf(clips[card.id]); return; }
    clearTimeout(pendingTimer);
    pendingClip = card.id;
    var asked = false;
    pendingTimer = setTimeout(function step() {
      if (pendingClip !== card.id) return;
      if (!asked && channel) { asked = true; channel.send({ type: 'broadcast', event: 'clipreq', payload: { card: card.id } }); pendingTimer = setTimeout(step, 1600); return; }
      pendingClip = null; ttsCard(card); // didn't arrive in time: nobody misses the card
    }, 700);
  }

  /** Reads a card: the host's caller when it's a built-in voice, else the phone's own voice. A newer card replaces an older one. */
  function speakCard(card, force) {
    if (!card) return;
    if (!force && (!S.listen || S.lMuted || document.hidden)) return;
    // Quiet while the game is decided (¡Lotería! check, vote, tie breaker, winner).
    if (!force && (S.status === 'tie' || S.status === 'winner' || (S.live && ((S.live.claims || []).length || S.live.vote)))) return;
    if (S.realVoice) { playCaller(card); return; }
    ttsCard(card);
  }
  function ttsCard(card) {
    if (!card || !('speechSynthesis' in window)) return;
    stopCaller();
    try {
      window.speechSynthesis.cancel();
      listenLangs().forEach(function (l) {
        var text = l === 'en' ? (card.en || card.es) : (card.es || card.en);
        if (!text) return;
        var u = new SpeechSynthesisUtterance(text);
        u.lang = l === 'en' ? 'en-US' : 'es-MX';
        var v = pickVoice(l); if (v) u.voice = v;
        u.rate = S.lRate === 'slow' ? 0.72 : 0.95;
        window.speechSynthesis.speak(u);
      });
    } catch (e) {}
  }
  function renderListenBar() {
    var on = S.listen && S.screen === 'game';
    $('lbar').classList.toggle('hidden', !on);
    if (!on) return;
    $('lMute').setAttribute('aria-pressed', String(S.lMuted));
    $('lMute').classList.toggle('muted', S.lMuted);
    $('lMuteText').textContent = S.lMuted ? t().lUnmute : t().lMute;
    $('lRepeat').disabled = S.lMuted || !cardById(S.current);
    var cur = S.lLang === 'auto' ? (S.lang === 'en' ? 'en' : 'es') : S.lLang;
    var seg = function (id, opts, val) {
      var h = '';
      opts.forEach(function (o) { h += '<button type="button" role="radio" aria-checked="' + (o[0] === val) + '" class="' + (o[0] === val ? 'on' : '') + '" data-v="' + o[0] + '">' + esc(o[1]) + '</button>'; });
      var el = $(id); el.setAttribute('aria-label', t()[el.getAttribute('data-label')]);
      if (el.innerHTML !== h) el.innerHTML = h;
    };
    seg('lLang', [['es', t().lEs], ['en', t().lEn], ['both', t().lBoth]], cur);
    seg('lRate', [['normal', t().lNormal], ['slow', t().lSlow]], S.lRate);
    // The host's own caller: its recordings have one language and speed, so those choices hide.
    $('lOpts').classList.toggle('hidden', !!S.realVoice);
    $('lCaller').classList.toggle('hidden', !S.realVoice);
    $('lCaller').textContent = t().lCaller(S.caller);
  }
  $('lMute').addEventListener('click', function () {
    S.lMuted = !S.lMuted;
    if (S.lMuted) { stopCaller(); clearTimeout(pendingTimer); pendingClip = null; if ('speechSynthesis' in window) window.speechSynthesis.cancel(); }
    renderListenBar();
  });
  $('lRepeat').addEventListener('click', function () { speakCard(cardById(S.current), true); });
  $('lLang').addEventListener('click', function (e) {
    var b = e.target.closest('[data-v]'); if (!b) return;
    S.lLang = b.getAttribute('data-v'); localStorage.setItem('ld_llang', S.lLang);
    renderListenBar(); speakCard(cardById(S.current), true);
  });
  $('lRate').addEventListener('click', function (e) {
    var b = e.target.closest('[data-v]'); if (!b) return;
    S.lRate = b.getAttribute('data-v'); localStorage.setItem('ld_lrate', S.lRate);
    renderListenBar(); speakCard(cardById(S.current), true);
  });
  $('listen').checked = S.listen;
  $('listen').addEventListener('change', function () {
    S.listen = this.checked; sessionStorage.setItem('ld_listen', S.listen ? '1' : '0');
    // Phones only allow speech after a tap: say the current card now (this tap unlocks it).
    audio(); // this tap lets the page play sound
    if (S.listen) { S.lMuted = false; speakCard(cardById(S.current), true); } else { stopCaller(); if ('speechSynthesis' in window) window.speechSynthesis.cancel(); }
    render();
  });

  // ---------------------------------------------------------------- room
  function connect(code) {
    disconnect();
    S.code = code; S.deck = null; S.host = ''; S.players = 0; S.sid = null; S.seq = -1; S.joined = false; S.lastMsg = 0;
    shownCard = null; sawLobby = false;
    history.replaceState(null, '', '?c=' + code + (S.fromApp ? '&app=1' : ''));
    $('notFound').classList.add('hidden');
    $('spinner').classList.remove('hidden'); $('joiningText').classList.remove('hidden');
    show('joining');
    var ch = sb.channel('live:' + code, { config: { broadcast: { self: false }, presence: { key: pid } } });
    channel = ch;
    ch.on('broadcast', { event: 'hello' }, function (m) { if (channel === ch) onHello(m.payload || {}); });
    ch.on('broadcast', { event: 'state' }, function (m) { if (channel === ch) onState(m.payload || {}); });
    ch.on('broadcast', { event: 'seats' }, function (m) { if (channel === ch) onSeats(m.payload || {}); });
    ch.on('broadcast', { event: 'end' }, function () { if (channel === ch) { disconnect(); show('ended'); } });
    ch.on('broadcast', { event: 'clip' }, function (m) { if (channel === ch) onClip(m.payload || {}); });
    // The host corrected how many boards this phone plays.
    ch.on('broadcast', { event: 'boards' }, function (m) {
      if (channel !== ch || !m.payload || m.payload.id !== pid) return;
      setMyBoards(m.payload.boards, true);
    });
    ch.on('broadcast', { event: 'kick' }, function (m) {
      if (channel !== ch || !m.payload || m.payload.id !== pid) return;
      try { ch.untrack(); } catch (e) {}
      S.joined = false; S.kickedMsg = t().kicked(S.host);
      $('nameInput').value = '';
      show('join');
    });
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
    foundTimer = setTimeout(function () {
      if (channel !== ch || S.deck) return;
      // Not found: stop the spinner and say so.
      $('notFound').classList.remove('hidden');
      $('spinner').classList.add('hidden'); $('joiningText').classList.add('hidden');
    }, 8000);
  }

  function disconnect() {
    clearTimeout(foundTimer);
    if (channel) { var ch = channel; channel = null; try { ch.untrack(); } catch (e) {} try { sb.removeChannel(ch); } catch (e) {} }
  }

  function track() {
    if (!channel) return;
    channel.track({ name: S.myName.slice(0, 20), ch: S.myCh || null, boards: S.myBoards }).catch(function () {});
  }

  function onHello(m) {
    S.lastMsg = Date.now();
    if (m.deck) S.deck = m.deck;
    S.host = m.host || '';
    S.tv = !!m.tv;
    S.realVoice = !!m.realVoice; // the host's built-in caller is sent card by card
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
    if (m.sid !== S.sid) {
      // A new game (not the first one this phone sees): ask how many boards this time.
      if (S.sid && S.joined) { S.askBoards = true; S.newGameAt = Date.now(); soundSoft(); if (navigator.vibrate) navigator.vibrate([40, 60, 40]); }
      S.sid = m.sid; S.seq = -1;
    }
    if (typeof m.seq === 'number' && m.seq <= S.seq) return;
    if (typeof m.seq === 'number') S.seq = m.seq;
    if (m.status) S.status = m.status;
    if ('current' in m) S.current = m.current;
    if (m.called) S.called = m.called;
    if (m.total) S.total = m.total;
    S.winners = m.winners || [];
    S.tie = m.tie || null;
    if (m.next && (!S.next || S.next.n !== m.next.n)) S.nextAt = Date.now() + m.next.ms;
    if (!m.next) S.nextAt = 0;
    S.next = m.next || null;
    if ('live' in m) S.live = m.live || null;
    if (!S.deck && channel) channel.send({ type: 'broadcast', event: 'sync', payload: {} });
    render();
  }

  // ---------------------------------------------------------------- actions
  function startWith(raw) {
    var code = String(raw || '').toUpperCase().replace(ALPHABET, '');
    if (code.length !== 6) {
      // A wrong code (even from a link): show the code screen with its text, and say why.
      show('code');
      $('codeErr').textContent = t().badCode; $('codeErr').setAttribute('data-k', 'badCode'); return;
    }
    $('codeErr').textContent = ''; $('codeErr').removeAttribute('data-k');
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
    audio(); // a tap: lets this page play its sounds later
    loadFx();
    var name = $('nameInput').value.replace(/\s+/g, ' ').trim().slice(0, 20);
    var err = !name ? t().needName : !S.myCh ? t().needCh : nameTaken(name) ? t().nameTaken(name) : '';
    $('joinErr').textContent = err;
    $('nameInput').classList.toggle('bad', !name || (!!name && nameTaken(name)));
    if (err) { if (!name || nameTaken(name)) $('nameInput').focus(); return; }
    S.myName = name; S.kickedMsg = '';
    setMyBoards(readStep('joinBoards'), true);
    localStorage.setItem('ld_name', name); localStorage.setItem('ld_ch', S.myCh);
    S.joined = true;
    track();
    // The host answers with who has a spot; until then show the game (the full screen replaces it if needed).
    show('game');
  });
  $('editMe').addEventListener('click', function () { $('nameInput').value = S.myName; S.pickTabAuto = true; show('join'); });
  $('tabCalled').addEventListener('click', function () { S.tab = 'called'; render(); });
  $('tabRest').addEventListener('click', function () { S.tab = 'rest'; render(); });
  $('search').addEventListener('input', function () { S.query = this.value; render(); });
  $('loteriaBtn').addEventListener('click', function () {
    if (!channel || Date.now() - S.claimedAt < 20000) return;
    S.claimedAt = S.myClaimAt = Date.now();
    channel.send({ type: 'broadcast', event: 'claim', payload: { id: pid, name: S.myName, ch: S.myCh || null } });
    soundSent();
    if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
    $('claimSheet').classList.remove('hidden');
    render();
    setTimeout(render, 20100);
  });
  $('claimOk').addEventListener('click', function () { $('claimSheet').classList.add('hidden'); });
  $('claimCancel').addEventListener('click', function () {
    if (channel) channel.send({ type: 'broadcast', event: 'unclaim', payload: { id: pid } });
    S.myClaimAt = 0;
    soundFalseAlarm();
    $('claimSheet').classList.add('hidden');
  });
  $('leaveBtn').addEventListener('click', function () { $('leaveSheet').classList.remove('hidden'); });
  $('leaveGame').addEventListener('click', function () { $('leaveSheet').classList.remove('hidden'); });
  $('leaveNo').addEventListener('click', function () { $('leaveSheet').classList.add('hidden'); });
  $('leaveYes').addEventListener('click', function () {
    $('leaveSheet').classList.add('hidden');
    // Tell the host first (frees the spot right away; everyone sees who left), then go.
    var go = function () {
      disconnect(); S.joined = false;
      if (S.fromApp) { location.href = 'loteriaduo://live-back?r=left'; return; }
      show('code');
    };
    if (channel && S.joined) {
      var sent = channel.send({ type: 'broadcast', event: 'leave', payload: { id: pid, name: S.myName, ch: S.myCh || null } });
      var done = false, finish = function () { if (!done) { done = true; go(); } };
      if (sent && sent.then) sent.then(finish, finish);
      setTimeout(finish, 1200); // never stuck here
    } else go();
  });
  $('joinOther').addEventListener('click', function () { show('code'); });
  $('fullRetry').addEventListener('click', function () { if (channel) { track(); channel.send({ type: 'broadcast', event: 'sync', payload: {} }); } });
  // Download links go to this phone's store (both buttons on a computer).
  var storeUrl = IS_ANDROID ? PLAY_STORE : APP_STORE;
  var storeLinks = document.querySelectorAll('[data-store]');
  for (var si = 0; si < storeLinks.length; si++) storeLinks[si].setAttribute('href', storeUrl);

  var langBtns = document.querySelectorAll('[data-lang]');
  for (var i = 0; i < langBtns.length; i++) langBtns[i].addEventListener('click', function () {
    S.lang = S.lang === 'en' ? 'es' : 'en'; S.langChosen = true; localStorage.setItem('ld_lang', S.lang);
    $('joinErr').textContent = ''; render();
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
  // During a tie breaker the host repeats the round every 2 s. Heard nothing for 5 s (phone was
  // asleep, the connection blinked)? Ask for everything again so this screen never stays stuck.
  setInterval(function () {
    if (channel && S.screen === 'game' && S.status === 'tie' && S.lastMsg && Date.now() - S.lastMsg > 5000) {
      channel.send({ type: 'broadcast', event: 'sync', payload: {} });
    }
  }, 3000);

  // ---------------------------------------------------------------- start
  $('nameInput').value = S.myName;
  var fromLink = new URLSearchParams(location.search).get('c');
  if (fromLink) startWith(fromLink); else show('code');
})();
