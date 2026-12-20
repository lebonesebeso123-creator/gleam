/* Gleam by Bright Dev Studio. Plain JavaScript, no libraries.
   Demo mode keeps everything on this device. With config.js filled in, Supabase stores it for real. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var main = $('#main');
  var remote = !!(window.GleamAPI && GleamAPI.enabled), remotePosts = [], remoteComments = {}, uidOf = {}, postLimit = 60, profCache = {};
  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function meId() { var u = remote && GleamAPI.user(); return u ? u.id : null; }
  function needAuth() { if (remote && !meId()) { openAuth(); return true; } return false; }
  function srv(pr) { return pr.catch(function (e) { toast(e && e.message ? e.message : 'Could not save'); loadAll(); }); }
  /* Things the server keeps when Supabase is on (so they are not copied into localStorage). */
  var SERVER_KEYS = ['liked', 'saved', 'following', 'blocked', 'muted', 'reported', 'comments', 'mine', 'handle', 'prefs', 'reacts', 'votes', 'bio', 'myHue'];
  var VIBES = { hyped: ['Hyped', '#ffb020'], cozy: ['Cozy', '#ff9bb8'], cried: ['Teary', '#7ec8ff'], giggly: ['Giggly', '#ffe14d'], chill: ['Chill', '#6fe3c1'], mindblown: ['Mind blown', '#c8a6ff'] };
  var RXK = [['love', 'Love'], ['haha', 'Haha'], ['wow', 'Wow'], ['fire', 'Fire'], ['hug', 'Cozy']];
  var KINDS = ['Show', 'Song', 'Book', 'Game'];
  var ROOM_IDS = ['r1', 'r2', 'r3', 'r4'];

  /* ---------- storage ---------- */
  /* Stored data is treated as untrusted: wrong shapes fall back to defaults. */
  function load(k, d) {
    try {
      var v = JSON.parse(localStorage.getItem('gleam2.' + k));
      if (v == null || typeof v !== typeof d || Array.isArray(v) !== Array.isArray(d)) return d;
      return v;
    } catch (e) { return d; }
  }
  function cleanPoll(p) {
    if (!p || !Array.isArray(p.o)) return null;
    var o = p.o.map(function (x) { return String(x).slice(0, 40); }).filter(Boolean).slice(0, 4);
    if (o.length < 2) return null;
    var n = o.map(function (_, i) { return Array.isArray(p.n) ? Math.max(0, p.n[i] | 0) : 0; });
    return { o: o, n: n };
  }
  function cleanMine(list) {
    return list.filter(function (p) { return p && typeof p === 'object' && typeof p.id === 'string' && /^m\d+$/.test(p.id) && typeof p.text === 'string'; }).slice(0, 200).map(function (p) {
      var o = { id: p.id, user: String(p.user || 'you').slice(0, 20), hue: 0, ago: '', ts: +p.id.slice(1), text: p.text.slice(0, 240), g: 0, c: 0, pal: (p.pal | 0) % 6 };
      if (p.title) { o.title = String(p.title).slice(0, 40); o.kind = KINDS.indexOf(p.kind) > -1 ? p.kind : 'Show'; if (p.stars >= 1 && p.stars <= 5) o.stars = p.stars | 0; } else o.q = true;
      if (typeof p.photo === 'string' && /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(p.photo) && p.photo.length < 600000) { o.photo = p.photo; if (p.alt) o.alt = String(p.alt).slice(0, 140); delete o.q; }
      if (VIBES[p.vibe]) o.vibe = p.vibe;
      if (ROOM_IDS.indexOf(p.room) > -1) o.room = p.room;
      var po = cleanPoll(p.poll); if (po) o.poll = po;
      if (p.edited) o.edited = true;
      return o;
    });
  }
  function cleanMoments(list) {
    var now = Date.now();
    return list.filter(function (m) { return m && typeof m === 'object' && typeof m.ts === 'number' && now - m.ts < 864e5 && typeof m.cap === 'string'; }).slice(0, 10).map(function (m) {
      var o = { ts: m.ts, cap: m.cap.slice(0, 80), pal: (m.pal | 0) % 6 };
      if (typeof m.photo === 'string' && /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(m.photo) && m.photo.length < 600000) o.photo = m.photo;
      return o;
    });
  }
  var PREF_DEFAULTS = { hideOwnExplore: false, comments: true, hideLikes: false };
  function save(k, v) { if (remote && SERVER_KEYS.indexOf(k) > -1) return true; try { localStorage.setItem('gleam2.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  var state = {
    handle: load('handle', ''), liked: load('liked', {}), saved: load('saved', {}), joined: load('joined', {}),
    ratings: load('ratings', {}), mine: cleanMine(load('mine', [])), comments: load('comments', {}), seen: load('seen', {}),
    blocked: load('blocked', {}), muted: load('muted', {}), following: load('following', {}), reported: load('reported', {}),
    prefs: Object.assign({}, PREF_DEFAULTS, load('prefs', {})),
    reacts: load('reacts', {}), votes: load('votes', {}), bio: String(load('bio', '')).slice(0, 140), myHue: (load('myHue', 0) | 0) % 6,
    interests: load('interests', []).filter(function (k) { return KINDS.indexOf(k) > -1; }), onboard: !!load('onboard', false),
    moments: cleanMoments(load('moments', [])), dms: load('dms', {}), dmSeen: load('dmSeen', {}), actSeen: +load('actSeen', 0) || 0,
    stats: Object.assign({ comments: 0, reacts: 0, votes: 0, moments: 0, badges: {}, log: [] }, load('stats', {})),
    theme: ['auto', 'light', 'dark'].indexOf(load('theme', 'auto')) > -1 ? load('theme', 'auto') : 'auto', draft: String(load('draft', '')).slice(0, 240),
    lens: 'For you', q: '', tab: 'Discover', profTab: 'Posts'
  };
  if (!state.stats.badges || typeof state.stats.badges !== 'object') state.stats.badges = {};
  if (!Array.isArray(state.stats.log)) state.stats.log = [];
  if (remote) { state.liked = {}; state.saved = {}; state.following = {}; state.blocked = {}; state.muted = {}; state.reported = {}; state.comments = {}; state.mine = []; state.handle = ''; state.reacts = {}; state.votes = {}; state.bio = ''; state.myHue = 0; state.prefs = Object.assign({}, PREF_DEFAULTS); }

  /* ---------- invented content ---------- */
  var HUES = ['linear-gradient(135deg,#6a2cff,#e0157a)', 'linear-gradient(135deg,#00b8f0,#12c9a0)', 'linear-gradient(135deg,#e0157a,#ff7a1a)', 'linear-gradient(135deg,#ff7a1a,#ffc83d)', 'linear-gradient(135deg,#2b0f6b,#00b8f0)', 'linear-gradient(135deg,#8a2be2,#ff5fa2)'];
  var PAL = [['#6a2cff', '#c1169b'], ['#e8541a', '#b3135f'], ['#0a7dd8', '#5a2bd8'], ['#08917a', '#0a63b8'], ['#d9480f', '#a8134f'], ['#2b0f6b', '#c1169b']];
  var base = [
    { id: 'p1', user: 'nandi.nights', hue: 0, ago: '2 minutes ago', text: 'Watched the last two episodes back to back at 3am. Now I cannot sleep and I am not sorry. Who else saw the lighthouse scene coming?', title: 'Midnight Harbour', kind: 'Show', year: 2025, stars: 5, g: 2140, c: 31 },
    { id: 'p2', user: 'tumi_beats', hue: 1, ago: '9 minutes ago', q: true, pal: 3, text: 'Track 4 sounds exactly like the N1 at dusk with the windows down.', g: 980, c: 12 },
    { id: 'p3', user: 'kago.reads', hue: 2, ago: '14 minutes ago', text: 'Slow for 150 pages, then I missed my bus stop twice. Worth it.', title: 'The Salt Cartographer', kind: 'Book', year: 2024, stars: 4, g: 770, c: 9 },
    { id: 'p4', user: 'moratwa', hue: 3, ago: '21 minutes ago', q: true, pal: 1, text: 'Rain all weekend. I need three games I can play under a blanket with zero stress. Go.', g: 1600, c: 64, poll: { o: ['Cozy farm sim', 'Co-op puzzler', 'Racing, no timer'], n: [48, 31, 22] } },
    { id: 'p5', user: 'lesedi.plays', hue: 4, ago: '33 minutes ago', text: 'Four cousins, one TV, a whole December. The loading screen is where we do our trash talk.', title: 'Lantern Rush', kind: 'Game', year: 2026, stars: 4, g: 450, c: 6 },
    { id: 'p6', user: 'amo.waves', hue: 5, ago: '41 minutes ago', text: 'Fine, the plot wobbled in season two. But that score. I replayed the bridge scene just for the strings.', title: 'Copper Skies', kind: 'Show', year: 2025, stars: 4, g: 1320, c: 40 },
    { id: 'p7', user: 'boipelo', hue: 1, ago: '1 hour ago', q: true, pal: 2, text: 'Sunday: loud music, burnt toast, no plans.', g: 880, c: 7 },
    { id: 'p8', user: 'thato.t', hue: 0, ago: '2 hours ago', text: 'I skip half of every album. Not this one. Not a single skip.', title: 'Golden Hour Static', kind: 'Song', year: 2026, stars: 5, g: 3010, c: 52 },
    { id: 'p9', user: 'lesedi.plays', hue: 4, ago: '3 hours ago', q: true, pal: 4, text: 'Which one gets replayed the most at your place?', g: 640, c: 18, poll: { o: ['Midnight listening', 'Morning commute', 'Shower concerts'], n: [212, 167, 301] } },
    { id: 'p10', user: 'nandi.nights', hue: 0, ago: '5 hours ago', q: true, pal: 0, text: 'Unpopular opinion: the end credits are the best part of every show.', g: 520, c: 44 }
  ];
  var META = { p1: ['mindblown', 'r1', '#midnightharbour #stillawake'], p2: ['chill', 'r4', '#playlistswap #goldenhour'], p3: ['cozy', 'r3', '#busstopreaders'], p4: ['cozy', 'r2', '#couchcoop #rainyday'], p5: ['hyped', 'r2', '#lanternrush'], p6: ['mindblown', null, '#copperskies'], p7: ['chill', null, '#sundayvibes'], p8: ['hyped', 'r4', '#goldenhourstatic'], p9: ['giggly', 'r4', '#playlistswap'], p10: ['giggly', 'r1', '#stillawake #hottake'] };
  function seedRx(p) { var h = hash(p.id); return { love: (h % 7) + Math.round(p.g / 60), haha: (h >> 3) % 9, wow: (h >> 5) % 6, fire: ((h >> 7) % 11) + Math.round(p.g / 90), hug: (h >> 9) % 8 }; }
  var seedComments = {
    p1: [['kago.reads', 'The lighthouse scene!! I paused and told my whole house.'], ['moratwa', 'Adding this to my list tonight.'], ['amo.waves', 'Finale was perfect. Do not let anyone spoil it.']],
    p4: [['lesedi.plays', 'Lantern Rush. Trust me.'], ['boipelo', 'Anything with a tiny farm and no timer.']],
    p6: [['nandi.nights', 'The bridge scene gave me goosebumps.']],
    p10: [['amo.waves', 'Correct. Do not skip them. The music is the whole point.']]
  };
  var storiesData = [
    { id: 's0', user: 'glim', hue: -1, slides: [{ breathe: true, cap: 'Take one slow breath.' }, { pal: 0, cap: 'Hi, I am Glim. I keep things bright.' }] },
    { id: 's1', user: 'nandi.nights', hue: 0, slides: [{ title: 'Midnight Harbour', kind: 'Show', cap: 'Episode 8. I need to talk to someone.' }, { pal: 5, cap: 'Tea, blanket, no spoilers.' }] },
    { id: 's2', user: 'tumi_beats', hue: 1, slides: [{ title: 'Golden Hour Static', kind: 'Song', cap: 'On repeat since Tuesday.' }] },
    { id: 's3', user: 'kago.reads', hue: 2, slides: [{ title: 'Paper Tigers of Maun', kind: 'Book', cap: 'Page 212 and I have no idea who to trust.' }] },
    { id: 's4', user: 'moratwa', hue: 3, slides: [{ title: 'Lantern Rush', kind: 'Game', cap: 'New record. Do not ask about the old one.' }, { pal: 1, cap: 'Rainy day setup complete.' }] },
    { id: 's5', user: 'amo.waves', hue: 5, slides: [{ title: 'Copper Skies', kind: 'Show', cap: 'Replaying the bridge scene. Again.' }] }
  ];
  var rooms = [
    { id: 'r1', name: 'Still Awake', about: 'Still awake after the finale? Same. Come argue about it.', n: 1840, today: 126, c: 'linear-gradient(150deg,#2b0f6b,#6a2cff 60%,#d6107a)', icon: 'moon', who: [0, 1, 2] },
    { id: 'r2', name: 'Couch Co-op', about: 'Games you can put down mid-level and nobody minds.', n: 960, today: 58, c: 'linear-gradient(150deg,#0a7d73,#00b8f0)', icon: 'pad', who: [3, 4, 5] },
    { id: 'r3', name: 'Bus-Stop Readers', about: 'A new book every two weeks. Tag your spoilers, please.', n: 1215, today: 34, c: 'linear-gradient(150deg,#d6107a,#ff7a1a)', icon: 'book', who: [2, 0, 4] },
    { id: 'r4', name: 'Playlist Swap', about: 'Leave one song, grab one song. Daily.', n: 3020, today: 211, c: 'linear-gradient(150deg,#6a2cff,#00b8f0 70%,#12c9a0)', icon: 'note', who: [1, 5, 3] }
  ];
  var catalog = [
    { t: 'Midnight Harbour', k: 'Show', y: 2025, a: 4.6 }, { t: 'The Salt Cartographer', k: 'Book', y: 2024, a: 4.2 },
    { t: 'Lantern Rush', k: 'Game', y: 2026, a: 4.0 }, { t: 'Copper Skies', k: 'Show', y: 2025, a: 4.1 },
    { t: 'Golden Hour Static', k: 'Song', y: 2026, a: 4.8 }, { t: 'Paper Tigers of Maun', k: 'Book', y: 2023, a: 4.4 }
  ];
  var SEED_USERS = {
    'nandi.nights': ['Night owl. Reviews shows like they are gossip.', 0], 'tumi_beats': ['Songs for the drive home.', 1], 'kago.reads': ['One more chapter. Famous last words.', 2],
    'moratwa': ['Cozy games only. Rain is my co-op partner.', 3], 'lesedi.plays': ['Four cousins, one TV, zero chill.', 4], 'amo.waves': ['Soundtracks first, plots second.', 5],
    'boipelo': ['Loud music, burnt toast.', 1], 'thato.t': ['Albums with no skips.', 0]
  };
  var REPLIES = {
    'nandi.nights': ['Okay but have you seen the lighthouse scene yet?', 'Do NOT spoil episode 8 for me.', 'I am awake. Of course I am awake.'],
    'tumi_beats': ['Send me one song and I will send one back.', 'Windows down, volume up. That is the rule.', 'Track 4, always track 4.'],
    'kago.reads': ['Currently on page 212. Do not talk to me.', 'Bus-stop readers needs you.', 'Spoiler-free zone, please and thank you.'],
    'moratwa': ['Cozy farm sim, trust me.', 'Rainy day = blanket + controller.', 'Come play, I will go easy. Maybe.'],
    'lesedi.plays': ['My cousins will not let me win. Help.', 'Loading screen trash talk starts now.', 'Rematch. Tonight. No excuses.'],
    'amo.waves': ['The strings in that bridge scene, though.', 'Soundtrack first. Always.', 'Replaying it. Again.'],
    'boipelo': ['Burnt toast is a personality trait.', 'Sunday plans: none. Perfect.', 'Turn it up.'], 'thato.t': ['Not a single skip. I mean it.', 'Album of the year, easy.', 'Tell me your favourite track.']
  };
  var SPARKS = ['What is the last thing that made you say "wait, what?" out loud?', 'One song for a long bus ride. Go.', 'A show you would happily rewatch forever?', 'Name a book you finished faster than you meant to.', 'A game that made your whole family loud.', 'Describe your week as a movie genre.', 'What is playing in your head right now?', 'A comfort show for a rainy day?', 'Which soundtrack deserves an award?', 'Your most overrated thing, said kindly.', 'The best thing you have heard this week?', 'A character you would invite to dinner?', 'Something you started and cannot stop thinking about.', 'Your go-to song when you need to feel unstoppable?', 'A book cover that fooled you.', 'A game you play way too seriously.', 'The last credits scene you actually watched.', 'What would you put on a playlist for a sunrise?', 'Your hottest take, softly spoken.', 'A show that made you cry, in under ten words.', 'The song that reminds you of someone.', 'Best plot twist you never saw coming?', 'Something small that made today brighter.', 'A line from a book you keep thinking about.', 'Your perfect rainy-day trio: one show, one song, one snack.', 'A game you would show to someone who never plays.', 'What are you slow-watching right now?', 'Best opening scene ever?', 'A song that sounds like your hometown.', 'What should everyone be watching this week?'];
  var BADGES = [
    { k: 'first', n: 'First light', h: 'Share your first post', c: ['#ffc83d', '#ff7a1a'], i: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>', t: function (m) { return m.posts >= 1; } },
    { k: 'streak3', n: 'On a roll', h: 'Post 3 days in a row', c: ['#ff7a1a', '#d6107a'], i: '<path d="M12 2c1 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2-4.5.3 1.5 1 2.2 1.8 2.5C10 8 10.5 4.5 12 2z"/>', t: function (m) { return m.best >= 3; } },
    { k: 'snap', n: 'Shutterbug', h: 'Share a photo', c: ['#00b8f0', '#6a2cff'], i: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', t: function (m) { return m.photos >= 1; } },
    { k: 'poll', n: 'Pollster', h: 'Ask the crowd with a poll', c: ['#12c9a0', '#00b8f0'], i: '<path d="M5 20V10M12 20V4M19 20v-7"/>', t: function (m) { return m.polls >= 1; } },
    { k: 'voter', n: 'Voice heard', h: 'Vote in a poll', c: ['#6a2cff', '#d6107a'], i: '<path d="M5 12l4.5 4.5L19 7"/>', t: function (m) { return state.stats.votes >= 1; } },
    { k: 'critic', n: 'Critic', h: 'Rate 3 titles', c: ['#e59a00', '#ffc83d'], i: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.2 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>', t: function (m) { return m.rated >= 3; } },
    { k: 'rooms', n: 'Room regular', h: 'Join 2 rooms', c: ['#d6107a', '#ff7a1a'], i: '<path d="M4 5h16v11H9l-5 4z"/>', t: function (m) { return m.rooms >= 2; } },
    { k: 'chat', n: 'Chatterbox', h: 'Write 3 comments', c: ['#00b8f0', '#12c9a0'], i: '<path d="M4 5h16v11H9l-5 4zM8 9h8M8 12h5"/>', t: function () { return state.stats.comments >= 3; } },
    { k: 'react', n: 'Big feelings', h: 'Send 5 reactions', c: ['#ff5fa2', '#ffc83d'], i: '<circle cx="12" cy="12" r="9"/><path d="M8 14q4 4 8 0M9 9.5h.01M15 9.5h.01"/>', t: function () { return state.stats.reacts >= 5; } },
    { k: 'friend', n: 'Good company', h: 'Follow 3 people', c: ['#8a2be2', '#ff5fa2'], i: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.7-3.6 3.3-5.5 6.5-5.5s5.8 1.9 6.5 5.5M17 11v6M14 14h6"/>', t: function (m) { return m.follows >= 3; } },
    { k: 'moment', n: 'In the moment', h: 'Share a Moment', c: ['#2b0f6b', '#00b8f0'], i: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', t: function () { return state.stats.moments >= 1; } },
    { k: 'vibes', n: 'Mood ring', h: 'Use 3 different vibes', c: ['#c8a6ff', '#6fe3c1'], i: '<path d="M12 3a9 9 0 1 0 0 18 3 3 0 0 0 2-5 3 3 0 0 1 2-5h3a9 9 0 0 0-7-8z"/>', t: function (m) { return m.vibes >= 3; } }
  ];
  var ICONS = {
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    pad: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10v5M4.5 12.5h5"/><circle cx="16" cy="11.5" r=".8"/><circle cx="18.5" cy="13.5" r=".8"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
    note: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>'
  };

  /* ---------- helpers ---------- */
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
  function fmt(n) { return n >= 10000 ? Math.round(n / 1000) + 'k' : n.toLocaleString('en'); }
  function enc(s) { return encodeURIComponent(s); }
  function plain(t) { return String(t).replace(/(^|\s)#[a-z0-9_]{1,30}/gi, '$1').replace(/\s{2,}/g, ' ').trim(); }
  function tagsOf(t) { var o = [], m, re = /(^|\s)#([a-z0-9_]{1,30})/gi; while ((m = re.exec(t))) { var x = m[2].toLowerCase(); if (o.indexOf(x) < 0) o.push(x); } return o; }
  function rich(t) {
    return esc(t).replace(/(^|[\s(])#([a-z0-9_]{1,30})/gi, function (_, a, b) { return a + '<a class="tagl" href="#/tag/' + b.toLowerCase() + '">#' + b + '</a>'; })
      .replace(/(^|[\s(])@([a-z0-9_.]{3,20})/gi, function (_, a, b) { return a + '<a class="tagl" href="#/u/' + b.toLowerCase() + '">@' + b + '</a>'; });
  }
  var uid = 0;
  var GLIM = '<svg class="glim" viewBox="0 0 100 100" aria-hidden="true" style="stroke:none"><defs><linearGradient id="glg" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#ff7a1a"/><stop offset=".5" stop-color="#e0157a"/><stop offset="1" stop-color="#6a2cff"/></linearGradient></defs><path d="M50 6l11 31 33 13-33 13-11 31-11-31L6 50l33-13z" fill="url(#glg)" stroke="url(#glg)" stroke-width="8" stroke-linejoin="round"/><circle cx="42" cy="48" r="3.6" fill="#fff"/><circle cx="58" cy="48" r="3.6" fill="#fff"/><path d="M43 58q7 6 14 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>';

  function art(title, kind, pal) {
    var h = hash(title || 'x'), p = pal != null ? PAL[pal % PAL.length] : PAL[h % PAL.length], id = 'a' + (++uid);
    var a = p[0], b = p[1], m = '';
    if (kind === 'Song') {
      m = '<circle cx="200" cy="215" r="150" fill="#0d0a1a" opacity=".88"/>' + [120, 98, 76, 54].map(function (r, i) { return '<circle cx="200" cy="215" r="' + r + '" fill="none" stroke="#fff" stroke-opacity="' + (0.35 - i * .05) + '" stroke-width="2"/>'; }).join('') + '<circle cx="200" cy="215" r="38" fill="url(#' + id + 'b)"/><circle cx="200" cy="215" r="6" fill="#0d0a1a"/>';
    } else if (kind === 'Book') {
      for (var i = 0; i < 6; i++) { var bh = 190 + ((h >> i) % 5) * 28, x = 36 + i * 56, c = PAL[(h + i) % PAL.length]; m += '<rect x="' + x + '" y="' + (380 - bh) + '" width="46" height="' + bh + '" rx="6" fill="' + c[0] + '" opacity=".92"/><rect x="' + (x + 8) + '" y="' + (380 - bh + 20) + '" width="30" height="5" rx="2" fill="#fff" opacity=".6"/>'; }
    } else if (kind === 'Game') {
      for (var y = 0; y < 8; y++) for (var xx = 0; xx < 3; xx++) { var on = (h >> ((xx + y * 5) % 24)) & 1; if (on) { var px = 40 + xx * 60, py = 40 + y * 52; m += '<rect x="' + px + '" y="' + py + '" width="48" height="42" rx="11" fill="#fff" opacity=".9"/><rect x="' + (400 - px - 48) + '" y="' + py + '" width="48" height="42" rx="11" fill="#fff" opacity=".9"/>'; } }
    } else if (kind === 'Show') {
      m = '<circle cx="200" cy="230" r="112" fill="url(#' + id + 'b)"/><path d="M0 300Q100 262 200 300T400 300V500H0z" fill="#0d0a1a" opacity=".55"/><path d="M0 340Q100 306 200 340T400 340V500H0z" fill="#0d0a1a" opacity=".7"/>';
    }
    return '<svg class="poster" viewBox="0 0 400 500" role="img" aria-label="Cover art' + (title ? ' for ' + esc(title) : '') + '"><defs><linearGradient id="' + id + 'a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></linearGradient><linearGradient id="' + id + 'b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe27a"/><stop offset="1" stop-color="#ff5f9e"/></linearGradient><radialGradient id="' + id + 'c" cx=".2" cy=".15" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="400" height="500" fill="url(#' + id + 'a)"/><rect width="400" height="500" fill="url(#' + id + 'c)"/>' + m + '</svg>';
  }
  function avatar(name, hue, cls) {
    if (name === 'glim') return '<span class="av ' + (cls || '') + '" style="background:linear-gradient(135deg,#6a2cff,#ff7a1a)" aria-hidden="true">✦</span>';
    return '<span class="av ' + (cls || '') + '" style="background:' + HUES[(hue < 0 ? 0 : hue) % HUES.length] + '" aria-hidden="true">' + esc((name || '?')[0].toUpperCase()) + '</span>';
  }
  var I = {
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z"/></svg>',
    chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
    send: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/></svg>',
    mark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
    more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/></svg>',
    smile: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14q4 4 8 0M9 9.5h.01M15 9.5h.01"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l4.5 4.5L19 7"/></svg>',
    flame: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2-4.5.3 1.5 1 2.2 1.8 2.5C10 8 10.5 4.5 12 2z"/></svg>',
    bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4"/></svg>',
    msg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/></svg>',
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    bigheart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z"/></svg>'
  };
  function rxSVG(k) {
    var face = '<circle cx="12" cy="12" r="10" fill="url(#rxg)" stroke="none"/>', ink = ' stroke="#4a2300" stroke-width="1.7" fill="none"', f;
    if (k === 'love') f = '<path d="M12 21s-8-4.9-8-11a4.5 4.5 0 0 1 8-2.6A4.5 4.5 0 0 1 20 10c0 6.1-8 11-8 11z" fill="url(#rxl)" stroke="none"/>';
    else if (k === 'haha') f = face + '<path d="M7.3 10.6q1.7-2.4 3.4 0M13.3 10.6q1.7-2.4 3.4 0"' + ink + '/><path d="M7.5 13.6h9a4.5 4.5 0 0 1-9 0z" fill="#4a2300" stroke="none"/>';
    else if (k === 'wow') f = face + '<circle cx="8.6" cy="10" r="1.5" fill="#4a2300" stroke="none"/><circle cx="15.4" cy="10" r="1.5" fill="#4a2300" stroke="none"/><ellipse cx="12" cy="16" rx="2.3" ry="3" fill="#4a2300" stroke="none"/>';
    else if (k === 'fire') f = '<path d="M12 2c1 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2-4.5.3 1.5 1 2.2 1.8 2.5C10 8 10.5 4.5 12 2z" fill="url(#rxf)" stroke="none"/><path d="M12 21a3 3 0 0 0 3-3c0-2-3-3.5-3-6-1 2-3 3.5-3 6a3 3 0 0 0 3 3z" fill="#ffe27a" stroke="none"/>';
    else f = face + '<path d="M7.3 11.2q1.7 1.8 3.4 0M13.3 11.2q1.7 1.8 3.4 0"' + ink + '/><path d="M9 15q3 3 6 0"' + ink + '/><circle cx="6.8" cy="14" r="1.5" fill="#ff7a9c" stroke="none" opacity=".7"/><circle cx="17.2" cy="14" r="1.5" fill="#ff7a9c" stroke="none" opacity=".7"/>';
    return '<svg class="rxi" viewBox="0 0 24 24" aria-hidden="true">' + f + '</svg>';
  }
  function toast(msg) { var t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.id); toast.id = setTimeout(function () { t.classList.remove('show'); }, 2400); }
  function confetti(n) {
    if (reduceMotion) return;
    var box = $('#confetti'), cols = ['#ffc83d', '#ff7a1a', '#e0157a', '#6a2cff', '#00b8f0', '#12c9a0'];
    for (var i = 0; i < (n || 22); i++) {
      var s = document.createElement('i'), a = Math.random() * Math.PI * 2, d = 90 + Math.random() * 190;
      s.style.cssText = 'background:' + cols[i % cols.length] + ';--dx:' + Math.round(Math.cos(a) * d) + 'px;--dy:' + Math.round(Math.sin(a) * d - 120) + 'px;--r:' + Math.round(Math.random() * 720 - 360) + 'deg;border-radius:' + (i % 3 ? '3px' : '50%') + ';width:' + (7 + (i % 4) * 2) + 'px;height:' + (9 + (i % 3) * 3) + 'px';
      box.appendChild(s); setTimeout(function (x) { x.remove(); }.bind(null, s), 1300);
    }
  }
  function applyTheme() {
    var r = document.documentElement, t = state.theme;
    if (t === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', t);
    var cs = $('meta[name="color-scheme"]'); if (cs) cs.setAttribute('content', t === 'auto' ? 'light dark' : t);
    var f = $('#tcForce'); if (f) { f.setAttribute('media', t === 'auto' ? 'not all' : 'all'); f.setAttribute('content', t === 'dark' ? '#0d0a1a' : '#ffffff'); }
  }
  applyTheme();

  /* ---------- data accessors ---------- */
  function allPosts() { return remote ? remotePosts : state.mine.concat(base); }
  function isMine(p) { return remote ? (!!p.uid && p.uid === meId()) : p.id.charAt(0) === 'm'; }
  function hiddenUser(u) { return !!(state.blocked[u] || state.muted[u]); }
  function visiblePosts() { return allPosts().filter(function (p) { return !state.reported[p.id] && (isMine(p) || !hiddenUser(p.user)); }); }
  function likesText(p) { var g = remote ? p.g : p.g + (state.liked[p.id] ? 1 : 0); return (state.prefs.hideLikes || p.hideLikes) ? 'Liked by others' : fmt(g) + ' likes'; }
  function postById(id) { return allPosts().filter(function (p) { return p.id === id; })[0]; }
  function hueOf(p) { return isMine(p) ? state.myHue : (p.hue || 0); }
  function myName() { return state.handle || 'you'; }
  function cmList(id) {
    if (remote) return remoteComments[id] || [];
    var out = (seedComments[id] || []).map(function (c) { return { u: c[0], t: c[1] }; });
    (state.comments[id] || []).forEach(function (c, i) { out.push({ u: c[0], t: c[1], own: true, idx: i }); });
    return out;
  }
  function starStr(n) { return '★★★★★'.slice(0, n) + '<span style="opacity:.3">' + '★★★★★'.slice(0, 5 - n) + '</span>'; }
  function postTs(p) { return p.ts || (p.id.charAt(0) === 'm' ? +p.id.slice(1) : 0); }
  function agoOf(p) { return p.ts ? relTime(p.ts) : (p.ago || ''); }
  function relTime(t) {
    var s = Math.max(1, (Date.now() - new Date(t)) / 1000 | 0); if (s < 60) return 'Just now';
    var m = s / 60 | 0; if (m < 60) return m + (m === 1 ? ' minute' : ' minutes') + ' ago';
    var h = m / 60 | 0; if (h < 24) return h + (h === 1 ? ' hour' : ' hours') + ' ago';
    var d = h / 24 | 0; return d + (d === 1 ? ' day' : ' days') + ' ago';
  }
  function rxCounts(p) {
    var c = Object.assign({ love: 0, haha: 0, wow: 0, fire: 0, hug: 0 }, remote ? p.rx : p.rxs);
    if (!remote && state.reacts[p.id] && c[state.reacts[p.id]] != null) c[state.reacts[p.id]]++;
    return c;
  }
  function pollCounts(p) {
    var c = p.poll.n.slice(); if (!remote && state.votes[p.id] != null && c[state.votes[p.id]] != null) c[state.votes[p.id]]++;
    return c;
  }
  base.forEach(function (p) { var m = META[p.id]; if (m) { p.vibe = m[0]; if (m[1]) p.room = m[1]; p.text += ' ' + m[2]; } p.rxs = seedRx(p); });
  function userInfo(h) { var s = SEED_USERS[h]; return s ? { bio: s[0], hue: s[1], followers: 120 + hash(h) % 4800 } : null; }

  /* streaks, stats and badges (worked out from what you have done, kept on this device) */
  function dayKey(ts) { var d = new Date(ts); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
  function streakInfo() {
    var days = {};
    allPosts().filter(isMine).forEach(function (p) { var t = postTs(p); if (t) days[dayKey(t)] = 1; });
    state.moments.forEach(function (m) { days[dayKey(m.ts)] = 1; });
    var cur = 0, d = new Date(); if (!days[dayKey(d)]) d.setDate(d.getDate() - 1);
    while (days[dayKey(d)]) { cur++; d.setDate(d.getDate() - 1); }
    var keys = Object.keys(days).length, best = Math.max(cur, state.stats.best || 0);
    return { cur: cur, best: best, today: !!days[dayKey(new Date())], days: keys };
  }
  function metrics() {
    var mine = allPosts().filter(isMine), s = streakInfo(), vs = {};
    mine.forEach(function (p) { if (p.vibe) vs[p.vibe] = 1; });
    return { posts: mine.length, photos: mine.filter(function (p) { return p.photo; }).length, polls: mine.filter(function (p) { return p.poll; }).length, rated: Object.keys(state.ratings).length, rooms: Object.keys(state.joined).filter(function (k) { return state.joined[k]; }).length, follows: Object.keys(state.following).filter(function (k) { return state.following[k]; }).length, vibes: Object.keys(vs).length, best: s.best };
  }
  function logEvent(text) { state.stats.log.unshift({ t: text, ts: Date.now() }); state.stats.log = state.stats.log.slice(0, 40); save('stats', state.stats); }
  function checkBadges() {
    if (remote && !meId()) return;
    var m = metrics(), won = [];
    var s = streakInfo(); if (s.best > (state.stats.best || 0)) state.stats.best = s.best;
    BADGES.forEach(function (b) { if (!state.stats.badges[b.k] && b.t(m)) { state.stats.badges[b.k] = Date.now(); won.push(b); } });
    if (won.length) { won.forEach(function (b) { logEvent('New badge: ' + b.n); }); toast('New badge: ' + won[0].n + (won.length > 1 ? ' and ' + (won.length - 1) + ' more' : '')); confetti(30); }
    save('stats', state.stats); updateDots();
  }
  function badgeSVG(b, on) {
    return '<span class="bdg-i" style="--b1:' + b.c[0] + ';--b2:' + b.c[1] + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + b.i + '</svg></span>';
  }

  /* ---------- post ---------- */
  function roomById(id) { return rooms.filter(function (r) { return r.id === id; })[0]; }
  function href(u) { return (u === 'you' || (state.handle && u === state.handle)) ? '#/profile' : '#/u/' + enc(u); }
  function mediaHTML(p) {
    if (p.photo) return '<img class="photo" src="' + esc(p.photo) + '" alt="' + esc(p.alt || (p.title ? 'Photo for ' + p.title : 'Photo shared by ' + p.user)) + '" width="1080" height="1350" decoding="async" draggable="false">' + (p.title ? '<span class="tag">' + esc(p.kind) + ' · ' + esc(p.title) + '</span>' : '');
    if (p.title) return art(p.title, p.kind) + '<span class="tag">' + esc(p.kind) + ' · ' + esc(p.title) + '</span>';
    var pal = PAL[(p.pal != null ? p.pal : hash(p.id)) % PAL.length];
    return '<div class="quote" style="background:linear-gradient(150deg,' + pal[0] + ',' + pal[1] + ')"><p>' + esc(plain(p.text) || p.text) + '</p><small>@' + esc(p.user) + '</small></div>';
  }
  function noComments(p) { return !!p.commentsOff || (isMine(p) && !state.prefs.comments); }
  function cmCount(p) { return remote ? p.c : p.c + (state.comments[p.id] || []).length; }
  function vibeChip(k) { var v = VIBES[k]; return v ? '<a class="vibe" style="--vc:' + v[1] + '" href="#/vibe/' + k + '">' + v[0] + '</a>' : ''; }
  function rxSummary(p) {
    var c = rxCounts(p), tot = 0, ks = RXK.map(function (r) { tot += c[r[0]]; return r[0]; }).filter(function (k) { return c[k] > 0; }).sort(function (a, b) { return c[b] - c[a]; }).slice(0, 3);
    if (!ks.length) return '';
    return '<span class="rxs-i">' + ks.map(rxSVG).join('') + '</span>' + ((state.prefs.hideLikes || p.hideLikes) ? '' : '<span class="rxs-n">' + fmt(tot) + '</span>');
  }
  function reactBtnInner(p) { var k = state.reacts[p.id]; return k ? rxSVG(k) : I.smile; }
  function pollHTML(p) {
    if (!p.poll) return '';
    var v = state.votes[p.id], has = v != null, cn = pollCounts(p), tot = cn.reduce(function (a, b) { return a + b; }, 0);
    return '<div class="poll" data-poll="' + p.id + '" role="group" aria-label="Poll">' + p.poll.o.map(function (o, i) {
      var pc = tot ? Math.round(cn[i] * 100 / tot) : 0;
      return has ? '<div class="po done' + (v === i ? ' mine' : '') + '" style="--w:' + pc + '%"><span>' + esc(o) + (v === i ? I.check : '') + '</span><b>' + pc + '%</b></div>' : '<button class="po" type="button" data-vote="' + p.id + '" data-i="' + i + '">' + esc(o) + '</button>';
    }).join('') + '<small>' + fmt(tot) + (tot === 1 ? ' vote' : ' votes') + (has ? '' : ' · tap one to vote') + '</small></div>';
  }
  function postHTML(p, i, detail) {
    var liked = !!state.liked[p.id], saved = !!state.saved[p.id], mine = isMine(p), room = p.room && roomById(p.room), noc = noComments(p);
    var chips = (p.vibe ? vibeChip(p.vibe) : '') + (!(p.title || p.photo) ? tagsOf(p.text).map(function (t) { return '<a class="tagl" href="#/tag/' + t + '">#' + t + '</a>'; }).join('') : '');
    return '<article class="post" data-post="' + p.id + '" style="animation-delay:' + (detail ? 0 : Math.min(i * 45, 270)) + 'ms">' +
      '<div class="p-head"><a class="avl" href="' + href(p.user) + '" aria-label="Profile of ' + esc(p.user) + '">' + avatar(p.user, hueOf(p)) + '</a><div class="who"><a class="uname" href="' + href(p.user) + '">' + esc(p.user) + '</a><small>' + (p.kind ? esc(p.kind) + (p.year ? ' · ' + p.year : '') : 'Moment') + (room ? ' · <a class="rl" href="#/room/' + room.id + '">' + esc(room.name) + '</a>' : '') + '</small></div>' +
      (mine ? '' : '<button class="fbtn" type="button" data-follow="' + esc(p.user) + '" aria-pressed="' + !!state.following[p.user] + '">' + (state.following[p.user] ? 'Following' : 'Follow') + '</button>') +
      '<button class="iconbtn" type="button" data-menu="' + p.id + '" aria-label="More options for post by ' + esc(p.user) + '">' + I.more + '</button></div>' +
      '<div class="media" data-media="' + p.id + '" role="button" tabindex="0" aria-label="Double tap to like post by ' + esc(p.user) + '">' + mediaHTML(p) + '<span class="burst">' + I.bigheart + '</span></div>' +
      '<div class="acts"><button class="act like" type="button" data-like="' + p.id + '" aria-pressed="' + liked + '" aria-label="Like">' + I.heart + '</button>' +
      (noc ? '' : '<button class="act" type="button" data-comments="' + p.id + '" aria-label="Comments">' + I.chat + '</button>') +
      '<button class="act rx" type="button" data-rxbtn="' + p.id + '" aria-haspopup="true" aria-expanded="false" aria-label="React">' + reactBtnInner(p) + '</button>' +
      '<button class="act" type="button" data-share="' + p.id + '" aria-label="Share">' + I.send + '</button>' +
      '<button class="act sp save" type="button" data-save="' + p.id + '" aria-pressed="' + saved + '" aria-label="Save">' + I.mark + '</button>' +
      '<div class="rxpop" data-rxpop="' + p.id + '" role="group" aria-label="Pick a reaction" hidden>' + RXK.map(function (r) { return '<button type="button" data-react="' + p.id + '" data-k="' + r[0] + '" aria-label="' + r[1] + '" aria-pressed="' + (state.reacts[p.id] === r[0]) + '">' + rxSVG(r[0]) + '</button>'; }).join('') + '</div></div>' +
      '<div class="p-body"><div class="likes"><span class="rxs" data-rxs="' + p.id + '">' + rxSummary(p) + '</span><span data-likes="' + p.id + '">' + likesText(p) + '</span></div>' +
      ((p.title || p.photo) ? '<div class="cap"><a class="uname" href="' + href(p.user) + '">' + esc(p.user) + '</a> ' + rich(p.text) + '</div>' + (p.stars ? '<div class="meta"><span class="stars" aria-label="' + p.stars + ' out of 5">' + starStr(p.stars) + '</span></div>' : '') : '') +
      pollHTML(p) + (chips ? '<div class="chips">' + chips + '</div>' : '') +
      (noc ? '<p class="viewc off">Comments are turned off</p>' : '<button class="viewc" type="button" data-comments="' + p.id + '">' + (detail && false ? '' : 'View all ' + cmCount(p) + ' comments') + '</button>') + '<time>' + esc(agoOf(p)) + (p.edited ? ' · edited' : '') + '</time></div></article>';
  }

  /* ---------- views ---------- */
  function myStory() {
    if (!state.moments.length) return null;
    return { id: 'me', user: myName(), hue: state.myHue, mine: true, slides: state.moments.map(function (m) { return { pal: m.pal, cap: m.cap, photo: m.photo, ts: m.ts }; }) };
  }
  function trayHTML() {
    var out = '<div class="tray" role="list" aria-label="Moments"><button class="tr add" type="button" data-open-moment role="listitem"><span class="ringed"><span class="in"><span class="av">' + I.plus + '</span></span></span><small>Add yours</small></button>';
    var ms = myStory(); if (ms) out += '<button class="tr" type="button" data-story="me" role="listitem"><span class="ringed' + (state.seen.me && state.seen.me >= state.moments[state.moments.length - 1].ts ? ' seen' : '') + '"><span class="in">' + avatar(ms.user, ms.hue) + '</span></span><small>Your moment</small></button>';
    storiesData.forEach(function (s) {
      if (s.user !== 'glim' && hiddenUser(s.user)) return;
      out += '<button class="tr" type="button" data-story="' + s.id + '" role="listitem"><span class="ringed' + (state.seen[s.id] ? ' seen' : '') + '"><span class="in">' + avatar(s.user, s.hue) + '</span></span><small>' + esc(s.user) + '</small></button>';
    });
    return out + '</div>';
  }
  function greeting() { var h = new Date().getHours(); return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 21 ? 'Good evening' : 'Hey, night owl'; }
  function sparkOfDay() { return SPARKS[Math.floor(Date.now() / 864e5 - new Date().getTimezoneOffset() / 1440) % SPARKS.length]; }
  function helloHTML() {
    var s = streakInfo(), nm = state.handle || 'friend', it = state.interests.map(function (k) { return k.toLowerCase() + 's'; });
    var line = it.length ? 'Into ' + (it.length > 1 ? it.slice(0, -1).join(', ') + ' and ' + it[it.length - 1] : it[0]) + ' lately?' : 'What are you into today?';
    return '<section class="hello"><div class="hi">' + GLIM + '<div><h1>' + greeting() + ', <em>' + esc(nm) + '</em>!</h1><p>' + line + '</p></div></div>' +
      '<div class="hello-row"><span class="streak' + (s.cur ? ' on' : '') + '">' + I.flame + (s.cur ? s.cur + '-day streak' + (s.today ? '' : ' · post to keep it') : 'Start a streak today') + '</span>' +
      '<button class="spark" data-spark type="button"><small>Today\'s spark</small><b>' + esc(sparkOfDay()) + '</b></button></div></section>';
  }
  function feedOrder(list) {
    if (state.lens === 'For you') {
      var ix = {}; list.forEach(function (p, i) { ix[p.id] = i; });
      var sc = function (p) { return (isMine(p) && Date.now() - postTs(p) < 864e5 ? 5 : 0) + (state.interests.indexOf(p.kind) > -1 ? 2 : 0) + (state.following[p.user] ? 1 : 0); };
      return list.slice().sort(function (a, b) { return (sc(b) - sc(a)) || (ix[a.id] - ix[b.id]); });
    }
    return state.lens === 'Following' ? list.filter(function (p) { return !!state.following[p.user]; }) : list.filter(function (p) { return p.kind === state.lens; });
  }
  function feedHTML(list, emptyH, emptyT) {
    return list.length ? list.map(function (p, i) { return postHTML(p, i); }).join('') : emptyHTML(emptyH, emptyT);
  }
  function viewHome() {
    var lenses = ['For you', 'Following', 'Show', 'Song', 'Book', 'Game'];
    var list = feedOrder(visiblePosts()), more = remote && remotePosts.length >= postLimit && (state.lens === 'For you');
    return helloHTML() + trayHTML() + '<div class="seg-tabs" role="group" aria-label="Filter posts">' + lenses.map(function (l) { return '<button class="chip" type="button" data-lens="' + l + '" aria-pressed="' + (state.lens === l) + '">' + (l === 'For you' || l === 'Following' ? l : l + 's') + '</button>'; }).join('') + '</div>' +
      feedHTML(list, state.lens === 'Following' ? 'Nobody here yet' : 'Nothing here yet', state.lens === 'Following' ? 'Follow a few people and their posts land here.' : 'Be the first to post in this one.') + (more ? '<div class="morewrap"><button class="btn" type="button" data-more>Show more</button></div>' : '');
  }
  function emptyHTML(h, t) { return '<div class="empty">' + GLIM + '<b>' + esc(h) + '</b><p>' + esc(t) + '</p></div>'; }
  function tilesHTML(list) {
    return '<div class="grid">' + list.map(function (p, i) { return '<button class="tile' + (i % 7 === 0 ? ' big' : '') + '" type="button" data-open-post="' + p.id + '" aria-label="Open post by ' + esc(p.user) + '">' + (p.photo ? mediaHTML(p) : p.title ? art(p.title, p.kind).replace('<svg class="poster"', '<svg class="poster" preserveAspectRatio="xMidYMid slice"') : mediaHTML(p)) + '</button>'; }).join('') + '</div>';
  }
  function titleRow(c) {
    var mine = state.ratings[c.t] || 0;
    var stars = [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" class="' + (n <= mine ? 'on' : '') + '" data-t="' + esc(c.t) + '" data-n="' + n + '" aria-label="Rate ' + esc(c.t) + ' ' + n + ' out of 5">★</button>'; }).join('');
    return '<div class="title-row"><div class="pw">' + art(c.t, c.k) + '</div><div><h3>' + esc(c.t) + '</h3><small>' + c.k + ' · ' + c.y + '</small><div class="avg"><span class="stars">★</span> ' + c.a.toFixed(1) + ' community</div><div class="rate" role="group" aria-label="Your rating for ' + esc(c.t) + '">' + stars + '</div></div></div>';
  }
  function allPeople() {
    var seen = {}, out = [];
    visiblePosts().forEach(function (p) { if (!isMine(p) && !seen[p.user]) { seen[p.user] = 1; out.push(p.user); } });
    Object.keys(SEED_USERS).forEach(function (u) { if (!remote && !seen[u] && !hiddenUser(u)) { seen[u] = 1; out.push(u); } });
    return out;
  }
  function personRow(u) {
    var inf = userInfo(u) || profCache[u] || {}, hue = inf.hue != null ? inf.hue : hash(u) % 6;
    return '<div class="person">' + '<a class="avl" href="#/u/' + enc(u) + '" aria-label="Profile of ' + esc(u) + '">' + avatar(u, hue) + '</a><a class="pn" href="#/u/' + enc(u) + '"><b>' + esc(u) + '</b><small>' + esc(inf.bio || 'On Gleam') + '</small></a><button class="fbtn" type="button" data-follow="' + esc(u) + '" aria-pressed="' + !!state.following[u] + '">' + (state.following[u] ? 'Following' : 'Follow') + '</button></div>';
  }
  function viewExplore() {
    var head = '<h1 class="title">Go <em>exploring</em></h1><label class="search">' + I.search + '<input id="q" type="search" value="' + esc(state.q) + '" placeholder="Search posts, people, #tags" aria-label="Search posts, people and tags" autocomplete="off" autocapitalize="none" enterkeyhint="search"></label>' +
      '<div class="seg-tabs" role="group" aria-label="Explore sections">' + ['Discover', 'Tags', 'People', 'Top rated'].map(function (t) { return '<button class="chip" type="button" data-tab="' + t + '" aria-pressed="' + (state.tab === t) + '">' + t + '</button>'; }).join('') + '</div>';
    return head + '<div id="xres">' + exploreBody() + '</div>';
  }
  function exploreBody() {
    var q = state.q.trim().toLowerCase();
    if (state.tab === 'Top rated') {
      var t = catalog.filter(function (c) { return !q || c.t.toLowerCase().indexOf(q) > -1 || c.k.toLowerCase().indexOf(q) > -1; }).sort(function (a, b) { return b.a - a.a; });
      return t.length ? '<div class="titles">' + t.map(titleRow).join('') + '</div>' : emptyHTML('No matches', 'Try a different word.');
    }
    if (state.tab === 'Tags') {
      var qq = q.replace(/^#/, ''), cnt = {};
      visiblePosts().forEach(function (p) { tagsOf(p.text).forEach(function (x) { cnt[x] = (cnt[x] || 0) + 1; }); });
      var ks = Object.keys(cnt).filter(function (k) { return !qq || k.indexOf(qq) > -1; }).sort(function (a, b) { return cnt[b] - cnt[a] || (a < b ? -1 : 1); });
      var vc = {}; visiblePosts().forEach(function (p) { if (p.vibe) vc[p.vibe] = (vc[p.vibe] || 0) + 1; });
      return '<div class="set"><h2>Vibes</h2><div class="chips big">' + Object.keys(VIBES).map(function (k) { return vibeChip(k).replace('</a>', ' <small>' + (vc[k] || 0) + '</small></a>'); }).join('') + '</div><h2>Tags people are using</h2>' +
        (ks.length ? '<div class="chips big">' + ks.map(function (k) { return '<a class="tagl" href="#/tag/' + k + '">#' + k + ' <small>' + cnt[k] + '</small></a>'; }).join('') + '</div>' : '<p class="hint">No tags yet. Add #something to your next post.</p>') + '</div>';
    }
    if (state.tab === 'People') {
      var ps = allPeople().filter(function (u) { return !q || u.toLowerCase().indexOf(q.replace(/^@/, '')) > -1; });
      return ps.length ? '<div class="people">' + ps.map(personRow).join('') + '</div>' : emptyHTML('No one by that name', 'Try a different spelling.');
    }
    var l = visiblePosts().filter(function (p) { return !(p.hideExplore || (isMine(p) && state.prefs.hideOwnExplore)) && (!q || (p.text + ' ' + p.user + ' ' + (p.title || '') + ' ' + (p.kind || '')).toLowerCase().indexOf(q) > -1); });
    return l.length ? tilesHTML(l) : emptyHTML('No matches', 'Try a different word.');
  }
  function memberText(r) { var j = !!state.joined[r.id]; return fmt(r.n + (j ? 1 : 0)) + ' members · ' + r.today + ' new today'; }
  function roomHTML(r, solo) {
    var j = !!state.joined[r.id];
    return '<div class="room" style="background:' + r.c + '"><svg class="deco" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[r.icon] + '</svg>' + (solo ? '<h3>' + esc(r.name) + '</h3>' : '<h3><a href="#/room/' + r.id + '">' + esc(r.name) + '</a></h3>') + '<p>' + esc(r.about) + '</p><div class="meta"><span class="stack">' + r.who.map(function (w) { return avatar('abc'[w % 3] || 'a', w); }).join('') + '</span><span>' + memberText(r) + '</span></div>' +
      '<div class="two"><button class="btn" type="button" data-room="' + r.id + '" aria-pressed="' + j + '">' + (j ? 'Joined' : 'Join room') + '</button>' + (solo ? '' : '<a class="btn ghost" href="#/room/' + r.id + '">Open</a>') + '</div></div>';
  }
  function viewRooms() { return '<h1 class="title">Small <em>rooms</em>, big feelings.</h1><p class="sub">Pick a few. Say hi. Leave whenever.</p><div class="rooms">' + rooms.map(function (r) { return roomHTML(r); }).join('') + '</div>'; }
  function viewRoom(id) {
    var r = roomById(id); if (!r) return emptyHTML('That room moved', 'Head back to Rooms and pick another.');
    var list = visiblePosts().filter(function (p) { return p.room === id; });
    return '<a class="back" href="#/rooms">‹ Rooms</a><div class="rooms one">' + roomHTML(r, true) + '</div><div class="two pad"><button class="btn primary" type="button" data-compose-room="' + id + '">Post in ' + esc(r.name) + '</button></div>' + feedHTML(list, 'Quiet in here', 'Be the first to say something.');
  }
  function viewTag(arg) {
    var t = String(arg || '').toLowerCase().replace(/[^a-z0-9_]/g, ''), list = visiblePosts().filter(function (p) { return tagsOf(p.text).indexOf(t) > -1; });
    return '<a class="back" href="#/explore">‹ Explore</a><h1 class="title">#<em>' + esc(t) + '</em></h1><p class="sub">' + list.length + (list.length === 1 ? ' post' : ' posts') + '</p>' + feedHTML(list, 'Nothing under #' + t + ' yet', 'Start it. Add the tag to a post.');
  }
  function viewVibe(arg) {
    var v = VIBES[arg]; if (!v) return emptyHTML('Unknown vibe', 'Pick one from Explore.');
    var list = visiblePosts().filter(function (p) { return p.vibe === arg; });
    return '<a class="back" href="#/explore">‹ Explore</a><h1 class="title"><em>' + v[0] + '</em> posts</h1><p class="sub">' + list.length + (list.length === 1 ? ' post' : ' posts') + ' with this vibe</p>' + feedHTML(list, 'None yet', 'Pick this vibe when you post.');
  }

  /* profiles */
  function badgesHTML() {
    var got = state.stats.badges;
    return '<div class="badges">' + BADGES.map(function (b) { var on = !!got[b.k]; return '<div class="bdg' + (on ? ' on' : '') + '">' + badgeSVG(b) + '<b>' + esc(b.n) + '</b><small>' + (on ? 'Unlocked' : esc(b.h)) + '</small></div>'; }).join('') + '</div>';
  }
  function viewProfile() {
    var name = myName(), mine = allPosts().filter(isMine), savedList = allPosts().filter(function (p) { return state.saved[p.id]; });
    var list = state.profTab === 'Saved' ? savedList : mine, s = streakInfo();
    var joinedN = Object.keys(state.joined).filter(function (k) { return state.joined[k]; }).length;
    var tabs = ['Posts', 'Saved', 'Badges'];
    var body = state.profTab === 'Badges' ? badgesHTML() : (list.length ? tilesHTML(list) : emptyHTML(state.profTab === 'Saved' ? 'Nothing saved yet' : 'No posts yet', state.profTab === 'Saved' ? 'Tap the bookmark on anything you want to keep.' : 'Tap the plus and share what you are into.'));
    return '<div class="prof"><span class="ringed"><span class="in">' + avatar(name, state.myHue) + '</span></span><div class="stats"><div><b>' + mine.length + '</b><span>Posts</span></div><div><b>' + joinedN + '</b><span>Rooms</span></div><div><b>' + savedList.length + '</b><span>Saved</span></div></div></div>' +
      '<div class="bio"><b>' + esc(name) + '</b><p>' + esc(state.bio || 'Collecting things worth sharing.') + '</p><span class="streak' + (s.cur ? ' on' : '') + '">' + I.flame + (s.cur ? s.cur + '-day streak' : 'No streak yet') + ' · best ' + s.best + '</span><div class="two"><button class="btn" type="button" id="editProf">Edit profile</button><a class="btn" href="#/settings">Settings and privacy</a>' + (remote ? '<button class="btn" type="button" data-act="signout">Sign out</button>' : '') + '</div></div>' +
      '<div class="seg-tabs" role="group" aria-label="Profile sections">' + tabs.map(function (t) { return '<button class="chip" type="button" data-ptab="' + t + '" aria-pressed="' + (state.profTab === t) + '">' + t + (t === 'Badges' ? ' <small>' + Object.keys(state.stats.badges).length + '/' + BADGES.length + '</small>' : '') + '</button>'; }).join('') + '</div>' + body;
  }
  function viewUser(arg) {
    var u = String(arg || '').toLowerCase();
    if (u === 'you' || (state.handle && u === state.handle.toLowerCase())) return viewProfile();
    var inf = userInfo(u) || profCache[u] || {}, list = visiblePosts().filter(function (p) { return p.user === u; });
    var known = !!(userInfo(u) || profCache[u] || list.length);
    if (remote && !profCache[u]) ensureUser(u);
    if (!known && !(remote && !profCache[u])) return '<a class="back" href="#/explore">‹ Explore</a>' + emptyHTML('Nobody here', 'We could not find @' + u + '.');
    var followers = remote ? (inf.followers != null ? inf.followers : '…') : fmt((inf.followers || 0) + (state.following[u] ? 1 : 0));
    var hidden = state.blocked[u] ? 'You blocked @' + u + '. Undo it in Settings to see their posts.' : (state.muted[u] ? 'You muted @' + u + '. Undo it in Settings.' : '');
    return '<a class="back" href="#/explore">‹ Explore</a><div class="prof"><span class="ringed"><span class="in">' + avatar(u, inf.hue != null ? inf.hue : hash(u) % 6) + '</span></span><div class="stats"><div><b>' + list.length + '</b><span>Posts</span></div><div><b>' + followers + '</b><span>Followers</span></div></div></div>' +
      '<div class="bio"><b>' + esc(u) + '</b><p>' + esc(inf.bio || 'Here for the good stuff.') + '</p><div class="two"><button class="btn primary" type="button" data-follow="' + esc(u) + '" aria-pressed="' + !!state.following[u] + '">' + (state.following[u] ? 'Following' : 'Follow') + '</button><a class="btn" href="#/chat/' + enc(u) + '">Message</a><button class="btn" type="button" data-usermenu="' + esc(u) + '" aria-label="More options for @' + esc(u) + '">More</button></div></div>' +
      (hidden ? '<p class="hint pad">' + esc(hidden) + '</p>' : (list.length ? tilesHTML(list) : emptyHTML('No posts yet', 'When @' + u + ' posts, it shows up here.')));
  }
  function ensureUser(u) {
    if (profCache[u] && profCache[u].loading) return; profCache[u] = { loading: true };
    GleamAPI.select('profiles', 'handle=eq.' + enc(u) + '&select=id,handle,bio,hue').then(function (rows) {
      var r = rows && rows[0]; if (!r) { profCache[u] = { missing: true }; return; }
      uidOf[r.handle] = r.id;
      return Promise.all([GleamAPI.rpc('follower_count', { uid: r.id }).catch(function () { return 0; }), GleamAPI.select('posts', POST_SELECT + '&user_id=eq.' + enc(r.id) + '&order=created_at.desc&limit=40')]).then(function (x) {
        profCache[u] = { bio: r.bio || '', hue: r.hue != null ? r.hue : hash(u) % 6, followers: +x[0] || 0 };
        (x[1] || []).map(mapPost).forEach(function (p) { if (!remotePosts.some(function (q) { return q.id === p.id; })) remotePosts.push(p); });
      });
    }).catch(function () { profCache[u] = { missing: true }; }).then(function () { if (/^#\/u\//.test(location.hash)) route(true); });
  }
  function viewPost(id) {
    var p = postById(id);
    if (!p) { if (remote && !viewPost.tried[id]) { viewPost.tried[id] = 1; GleamAPI.select('posts', POST_SELECT + '&id=eq.' + enc(id)).then(function (rows) { if (rows && rows[0]) remotePosts.push(mapPost(rows[0])); route(true); }).catch(function () { route(true); }); return '<p class="hint pad">Loading…</p>'; } return '<a class="back" href="#/home">‹ Home</a>' + emptyHTML('Post not found', 'It may have been deleted.'); }
    if (!isMine(p) && hiddenUser(p.user)) return '<a class="back" href="#/home">‹ Home</a>' + emptyHTML('Hidden', 'This post is from someone you muted or blocked.');
    if (remote && !remoteComments[id]) loadComments(id);
    return '<a class="back" href="#/home" data-back>‹ Back</a>' + postHTML(p, 0, true) + '<section class="pcm" id="pcm" data-id="' + id + '"><h2 class="sec">Comments</h2><div id="pcmList">' + commentsHTML(id) + '</div>' +
      (noComments(p) ? '' : '<form class="pform" id="pform" autocomplete="off"><input id="pInput" type="text" maxlength="200" placeholder="Say something kind" aria-label="Add a comment" enterkeyhint="send"><button class="btn primary" type="submit">Post</button></form>') + '</section>';
  }
  viewPost.tried = {};

  /* ---------- settings, safety, data ---------- */
  var installPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installPrompt = e; if (/#\/settings/.test(location.hash)) route(true); });
  function sw(key, label, hint) {
    return '<button class="sw" type="button" role="switch" aria-checked="' + !!state.prefs[key] + '" data-pref="' + key + '"><span><b>' + esc(label) + '</b><small>' + esc(hint) + '</small></span><i aria-hidden="true"></i></button>';
  }
  function peopleList(map, act, empty) {
    var ks = Object.keys(map).filter(function (k) { return map[k]; });
    return ks.length ? ks.map(function (u) { return '<div class="prow">' + avatar(u, hash(u) % 6) + '<b>' + esc(u) + '</b><button class="chip" type="button" data-act="' + act + '" data-user="' + esc(u) + '">Undo</button></div>'; }).join('') : '<p class="hint">' + empty + '</p>';
  }
  function viewSettings() {
    return '<a class="back" href="#/profile">‹ Profile</a><h1 class="title">Settings</h1><p class="sub">You are in charge of what Gleam keeps and who you see.</p>' +
      '<section class="set"><h2>Look and feel</h2><div class="seg-row" role="group" aria-label="Theme">' + [['auto', 'Match my phone'], ['light', 'Light'], ['dark', 'Dark']].map(function (t) { return '<button class="chip" type="button" data-set-theme="' + t[0] + '" aria-pressed="' + (state.theme === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<h3>What are you into?</h3><div class="seg-row" role="group" aria-label="Interests">' + KINDS.map(function (k) { return '<button class="chip" type="button" data-interest="' + k + '" aria-pressed="' + (state.interests.indexOf(k) > -1) + '">' + k + 's</button>'; }).join('') + '</div><p class="hint">Your feed puts these first. Kept on this device.</p>' +
      (installPrompt ? '<div class="two"><button class="btn primary" type="button" data-act="install">Install Gleam on this device</button></div>' : '') + '</section>' +
      '<section class="set"><h2>Privacy</h2>' +
      sw('hideOwnExplore', 'Keep my posts out of Explore', 'Only people on Home can see them.') +
      sw('comments', 'Allow comments on my posts', 'Turn off to close the conversation.') +
      sw('hideLikes', 'Hide like counts', 'Nobody has to chase numbers.') + '</section>' +
      '<section class="set"><h2>Safety</h2><h3>Muted</h3>' + peopleList(state.muted, 'unmute', 'Nobody muted.') + '<h3>Blocked</h3>' + peopleList(state.blocked, 'unblock', 'Nobody blocked.') + '</section>' +
      '<section class="set"><h2>Your data</h2><p class="hint">' + (remote ? (meId() ? 'Signed in as @' + esc(state.handle) + '. Only you can see your saves, follows, mutes and blocks. Deleting your data also deletes your account.' : 'You are not signed in.') : 'Everything you do in Gleam is saved on this device only. No account, no server, no tracking.') + '</p>' +
      '<div class="two"><button class="btn" type="button" data-act="export">Download my data</button><button class="btn" type="button" data-act="tour">Replay the welcome</button><button class="btn danger" type="button" data-act="wipe">Delete all my data</button></div></section>' +
      '<section class="set"><h2>What Gleam stores</h2><ul class="hint list"><li>' + (remote ? 'Your email, handle, bio, posts, photos, comments, likes, reactions, poll votes, saves, follows, mutes, blocks, messages and settings, in a private database protected by rules that only let you change your own data. Moments, rooms, ratings, badges and your interests stay on this device.' : 'Your handle, bio, posts, photos, comments, reactions, votes, messages, saves, ratings, Moments, badges and settings.') + '</li><li>Who you follow, mute and block.</li><li>Which Moments you have watched.</li><li>' + (remote ? 'Your password is never stored by Gleam. The sign-in service keeps only a secure hash.' : 'Nothing leaves your device.') + ' The only other outside request is for the Google Fonts typefaces, which lets Google see your address.</li></ul></section>';
  }
  function menuItem(act, label, hint, id, user, danger) {
    return '<button class="mi' + (danger ? ' danger' : '') + '" type="button" data-act="' + act + '" data-id="' + id + '" data-user="' + esc(user || '') + '"><b>' + esc(label) + '</b>' + (hint ? '<small>' + esc(hint) + '</small>' : '') + '</button>';
  }
  function openMenu(id) {
    var p = postById(id); if (!p) return;
    var h = menuItem('copy', 'Copy link', 'A link straight to this post.', id);
    if (isMine(p)) h += menuItem('edit', 'Edit post', 'Fix a typo or change the vibe.', id) + menuItem('delete', 'Delete post', remote ? 'Removes it and its photo for good.' : 'Removes it from this device.', id, '', true);
    else {
      h += menuItem('follow', state.following[p.user] ? 'Unfollow @' + p.user : 'Follow @' + p.user, '', id, p.user);
      h += menuItem('mute', 'Mute @' + p.user, 'Hide their posts and Moments. They will not be told.', id, p.user);
      h += menuItem('block', 'Block @' + p.user, 'Hide them completely.', id, p.user, true);
      h += menuItem('report', 'Report post', 'Tell us what is wrong.', id, p.user, true);
    }
    openSheet('Options', h);
  }
  function openUserMenu(u) {
    openSheet('@' + u, menuItem('mute', 'Mute @' + u, 'Hide their posts and Moments. They will not be told.', '', u) + menuItem('block', 'Block @' + u, 'Hide them completely. They cannot message you.', '', u, true));
  }
  function openReport(id) {
    var h = '<p class="hint">Why are you reporting this? We will hide the post for you straight away.</p>' + ['It is spam', 'It is hurtful or harassing', 'It shares something private', 'It is not appropriate', 'Something else'].map(function (r) { return menuItem('reported', r, '', id, r); }).join('');
    $('#sheetTitle').textContent = 'Report'; $('#sheetBody').innerHTML = h;
  }
  function downloadData() {
    var data = { app: 'Gleam (concept by Bright Dev Studio)', exportedAt: new Date().toISOString(), handle: state.handle, bio: state.bio, account: remote && GleamAPI.user() ? GleamAPI.user().email : undefined, posts: allPosts().filter(isMine), comments: state.comments, saved: state.saved, liked: state.liked, reactions: state.reacts, pollVotes: state.votes, ratings: state.ratings, rooms: state.joined, following: state.following, muted: state.muted, blocked: state.blocked, moments: state.moments, messages: remote ? undefined : state.dms, interests: state.interests, badges: state.stats.badges, preferences: state.prefs };
    var url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    var a = document.createElement('a'); a.href = url; a.download = 'my-gleam-data.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Your data is downloading');
  }
  function wipeAll() {
    if (remote && meId()) {
      GleamAPI.listFiles(meId() + '/').then(function (fs) { return GleamAPI.removeFiles((fs || []).map(function (f) { return meId() + '/' + f.name; })); }).then(function () { return GleamAPI.rpc('delete_my_account'); }).then(function () { return GleamAPI.signOut(); }).then(function () { clearLocal(); location.hash = '#/home'; location.reload(); }).catch(function (e) { toast(e.message || 'Could not delete the account'); });
      return;
    }
    clearLocal(); location.hash = '#/home'; location.reload();
  }
  function clearLocal() {
    Object.keys(localStorage).forEach(function (k) { if (k.indexOf('gleam2.') === 0) localStorage.removeItem(k); });
  }
  var gone = null;
  function syncAct(act, id, user) {
    var uid = uidOf[user];
    if (act === 'follow' && uid) srv(state.following[user] ? GleamAPI.insert('follows', { following_id: uid }) : GleamAPI.del('follows', 'following_id=eq.' + enc(uid)));
    else if (act === 'mute' && uid) srv(GleamAPI.insert('mutes', { muted_id: uid }));
    else if (act === 'block' && uid) srv(GleamAPI.insert('blocks', { blocked_id: uid }));
    else if (act === 'unmute' && uid) srv(GleamAPI.del('mutes', 'muted_id=eq.' + enc(uid)));
    else if (act === 'unblock' && uid) srv(GleamAPI.del('blocks', 'blocked_id=eq.' + enc(uid)));
    else if (act === 'reported') srv(GleamAPI.insert('reports', { post_id: id, reason: String(user || 'Other').slice(0, 80) }));
    else if (act === 'delete') { var dp = postById(id) || gone; srv(GleamAPI.del('posts', 'id=eq.' + enc(id)).then(function () { return dp && dp.photoPath ? GleamAPI.removeFiles([dp.photoPath]) : null; })); }
  }
  function afterSignOut() {
    ['liked', 'saved', 'following', 'blocked', 'muted', 'reported', 'reacts', 'votes'].forEach(function (k) { state[k] = {}; });
    state.handle = ''; state.bio = ''; state.myHue = 0; state.prefs = Object.assign({}, PREF_DEFAULTS); remoteComments = {}; remoteDm = null; remoteAct = [];
    updateWho(); toast('Signed out'); if (location.hash === '#/home') route(false); else location.hash = '#/home';
    fetchPosts();
  }
  function doAct(act, id, user) {
    if (remote && ['export', 'wipe', 'signout', 'copy', 'tour', 'install'].indexOf(act) < 0 && needAuth()) return;
    var changed = true;
    if (act === 'follow') { state.following[user] = !state.following[user]; save('following', state.following); toast(state.following[user] ? 'Following @' + user : 'Unfollowed'); }
    else if (act === 'mute') { state.muted[user] = true; save('muted', state.muted); toast('Muted @' + user + '. Undo in Settings.'); }
    else if (act === 'block') { state.blocked[user] = true; save('blocked', state.blocked); toast('Blocked @' + user + '. Undo in Settings.'); }
    else if (act === 'unmute') { delete state.muted[user]; save('muted', state.muted); }
    else if (act === 'unblock') { delete state.blocked[user]; save('blocked', state.blocked); }
    else if (act === 'report') { openReport(id); return; }
    else if (act === 'reported') { state.reported[id] = true; save('reported', state.reported); toast('Thanks. The post is hidden.'); }
    else if (act === 'copy') { copyLink('#/post/' + id); closeSheet(); return; }
    else if (act === 'edit') { closeSheet(); openCompose({ edit: id }); return; }
    else if (act === 'delete') { gone = postById(id); state.mine = state.mine.filter(function (p) { return p.id !== id; }); remotePosts = remotePosts.filter(function (p) { return p.id !== id; }); save('mine', state.mine); toast('Post deleted'); if (/^#\/post\//.test(location.hash)) location.hash = '#/home'; }
    else if (act === 'signout') { GleamAPI.signOut().then(afterSignOut); return; }
    else if (act === 'export') { downloadData(); return; }
    else if (act === 'wipe') { $('#wipe').showModal(); return; }
    else if (act === 'tour') { openWelcome(); return; }
    else if (act === 'install') { if (installPrompt) { installPrompt.prompt(); installPrompt = null; } return; }
    else changed = false;
    if (remote && changed) syncAct(act, id, user);
    if (changed) { closeSheet(); route(true); checkBadges(); }
  }
  function copyLink(h) {
    var url = location.href.split('#')[0] + h;
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { toast('Link copied'); }, function () { toast('Copy the address from your browser'); });
    else toast('Copy the address from your browser');
  }

  /* ---------- backend loading ---------- */
  var POST_SELECT = 'select=id,user_id,text,title,kind,stars,photo_path,alt,vibe,room,poll,edited_at,created_at,profiles(handle,hue,hide_own_explore,comments_on,hide_likes),likes(count),comments(count),reactions(kind),poll_votes(option_idx)';
  function cnt(a) { return a && a[0] ? a[0].count : 0; }
  function mapPost(r) {
    var pr = r.profiles || {}, hd = String(pr.handle || 'someone'); uidOf[hd] = r.user_id;
    var rx = { love: 0, haha: 0, wow: 0, fire: 0, hug: 0 }; (r.reactions || []).forEach(function (x) { if (rx[x.kind] != null) rx[x.kind]++; });
    var poll = null;
    if (r.poll && Array.isArray(r.poll.o)) { poll = cleanPoll({ o: r.poll.o }); if (poll) (r.poll_votes || []).forEach(function (v) { if (poll.n[v.option_idx] != null) poll.n[v.option_idx]++; }); }
    var o = { id: String(r.id), uid: r.user_id, user: hd, hue: pr.hue != null ? pr.hue % 6 : hash(hd) % 6, ts: new Date(r.created_at).getTime(), text: String(r.text || ''), title: r.title || undefined, kind: KINDS.indexOf(r.kind) > -1 ? r.kind : undefined, stars: r.stars || undefined, g: cnt(r.likes), c: cnt(r.comments), pal: hash(String(r.id)) % 6, q: !r.title && !r.photo_path, hideExplore: !!pr.hide_own_explore, hideLikes: !!pr.hide_likes, commentsOff: pr.comments_on === false, photoPath: r.photo_path || undefined, photo: r.photo_path ? GleamAPI.photoUrl(r.photo_path) || undefined : undefined, alt: r.alt || undefined, vibe: VIBES[r.vibe] ? r.vibe : undefined, room: ROOM_IDS.indexOf(r.room) > -1 ? r.room : undefined, edited: !!r.edited_at, rx: rx };
    if (poll) o.poll = poll;
    return o;
  }
  function fetchPosts() {
    return GleamAPI.select('posts', POST_SELECT + '&order=created_at.desc&limit=' + postLimit)
      .then(function (rows) { remotePosts = (rows || []).map(mapPost); route(true); checkBadges(); })
      .catch(function () { toast('Could not load posts'); });
  }
  function loadRelations() {
    var id = meId(); if (!id) return Promise.resolve();
    var S = GleamAPI.select, e = enc(id);
    return Promise.all([
      S('profiles', 'id=eq.' + e + '&select=handle,bio,hue,hide_own_explore,comments_on,hide_likes'),
      S('likes', 'user_id=eq.' + e + '&select=post_id'), S('saves', 'user_id=eq.' + e + '&select=post_id'),
      S('follows', 'follower_id=eq.' + e + '&select=following_id,profiles!follows_following_id_fkey(handle)'),
      S('blocks', 'blocker_id=eq.' + e + '&select=blocked_id,profiles!blocks_blocked_id_fkey(handle)'),
      S('mutes', 'muter_id=eq.' + e + '&select=muted_id,profiles!mutes_muted_id_fkey(handle)'),
      S('reports', 'reporter_id=eq.' + e + '&select=post_id'),
      S('reactions', 'user_id=eq.' + e + '&select=post_id,kind'), S('poll_votes', 'user_id=eq.' + e + '&select=post_id,option_idx')
    ]).then(function (r) {
      var me = (r[0] && r[0][0]) || {};
      state.handle = me.handle || ''; state.bio = String(me.bio || '').slice(0, 140); state.myHue = (me.hue | 0) % 6;
      state.prefs = { hideOwnExplore: !!me.hide_own_explore, comments: me.comments_on !== false, hideLikes: !!me.hide_likes };
      var setOf = function (rows, k) { var o = {}; (rows || []).forEach(function (x) { o[x[k]] = true; }); return o; };
      var byHandle = function (rows, k) { var o = {}; (rows || []).forEach(function (x) { if (x.profiles) { o[x.profiles.handle] = true; uidOf[x.profiles.handle] = x[k]; } }); return o; };
      state.liked = setOf(r[1], 'post_id'); state.saved = setOf(r[2], 'post_id'); state.reported = setOf(r[6], 'post_id');
      state.following = byHandle(r[3], 'following_id'); state.blocked = byHandle(r[4], 'blocked_id'); state.muted = byHandle(r[5], 'muted_id');
      state.reacts = {}; (r[7] || []).forEach(function (x) { state.reacts[x.post_id] = x.kind; });
      state.votes = {}; (r[8] || []).forEach(function (x) { state.votes[x.post_id] = x.option_idx; });
    });
  }
  function loadAll() {
    return loadRelations().catch(function () { toast('Could not load your account'); }).then(function () { updateWho(); return fetchPosts(); }).then(function () { if (meId()) { loadDm(); loadActivity(); } });
  }
  function updateWho() {
    var b = $('#whoBtn');
    if (remote) b.textContent = meId() ? '@' + (state.handle || 'me') : 'Sign in';
    else b.textContent = state.handle ? '@' + state.handle : 'Join';
  }

  /* ---------- messages ---------- */
  var remoteDm = null, remoteAct = [], dmTimer = null;
  var DM_SEED = { 'nandi.nights': 'Did you finish Midnight Harbour yet? No spoilers!', 'tumi_beats': 'Send me one song for the drive home?', 'kago.reads': 'The new Bus-Stop Readers book starts tomorrow. You in?' };
  if (!remote && !state.stats.dmSeeded) {
    var k0 = 0; Object.keys(DM_SEED).forEach(function (h) { if (!state.dms[h]) state.dms[h] = [{ m: 0, t: DM_SEED[h], ts: Date.now() - (++k0) * 3600e3 }]; });
    state.stats.dmSeeded = 1; state.stats.joined = Date.now(); save('dms', state.dms); save('stats', state.stats);
  }
  function threads() { return remote ? ((remoteDm && remoteDm.threads) || {}) : state.dms; }
  function unreadFor(h) { var t = threads()[h]; if (!t || !t.length) return false; var last = t[t.length - 1]; return !last.m && last.ts > (state.dmSeen[h] || 0); }
  function anyUnread() { return Object.keys(threads()).some(unreadFor); }
  function loadDm() {
    var id = meId(); if (!id) return Promise.resolve();
    return GleamAPI.select('messages', 'select=id,text,created_at,sender_id,recipient_id,sender:profiles!messages_sender_id_fkey(handle),recipient:profiles!messages_recipient_id_fkey(handle)&or=(sender_id.eq.' + enc(id) + ',recipient_id.eq.' + enc(id) + ')&order=created_at.asc&limit=400').then(function (rows) {
      var th = {};
      (rows || []).forEach(function (r) {
        var mineMsg = r.sender_id === id, o = mineMsg ? r.recipient : r.sender; if (!o || !o.handle) return;
        uidOf[o.handle] = mineMsg ? r.recipient_id : r.sender_id;
        (th[o.handle] = th[o.handle] || []).push({ m: mineMsg ? 1 : 0, t: String(r.text), ts: new Date(r.created_at).getTime() });
      });
      var changed = JSON.stringify(Object.keys(th).map(function (k) { return th[k].length; })) !== JSON.stringify(Object.keys((remoteDm && remoteDm.threads) || {}).map(function (k) { return remoteDm.threads[k].length; }));
      remoteDm = { threads: th }; updateDots();
      if (changed && /^#\/(messages|chat\/)/.test(location.hash)) route(true);
    }).catch(function () {});
  }
  function convoList() {
    var th = threads();
    return Object.keys(th).filter(function (h) { return th[h].length && !state.blocked[h]; }).sort(function (a, b) { return th[b][th[b].length - 1].ts - th[a][th[a].length - 1].ts; });
  }
  function clockText(ts) { var d = new Date(ts); return Date.now() - ts < 864e5 ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : relTime(ts); }
  function viewMessages() {
    var cl = convoList();
    return '<h1 class="title">Mes<em>sages</em></h1>' + (remote ? '' : '<p class="sub">Demo: these people are invented and send sample replies. With a real account, messages go to real people and stay private between the two of you.</p>') +
      '<div class="two pad"><button class="btn primary" type="button" data-newdm>New message</button></div>' +
      (cl.length ? '<div class="convos">' + cl.map(function (h) {
        var t = threads()[h], last = t[t.length - 1], un = unreadFor(h);
        return '<a class="convo' + (un ? ' unread' : '') + '" href="#/chat/' + enc(h) + '">' + avatar(h, (userInfo(h) || {}).hue != null ? userInfo(h).hue : hash(h) % 6) + '<span class="cv"><b>' + esc(h) + '</b><small>' + (last.m ? 'You: ' : '') + esc(last.t) + '</small></span><time>' + esc(clockText(last.ts)) + '</time>' + (un ? '<i class="udot" aria-label="Unread"></i>' : '') + '</a>';
      }).join('') + '</div>' : emptyHTML('No messages yet', 'Say hi to someone you follow.'));
  }
  function threadHTML(h) {
    var t = threads()[h] || [];
    return t.length ? t.map(function (m) { return '<div class="bub ' + (m.m ? 'me' : 'them') + '"><p>' + esc(m.t) + '</p><time>' + esc(clockText(m.ts)) + '</time></div>'; }).join('') : '<p class="hint pad">No messages yet. Say something kind.</p>';
  }
  function viewChat(arg) {
    var h = String(arg || '').toLowerCase();
    if (!h || h === 'you' || (state.handle && h === state.handle.toLowerCase())) return '<a class="back" href="#/messages">‹ Messages</a>' + emptyHTML('That is you', 'Pick someone else to message.');
    if (state.blocked[h]) return '<a class="back" href="#/messages">‹ Messages</a>' + emptyHTML('Blocked', 'Undo the block in Settings to message @' + h + '.');
    state.dmSeen[h] = Date.now(); save('dmSeen', state.dmSeen); updateDots();
    var inf = userInfo(h) || profCache[h] || {};
    if (!remote && !SEED_USERS[h] && !visiblePosts().some(function (p) { return p.user === h; })) return '<a class="back" href="#/messages">‹ Messages</a>' + emptyHTML('Nobody here', 'We could not find @' + h + '.');
    return '<div class="chat"><div class="chat-head"><a class="back" href="#/messages" aria-label="Back to messages">‹</a><a class="avl" href="#/u/' + enc(h) + '">' + avatar(h, inf.hue != null ? inf.hue : hash(h) % 6) + '</a><a class="uname" href="#/u/' + enc(h) + '">' + esc(h) + '</a></div><div class="thread" id="thread" aria-live="polite">' + threadHTML(h) + '</div>' +
      '<form class="pform" id="dmForm" data-to="' + esc(h) + '" autocomplete="off"><input id="dmInput" type="text" maxlength="500" placeholder="Message @' + esc(h) + '" aria-label="Message" enterkeyhint="send"><button class="btn primary" type="submit">Send</button></form></div>';
  }
  function resolveUid(h) {
    if (uidOf[h]) return Promise.resolve(uidOf[h]);
    return GleamAPI.select('profiles', 'handle=eq.' + enc(h) + '&select=id,handle').then(function (r) { if (!r || !r[0]) throw new Error('We could not find @' + h + '.'); uidOf[h] = r[0].id; return r[0].id; });
  }
  function sendDm(h, text) {
    if (needAuth()) return;
    if (remote) {
      resolveUid(h).then(function (uid) { return GleamAPI.insert('messages', { recipient_id: uid, text: text }); }).then(function () { return loadDm(); }).then(function () { refreshThread(h); })
        .catch(function (e) { toast(/row-level|violates|403/i.test(e && e.message) ? 'That message could not be sent. They may have blocked you.' : (e && e.message) || 'Could not send'); });
      var th0 = threads(); (remoteDm = remoteDm || { threads: {} }).threads[h] = (th0[h] || []).concat([{ m: 1, t: text, ts: Date.now() }]); refreshThread(h);
      return;
    }
    (state.dms[h] = state.dms[h] || []).push({ m: 1, t: text, ts: Date.now() }); save('dms', state.dms); refreshThread(h);
    var pool = REPLIES[h] || ['Ha, love that.', 'Tell me more.', 'Same!'];
    setTimeout(function () {
      state.dms[h].push({ m: 0, t: pool[(state.dms[h].length + hash(h)) % pool.length], ts: Date.now() });
      if (location.hash === '#/chat/' + enc(h)) { state.dmSeen[h] = Date.now(); save('dmSeen', state.dmSeen); }
      save('dms', state.dms); refreshThread(h); updateDots();
    }, 1300);
  }
  function refreshThread(h) {
    var t = $('#thread'); if (t && location.hash.toLowerCase() === ('#/chat/' + enc(h)).toLowerCase()) { t.innerHTML = threadHTML(h); t.scrollTop = t.scrollHeight; }
  }
  function openNewDm() {
    if (needAuth()) return;
    var ppl = allPeople().filter(function (u) { return !state.blocked[u]; });
    openSheet('New message', (remote ? '<form class="pform" id="dmFind" autocomplete="off"><input id="dmWho" type="text" maxlength="20" placeholder="Type their handle" aria-label="Their handle" autocapitalize="none" autocorrect="off"><button class="btn primary" type="submit">Go</button></form>' : '') + '<h3 class="sec">People</h3>' +
      (ppl.length ? ppl.map(function (u) { return '<a class="mi" href="#/chat/' + enc(u) + '" data-close-sheet><b>' + esc(u) + '</b></a>'; }).join('') : '<p class="hint">Nobody to show yet.</p>'));
  }

  /* ---------- activity ---------- */
  function loadActivity() {
    var id = meId(); if (!id) return Promise.resolve();
    return Promise.all([
      GleamAPI.select('posts', 'user_id=eq.' + enc(id) + '&select=id,text,comments(text,created_at,profiles(handle)),likes(created_at,profiles(handle)),reactions(kind,created_at,profiles(handle))&order=created_at.desc&limit=25'),
      GleamAPI.select('follows', 'following_id=eq.' + enc(id) + '&select=created_at,profiles!follows_follower_id_fkey(handle)&order=created_at.desc&limit=20').catch(function () { return []; })
    ]).then(function (r) {
      var out = [];
      (r[0] || []).forEach(function (p) {
        var snip = plain(p.text).slice(0, 40);
        (p.comments || []).forEach(function (c) { if (c.profiles && c.profiles.handle !== state.handle) out.push({ k: 'chat', ts: new Date(c.created_at).getTime(), t: '@' + c.profiles.handle + ' commented on "' + snip + '": ' + String(c.text).slice(0, 80), post: p.id }); });
        (p.likes || []).forEach(function (l) { if (l.profiles && l.profiles.handle !== state.handle) out.push({ k: 'heart', ts: new Date(l.created_at).getTime(), t: '@' + l.profiles.handle + ' liked "' + snip + '"', post: p.id }); });
        (p.reactions || []).forEach(function (l) { if (l.profiles && l.profiles.handle !== state.handle) out.push({ k: 'rx:' + l.kind, ts: new Date(l.created_at).getTime(), t: '@' + l.profiles.handle + ' reacted to "' + snip + '"', post: p.id }); });
      });
      (r[1] || []).forEach(function (f) { if (f.profiles) out.push({ k: 'user', ts: new Date(f.created_at).getTime(), t: '@' + f.profiles.handle + ' followed you' }); });
      remoteAct = out.filter(function (x) { return x.ts; }); updateDots();
    }).catch(function () {});
  }
  function activityItems() {
    var items = state.stats.log.map(function (l) { return { k: 'spark', ts: l.ts, t: l.t }; }).concat(remoteAct);
    items.push({ k: 'glim', ts: state.stats.joined || 1, t: 'Glim: welcome to Gleam! Post something, try a reaction, and collect badges as you go.' });
    return items.sort(function (a, b) { return b.ts - a.ts; }).slice(0, 60);
  }
  function actIcon(k) {
    if (k === 'heart') return '<span class="ai">' + rxSVG('love') + '</span>';
    if (k.indexOf('rx:') === 0) return '<span class="ai">' + rxSVG(k.slice(3)) + '</span>';
    if (k === 'chat') return '<span class="ai c">' + I.chat + '</span>';
    if (k === 'user') return '<span class="ai c">' + '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.7-3.6 3.3-5.5 6.5-5.5s5.8 1.9 6.5 5.5M17 11v6M14 14h6"/></svg>' + '</span>';
    if (k === 'glim') return '<span class="ai g">' + GLIM + '</span>';
    return '<span class="ai c">' + I.flame + '</span>';
  }
  function viewActivity() {
    state.actSeen = Date.now(); save('actSeen', state.actSeen); setTimeout(updateDots, 0);
    var it = activityItems();
    return '<h1 class="title">What\'s <em>new</em></h1>' + (remote ? '' : '<p class="sub">Likes and comments from real people show up here once Gleam has a server. For now: your badges and streaks.</p>') +
      '<div class="acts-list">' + it.map(function (x) { var inner = actIcon(x.k) + '<span class="at">' + esc(x.t) + '<small>' + esc(relTime(x.ts)) + '</small></span>'; return x.post ? '<a class="aitem" href="#/post/' + esc(x.post) + '">' + inner + '</a>' : '<div class="aitem">' + inner + '</div>'; }).join('') + '</div>';
  }
  function updateDots() {
    var un = anyUnread(), act = activityItems().some(function (x) { return x.ts > state.actSeen && x.k !== 'glim'; });
    $$('[data-dot="msg"]').forEach(function (e) { e.classList.toggle('on', un); });
    $$('[data-dot="act"]').forEach(function (e) { e.classList.toggle('on', act); });
  }

  /* ---------- router ---------- */
  var views = { home: viewHome, explore: viewExplore, rooms: viewRooms, room: viewRoom, profile: viewProfile, u: viewUser, tag: viewTag, vibe: viewVibe, post: viewPost, settings: viewSettings, messages: viewMessages, chat: viewChat, activity: viewActivity };
  var names = { home: 'Home', explore: 'Explore', rooms: 'Rooms', room: 'Room', profile: 'Profile', u: 'Profile', tag: 'Tag', vibe: 'Vibe', post: 'Post', settings: 'Settings', messages: 'Messages', chat: 'Chat', activity: 'Activity' };
  var navOf = { home: 'home', post: 'home', explore: 'explore', tag: 'explore', vibe: 'explore', u: 'explore', rooms: 'rooms', room: 'rooms', profile: 'profile', settings: 'profile', messages: 'messages', chat: 'messages', activity: 'activity' };
  function safeDecode(s) { try { return decodeURIComponent(s); } catch (e) { return ''; } }
  function route(keep) {
    var parts = location.hash.replace(/^#\/?/, '').split('?')[0].split('/'), r = parts[0] || 'home', arg = parts[1] ? safeDecode(parts.slice(1).join('/')) : '';
    if (!views[r]) r = 'home';
    var y = window.scrollY;
    clearInterval(dmTimer); dmTimer = null;
    main.innerHTML = views[r](arg);
    document.title = names[r] + ' · Gleam';
    $$('[data-route]').forEach(function (a) { if (a.dataset.route === navOf[r]) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (r === 'explore') {
      var q = $('#q'); q.addEventListener('input', function () { state.q = q.value; $('#xres').innerHTML = exploreBody(); });
    } else state.q = '';
    if (r === 'chat') { var t = $('#thread'); if (t) t.scrollTop = t.scrollHeight; if (remote && meId()) dmTimer = setInterval(function () { if (!document.hidden) loadDm(); }, 6000); }
    window.scrollTo(0, keep ? y : 0);
  }
  window.addEventListener('hashchange', function () { closeSheet(); route(false); });

  /* ---------- likes, reactions and votes ---------- */
  function setLike(id, on) {
    if (needAuth()) return;
    var p = postById(id); if (!p || (remote && !!state.liked[id] === on)) return;
    if (remote) { p.g += on ? 1 : -1; srv(on ? GleamAPI.insert('likes', { post_id: id }) : GleamAPI.del('likes', 'post_id=eq.' + enc(id))); }
    state.liked[id] = on; save('liked', state.liked);
    $$('[data-like="' + id + '"]').forEach(function (b) { b.setAttribute('aria-pressed', on); if (on) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); } });
    $$('[data-likes="' + id + '"]').forEach(function (e) { e.textContent = likesText(p); });
  }
  function closePops() { $$('.rxpop').forEach(function (p) { p.hidden = true; }); $$('[data-rxbtn]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); }); }
  function setReact(id, k) {
    if (needAuth()) return;
    var p = postById(id); if (!p) return; var prev = state.reacts[id];
    if (remote) { if (prev && p.rx[prev] > 0) p.rx[prev]--; if (prev !== k) p.rx[k]++; }
    if (prev === k) delete state.reacts[id]; else { state.reacts[id] = k; state.stats.reacts++; save('stats', state.stats); }
    save('reacts', state.reacts);
    if (remote) srv((prev ? GleamAPI.del('reactions', 'post_id=eq.' + enc(id)) : Promise.resolve()).then(function () { return prev === k ? null : GleamAPI.insert('reactions', { post_id: id, kind: k }); }));
    $$('[data-rxs="' + id + '"]').forEach(function (e) { e.innerHTML = rxSummary(p); });
    $$('[data-rxbtn="' + id + '"]').forEach(function (b) { b.innerHTML = reactBtnInner(p); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); });
    $$('[data-react="' + id + '"]').forEach(function (b) { b.setAttribute('aria-pressed', state.reacts[id] === b.dataset.k); });
    closePops(); if (prev !== k) toast(RXK.filter(function (r) { return r[0] === k; })[0][1] + ' sent'); checkBadges();
  }
  function castVote(id, i) {
    if (needAuth()) return;
    var p = postById(id); if (!p || !p.poll || state.votes[id] != null || !(i >= 0 && i < p.poll.o.length)) return;
    state.votes[id] = i; save('votes', state.votes); state.stats.votes++; save('stats', state.stats);
    if (remote) { p.poll.n[i]++; srv(GleamAPI.insert('poll_votes', { post_id: id, option_idx: i })); }
    $$('[data-poll="' + id + '"]').forEach(function (e) { e.outerHTML = pollHTML(p); });
    toast('Vote counted'); checkBadges();
  }
  var lastTap = { id: '', t: 0 };
  document.addEventListener('pointerup', function (e) {
    var m = e.target.closest('[data-media]'); if (!m) return;
    var now = Date.now(), id = m.dataset.media;
    if (lastTap.id === id && now - lastTap.t < 320) {
      var b = $('.burst', m); b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
      if (!state.liked[id]) setLike(id, true);
      lastTap = { id: '', t: 0 };
    } else lastTap = { id: id, t: now };
  });
  document.addEventListener('keydown', function (e) {
    var m = e.target.closest && e.target.closest('[data-media]');
    if (m && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setLike(m.dataset.media, !state.liked[m.dataset.media]); }
  });

  /* ---------- sheet and comments ---------- */
  var sheetWrap = $('#sheetWrap'), sheetFor = null, lastFocus = null;
  function openSheet(title, body, commentFor) {
    lastFocus = document.activeElement; sheetFor = commentFor || null;
    $('#sheetTitle').textContent = title; $('#sheetBody').innerHTML = body;
    $('#sheetForm').hidden = !commentFor;
    sheetWrap.hidden = false; void sheetWrap.offsetWidth; sheetWrap.classList.add('open');
    document.body.style.overflow = 'hidden';
    setTimeout(function () { (commentFor ? $('#sheetInput') : $('[data-close-sheet].iconbtn')).focus({ preventScroll: true }); }, 60);
  }
  function closeSheet() {
    if (sheetWrap.hidden) return;
    sheetWrap.classList.remove('open'); document.body.style.overflow = ''; sheetFor = null;
    setTimeout(function () { if (!sheetWrap.classList.contains('open')) sheetWrap.hidden = true; }, 330);
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  function commentsHTML(id) {
    var l = cmList(id);
    return l.length ? l.map(function (c) {
      return '<div class="cm">' + '<a class="avl" href="' + href(c.u) + '">' + avatar(c.u, hash(c.u) % 6) + '</a><div class="cmt"><a class="uname" href="' + href(c.u) + '">' + esc(c.u) + '</a> ' + rich(c.t) + '</div>' + (c.own ? '<button class="iconbtn sm" type="button" data-delcm="' + (remote ? esc(c.id || '') : c.idx) + '" data-pid="' + id + '" aria-label="Delete your comment">' + I.x + '</button>' : '') + '</div>';
    }).join('') : emptyHTML('No comments yet', 'Start the conversation.');
  }
  function refreshComments(pid) {
    var html = commentsHTML(pid);
    if (sheetFor === pid) { var b = $('#sheetBody'); b.innerHTML = html; b.scrollTop = b.scrollHeight; }
    var pc = $('#pcm'); if (pc && pc.dataset.id === pid) $('#pcmList').innerHTML = html;
    var p = postById(pid); if (p) $$('[data-comments="' + pid + '"].viewc').forEach(function (v) { v.textContent = 'View all ' + cmCount(p) + ' comments'; });
  }
  function loadComments(id) {
    GleamAPI.select('comments', 'post_id=eq.' + enc(id) + '&select=id,user_id,text,created_at,profiles(handle)&order=created_at.asc&limit=100').then(function (rows) {
      remoteComments[id] = (rows || []).map(function (r) { return { u: r.profiles ? r.profiles.handle : 'someone', t: String(r.text), own: r.user_id === meId(), id: r.id }; });
      refreshComments(id);
    }).catch(function () { toast('Could not load comments'); });
  }
  function addComment(pid, t) {
    if (needAuth() || !t) return;
    state.stats.comments++; save('stats', state.stats);
    if (remote) { srv(GleamAPI.insert('comments', { post_id: pid, text: t }).then(function () { var p = postById(pid); if (p) p.c++; return loadComments(pid); })); }
    else { (state.comments[pid] = state.comments[pid] || []).push([myName(), t]); save('comments', state.comments); refreshComments(pid); }
    checkBadges();
  }
  function delComment(pid, key) {
    if (remote) { srv(GleamAPI.del('comments', 'id=eq.' + enc(key)).then(function () { var p = postById(pid); if (p && p.c > 0) p.c--; loadComments(pid); })); }
    else { var a = state.comments[pid]; if (a && a[+key]) { a.splice(+key, 1); save('comments', state.comments); refreshComments(pid); } }
  }
  $('#sheetForm').addEventListener('submit', function (e) {
    e.preventDefault(); var inp = $('#sheetInput'), t = inp.value.trim(); if (!t || !sheetFor) return;
    inp.value = ''; addComment(sheetFor, t);
  });

  /* ---------- Moments (stories) ---------- */
  function liveStories() { var a = storiesData.filter(function (s) { return s.user === 'glim' || !hiddenUser(s.user); }), m = myStory(); return m ? [m].concat(a) : a; }
  var story = $('#story'), sInner = $('#storyInner'), cur = null, si = 0, storyFocus = null;
  function slideBg(s, sl) {
    if (sl.breathe) { return '<div class="s-bg"><svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="bg0" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b0f6b"/><stop offset=".55" stop-color="#6a2cff"/><stop offset="1" stop-color="#ff7a1a"/></linearGradient></defs><rect width="400" height="500" fill="url(#bg0)"/></svg></div><div class="s-breathe"><div class="s-orb" aria-hidden="true">Breathe</div></div>'; }
    if (sl.photo) return '<div class="s-bg"><img src="' + esc(sl.photo) + '" alt=""></div>';
    var a = sl.title ? art(sl.title, sl.kind) : art('', '', sl.pal);
    return '<div class="s-bg">' + a.replace('<svg class="poster"', '<svg class="poster" preserveAspectRatio="xMidYMid slice"') + '</div>';
  }
  function showStory() {
    var s = cur, sl = s.slides[si];
    sInner.innerHTML = slideBg(s, sl) + '<div class="s-shade"></div><div class="s-bars">' + s.slides.map(function (_, i) { return '<span class="seg ' + (i < si ? 'done' : i === si ? 'on' : '') + '"><i></i></span>'; }).join('') + '</div>' +
      '<div class="s-head">' + avatar(s.user, s.hue) + '<b>' + esc(s.user === 'glim' ? 'Glim' : s.user) + '</b><small>' + (s.mine ? esc(relTime(sl.ts)) : 'now') + '</small>' + (s.mine ? '<button class="iconbtn" type="button" data-moment-del aria-label="Delete this Moment"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>' : '') + '<button class="iconbtn" type="button" data-story-close aria-label="Close moments">' + I.x + '</button></div>' +
      '<p class="s-cap">' + esc(sl.cap) + '</p><button class="s-hit l" type="button" data-sprev aria-label="Previous"></button><button class="s-hit r" type="button" data-snext aria-label="Next"></button>';
    var bar = $('.seg.on i', sInner); if (bar) bar.addEventListener('animationend', nextStory);
  }
  function markSeen(s) { state.seen[s.id] = s.id === 'me' ? Date.now() : 1; save('seen', state.seen); }
  function openStory(id) {
    cur = liveStories().filter(function (s) { return s.id === id; })[0]; if (!cur) return; si = 0; storyFocus = document.activeElement;
    markSeen(cur);
    story.hidden = false; story.classList.remove('paused'); document.body.style.overflow = 'hidden'; showStory();
    $('[data-story-close]', sInner).focus({ preventScroll: true });
  }
  function nextStory() {
    if (!cur) return;
    if (si < cur.slides.length - 1) { si++; showStory(); return; }
    var ls = liveStories(), idx = ls.map(function (s) { return s.id; }).indexOf(cur.id);
    if (idx > -1 && idx < ls.length - 1) { cur = ls[idx + 1]; si = 0; markSeen(cur); showStory(); } else closeStory();
  }
  function prevStory() { if (si > 0) { si--; showStory(); } else { var ls = liveStories(), idx = ls.map(function (s) { return s.id; }).indexOf(cur.id); if (idx > 0) { cur = ls[idx - 1]; si = 0; showStory(); } else showStory(); } }
  function closeStory() {
    story.hidden = true; sInner.innerHTML = ''; cur = null; document.body.style.overflow = '';
    $$('.ringed').forEach(function (r) { var b = r.closest('[data-story]'); if (b && state.seen[b.dataset.story]) r.classList.add('seen'); });
    if (storyFocus && storyFocus.focus) storyFocus.focus({ preventScroll: true });
  }
  story.addEventListener('pointerdown', function (e) { if (e.target.closest('.s-hit')) story.classList.add('paused'); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { story.addEventListener(ev, function () { story.classList.remove('paused'); }); });

  /* ---------- photos (shared by posts and Moments) ---------- */
  function processImage(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return reject(new Error('Use a JPG, PNG or WebP photo.'));
      if (file.size > 20 * 1024 * 1024) return reject(new Error('That photo is too big. Pick one under 20 MB.'));
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var w = img.naturalWidth, h = img.naturalHeight; if (!w || !h) return reject(new Error('Could not read that photo.'));
        var s = Math.min(1, 1080 / Math.max(w, h)), cw = Math.round(w * s), ch = Math.round(h * s);
        var c = document.createElement('canvas'); c.width = cw; c.height = ch; c.getContext('2d').drawImage(img, 0, 0, cw, ch);
        c.toBlob(function (b) {
          if (b && b.type === 'image/webp') return resolve({ blob: b, ext: 'webp' });
          c.toBlob(function (j2) { j2 ? resolve({ blob: j2, ext: 'jpg' }) : reject(new Error('Could not prepare that photo.')); }, 'image/jpeg', 0.82);
        }, 'image/webp', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Could not open that photo. Try a JPG, PNG or WebP.')); };
      img.src = url;
    });
  }
  function blobToDataUrl(b) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(b); }); }
  function uuid() { return (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = crypto.getRandomValues(new Uint8Array(1))[0] & 15; return (c === 'x' ? r : (r & 3) | 8).toString(16); })); }

  /* ---------- compose ---------- */
  var dlg = $('#compose'), pick = 0, photo = null, cVibe = '', editId = null, pollOn = false;
  function drawPick() { $('#cStars').innerHTML = [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" class="' + (n <= pick ? 'on' : '') + '" data-pick="' + n + '" aria-label="' + n + ' stars">★</button>'; }).join(''); }
  function drawVibes() { $('#cVibes').innerHTML = Object.keys(VIBES).map(function (k) { return '<button type="button" class="vibe' + (cVibe === k ? ' on' : '') + '" style="--vc:' + VIBES[k][1] + '" data-pickvibe="' + k + '" aria-pressed="' + (cVibe === k) + '">' + VIBES[k][0] + '</button>'; }).join(''); }
  function clearPhoto() { if (photo && photo.url) URL.revokeObjectURL(photo.url); photo = null; $('#cPrev').hidden = true; $('#cAltRow').hidden = true; $('#cPhotoBtn').textContent = 'Add a photo'; $('#cPhoto').value = ''; }
  function setPoll(on) { pollOn = on; $('#cPoll').hidden = !on; $('#cPollBtn').textContent = on ? 'Remove poll' : 'Add a poll'; $('#cPollBtn').setAttribute('aria-expanded', on); if (!on) $$('.cpo').forEach(function (i) { i.value = ''; }); }
  function updateCount() { var n = $('#cText').value.length; $('#cCount').textContent = n + '/240'; }
  function openCompose(o) {
    if (o && o.type) o = null; o = o || {};
    if (needAuth()) return;
    pick = 0; cVibe = ''; editId = null; $('#composeForm').reset(); clearPhoto(); setPoll(false);
    var joined = rooms.filter(function (r) { return state.joined[r.id] || r.id === o.room; });
    $('#cRoom').innerHTML = '<option value="">No room</option>' + joined.map(function (r) { return '<option value="' + r.id + '">' + esc(r.name) + '</option>'; }).join('');
    $('#cRoom').value = o.room || '';
    dlg.classList.remove('editing'); $('#composeTitle').textContent = 'New post'; $('#cSubmit').textContent = 'Share';
    if (o.edit) {
      var p = postById(o.edit); if (!p || !isMine(p)) return;
      editId = o.edit; cVibe = p.vibe || ''; $('#cText').value = p.text; dlg.classList.add('editing'); $('#composeTitle').textContent = 'Edit post'; $('#cSubmit').textContent = 'Save';
    } else $('#cText').value = o.text != null ? o.text : (state.draft || '');
    drawPick(); drawVibes(); updateCount(); dlg.showModal();
    var t = $('#cText'); t.focus(); t.setSelectionRange(t.value.length, t.value.length);
  }
  $('#cText').addEventListener('input', function () { updateCount(); if (!editId) { state.draft = this.value.slice(0, 240); save('draft', state.draft); } });
  $('#cVibes').addEventListener('click', function (e) { var b = e.target.closest('[data-pickvibe]'); if (b) { cVibe = cVibe === b.dataset.pickvibe ? '' : b.dataset.pickvibe; drawVibes(); } });
  $('#cStars').addEventListener('click', function (e) { var b = e.target.closest('[data-pick]'); if (b) { pick = pick === +b.dataset.pick ? 0 : +b.dataset.pick; drawPick(); } });
  $('#cPollBtn').addEventListener('click', function () { setPoll(!pollOn); if (pollOn) $$('.cpo')[0].focus(); });
  $('#cPhotoBtn').addEventListener('click', function () { $('#cPhoto').click(); });
  $('#cPhotoRm').addEventListener('click', clearPhoto);
  $('#cPhoto').addEventListener('change', function () {
    var f = this.files && this.files[0]; if (!f) return;
    $('#cPhotoBtn').disabled = true; $('#cSubmit').disabled = true; $('#cPhotoBtn').textContent = 'Preparing photo…';
    processImage(f).then(function (r) {
      if (r.blob.size > 1024 * 1024) throw new Error('That photo is still too big after shrinking.');
      clearPhoto(); photo = { blob: r.blob, ext: r.ext, url: URL.createObjectURL(r.blob) };
      $('#cPrevImg').src = photo.url; $('#cPrev').hidden = false; $('#cAltRow').hidden = false; $('#cPhotoBtn').textContent = 'Change photo';
    }).catch(function (e) { toast(e.message || 'Could not add that photo'); $('#cPhoto').value = ''; }).then(function () { $('#cPhotoBtn').disabled = false; $('#cSubmit').disabled = false; if (!photo) $('#cPhotoBtn').textContent = 'Add a photo'; });
  });
  function celebrate(msg) { toast(msg); confetti(26); }
  $('#composeForm').addEventListener('submit', function (e) {
    if (!(e.submitter && e.submitter.value === 'ok')) return;
    var text = $('#cText').value.trim(); if (!text) return;
    if (editId) {
      var id = editId, p = postById(id); editId = null;
      if (!p) return;
      p.text = text.slice(0, 240); p.vibe = cVibe || undefined; p.edited = true;
      if (remote) srv(GleamAPI.patch('posts', 'id=eq.' + enc(id), { text: p.text, vibe: cVibe || null }).then(function () { return fetchPosts(); }));
      else { var m = state.mine.filter(function (x) { return x.id === id; })[0]; if (m) { m.text = p.text; m.vibe = p.vibe; m.edited = true; save('mine', state.mine); } }
      toast('Saved'); route(true); return;
    }
    var title = $('#cTitle').value.trim(), kind = $('#cKind').value, room = $('#cRoom').value, alt = $('#cAlt').value.trim().slice(0, 140), poll = null;
    if (pollOn) {
      var opts = $$('.cpo').map(function (i) { return i.value.trim().slice(0, 40); }).filter(Boolean).filter(function (v, i, a) { return a.indexOf(v) === i; });
      if (opts.length < 2) { e.preventDefault(); toast('A poll needs at least two different choices.'); return; }
      poll = { o: opts.slice(0, 4) };
    }
    var ph = photo; photo = null;
    state.draft = ''; save('draft', '');
    if (remote) {
      var row = { text: text }; if (title) { row.title = title; row.kind = kind; if (pick) row.stars = pick; }
      if (cVibe) row.vibe = cVibe; if (room) row.room = room; if (poll) row.poll = poll;
      var done = function () { celebrate('Yay, shared!'); logEvent('You shared a post'); return fetchPosts(); };
      if (ph) {
        var path = meId() + '/' + uuid() + '.' + ph.ext; row.photo_path = path; if (alt) row.alt = alt; toast('Uploading your photo…');
        srv(GleamAPI.upload(path, ph.blob).then(function () {
          return GleamAPI.insert('posts', row).catch(function (er) { return GleamAPI.removeFiles([path]).catch(function () {}).then(function () { throw er; }); });
        }).then(function () { URL.revokeObjectURL(ph.url); return done(); }));
      } else srv(GleamAPI.insert('posts', row).then(done));
      if (location.hash && location.hash !== '#/home' && !room) location.hash = '#/home';
      return;
    }
    var ts = Date.now(), post = { id: 'm' + ts, user: myName(), hue: 0, ts: ts, text: text, g: 0, c: 0, pal: ts % PAL.length };
    if (title) { post.title = title; post.kind = kind; if (pick) post.stars = pick; } else post.q = true;
    if (cVibe) post.vibe = cVibe; if (room) post.room = room;
    if (poll) post.poll = { o: poll.o, n: poll.o.map(function () { return 0; }) };
    var finish = function () {
      state.mine.unshift(post);
      if (!save('mine', state.mine)) { state.mine.shift(); toast(post.photo ? 'Not enough space on this device for that photo.' : 'Could not save your post.'); return; }
      celebrate('Yay, shared!'); logEvent('You shared a post'); checkBadges();
      if (location.hash === '#/home' || !location.hash) route(false); else if (room && location.hash === '#/room/' + room) route(true); else location.hash = '#/home';
    };
    if (ph) blobToDataUrl(ph.blob).then(function (d) { URL.revokeObjectURL(ph.url); post.photo = d; if (alt) post.alt = alt; delete post.q; finish(); }).catch(function () { toast('Could not read that photo.'); });
    else finish();
  });

  /* Moment composer */
  var mdlg = $('#moment'), mPal = 0, mPhoto = null;
  function drawMPal() { $('#mPal').innerHTML = PAL.map(function (p, i) { return '<button type="button" class="sw-c' + (mPal === i ? ' on' : '') + '" style="background:linear-gradient(135deg,' + p[0] + ',' + p[1] + ')" data-mpal="' + i + '" aria-label="Colour ' + (i + 1) + '" aria-pressed="' + (mPal === i) + '"></button>'; }).join(''); }
  function clearMPhoto() { if (mPhoto && mPhoto.url) URL.revokeObjectURL(mPhoto.url); mPhoto = null; $('#mPrev').hidden = true; $('#mPhotoBtn').textContent = 'Add a photo'; $('#mPhoto').value = ''; }
  function openMoment() { if (needAuth()) return; $('#momentForm').reset(); mPal = Date.now() % PAL.length; clearMPhoto(); drawMPal(); mdlg.showModal(); $('#mText').focus(); }
  $('#mPal').addEventListener('click', function (e) { var b = e.target.closest('[data-mpal]'); if (b) { mPal = +b.dataset.mpal; drawMPal(); } });
  $('#mPhotoBtn').addEventListener('click', function () { $('#mPhoto').click(); });
  $('#mPhotoRm').addEventListener('click', clearMPhoto);
  $('#mPhoto').addEventListener('change', function () {
    var f = this.files && this.files[0]; if (!f) return; $('#mPhotoBtn').disabled = true;
    processImage(f).then(function (r) { clearMPhoto(); mPhoto = { blob: r.blob, url: URL.createObjectURL(r.blob) }; $('#mPrevImg').src = mPhoto.url; $('#mPrev').hidden = false; $('#mPhotoBtn').textContent = 'Change photo'; })
      .catch(function (e) { toast(e.message || 'Could not add that photo'); }).then(function () { $('#mPhotoBtn').disabled = false; });
  });
  $('#momentForm').addEventListener('submit', function (e) {
    if (!(e.submitter && e.submitter.value === 'ok')) return;
    var cap = $('#mText').value.trim().slice(0, 80), ph = mPhoto; mPhoto = null;
    if (!cap && !ph) { e.preventDefault(); toast('Add a few words or a photo.'); return; }
    var add = function (d) {
      var m = { ts: Date.now(), cap: cap, pal: mPal }; if (d) m.photo = d;
      state.moments.push(m); state.moments = state.moments.slice(-10);
      if (!save('moments', state.moments)) { state.moments.pop(); toast('Not enough space on this device for that photo.'); return; }
      state.stats.moments++; save('stats', state.stats); logEvent('You shared a Moment'); celebrate('Moment shared. It lasts 24 hours.'); route(true); checkBadges();
    };
    if (ph) blobToDataUrl(ph.blob).then(function (d) { URL.revokeObjectURL(ph.url); add(d); }).catch(function () { toast('Could not read that photo.'); }); else add(null);
  });

  /* ---------- welcome, profile editing, handle, auth ---------- */
  var wdlg = $('#welcome'), wPick = [];
  function drawWelcome() { $('#wInterests').innerHTML = KINDS.map(function (k) { return '<button type="button" class="chip" data-wi="' + k + '" aria-pressed="' + (wPick.indexOf(k) > -1) + '">' + k + 's</button>'; }).join(''); }
  function openWelcome() { wPick = state.interests.slice(); drawWelcome(); $('#wHandleRow').hidden = remote; $('#wHandle').value = state.handle; if (!wdlg.open) wdlg.showModal(); }
  $('#wInterests').addEventListener('click', function (e) { var b = e.target.closest('[data-wi]'); if (!b) return; var k = b.dataset.wi, i = wPick.indexOf(k); if (i > -1) wPick.splice(i, 1); else wPick.push(k); drawWelcome(); });
  $('#welcomeForm').addEventListener('submit', function (e) {
    state.interests = wPick.slice(); save('interests', state.interests); state.onboard = true; save('onboard', true);
    if (!remote) { var h = $('#wHandle').value.trim().replace(/[^\w.]/g, '').slice(0, 20); if (h) { state.handle = h; save('handle', h); } }
    updateWho(); confetti(18); route(true); if (!state.stats.joined) { state.stats.joined = Date.now(); save('stats', state.stats); }
  });
  var epHue = 0, epdlg = $('#editProfile');
  function drawEpHue() { $('#epHue').innerHTML = HUES.map(function (g, i) { return '<button type="button" class="sw-c' + (epHue === i ? ' on' : '') + '" style="background:' + g + '" data-ephue="' + i + '" aria-label="Colour ' + (i + 1) + '" aria-pressed="' + (epHue === i) + '"></button>'; }).join(''); }
  function openEditProfile() { epHue = state.myHue; $('#epHandleRow').hidden = remote; $('#epHandle').value = state.handle; $('#epBio').value = state.bio; drawEpHue(); epdlg.showModal(); $('#epBio').focus(); }
  $('#epHue').addEventListener('click', function (e) { var b = e.target.closest('[data-ephue]'); if (b) { epHue = +b.dataset.ephue; drawEpHue(); } });
  $('#editProfileForm').addEventListener('submit', function (e) {
    if (!(e.submitter && e.submitter.value === 'ok')) return;
    state.bio = $('#epBio').value.trim().slice(0, 140); state.myHue = epHue; save('bio', state.bio); save('myHue', state.myHue);
    if (!remote) { state.handle = $('#epHandle').value.trim().replace(/[^\w.]/g, '').slice(0, 20); save('handle', state.handle); updateWho(); }
    else srv(GleamAPI.patch('profiles', 'id=eq.' + enc(meId()), { bio: state.bio, hue: state.myHue }));
    toast('Profile saved'); route(true);
  });
  function openHandle() { $('#handle').value = state.handle; $('#who').showModal(); }
  $('#whoBtn').addEventListener('click', function () { if (remote) { if (meId()) location.hash = '#/profile'; else openAuth(); } else openHandle(); });
  var authMode = 'in';
  function setAuthMode(m) {
    authMode = m; $('#authHandleRow').hidden = m === 'in';
    $('#authTitle').textContent = m === 'in' ? 'Sign in' : 'Create your account';
    $('#authGo').textContent = m === 'in' ? 'Sign in' : 'Create account';
    $('#authSwap').textContent = m === 'in' ? 'New here? Create an account' : 'Have an account? Sign in';
    $('#authPass').setAttribute('autocomplete', m === 'in' ? 'current-password' : 'new-password');
  }
  function openAuth() { setAuthMode('in'); $('#authErr').textContent = ''; if (!$('#auth').open) $('#auth').showModal(); $('#authEmail').focus(); }
  $('#authSwap').addEventListener('click', function () { $('#authErr').textContent = ''; setAuthMode(authMode === 'in' ? 'up' : 'in'); });
  $('#authCancel').addEventListener('click', function () { $('#auth').close(); });
  $('#authForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var email = $('#authEmail').value.trim(), pw = $('#authPass').value, hd = $('#authHandle').value.trim().toLowerCase(), err = $('#authErr'), go = $('#authGo');
    err.textContent = '';
    if (!/^\S+@\S+\.\S+$/.test(email)) { err.textContent = 'Enter a valid email address.'; return; }
    if (pw.length < 8) { err.textContent = 'Use at least 8 characters for your password.'; return; }
    if (authMode === 'up' && !/^[a-z0-9_.]{3,20}$/.test(hd)) { err.textContent = 'Handle: 3 to 20 letters, numbers, dots or underscores.'; return; }
    go.disabled = true;
    var p = authMode === 'in' ? GleamAPI.signIn(email, pw).then(function () { return { signedIn: true }; }) : GleamAPI.signUp(email, pw, hd);
    p.then(function (r) {
      $('#authPass').value = '';
      if (r.needsConfirm) { err.textContent = 'Check your email to confirm your account, then sign in.'; setAuthMode('in'); return; }
      $('#auth').close(); return loadAll().then(function () { toast('Welcome' + (state.handle ? ', ' + state.handle : '')); });
    }).catch(function (x) { err.textContent = x && x.message ? x.message : 'Something went wrong. Try again.'; }).then(function () { go.disabled = false; });
  });
  $('#who form').addEventListener('submit', function (e) {
    if (e.submitter && e.submitter.value === 'ok') { state.handle = $('#handle').value.trim().replace(/[^\w.]/g, ''); save('handle', state.handle); toast(state.handle ? 'Hey, ' + state.handle : 'Saved'); updateWho(); route(true); }
  });
  $('#wipe form').addEventListener('submit', function (e) { if (e.submitter && e.submitter.value === 'ok') wipeAll(); });
  [dlg, mdlg, wdlg, epdlg, $('#who'), $('#auth'), $('#wipe')].forEach(function (d) { d.addEventListener('click', function (e) { if (e.target === d && d !== wdlg) d.close(); }); });
  dlg.addEventListener('close', function () { editId = null; clearPhoto(); });
  mdlg.addEventListener('close', clearMPhoto);

  /* ---------- clicks and forms ---------- */
  document.addEventListener('click', function (e) {
    var b;
    if (!e.target.closest('.rxpop') && !e.target.closest('[data-rxbtn]')) closePops();
    if ((b = e.target.closest('[data-act]'))) doAct(b.dataset.act, b.dataset.id, b.dataset.user);
    else if ((b = e.target.closest('[data-menu]'))) openMenu(b.dataset.menu);
    else if ((b = e.target.closest('[data-usermenu]'))) openUserMenu(b.dataset.usermenu);
    else if ((b = e.target.closest('[data-back]'))) { e.preventDefault(); if (history.length > 1) history.back(); else location.hash = '#/home'; }
    else if ((b = e.target.closest('[data-follow]'))) {
      var fu = b.dataset.follow; if (needAuth()) return; state.following[fu] = !state.following[fu]; save('following', state.following);
      if (remote && uidOf[fu]) srv(state.following[fu] ? GleamAPI.insert('follows', { following_id: uidOf[fu] }) : GleamAPI.del('follows', 'following_id=eq.' + enc(uidOf[fu])));
      if (/^#\/u\//.test(location.hash)) route(true);
      else $$('[data-follow]').forEach(function (x) { if (x.dataset.follow === fu) { x.setAttribute('aria-pressed', !!state.following[fu]); x.textContent = state.following[fu] ? 'Following' : 'Follow'; } });
      checkBadges();
    }
    else if ((b = e.target.closest('[data-pref]'))) { var pk = b.dataset.pref; if (needAuth()) return; state.prefs[pk] = !state.prefs[pk]; save('prefs', state.prefs); b.setAttribute('aria-checked', !!state.prefs[pk]); if (remote) srv(GleamAPI.patch('profiles', 'id=eq.' + meId(), { hide_own_explore: !!state.prefs.hideOwnExplore, comments_on: !!state.prefs.comments, hide_likes: !!state.prefs.hideLikes })); }
    else if ((b = e.target.closest('[data-set-theme]'))) { state.theme = b.dataset.setTheme; save('theme', state.theme); applyTheme(); $$('[data-set-theme]').forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.setTheme === state.theme); }); }
    else if ((b = e.target.closest('[data-interest]'))) { var ik = b.dataset.interest, ii = state.interests.indexOf(ik); if (ii > -1) state.interests.splice(ii, 1); else state.interests.push(ik); save('interests', state.interests); b.setAttribute('aria-pressed', ii < 0); }
    else if ((b = e.target.closest('[data-like]'))) setLike(b.dataset.like, !state.liked[b.dataset.like]);
    else if ((b = e.target.closest('[data-rxbtn]'))) {
      var pop = $('[data-rxpop="' + b.dataset.rxbtn + '"]'), was = pop.hidden; closePops(); pop.hidden = !was; b.setAttribute('aria-expanded', was);
      if (was) { var f = $('button', pop); if (f) f.focus({ preventScroll: true }); }
    }
    else if ((b = e.target.closest('[data-react]'))) setReact(b.dataset.react, b.dataset.k);
    else if ((b = e.target.closest('[data-vote]'))) castVote(b.dataset.vote, +b.dataset.i);
    else if ((b = e.target.closest('[data-save]'))) {
      var id = b.dataset.save; if (needAuth()) return; state.saved[id] = !state.saved[id]; save('saved', state.saved); if (remote) srv(state.saved[id] ? GleamAPI.insert('saves', { post_id: id }) : GleamAPI.del('saves', 'post_id=eq.' + enc(id))); b.setAttribute('aria-pressed', !!state.saved[id]);
      b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); toast(state.saved[id] ? 'Saved to your profile' : 'Removed from saved');
    } else if ((b = e.target.closest('[data-delcm]'))) delComment(b.dataset.pid, b.dataset.delcm);
    else if ((b = e.target.closest('[data-comments]'))) { var cid = b.dataset.comments; if (remote) { openSheet('Comments', '<p class="hint">Loading…</p>', cid); if (!meId()) $('#sheetForm').hidden = true; loadComments(cid); } else openSheet('Comments', commentsHTML(cid), cid); }
    else if ((b = e.target.closest('[data-share]'))) {
      var url = location.href.split('#')[0] + '#/post/' + b.dataset.share; if (navigator.share) navigator.share({ title: 'Gleam', url: url }).catch(function () {}); else copyLink('#/post/' + b.dataset.share);
    } else if ((b = e.target.closest('[data-open-post]'))) { var p = postById(b.dataset.openPost); if (p) location.hash = '#/post/' + p.id; }
    else if ((b = e.target.closest('[data-lens]'))) { state.lens = b.dataset.lens; route(true); }
    else if ((b = e.target.closest('[data-tab]'))) { state.tab = b.dataset.tab; route(true); }
    else if ((b = e.target.closest('[data-ptab]'))) { state.profTab = b.dataset.ptab; route(true); }
    else if ((b = e.target.closest('[data-more]'))) { postLimit += 60; b.disabled = true; fetchPosts(); }
    else if ((b = e.target.closest('[data-room]'))) { var rid = b.dataset.room; state.joined[rid] = !state.joined[rid]; save('joined', state.joined); toast(state.joined[rid] ? 'You are in' : 'You left'); route(true); if (state.joined[rid]) logEvent('You joined ' + roomById(rid).name); checkBadges(); }
    else if ((b = e.target.closest('[data-compose-room]'))) openCompose({ room: b.dataset.composeRoom });
    else if ((b = e.target.closest('[data-spark]'))) openCompose({ text: '#spark ' });
    else if ((b = e.target.closest('[data-newdm]'))) openNewDm();
    else if ((b = e.target.closest('.rate button'))) { state.ratings[b.dataset.t] = +b.dataset.n; save('ratings', state.ratings); toast(b.dataset.n + ' stars, noted'); route(true); checkBadges(); }
    else if ((b = e.target.closest('[data-story]'))) openStory(b.dataset.story);
    else if (e.target.closest('[data-moment-del]')) { state.moments.splice(si, 1); save('moments', state.moments); if (!state.moments.length) { closeStory(); } else { cur = myStory(); si = Math.min(si, cur.slides.length - 1); showStory(); } route(true); toast('Moment deleted'); }
    else if (e.target.closest('[data-story-close]')) closeStory();
    else if (e.target.closest('[data-snext]')) nextStory();
    else if (e.target.closest('[data-sprev]')) prevStory();
    else if (e.target.closest('[data-close-sheet]')) closeSheet();
    else if (e.target.closest('[data-open-moment]')) openMoment();
    else if (e.target.closest('[data-open-compose]')) openCompose();
    else if (e.target.id === 'editProf') openEditProfile();
    else if (e.target.id === 'editHandle') openHandle();
  });
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f.id === 'pform') { e.preventDefault(); var i = $('#pInput'), t = i.value.trim(), pid = $('#pcm').dataset.id; if (!t) return; if (needAuth()) return; i.value = ''; addComment(pid, t); }
    else if (f.id === 'dmForm') { e.preventDefault(); var di = $('#dmInput'), dt = di.value.trim(); if (!dt) return; di.value = ''; sendDm(f.dataset.to, dt); }
    else if (f.id === 'dmFind') { e.preventDefault(); var h = $('#dmWho').value.trim().toLowerCase().replace(/^@/, ''); if (/^[a-z0-9_.]{3,20}$/.test(h)) { closeSheet(); location.hash = '#/chat/' + enc(h); } else toast('Handles are 3 to 20 letters, numbers, dots or underscores.'); }
  });
  document.addEventListener('keydown', function (e) {
    if (!story.hidden) { if (e.key === 'Escape') closeStory(); else if (e.key === 'ArrowRight') nextStory(); else if (e.key === 'ArrowLeft') prevStory(); }
    else if (!sheetWrap.hidden && e.key === 'Escape') closeSheet();
    else if (e.key === 'Escape') closePops();
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && remote && meId()) { fetchPosts(); loadDm(); loadActivity(); } });

  /* ---------- start ---------- */
  $('#wGlim').innerHTML = GLIM;
  updateWho();
  route(false);
  updateDots();
  if (remote) loadAll();
  if (!state.onboard) setTimeout(openWelcome, 500); else checkBadges();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(function () {});
})();
