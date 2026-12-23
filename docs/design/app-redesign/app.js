{
const PATHS = {
  home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>',
  pay: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10.5h18M7 15h4"/>',
  me: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.6-4 3.4-6 7-6s6.400 2 7 6"/>',
  kids: '<circle cx="9" cy="8.500" r="3"/><path d="M3.500 19c.4-3.600 2.600-5.300 5.500-5.300s5.100 1.700 5.500 5.300M15.500 5.800a3 3 0 0 1 0 5.400M17.500 14c1.800.8 2.800 2.500 3 5"/>',
  tick: '<path d="M5 12.500l4.500 4.500L19 7"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  pin: '<path d="M12 21c4.500-5 6.500-8.200 6.500-11a6.500 6.500 0 0 0-13 0c0 2.800 2 6 6.500 11z"/><circle cx="12" cy="10" r="2.300"/>',
  chat: '<path d="M4 19.500l1.300-3.700A7.800 7.800 0 1 1 8.400 18.700z"/>',
  rain: '<path d="M7 14.500a4 4 0 0 1 .3-8 5 5 0 0 1 9.500 1.200 3.400 3.400 0 0 1 .2 6.800M8.500 17.500l-1 2.500M12.500 17.500l-1 2.500M16.500 17.500l-1 2.500"/>',
  stop: '<circle cx="12" cy="12" r="8.500"/><path d="M6 6l12 12"/>',
  empty: '<circle cx="12" cy="8" r="3.600"/><path d="M5 20c.6-4 3.400-6 7-6s6.400 2 7 6M4 4l16 16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  warn: '<path d="M12 4l9 16H3zM12 10v4.500M12 17.300v.2"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>',
  gift: '<path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-5 0-5-4-2.500-4S12 7 12 7zM12 7c5 0 5-4 2.500-4S12 7 12 7z"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  desk: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M9 21h6M12 17v4"/>',
  out: '<path d="M14 5H5v14h9M10 12h10M17 8.500l3.500 3.500-3.500 3.500"/>',
  dots: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3.4"/>',
  find: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4 4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3.500v2.500M12 18v2.500M3.500 12H6M18 12h2.500M6 6l1.800 1.800M16.200 16.200L18 18M18 6l-1.800 1.800M7.800 16.200L6 18"/>',
  save: '<path d="M12 4v11M7.500 11L12 15.500 16.500 11M5 20h14"/>',
};
const ic = (n, c = '') => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${PATHS[n]}</svg>`;
const chev = ic('chev', 's e');
const DISC = [['#dbeafe', '#1e3a8a'], ['#ffedd5', '#7c2d12'], ['#ede9fe', '#4c1d95'], ['#ccfbf1', '#134e4a'], ['#ffe4e6', '#881337'], ['#cffafe', '#164e63']];
const disc = (name, big = '') => {
  const [bg, fg] = DISC[[...name].reduce((t, l) => t + l.codePointAt(0), 0) % 6];
  return `<span class="av ${big}" aria-hidden="true" style="background:${bg};color:${fg}">${name.split(' ').map(w => w[0]).join('').slice(0, 2)}</span>`;
};
const tag = (t, c) => `<span class="tag ${c}">${t}</span>`;
const esc = s => s.replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
const water = `<svg class="water" viewBox="0 0 390 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="#1d4ed8" d="M232 0h34l84 300h-78zM60 0h28L-20 300h-90z"/><path fill="#1e40af" d="M244 0h10l34 300h-22z" opacity=".55"/></svg>`;
const rope = `<div class="rope" aria-hidden="true">${'<i></i>'.repeat(26)}</div>`;
const sheet = (title, sub, body) => `<div class="veil" data-a="shut"><div class="sheet" role="dialog" aria-modal="true" aria-label="${title}"><div class="top"><div><div class="big">${title}</div>${sub ? `<p class="sub" style="margin-top:3px">${sub}</p>` : ''}</div><button type="button" class="cl" data-a="shut" aria-label="Close">${ic('x')}</button></div>${body}</div></div>`;
const dialog = (title, body, yes, yesAct, no = 'Go back') => `<div class="veil mid" data-a="nope"><div class="dlg" role="alertdialog" aria-modal="true" aria-label="${title}"><p class="b" style="font-size:18px">${title}</p><div style="margin:8px 0 18px">${body}</div><button type="button" class="btn pri" data-a="${yesAct}">${yes}</button><button type="button" class="btn out" style="margin-top:10px" data-a="nope">${no}</button></div></div>`;
const kv = (k, v) => `<div class="kv"><span>${k}</span><span class="num">${v}</span></div>`;
const beads = (left, all) => `<div class="beads" role="img" aria-label="${left} of ${all} lessons left">${Array.from({ length: all }, (_, i) => `<i class="${i < left ? '' : 'u'}"></i>`).join('')}</div>`;
const tabs = (list, on) => `<nav class="tabs" aria-label="App sections">${list.map(([k, n, i, d]) => `<button type="button" data-a="tab:${k}" ${on === k ? 'aria-current="page"' : ''}>${ic(i)}${n}${d ? `<span class="dot" style="${d.c ? `background:${d.c}` : ''}">${d.n}<span style="position:absolute;clip-path:inset(50%)"> ${d.w}</span></span>` : ''}</button>`).join('')}</nav>`;
const li = (a, icon, t, s, end = chev) => `<button type="button" class="li" data-a="${a}">${icon ? ic(icon, 'e') : ''}<span class="g" style="flex:1"><span class="b" style="font-weight:500">${t}</span>${s ? `<br><span class="sub">${s}</span>` : ''}</span>${end}</button>`;
const dirs = (t = 'Directions') => `<button type="button" class="lk" data-a="maps">${ic('pin', 's')}${t}</button>`;
const contact = () => sheet('Contact the school', `Splash Swim School, ${esc(A.phone)}`, `<button type="button" class="btn pri" data-a="wa">${ic('chat', 's')}WhatsApp</button><button type="button" class="btn out" style="margin-top:10px" data-a="call">Call</button>`);

const KID = {
  ava: { n: 'Ava', full: 'Ava Tan', age: 8, dob: '14 May 2018', cls: 'Stroke School', col: '#0ea5e9', when: 'Saturdays, 9:00 AM to 9:45 AM', t: '9:00 AM', t2: '9:45 AM', lvl: 'Level 3', done: 3, skills: [['Freestyle, 25 m', 1], ['Backstroke, 25 m', 1], ['Side breathing', 1], ['Treading water, 1 minute', 0], ['Breaststroke kick', 0]] },
  ben: { n: 'Ben', full: 'Ben Tan', age: 5, dob: '2 Sept 2021', cls: 'Little Fins', col: '#f97316', when: 'Thursdays, 5:00 PM to 5:45 PM', t: '5:00 PM', t2: '5:45 PM', lvl: 'Level 1', done: 2, skills: [['Blowing bubbles', 1], ['Floating on the front', 1], ['Floating on the back', 0], ['Kicking with a board', 0], ['Jumping in', 0]] },
};
const NEXT = [['ben', 'Thu', 24, 'Dec'], ['ava', 'Sat', 26, 'Dec'], ['ben', 'Thu', 31, 'Dec'], ['ava', 'Sat', 2, 'Jan'], ['ben', 'Thu', 7, 'Jan'], ['ava', 'Sat', 9, 'Jan'], ['ben', 'Thu', 14, 'Jan'], ['ava', 'Sat', 16, 'Jan']];
const PAST = [['ava', 'Sat', 19, 'Dec', 'Present', 'ok'], ['ben', 'Thu', 17, 'Dec', 'Present', 'ok'], ['ava', 'Sat', 12, 'Dec', 'Present', 'ok'], ['ben', 'Thu', 10, 'Dec', 'Rained out', 'n'], ['ava', 'Sat', 5, 'Dec', 'Present', 'ok'], ['ben', 'Thu', 3, 'Dec', 'Absent', 'n'], ['ava', 'Sat', 28, 'Nov', 'Present', 'ok'], ['ben', 'Thu', 26, 'Nov', 'Present', 'ok']];
const PLACE = 'Sengkang Swimming Complex', PLACE2 = 'Buona Vista Swimming Complex';
const P = { el: 'p', tab: 'home', scen: 'cancelled', seg: 'next', who: 'all', child: null, inv: 'due', pkg: null, away: [], pick: [], buyFor: null, sheet: null, toast: null };
const isOff = i => P.scen === 'cancelled' && i === 0;
const isAway = i => P.away.includes(i);
const inDays = ([, , n, m]) => { const d = (m === 'Jan' ? n + 31 : n) - 23; return d === 1 ? 'tomorrow' : `in ${d} days`; };
const cost = (k, m) => k === 'ben' && bought()?.kid === 'ben' ? "1 lesson from Ben's package" : k === 'ava' ? "1 lesson from Ava's package" : `S$40.00, on ${m === 'Dec' ? "December's" : "January's"} invoice`;
const PRICE = { 10: ['350.00', '35.00', 16], 5: ['190.00', '38.00', 8] };

const pastOf = i => P.scen === 'fix' && +i === 7 ? [...PAST[7].slice(0, 4), 'Absent', 'n'] : PAST[i];
const lessonRow = (l, i, past) => {
  if (past) l = pastOf(i);
  const [k, d, n, m, s, c] = l, x = KID[k], off = !past && isOff(i), aw = !past && isAway(i);
  return `<button type="button" class="les ${off || aw ? 'off' : ''}" data-a="sheet:${past ? 'was' : 'les'}:${i}"><span class="day num"><span>${d}</span><b>${n}</b><span>${m}</span></span><span class="stripe" style="background:${off || aw ? '#d4d4d4' : x.col}"></span><span class="g" style="flex:1"><span class="b">${x.n}, ${x.t}</span><br><span class="sub">${off ? 'Pool closed for maintenance' : aw ? 'You told the school' : x.cls}</span></span>${past ? tag(s, c) : off ? tag('Cancelled', 'wa') : aw ? tag('Absent', 'n') : chev}</button>`;
};
const lost = `<div class="note" style="margin:0 0 14px">${ic('warn')}<div><p class="b">The school hasn't received this payment</p><p>Check your bank app. Pay again, or press "I've paid" again if the money was sent.</p></div></div>`;
const owe = (st, amt, what, go, extra = '') => `<div class="card">${st === 'lost' ? lost : ''}<div class="row"><div class="g"><p class="sub">To pay</p><p class="big num">S$${amt}</p><p class="sub">${what}</p></div><button type="button" class="btn pri" style="width:112px" data-a="sheet:${go}">Pay</button></div>${extra}</div>`;
const wait = (t, s) => `<div class="card"><div class="row"><div class="g"><p class="b num">${t}</p><p class="sub">${s}</p></div>${tag('Waiting', 'inf')}</div></div>`;
const invCard = () => P.inv === 'paid' ? '' : P.inv === 'claimed' ? wait('S$160.00 for November', "You said this is paid. The school will confirm it.") : owe(P.inv, '160.00', 'Ben, 4 lessons in November<br>Due 6 Jan', 'pay');
const pkgCard = () => !P.pkg || P.pkg.st === 'active' ? '' : P.pkg.st === 'claimed' ? wait(`${P.pkg.n} lessons for ${KID[P.pkg.kid].n}, S$${PRICE[P.pkg.n][0]}`, 'You said this is paid. The lessons are ready to use once the school confirms it.') : owe(P.pkg.st, PRICE[P.pkg.n][0], `${P.pkg.n} lessons for ${KID[P.pkg.kid].n}`, 'payp', '<button type="button" class="lk" data-a="dropp">Cancel this package</button>');
const bought = () => P.pkg && P.pkg.st === 'active' ? P.pkg : null;
const payCards = () => invCard() + pkgCard();
const fixNote = () => P.scen === 'fix' ? `<div class="note good">${ic('tick')}<div><p class="b">S$40.00 comes off your next invoice</p><p>Ben was marked present on Thu 26 Nov by mistake. You had already paid for that lesson, so you don't need to do anything.</p></div></div>` : '';
const second = () => bought()?.kid === 'ava' ? `<span style="display:block;margin-bottom:6px">Plus <b style="font-weight:600">${bought().n} lessons</b> in a second package</span>` : '';
const kidCard = k => {
  const x = KID[k];
  return `<button type="button" class="card" style="width:100%;display:block;margin-bottom:12px" data-a="child:${k}"><span class="row">${disc(x.full)}<span class="g"><span class="b" style="font-size:17px">${x.n}</span><br><span class="sub">${x.cls}, ${x.when.split(' to ')[0]}</span></span>${chev}</span><span class="cut" style="display:block">${k === 'ben' && bought()?.kid === 'ben' ? `<span><b style="font-weight:600">${bought().n} of ${bought().n}</b> lessons left</span>${beads(+bought().n, +bought().n)}` : k === 'ava'
    ? `<span class="row"><span class="g"><b style="font-weight:600">6 of 10</b> lessons left</span><span class="sub">Use by 20 Mar 2027</span></span>${beads(6, 10)}${second()}`
    : `<span class="row" style="margin-bottom:8px"><span class="g"><b class="num" style="font-weight:600">S$40.00</b> a lesson</span><span class="sub">Billed each month</span></span>`}<span class="sub">${x.lvl}: ${x.done} of ${x.skills.length} skills done</span></span></button>`;
};
const parentHome = () => {
  if (P.scen === 'new') return `<div class="pool">${water}<div class="hi"><span>Hi Mei Ling</span><span>Wed 23 Dec</span></div><p class="lab">You're all set up</p><h2>Finding Ava a class</h2><p class="w">Splash Swim School picks the class that suits Ava. The first lesson will show here.</p><div class="two"><button type="button" class="btn onb" data-a="sheet:msgs">${ic('chat', 's')}Contact the school</button></div></div>${rope}
<div class="pad"><div class="card"><h3 style="margin-bottom:14px">Where things are</h3><ol>${[['Account made', 1], ['Ava added', 1], ['School picks a class', 0], ['First lesson', 0]].map(([t, d], i) => `<li class="step ${d ? 'd' : ''}"><i>${d ? ic('tick', 's') : ''}</i><span class="${i === 2 ? 'b' : ''}">${t}${i === 2 ? '<br><span class="sub" style="font-weight:400">Waiting for Splash Swim School</span>' : ''}</span></li>`).join('')}</ol></div>
<div class="sec"><h3>What packages cost</h3></div><div class="card" style="padding-block:6px">${kv('10 lessons', 'S$350.00, S$35.00 each')}${kv('5 lessons', 'S$190.00, S$38.00 each')}</div><p class="sub" style="margin-top:10px">You'll see the price of a single lesson once Ava has a class.</p></div>`;
  const i = NEXT.findIndex((l, j) => !isOff(j) && !isAway(j)), away = P.away.filter(j => j < Math.max(i, 2));
  const [k, d, n, m] = NEXT[i] || NEXT[0], x = KID[k];
  return `<div class="pool">${water}<div class="hi"><span>Hi Mei Ling</span><span>Wed 23 Dec</span></div>${i < 0 ? `<p class="lab">Next lesson</p><h2>None planned</h2><p class="w">You told the school about every lesson in the next 4 weeks.</p>` : `<p class="lab">Next lesson, ${inDays(NEXT[i])}</p><h2>${d} ${n} ${m}</h2><p class="t num">${x.n}, ${x.t} to ${x.t2}</p><p class="w">${PLACE}<br>Coach Daniel</p><div class="two"><button type="button" class="btn onb" data-a="maps">${ic('pin', 's')}Directions</button><button type="button" class="btn ghost" data-a="cant:${i}">Can't make it</button></div>`}</div>${rope}
<div class="pad">${isOff(0) ? `<div class="note" role="note">${ic('warn')}<div><p class="b">Ben's lesson tomorrow is cancelled</p><p>Thu 24 Dec, 5:00 PM. The pool is closed for maintenance. You won't be charged.</p></div></div>` : ''}${away.map(j => `<div class="note blue">${ic('tick')}<div style="flex:1"><p class="b">${KID[NEXT[j][0]].n} will be absent on ${NEXT[j].slice(1, 4).join(' ')}</p><p>You told the school. Coach Daniel can see it.</p><button type="button" class="lk" data-a="back:${j}">${KID[NEXT[j][0]].n} can come after all</button></div></div>`).join('')}${payCards()}
<div class="sec"><h3>Your children</h3><button type="button" class="lk" data-a="sheet:add">${ic('plus', 's')}Add child</button></div>${kidCard('ava')}${kidCard('ben')}</div>`;
};
const parentLessons = () => {
  const past = P.seg === 'past', src = past ? PAST : NEXT;
  if (P.scen === 'new') return `<div class="head"><p class="big">Lessons</p></div><div class="pad"><div class="card"><p class="b">No lessons yet</p><p class="sub">They show here once the school picks a class for Ava.</p></div></div>`;
  const rows = src.map((l, i) => [l, i]).filter(([l]) => P.who === 'all' || l[0] === P.who);
  let mon = '';
  return `<div class="head"><p class="big">Lessons</p><div class="seg" role="group" aria-label="Which lessons"><button type="button" data-a="seg:next" aria-pressed="${!past}">Coming up</button><button type="button" data-a="seg:past" aria-pressed="${past}">Past</button></div><div class="two" role="group" aria-label="Which child">${[['all', 'Everyone'], ['ava', 'Ava'], ['ben', 'Ben']].map(([k, n]) => `<button type="button" class="btn out" style="${P.who === k ? 'border:2px solid #0a0a0a' : 'font-weight:500'}" data-a="who:${k}" aria-pressed="${P.who === k}">${n}</button>`).join('')}</div></div><div class="pad">${rows.map(([l, i]) => { const h = l[3] !== mon ? `<div class="sec" style="${mon ? '' : 'margin-top:0'}"><h3>${{ Nov: 'November', Dec: 'December', Jan: 'January 2027' }[l[3]]}</h3></div>` : ''; mon = l[3]; return h + lessonRow(l, i, past); }).join('')}</div>`;
};
const PAID = [['November', 'Monthly invoice, Ben, 4 lessons', '160.00', '9 Dec', 'INV-2026-0142', '4 lessons at S$40.00'], ["Ava's 10 lessons", 'Package', '350.00', '28 Nov', 'PKG-2026-0031', '10 lessons at S$35.00'], ['October', 'Monthly invoice, Ben, 5 lessons', '200.00', '4 Nov', 'INV-2026-0117', '5 lessons at S$40.00'], ['September', 'Monthly invoice, Ben, 4 lessons', '160.00', '3 Oct', 'INV-2026-0098', '4 lessons at S$40.00']];
const parentPay = () => {
  if (P.scen === 'new') return `<div class="head"><p class="big">Payments</p></div><div class="pad"><div class="card"><p class="b">Nothing to pay</p><p class="sub">Your first invoice comes after Ava's first month.</p></div></div>`;
  return `<div class="head"><p class="big">Payments</p></div><div class="pad">${fixNote()}${payCards() || `<div class="card"><p class="b">Nothing to pay</p><p class="sub">December's invoice comes in early January.</p></div>`}
<div class="sec"><h3>Lessons left</h3></div><div class="card"><div class="row"><div class="g"><p class="big">6 <span style="font-size:16px;font-weight:500;letter-spacing:0">of 10 lessons</span></p></div>${tag('Ava only', 'n')}</div>${beads(6, 10)}<div class="row"><p class="sub g">Use by 20 Mar 2027</p><button type="button" class="lk" data-a="sheet:used">Lessons used</button></div></div>${bought() ? `<div class="card"><div class="row"><div class="g"><p class="big">${bought().n} <span style="font-size:16px;font-weight:500;letter-spacing:0">of ${bought().n} lessons</span></p></div>${tag(KID[bought().kid].n + ' only', 'n')}</div>${beads(+bought().n, +bought().n)}<p class="sub">Ready to use</p></div>` : ''}
<div class="sec"><h3>What lessons cost</h3></div><div class="card" style="padding-block:6px">${bought()?.kid === 'ben' ? kv('Ben, from the package', `S$${PRICE[bought().n][1]} a lesson`) : kv('Ben, Little Fins', 'S$40.00 a lesson')}${bought()?.kid === 'ava' ? kv('Ava, from the package that ends first', bought().n === '5' ? 'S$38.00 a lesson' : 'S$35.00 a lesson') : kv('Ava, from the package', 'S$35.00 a lesson')}${kv('Rained out or cancelled', 'Free')}${kv('Absent', 'Free')}</div>
<div class="sec"><h3>Buy a package</h3></div><div class="card" style="padding-block:6px">${li('buy:10', '', '10 lessons, S$350.00', 'S$35.00 a lesson, use within 16 weeks')}${li('buy:5', '', '5 lessons, S$190.00', 'S$38.00 a lesson, use within 8 weeks')}</div>
<div class="sec"><h3>Past payments</h3></div><div class="card" style="padding-block:6px">${bought() ? `<div class="li"><span style="flex:1"><span class="b" style="font-weight:500">${KID[bought().kid].n}'s ${bought().n} lessons</span><br><span class="sub">Package</span></span><span class="r"><b class="num">S$${PRICE[bought().n][0]}</b><br>${tag('Paid', 'ok')}</span></div>` : ''}${PAID.map((r, i) => i === 0 && P.inv !== 'paid' ? '' : li(`sheet:old:${i}`, '', r[0], r[1], `<span class="r"><b class="num">S$${r[2]}</b><br>${tag('Paid', 'ok')}</span>`)).join('')}</div>
<div class="card" style="padding-block:6px;margin-top:20px">${li('sheet:refer', 'gift', 'Invite a friend', 'You both get S$20.00 off a package')}</div></div>`;
};
const parentMe = () => `<div class="head"><p class="big">Mei Ling Tan</p><p class="sub">meiling@example.com</p></div><div class="pad"><h3 style="margin-bottom:8px">Children</h3><div class="card" style="padding-block:6px">${(P.scen === 'new' ? ['ava'] : ['ava', 'ben']).map(k => `<button type="button" class="li" data-a="child:${k}">${disc(KID[k].full)}<span style="flex:1"><span class="b">${KID[k].full}</span><br><span class="sub">${P.scen === 'new' ? 'Not in a class yet' : KID[k].cls}</span></span>${chev}</button>`).join('')}${li('sheet:add', 'plus', 'Add a child', '')}</div>
<div class="sec"><h3>School</h3></div><div class="card" style="padding-block:6px">${li('sheet:msgs', 'chat', 'Contact the school', 'Splash Swim School')}${li('sheet:join', 'plus', 'Join another school', '')}</div>
<div class="sec"><h3>You</h3></div><div class="card" style="padding-block:6px">${li('stub', 'me', 'Phone and address', '')}${li('stub', 'lock', 'Change password', '')}${li('stub', 'out', 'Sign out', '', '')}</div></div>`;
const parentChild = k => {
  const x = KID[k], fresh = P.scen === 'new', nx = NEXT.map((l, i) => [l, i]).filter(([l]) => l[0] === k).slice(0, 2);
  return `<button type="button" class="bk" data-a="child:">${ic('back')}Back</button><div class="head" style="padding-top:6px"><div class="row">${disc(x.full, 'l')}<div class="g"><p class="big">${x.full}</p><p class="sub">${x.age} years old, ${x.dob}</p></div><button type="button" class="btn out" style="width:auto" data-a="stub">Edit</button></div></div><div class="pad">${fresh ? `<div class="note blue">${ic('clock')}<div><p class="b">Not in a class yet</p><p>Splash Swim School picks the class.</p></div></div>` : `
<div class="card"><div class="row"><span class="stripe" style="background:${x.col}"></span><div class="g"><h3>${x.cls}</h3><p>${x.when}</p><p class="sub">Coach Daniel, ${PLACE}<br>Meet at the teaching pool</p>${dirs()}</div></div><div class="cut">${k === 'ben' && bought()?.kid === 'ben' ? `<p><b style="font-weight:600">${bought().n} of ${bought().n}</b> lessons left</p>${beads(+bought().n, +bought().n)}` : k === 'ava' ? `<p><b style="font-weight:600">6 of 10</b> lessons left</p>${beads(6, 10)}<p class="sub">Use by 20 Mar 2027</p>${second()}` : `<p><b class="num" style="font-weight:600">S$40.00</b> a lesson, billed each month</p>`}</div></div>
<div class="sec"><h3>Coming up</h3><button type="button" class="lk" data-a="hist:${k}:next">See all</button></div>${nx.map(([l, i]) => lessonRow(l, i)).join('')}
<div class="sec"><h3>${x.lvl}</h3><span class="sub">${x.done} of ${x.skills.length} skills done</span></div><div class="card"><div class="bar" style="margin-top:0"><i style="width:${x.done / x.skills.length * 100}%"></i></div>${skillList(x.skills)}</div>
<div class="sec"><h3>Last lessons</h3><button type="button" class="lk" data-a="hist:${k}:past">See all</button></div>${PAST.map((l, i) => [l, i]).filter(([l]) => l[0] === k).slice(0, 3).map(([l, i]) => lessonRow(l, i, true)).join('')}`}</div>`;
};
const skillList = a => a.map(([s, d]) => `<div class="li" style="min-height:44px"><span class="box" style="border-radius:50%;${d ? 'background:#166534;border-color:#166534' : 'border-color:#d4d4d4'}">${d ? ic('tick', 's') : ''}</span><span style="flex:1">${s}</span><span class="sub">${d ? 'Done' : 'Not yet'}</span></div>`).join('');
const qr = () => { let s = '', r = 7; for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) { r = (r * 73 + 41) % 1021; const f = (a, b) => x >= a && x < a + 7 && y >= b && y < b + 7, z = f(0, 0) || f(18, 0) || f(0, 18); if (!z && r % 2) s += `M${x} ${y}h1v1h-1z`; } const e = (a, b) => `M${a} ${b}h7v7h-7zM${a + 1} ${b + 1}v5h5v-5zM${a + 2} ${b + 2}h3v3h-3z`; return `<svg class="qr" viewBox="0 0 25 25" role="img" aria-label="Sample PayNow QR code"><path fill="#0a0a0a" fill-rule="evenodd" d="${s}${e(0, 0)}${e(18, 0)}${e(0, 18)}"/></svg>`; };
const parentDialog = k => { if (k === 'tell') { const x = KID[NEXT[P.sheet[1]][0]]; return dialog(`Tell the school ${x.n} will be absent?`, `<ul>${[...P.pick].sort((m, n) => m - n).map(i => `<li class="b">${NEXT[i].slice(1, 4).join(' ')}, ${x.t}</li>`).join('')}</ul><p class="sub" style="margin-top:6px">You can change this until the lesson starts.</p>`, 'Yes, tell the school', 'tell'); } const amt = k === 'paid' ? '160.00' : PRICE[P.pkg.n][0]; return dialog(`Have you sent S$${amt}?`, '<p>Press yes only after your bank app shows the transfer. The school then checks its account.</p>', "Yes, I've paid", k, 'Not yet'); };
const payBody = done => `${qr()}<p class="sub" style="text-align:center;margin-bottom:14px">PayNow to Splash Swim School. The amount and reference are already filled in.</p><div class="two" style="margin-bottom:10px"><button type="button" class="btn out" data-a="saveqr">${ic('save', 's')}Save QR</button><button type="button" class="btn out" data-a="copyid">Copy PayNow ID</button></div><button type="button" class="btn pri" data-a="confirm:${done}">I've paid</button><p class="sub" style="margin-top:14px">On this phone: save the QR, open your bank app, choose Scan, then pick the saved picture.</p>`;
const parentSheet = ([t, a]) => {
  if (t === 'les') { const [k, w, n, m] = NEXT[a], x = KID[k], off = isOff(+a), aw = isAway(+a); return sheet(`${w} ${n} ${m}`, `${x.n}, ${x.cls}`, `${off ? `<div class="note">${ic('warn')}<div><p class="b">Cancelled</p><p>The pool is closed for maintenance. You won't be charged.</p></div></div>` : ''}${aw ? `<div class="note blue">${ic('tick')}<div><p class="b">${x.n} will be absent</p><p>You told the school. Coach Daniel can see it.</p></div></div>` : ''}${kv('Time', `${x.t} to ${x.t2}`)}${kv('Where', `${PLACE}<br>Meet at the teaching pool`)}${kv('Coach', 'Coach Daniel')}${kv('Cost', off || aw ? 'No charge' : cost(k, m))}<div class="two" style="margin-top:16px"><button type="button" class="btn out" data-a="maps">${ic('pin', 's')}Directions</button>${off ? '' : aw ? `<button type="button" class="btn pri" data-a="back:${a}">${x.n} can come</button>` : `<button type="button" class="btn pri" data-a="cant:${a}">Can't make it</button>`}</div><button type="button" class="lk" style="margin-top:10px" data-a="sheet:msgs">${ic('chat', 's')}Contact the school</button>`); }
  if (t === 'was') { const [k, w, n, m, s] = pastOf(a); return sheet(`${w} ${n} ${m}`, `${KID[k].n}, ${KID[k].cls}`, `${kv('Attendance', s)}${kv('Coach', 'Coach Daniel')}${kv('Cost', s !== 'Present' ? 'No charge' : k === 'ava' ? "1 lesson from Ava's package" : `S$40.00, on ${m === 'Nov' ? "November's" : "December's"} invoice`)}<button type="button" class="btn out" style="margin-top:16px" data-a="sheet:msgs">Something wrong? Contact the school</button>`); }
  if (t === 'cant') { const k = NEXT[a][0], x = KID[k], same = [...P.pick].sort().join() === P.away.filter(i => NEXT[i][0] === k).sort().join(), n = P.pick.length; return sheet(`${x.n} can't make it`, 'Tick every lesson to miss', `${NEXT.map((l, i) => [l, i]).filter(([l]) => l[0] === k).map(([l, i]) => isOff(i) ? `<div class="chk" style="margin:0;color:#636363"><span class="box" style="border-color:#d4d4d4"></span><span>${l.slice(1, 4).join(' ')}, already cancelled</span></div>` : `<button type="button" class="chk" style="margin:0" role="checkbox" aria-checked="${P.pick.includes(i)}" data-a="pick:${i}"><span class="box">${P.pick.includes(i) ? ic('tick', 's') : ''}</span><span>${l.slice(1, 4).join(' ')}, ${x.t}</span></button>`).join('')}<div class="note blue" style="margin:12px 0 14px">${ic('tick')}<div><p>The school and Coach Daniel see this straight away. ${k === 'ava' ? "Missed lessons don't use up Ava's package." : "Missed lessons aren't charged."}</p></div></div><button type="button" class="btn pri" data-a="${n ? 'confirm:tell' : 'tell'}" ${same ? 'disabled' : ''}>${same ? 'Tick a lesson first' : n ? `Tell the school, ${n} ${n === 1 ? 'lesson' : 'lessons'}` : 'Save'}</button>`); }
  if (t === 'msgs') return contact();
  if (t === 'pay') return sheet('Pay S$160.00', 'November, 4 lessons for Ben. INV-2026-0142', payBody('paid'));
  if (t === 'payp') return sheet(`Pay S$${PRICE[P.pkg.n][0]}`, `${P.pkg.n} lessons for ${KID[P.pkg.kid].n}. PKG-2026-0032`, payBody('paidp'));
  if (t === 'used') return sheet("Ava's package", 'PKG-2026-0031, 10 lessons for S$350.00', PAST.filter(l => l[0] === 'ava').map((l, i) => kv(`${l[1]} ${l[2]} ${l[3]}`, `1 lesson, ${6 + i} left`)).join(''));
  if (t === 'buy') { const p = PRICE[a]; return sheet(`${a} lessons`, 'For group classes', `${kv('Price', 'S$' + p[0])}${kv('A lesson', 'S$' + p[1])}${kv('Use within', p[2] + ' weeks')}<p class="b" style="margin:14px 0 8px">Who is it for?</p><div class="two">${['ava', 'ben'].map(k => `<button type="button" class="btn out" style="${P.buyFor === k ? 'border:2px solid #0a0a0a' : 'font-weight:500'}" aria-pressed="${P.buyFor === k}" data-a="for:${k}">${KID[k].n}</button>`).join('')}</div><button type="button" class="btn pri" style="margin-top:16px" data-a="ask:${a}" ${P.buyFor ? '' : 'disabled'}>${P.buyFor ? `Pay S$${p[0]}` : 'Choose a child first'}</button><p class="sub" style="margin-top:12px">You get a PayNow QR straight away. The school sees your order, and the lessons are ready to use once it confirms your payment.</p>`); }
  if (t === 'old') { const r = PAID[a]; return sheet(r[0], r[4], `${kv(r[5], `S$${r[2]}`)}${kv('Total', `S$${r[2]}`)}${kv('Paid', a === '0' && P.scen !== 'fix' ? '23 Dec' : r[3])}${P.scen === 'fix' && a === '0' ? kv('Corrected', 'Thu 26 Nov, S$40.00 comes off your next invoice') : ''}`); }
  if (t === 'refer') return sheet('Invite a friend', 'You both get S$20.00 off a package', `<div class="card" style="text-align:center;margin-bottom:14px"><p class="sub">Your code</p><p class="big">REF-ER4BU</p></div><button type="button" class="btn pri" data-a="wa">${ic('chat', 's')}Share on WhatsApp</button>`);
  if (t === 'add') return sheet('Add a child', 'To Splash Swim School', `<label class="b" for="cn">Child's name</label><input class="q" id="cn" style="margin:6px 0 14px" autocomplete="off"><label class="b" for="cb">Birthday</label><input class="q" id="cb" type="date" style="margin:6px 0 14px"><label class="b" for="cx">Anything the coach should know?</label><input class="q" id="cx" style="margin:6px 0 18px" placeholder="Such as asthma, or afraid of deep water" autocomplete="off"><button type="button" class="btn pri" data-a="stub">Add child</button>`);
  return sheet('Join another school', '', `<label class="b" for="jc">Join code from the school</label><input class="q" id="jc" style="margin:6px 0 18px" autocomplete="off"><button type="button" class="btn pri" data-a="stub">Join</button>`);
};
P.draw = () => {
  const body = P.child ? parentChild(P.child) : { home: parentHome, les: parentLessons, pay: parentPay, me: parentMe }[P.tab]();
  const due = P.scen === 'new' ? 0 : (['due', 'lost'].includes(P.inv) ? 1 : 0) + (P.pkg && ['due', 'lost'].includes(P.pkg.st) ? 1 : 0);
  return `<div class="scr" data-k="${P.child || P.tab}${P.scen}">${body}</div>${tabs([['home', 'Home', 'home'], ['les', 'Lessons', 'cal'], ['pay', 'Payments', 'pay', due && { n: due, w: 'to pay', c: '#92400e' }], ['me', 'Account', 'me']], P.child ? '' : P.tab)}`;
};
P.sheetHtml = parentSheet;

const S = {
  mia: ['Mia Lim', 9, 4, 3], noah: ['Noah Lee', 6, 1, 2], ella: ['Ella Ng', 5, 1, 1], ryan: ['Ryan Goh', 6, 1, 4],
  isla: ['Isla Koh', 8, 3, 3, 'Asthma, inhaler in bag'], owen: ['Owen Teo', 9, 3, 2], zara: ['Zara Yeo', 8, 3, 4], kai: ['Kai Wong', 8, 3, 1], lily: ['Lily Chua', 7, 0, 0],
  abel: ['Abel Poh', 7, 2, 2], sara: ['Sara Lau', 7, 2, 3, 'Wears glasses, no goggles yet'], dan: ['Dan Quek', 8, 2, 4],
  finn: ['Finn Ho', 10, 5, 1], maya: ['Maya Ho', 12, 5, 3], jude: ['Jude Sim', 7, 2, 2], nora: ['Nora Ong', 7, 2, 1, 'Wears an ear plug, left side'], theo: ['Theo Tay', 8, 2, 3],
  ava: ['Ava Tan', 8, 3, 3], ben: ['Ben Tan', 5, 1, 2, 'Afraid of deep water'], leo: ['Leo Pang', 11, 4, 2],
};
const SKILLS = { 1: ['Blowing bubbles', 'Floating on the front', 'Floating on the back', 'Kicking with a board', 'Jumping in'], 2: ['Freestyle, 10 m', 'Backstroke, 10 m', 'Gliding from the wall', 'Picking up a ring', 'Jumping in deep water'], 3: ['Freestyle, 25 m', 'Backstroke, 25 m', 'Side breathing', 'Treading water, 1 minute', 'Breaststroke kick'], 4: ['Breaststroke, 25 m', 'Freestyle, 50 m', 'Backstroke, 50 m', 'Dive from the side', 'Tumble turn'], 5: ['Butterfly kick', 'Butterfly, 15 m', 'Freestyle, 200 m', 'Racing start', 'Medley, 100 m'] };
const first = k => S[k][0].split(' ')[0];
const kidNames = l => { const a = l.kids.map(first); return a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]; };
const BASE = {
  m: [0, '5:00 PM', '5:45 PM', 'Improvers', '#db2777', ['jude', 'nora', 'theo']], o: [0, '5:45 PM', '6:30 PM', 'Private, Mia', '#8b5cf6', ['mia']],
  a: [2, '3:00 PM', '3:45 PM', 'Private, Mia', '#8b5cf6', ['mia']], b: [2, '3:45 PM', '4:30 PM', 'Little Fins', '#f97316', ['noah', 'ella', 'ryan']], c: [2, '4:30 PM', '5:15 PM', 'Stroke School', '#0ea5e9', ['isla', 'owen', 'zara']], d: [2, '5:15 PM', '6:00 PM', 'Duo, Finn and Maya', '#0d9488', ['finn', 'maya'], PLACE2], e: [2, '6:00 PM', '6:45 PM', 'Juniors', '#db2777', ['abel', 'sara', 'dan'], PLACE2],
  t: [3, '5:00 PM', '5:45 PM', 'Little Fins', '#f97316', ['ben', 'ella']],
  s: [5, '9:00 AM', '9:45 AM', 'Stroke School', '#0ea5e9', ['ava', 'zara', 'kai']], u: [5, '9:45 AM', '10:30 AM', 'Private, Leo', '#8b5cf6', ['leo']], v: [5, '10:30 AM', '11:15 AM', 'Improvers', '#db2777', ['jude', 'theo']],
};
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DATES = { '-1': [14, 15, 16, 17, 18, 19, 20], 0: [21, 22, 23, 24, 25, 26, 27], 1: [28, 29, 30, 31, 1, 2, 3] };
const L = {};
for (const w of [-1, 0, 1]) for (const [id, [dow, t, e, n, col, kids, at]] of Object.entries(BASE)) L[id + (w || '')] = { id: id + (w || ''), w, dow, t, e, n, col, kids: [...kids], at: at || PLACE, g: {}, date: `${DAYS[dow]} ${DATES[w][dow]} ${w === 1 && dow > 3 ? 'Jan' : 'Dec'}`, today: w === 0 && dow === 2, ahead: w === 1 || (w === 0 && dow > 2) };
Object.assign(L.c, { kids: ['isla', 'owen', 'zara', 'kai', 'lily'], g: { kai: 'Make-up', lily: 'Trial' }, also: 'Coach Jo' });
L.e.role = 'Covering for Coach Wei'; Object.defineProperty(L.t, 'off', { get: () => isOff(0) ? 'Pool closed for maintenance' : undefined }); L.v.cov = 'Coach Wei takes this one';
const TODAY = ['a', 'b', 'c', 'd', 'e'];
const SHARED = { 't:ben': 0, 's:ava': 1, 't1:ben': 2, 's1:ava': 3 };
const WORD = { here: 'present', away: 'absent', rain: 'rained out', coach: 'cancelled', paid: 'paid trial', free: 'free trial' };
const LONG = { here: 'Present', away: 'Absent', rain: 'Rained out', coach: 'Cancelled', paid: 'Paid trial', free: 'Free trial' };
const C = { el: 'c', tab: 'today', scen: 'day', marks: {}, work: {}, mode: {}, also: {}, later: {}, told: {}, open: {}, day: 2, week: 0, q: '', sheet: null, from1: null, toast: null };
const same = (id, v) => Object.fromEntries(L[id].kids.map(k => [k, v]));
const reset = s => {
  Object.assign(C, { scen: s, work: {}, mode: {}, also: {}, later: {}, told: { 'c:owen': 1 }, open: {}, sheet: null, from1: null, toast: null, tab: 'today', q: '', day: 2, week: 0 });
  C.marks = { a: { mia: 'here' } };
  for (const l of Object.values(L)) if (l.w === -1) C.marks[l.id] = same(l.id, 'here');
  C.marks['c-1'].owen = 'away';
  if (s !== 'late') Object.assign(C.marks, { b: { noah: 'here', ella: 'here', ryan: 'away' }, m: same('m', 'here'), o: same('o', 'here') });
  if (s === 'off') TODAY.forEach(id => { C.marks[id] ||= same(id, 'here'); });
};
reset('day');
const isTold = (id, k) => { const j = SHARED[`${id}:${k}`]; return j !== undefined ? P.away.includes(j) : !!C.told[`${id}:${k}`]; };
const done = id => !!C.marks[id];
const tally = m => { const v = Object.values(m), u = [...new Set(v)]; if (u.length === 1 && (u[0] === 'rain' || u[0] === 'coach')) return u[0] === 'rain' ? 'Rained out' : 'Cancelled'; return Object.keys(WORD).filter(s => u.includes(s)).map(s => `${v.filter(x => x === s).length} ${WORD[s]}`).join(', '); };
const modeOf = id => C.mode[id] || { 'Rained out': 'rain', Cancelled: 'coach' }[C.marks[id] ? tally(C.marks[id]) : ''] || 'ran';
const early = id => Object.fromEntries(L[id].kids.filter(k => isTold(id, k)).map(k => [k, 'away']));
const workOf = id => C.work[id] || (C.marks[id] ? (modeOf(id) === 'ran' && C.marks[id]) || {} : early(id));
const dirty = id => !!(C.work[id] || C.mode[id]);
const laterOf = id => L[id].today && !done(id) ? TODAY.slice(TODAY.indexOf(id) + 1).filter(i => !done(i) && !dirty(i)) : [];

const kidRow = (id, k) => {
  const l = L[id], [n, , lvl, , warn] = S[k], g = l.g[k], v = workOf(id)[k], ask = v === 'ask', on = v === 'paid' || v === 'free' || ask ? 'here' : v;
  const b = (s, w, c) => `<button type="button" class="mk ${c}" data-a="mark:${id}:${k}:${s}" aria-pressed="${on === s}" aria-label="${n}: ${w}">${w}</button>`;
  const info = v && !['here', 'away', 'ask'].includes(v) ? LONG[v] : isTold(id, k) ? (v === 'here' ? 'Came after all' : 'Parent informed') : warn || g || (lvl ? `Level ${lvl}` : 'No level yet');
  return `<li class="kid"><div class="kr"><button type="button" class="nm" data-a="sheet:kid:${k}:${id}"><span class="b">${n}</span><small class="${warn && info === warn ? 'al' : isTold(id, k) ? 'in' : ''}">${info}</small></button>${b('away', 'Absent', 'x')}${b('here', 'Present', 'y')}<button type="button" class="more" data-a="one:${id}:${k}" aria-label="More for ${n}">${ic('dots')}</button></div>${g === 'Trial' && on === 'here' ? `<div class="tr" role="group" aria-label="Was ${n}'s trial free or paid?"><span>Trial was</span>${['free', 'paid'].map(s => `<button type="button" class="mk ${v === s ? 'y' : ''}" aria-pressed="${v === s}" data-a="mark:${id}:${k}:${s}">${s === 'free' ? 'Free' : 'Paid'}</button>`).join('')}</div>` : ''}</li>`;
};
const body = id => {
  const l = L[id], mode = modeOf(id), w = workOf(id), n = l.kids.length, left = l.kids.filter(k => !w[k]), ask = l.kids.find(k => w[k] === 'ask'), rest = laterOf(id), also = C.later[id] && rest.length;
  const why = mode !== 'ran' ? '' : left.length === n ? (n === 1 ? `Mark ${first(l.kids[0])} to save` : `Mark all ${n} children to save`) : left.length ? `Mark ${left.length === 1 ? first(left[0]) : `${left.length} more children`} to save` : ask ? `Choose free or paid for ${first(ask)}` : '';
  const label = mode === 'ran' ? tally(w) : `${mode === 'rain' ? 'rained out' : 'cancelled'}${also ? `, ${rest.length + 1} lessons` : ''}`;
  return `<div class="how" role="group" aria-label="What happened">${[['ran', 'It ran', 'tick'], ['rain', 'Rained out', 'rain'], ['coach', 'Cancelled', 'stop']].map(([m, t, i]) => `<button type="button" data-a="mode:${id}:${m}" aria-pressed="${mode === m}">${ic(i, 's')}${t}</button>`).join('')}</div>
${l.also ? `<button type="button" class="chk" role="checkbox" aria-checked="${C.also[id] !== false}" data-a="also:${id}"><span class="box">${C.also[id] !== false ? ic('tick', 's') : ''}</span><span>${l.also} was present<br><span class="sub">Untick if not, so they aren't paid</span></span></button>` : ''}
${mode === 'ran' ? `${n > 1 ? `<div class="all"><span>${n} children</span><button type="button" data-a="all:${id}:away">All absent</button><button type="button" data-a="all:${id}:here">All present</button><i></i></div>` : ''}<ul>${l.kids.map(k => kidRow(id, k)).join('')}</ul>` : `<div class="none"><p class="b">${n === 1 ? first(l.kids[0]) : `All ${n} children`}: ${mode === 'rain' ? 'rained out' : 'cancelled'}</p><p class="sub">No charge to families.</p></div>${rest.length ? `<button type="button" class="chk" role="checkbox" aria-checked="${!!C.later[id]}" data-a="later:${id}"><span class="box">${C.later[id] ? ic('tick', 's') : ''}</span><span>Same for my ${rest.length === 1 ? 'later lesson' : `${rest.length} later lessons`} today</span></button>` : ''}`}
<button type="button" class="btn pri save" data-a="save:${id}" ${why ? 'disabled' : ''}>${why || `Save: ${label}`}</button>`;
};
const openCard = (id, state) => {
  const l = L[id];
  return `<div class="card ${state === 'now' ? 'now' : ''}" style="margin-bottom:12px"><div class="lh"><span class="stripe" style="background:${l.col}"></span><div style="flex:1"><p class="tm num">${l.today ? '' : l.date + ', '}${l.t}</p><p class="b">${l.n}</p><p class="sub">${l.role ? l.role + '<br>' : ''}${l.at}</p></div><div class="r">${dirty(id) ? tag('Not saved', 'wa') : state === 'now' ? tag('Now', 'inf') : state === 'late' ? tag('Not marked', l.today ? 'wa' : 'da') : tag('Later', 'n')}<br><button type="button" class="lk" data-a="maps" aria-label="Directions to ${l.at}">${ic('pin', 's')}Map</button></div></div>${body(id)}</div>`;
};
const doneRow = id => { const t = tally(C.marks[id]), z = /^(Rained|Cancelled)/.test(t); return `<button type="button" class="done" data-a="edit:${id}"><span class="tk ${z ? 'z' : ''}">${ic(z ? 'stop' : 'tick', 's')}</span><span style="flex:1"><span class="b num">${L[id].today ? '' : L[id].date + ', '}${L[id].t}, ${L[id].n}</span><br><span class="sub">${t}</span></span><span class="lk">Edit</span></button>`; };
const laterRow = id => { const l = L[id]; return `<button type="button" class="les" data-a="open:${id}"><span class="stripe" style="background:${l.col}"></span><span style="flex:1"><span class="b num">${l.t}, ${l.n}</span><br><span class="sub">${kidNames(l)}<br>${l.at}${l.role ? '. ' + l.role : ''}</span></span>${chev}</button>`; };
const coachToday = () => {
  if (C.scen === 'off') return `<div class="pool">${water}<div class="hi"><span>Coach Daniel</span><span>Tue 22 Dec</span></div><p class="lab">No lessons today. Next lesson, tomorrow</p><h2>Wed, 3:00 PM</h2><p class="t">Private, Mia</p><p class="w">${PLACE}</p><div class="two"><button type="button" class="btn onb" data-a="maps">${ic('pin', 's')}Directions</button><button type="button" class="btn ghost" data-a="tab:week">See the week</button></div></div>${rope}<div class="pad"><div class="note good">${ic('tick')}<div><p class="b">Everything is marked</p><p>No lessons are waiting for you.</p></div></div></div>`;
  const past = ['m', 'o'].filter(id => !done(id)), left = TODAY.filter(id => !done(id)), kids = TODAY.reduce((n, id) => n + L[id].kids.length, 0);
  return `<div class="head"><p class="big">Wednesday 23 Dec</p><p class="sub">${left.length ? `${TODAY.length} lessons, ${kids} children. ${left.length} left to mark` : 'All 5 lessons are marked'}</p></div><div class="pad">
${past.length && !done('c') ? openCard('c', 'now') : ''}${past.length ? `<div class="note bad">${ic('warn')}<div><p class="b">${past.length} ${past.length === 1 ? 'lesson' : 'lessons'} from Monday not marked</p><p>December can't be billed until ${past.length === 1 ? 'it is' : 'they are'} marked.</p></div></div>${past.map(id => openCard(id, 'late')).join('')}${left.some(id => id !== 'c') ? '<div class="sec"><h3>Also today</h3></div>' : ''}` : ''}
${!left.length && !past.length ? `<div class="note good">${ic('tick')}<div><p class="b">All done for today</p><p>${isOff(0) ? "Tomorrow's lesson is cancelled. Your next one is Sat 26 Dec, 9:00 AM." : 'Your next lesson is Thu 24 Dec, 5:00 PM.'}</p></div></div>` : ''}
${left.filter(id => id !== 'c' || !past.length).map(id => id === 'c' ? openCard(id, 'now') : id === 'b' ? openCard(id, 'late') : C.open[id] ? openCard(id, 'later') : laterRow(id)).join('')}${left.length < TODAY.length ? `<div class="sec"><h3>Done</h3></div>${TODAY.filter(done).map(doneRow).join('')}` : ''}</div>`;
};
const onDay = (w, d) => Object.values(L).filter(l => l.w === w && l.dow === d);
const free = (w, d) => d === 4 && w === 0 ? 'Christmas Day' : d === 4 && w === 1 ? "New Year's Day" : '';
const status = l => l.off ? tag('Cancelled', 'wa') : l.cov ? tag('Covered', 'n') : done(l.id) ? tag('Marked', 'ok') : l.ahead ? '' : l.today && (l.id === 'd' || l.id === 'e') ? tag('Later', 'n') : l.id === 'c' ? tag('Now', 'inf') : tag('Not marked', 'da');
const coachWeek = () => {
  const w = C.week, rows = onDay(w, C.day), h = free(w, C.day);
  return `<div class="head row" style="padding-bottom:10px"><p class="big" style="flex:1">${{ '-1': 'Last week', 0: 'This week', 1: 'Next week' }[w]}</p><button type="button" class="btn out sq" data-a="sheet:find" aria-label="Find a child">${ic('find')}</button><button type="button" class="btn out sq" data-a="week:-1" aria-label="Previous week" ${w === -1 ? 'disabled' : ''}>${ic('back', 's')}</button><button type="button" class="btn out sq" data-a="week:1" aria-label="Next week" ${w === 1 ? 'disabled' : ''}>${ic('chev', 's')}</button></div><div class="wk" role="group" aria-label="Day">${DAYS.map((d, i) => `<button type="button" data-a="day:${i}" aria-pressed="${C.day === i}" aria-label="${d} ${DATES[w][i]}, ${onDay(w, i).length} lessons">${d}<b>${DATES[w][i]}</b>${onDay(w, i).length || '&nbsp;'}</button>`).join('')}</div><div class="pad">${rows.length ? rows.map(l => { const x = l.off || l.cov, nt = l.kids.filter(k => isTold(l.id, k)); return `<button type="button" class="les ${l.off ? 'off' : ''}" data-a="sheet:les:${l.id}"><span class="stripe" style="background:${x ? '#d4d4d4' : l.col}"></span><span style="flex:1"><span class="b num">${l.t}, ${l.n}</span><br><span class="sub">${kidNames(l)}<br>${l.off || l.cov || l.at}</span>${nt.length && !l.off && !done(l.id) ? `<br><span class="sub" style="color:#1e40af;font-weight:500">${nt.map(first).join(' and ')} absent, parent informed</span>` : ''}</span>${status(l) || chev}</button>`; }).join('') : `<div class="card"><p class="b">${h || 'No lessons'}</p><p class="sub">${h ? 'Public holiday, no lessons.' : 'Nothing on this day.'}</p></div>`}</div>`;
};
const coachMe = () => `<div class="head"><p class="big">Daniel Lim</p><p class="sub">Splash Swim School</p></div><div class="pad"><h3 style="margin-bottom:8px">My pay</h3><div class="card" style="padding-block:6px">${[['November', 46, '1,150.00'], ['October', 44, '1,100.00']].map(([m, n, a]) => li(`sheet:wage:${m}:${n}:${a}`, '', m, `${n} lessons`, `<span class="r"><b class="num">S$${a}</b><br>${tag('Paid', 'ok')}</span>`)).join('')}</div>
<div class="sec"><h3>Your school</h3></div><div class="card" style="padding-block:6px">${li('stub', 'desk', 'Admin panel', 'Classes, invoices and families')}${li('stub', 'pay', 'PayNow', 'Your PayNow ID is set')}</div><p class="sub" style="margin-top:8px">Only coaches who also run the school see this part.</p>
<div class="sec"><h3>Account</h3></div><div class="card" style="padding-block:6px">${li('stub', 'lock', 'Change password', '')}${li('stub', 'out', 'Sign out', '', '')}</div></div>`;
const classOf = k => Object.values(L).filter(l => l.w === 1 && l.kids.includes(k));
const found = () => { const q = C.q.trim().toLowerCase(); return Object.keys(S).filter(k => classOf(k).length && (!q || S[k][0].toLowerCase().includes(q))).sort((a, b) => S[a][0].localeCompare(S[b][0])); };
const coachSheet = ([t, a, b, c]) => {
  if (t === 'mark') { const l = L[a]; return sheet(l.n, `${l.date}, ${l.t}`, body(a)); }
  if (t === 'one') { const v = workOf(a)[b], g = L[a].g[b]; return sheet(S[b][0], `Only for ${first(b)}. ${L[a].n}, ${L[a].t}`, `${[['here', 'Present', 'tick'], ['away', 'Absent', 'empty'], ['rain', 'Rained out', 'rain'], ['coach', 'Cancelled', 'stop'], ...(g === 'Make-up' ? [] : [['free', 'Free trial', 'gift'], ['paid', 'Paid trial', 'pay']])].filter(([s]) => !(g === 'Trial' && s === 'here')).map(([s, n, i]) => `<button type="button" class="pick ${v === s ? 'on' : ''}" aria-pressed="${v === s}" data-a="mark:${a}:${b}:${s}">${ic(i)}<span class="b" style="flex:1">${n}</span>${v === s ? ic('tick') : ''}</button>`).join('')}`); }
  if (t === 'les') {
    const l = L[a], m = C.marks[a], can = !l.ahead && !l.off && !l.cov;
    return sheet(l.n, `${l.date}, ${l.t} to ${l.e}`, `${l.off ? `<div class="note">${ic('warn')}<div><p class="b">Cancelled by the school</p><p>${l.off}. Families can see this. Nothing to mark.</p></div></div>` : l.cov ? `<div class="note blue">${ic('clock')}<div><p class="b">${l.cov}</p><p>You don't need to mark it.</p></div></div>` : ''}<div class="row"><p class="sub g">${l.role ? l.role + '<br>' : ''}${l.at}</p>${dirs()}</div><p class="b" style="margin-top:8px">${l.kids.length} ${l.kids.length === 1 ? 'child' : 'children'}</p>${l.kids.map(k => `<button type="button" class="li" data-a="sheet:kid:${k}:${a}">${disc(S[k][0])}<span style="flex:1"><span class="b">${S[k][0]}</span><br><span class="sub">${S[k][1]} years old, ${S[k][2] ? `Level ${S[k][2]}` : 'no level yet'}</span>${S[k][4] ? `<br><span class="sub" style="color:#92400e;font-weight:500">${S[k][4]}</span>` : ''}</span>${m ? tag(LONG[m[k]], m[k] === 'here' ? 'ok' : 'n') : isTold(a, k) ? tag('Absent, parent informed', 'inf') : l.g[k] ? tag(l.g[k], 'n') : chev}</button>`).join('')}${can ? `<button type="button" class="btn ${m ? 'out' : 'pri'}" style="margin-top:16px" data-a="edit:${a}">${m ? 'Edit attendance' : 'Mark attendance'}</button>` : l.off || l.cov ? '' : `<p class="sub" style="margin-top:14px">You can mark this lesson on the day.</p>`}`);
  }
  if (t === 'kid') {
    const [n, age, lvl, dn, warn] = S[a], l = b && L[b], g = l && l.g[a], next = l && (l.ahead || l.today) && !l.off && !done(b) ? l : null, j = next && isTold(b, a);
    return sheet(n, `${age} years old${lvl ? `, Level ${lvl}` : ''}${g ? `. ${g}` : ''}`, `${warn ? `<div class="note">${ic('warn')}<div><p class="b">${warn}</p><p>From the parent's notes</p></div></div>` : ''}${classOf(a).map(x => kv(x.n, `${DAYS[x.dow]}, ${x.t}`)).join('')}${a === 'lily' ? '<p class="sub">First lesson. Not in a class yet.</p>' : kv('Last 4 lessons', a === 'owen' ? 'Present, present, present, absent' : 'Present, present, absent, present')}${j ? `<p style="margin-top:10px">${tag('Absent, parent informed', 'inf')}</p>` : ''}${lvl ? `<div class="sec" style="margin-top:16px"><h3>Level ${lvl}</h3><span class="sub">${dn} of 5 done</span></div>${skillList(SKILLS[lvl].map((s, i) => [s, i < dn]))}<p class="sub" style="margin-top:8px">The school sets these.</p>` : ''}`);
  }
  if (t === 'find') { const f = found(); return sheet('Find a child', '', `<label for="find" style="position:absolute;clip-path:inset(50%)">Child's name</label><input class="q" id="find" data-in="q" placeholder="Child's name" value="${esc(C.q)}" autocomplete="off" style="margin:0 0 8px"><div style="min-height:360px">${f.length ? f.map(k => `<button type="button" class="li" data-a="sheet:kid:${k}">${disc(S[k][0])}<span style="flex:1"><span class="b">${S[k][0]}</span><br><span class="sub">${classOf(k).map(x => `${x.n}, ${DAYS[x.dow]} ${x.t}`).join('<br>')}</span></span>${chev}</button>`).join('') : `<p class="b" style="padding:14px 0">No one matches "${esc(C.q)}"</p>`}</div>`); }
  return sheet(a, 'Paid', `${kv(`${b} lessons at S$25.00`, `S$${c}`)}${kv('Total', `S$${c}`)}`);
};
C.draw = () => {
  const late = ['m', 'o'].filter(id => !done(id)).length;
  return `<div class="scr" data-k="${C.tab}${C.scen}">${{ today: coachToday, week: coachWeek, me: coachMe }[C.tab]()}</div>${tabs([['today', 'Today', 'tick', late && { n: late, w: 'not marked' }], ['week', 'Week', 'cal'], ['me', 'Me', 'me']], C.tab)}`;
};
C.sheetHtml = coachSheet;

const A = { el: 'a', tab: 'home', day: 'today', ask: null, toast: null, phone: '6123 4567', gone: {} };
const NAV = [['home', 'Home', 'home'], ['sched', 'Schedule', 'cal'], ['kids', 'Students', 'kids'], ['cls', 'Classes', 'desk'], ['bill', 'Billing', 'pay'], ['team', 'Team', 'me'], ['rep', 'Reports', 'clock'], ['set', 'Settings', 'gear']];
const at = (t, c) => `<span class="atag ${c}">${t}</span>`;
const invDue = () => P.scen === 'new' ? null : P.inv;
const claims = () => [invDue() === 'claimed' && ['1', 'Invoice a parent says is paid', 'Mei Ling Tan', 'Check', 'bill'], P.pkg && P.pkg.st === 'claimed' && ['1', 'Package a parent says is paid', 'Mei Ling Tan', 'Check', 'pack']].filter(Boolean);
const adminHome = () => {
  const late = ['b', 'm', 'o'].filter(id => !done(id)).length, rows = [late && [late, late === 1 ? 'Lesson needs marking' : 'Lessons need marking', "The month can't be billed until they're marked", 'Mark', 'sched', 'da'], ...claims().map(r => [...r, 'inf']), [1, 'Child with no class', 'Lily Chua', 'Assign', '', 'wa']].filter(Boolean);
  return `<div class="acard"><header><h4>To do</h4><span>${rows.length} ${rows.length === 1 ? 'thing' : 'things'}</span></header><ul>${rows.map(([n, t, d, b, to, c]) => `<li class="todo ${c === 'inf' ? 'new' : ''}">${at(n, c + ' big')}<span><b>${t}</b><br><span class="mut">${d}</span></span><button type="button" class="abtn" data-a="${to ? 'tab:' + to : 'stub'}">${b}</button></li>`).join('')}</ul></div>${claims().length ? '' : `<p class="mut">Press "I've paid" on the parent phone, then look here again.</p>`}`;
};
const adminLesson = () => {
  const id = A.day === 'today' ? 'c' : 's', l = L[id], w = C.marks[id] || early(id), v = k => w[k];
  const pill = (n, on, c = '') => `<span class="apill ${on ? 'on ' + c : l.ahead ? 'dim' : ''}">${n}</span>`;
  return `<div class="arow"><div class="aseg" role="group" aria-label="Lesson">${[['today', 'Wed 23 Dec, now'], ['sat', 'Sat 26 Dec']].map(([k, n]) => `<button type="button" data-a="aday:${k}" aria-pressed="${A.day === k}">${n}</button>`).join('')}</div></div>
<div class="acard"><header><h4>Attendance</h4>${at(l.kids.length, 'n')}</header>${l.ahead ? `<p class="say"><b>That lesson hasn't happened yet.</b> Attendance can only be marked once a lesson has taken place. Come back on the day.</p>` : ''}<div class="tbl"><table><thead><tr><th>Student</th><th>Status</th><th></th></tr></thead><tbody>${l.kids.map(k => { const t = isTold(id, k), x = v(k); return `<tr class="${t ? 'hit' : ''}"><td><b>${S[k][0]}</b> ${l.g[k] ? at(l.g[k], 'inf') : ''} ${t ? at('Parent informed', 'inf') : ''}</td><td>${pill('Present', x === 'here', 'g')}${pill('Absent', x === 'away')}${pill('Cancelled', x === 'rain' || x === 'coach')}${l.g[k] === 'Trial' || x === 'free' || x === 'paid' ? pill('Trial', x === 'free' || x === 'paid') : ''}${pill('Holiday', false)}${x ? '' : at('Not marked', 'wa')}</td><td class="r">${done(id) ? '' : `<button type="button" class="abtn" data-a="told:${id}:${k}" aria-label="${t ? 'Undo parent informed' : 'Parent informed'}: ${S[k][0]}">${t ? 'Undo' : 'Parent informed'}</button>`}</td></tr>`; }).join('')}</tbody></table></div><footer>${done(id) ? at('Saved', 'ok') : `<button type="button" class="abtn" disabled style="margin-right:12px">Save attendance</button><span class="mut">${l.kids.some(k => isTold(id, k)) ? 'Absent is filled in because the parent informed you. Saving the lesson makes it final.' : 'Say Ava can\'t make it on the parent phone, and it shows here.'}</span>`}</footer></div>`;
};
const two = (yes, kind) => `<button type="button" class="abtn" data-a="got:${kind}">${yes}</button><button type="button" class="abtn" data-a="askno:${kind}">Not received</button>`;
const ago = '<br><span class="mut">Not received, 23 Dec</span>';
const adminBill = () => { const s = invDue(); return `<div class="acard"><header><h4>Unpaid invoices</h4><span>November 2026</span></header>${!s ? '<p class="say">No invoices for this family yet.</p>' : `<div class="tbl"><table><thead><tr><th>Parent</th><th>Student</th><th class="r">Net</th><th>Due</th><th>Status</th><th>Action</th></tr></thead><tbody><tr class="${s === 'claimed' ? 'hit' : ''}"><td><b>Mei Ling Tan</b></td><td>Ben Tan</td><td class="r"><b>S$160.00</b></td><td>6 Jan</td><td>${s === 'claimed' ? at('Claimed', 'inf') : s === 'paid' ? at('Paid', 'ok') : at('Outstanding', 'wa') + (s === 'lost' ? ago : '')}</td><td>${s === 'claimed' ? two('Confirm payment', 'inv') : s === 'paid' ? '' : `<button type="button" class="abtn" data-a="got:inv">Mark paid</button>`}</td></tr><tr><td><b>Grace Ong</b></td><td>Nora Ong</td><td class="r"><b>S$120.00</b></td><td>6 Jan</td><td>${at('Outstanding', 'wa')}</td><td><button type="button" class="abtn" data-a="stub">Mark paid</button></td></tr></tbody></table></div>`}</div>${s === 'claimed' ? '' : `<p class="mut">Press "I've paid" for the November invoice on the parent phone to see "Not received".</p>`}`; };
const adminPack = () => { const p = P.pkg; return p && p.st !== 'active' ? `<div class="acard blue"><header><h4>Waiting for you to confirm payment (1)</h4></header><div class="tbl"><table><thead><tr><th>Parent</th><th>Student</th><th>Package</th><th>Reference</th><th class="r">Price</th><th></th></tr></thead><tbody><tr class="${p.st === 'claimed' ? 'hit' : ''}"><td><b>Mei Ling Tan</b> ${p.st === 'claimed' ? at('Claimed', 'inf') : p.st === 'lost' ? ago : ''}</td><td>${KID[p.kid].full}</td><td>${p.n} lessons</td><td>PKG-2026-0032</td><td class="r">S$${PRICE[p.n][0]}</td><td>${p.st === 'claimed' ? two('Payment received', 'pkg') : `<button type="button" class="abtn" data-a="got:pkg">Payment received</button>`}</td></tr></tbody></table></div></div>` : `<div class="acard"><header><h4>${p ? 'Package started' : 'No packages waiting'}</h4></header><p class="say">${p ? `${KID[p.kid].full}'s ${p.n} lessons are ready to use. The parent is emailed.` : 'Buy a package on the parent phone, then look here again.'}</p></div>`; };
const adminSet = () => `<div class="acard"><div class="fld"><span><b>Business name</b><br><span class="mut">Shown on invoices, emails and the menu</span></span><input value="Splash Swim School" readonly aria-label="Business name"></div></div><div class="acard"><div class="fld"><label for="ph"><b>Contact number</b><br><span class="mut">Parents reach this number from "Contact the school" in their app.</span></label><input id="ph" value="${esc(A.phone)}" data-in="phone" inputmode="tel" autocomplete="off"></div></div>`;
A.draw = () => {
  const titles = { home: 'Home', sched: `${A.day === 'today' ? L.c.n : L.s.n}<span> · ${A.day === 'today' ? 'Wed 23 Dec, 4:30 PM' : 'Sat 26 Dec, 9:00 AM'}</span>`, bill: 'Monthly invoices', pack: 'Packages', set: 'Business profile' };
  const on = A.tab === 'pack' ? 'bill' : A.tab, bills = A.tab === 'bill' || A.tab === 'pack';
  return `<nav class="aside" aria-label="Sample admin menu"><b>Splash Swim School</b>${NAV.map(([k, t, i]) => `${k === 'set' ? '<hr>' : ''}<button type="button" data-a="${titles[k] ? 'tab:' + k : 'stub'}" ${on === k ? 'aria-current="page"' : ''}>${ic(i, 's')}<span>${t}</span></button>`).join('')}</nav><div class="amain"><h3>${titles[A.tab]}</h3>${bills ? `<div class="atabs" role="group" aria-label="Billing pages">${[['over', 'Overview'], ['bill', 'Monthly invoices'], ['pack', 'Packages']].map(([k, t]) => `<button type="button" data-a="${k === 'over' ? 'stub' : 'tab:' + k}" aria-pressed="${A.tab === k}">${t}</button>`).join('')}</div>` : ''}<div class="scr abody" data-k="${A.tab}">${{ home: adminHome, sched: adminLesson, bill: adminBill, pack: adminPack, set: adminSet }[A.tab]()}</div></div>`;
};
const adminDialog = k => { const inv = k === 'inv', amt = inv ? '160.00' : PRICE[P.pkg.n][0]; return `<div class="veil mid" data-a="nope"><div class="dlg" role="alertdialog" aria-modal="true" aria-label="Money not received"><p class="b" style="font-size:18px">Money not received?</p><p style="margin:8px 0 18px">Mei Ling Tan will see that you haven't received S$${amt}, and can pay or press "I've paid" again. ${inv ? 'The invoice goes back to unpaid.' : "The package doesn't start."}</p><div class="arow" style="justify-content:flex-end"><button type="button" class="abtn" data-a="nope">Go back</button><button type="button" class="abtn p" data-a="no:${k}">Yes, not received</button></div></div></div>`; };
const tell = (x, y) => { const j = SHARED[`${x}:${y}`]; if (j !== undefined) P.away = P.away.includes(j) ? P.away.filter(i => i !== j) : [...P.away, j].sort((m, n) => m - n); else C.told[`${x}:${y}`] = !C.told[`${x}:${y}`]; if (C.work[x]) { if (isTold(x, y)) C.work[x][y] ??= 'away'; else if (C.work[x][y] === 'away') delete C.work[x][y]; } draw(P); draw(C); };
const adminAct = ([k, x, y], raw) => {
  A.toast = null;
  if (['got', 'no'].includes(k)) { P.ask = null; if (P.sheet && ['pay', 'payp'].includes(P.sheet[0])) P.sheet = null; }
  if (k === 'tab') A.tab = x;
  else if (k === 'aday') A.day = x;
  else if (k === 'told') { tell(x, y); sayA(isTold(x, y) ? 'Saved. The coach and the parent can see it' : 'Removed'); }
  else if (k === 'askno') { A.ask = x; A.from = raw; }
  else if (k === 'nope') A.ask = null;
  else if (k === 'no') { P.toast = null; if (x === 'inv') P.inv = 'lost'; else P.pkg.st = 'lost'; A.ask = null; sayA('Saved. The parent can see it'); draw(P); }
  else if (k === 'got') { P.toast = null; if (x === 'inv') P.inv = 'paid'; else P.pkg.st = 'active'; sayA(x === 'inv' ? 'Marked as paid' : 'Package started'); draw(P); }
  else sayA('Works as it does today');
  drawAdmin();
};
const sayA = t => { clearTimeout(A.timer); A.toast = t; A.timer = setTimeout(() => { A.toast = null; drawAdmin(); }, 4000); };
const drawAdmin = () => {
  const el = document.getElementById('a'); if (!el) return;
  const af = document.activeElement, key = el.contains(af) ? af.dataset.a || (af.id && '#' + af.id) : null;
  el.innerHTML = A.draw() + (A.toast ? `<div class="toast" role="status"><span>${A.toast}</span></div>` : '') + (A.ask ? adminDialog(A.ask) : '');
  if (A.ask) return el.querySelector('.dlg button').focus({ preventScroll: true });
  if (!key) return;
  const to = [...el.querySelectorAll('[data-a]')].find(b => b.dataset.a === key || b.dataset.a === A.from);
  if (to) to.focus({ preventScroll: true });
};

const root = s => document.getElementById(s.el);
const tops = {};
const draw = s => {
  const el = root(s), old = el.querySelector('.scr'), af = document.activeElement, key = el.contains(af) ? af.dataset.a || (af.id && '#' + af.id) : null, caret = af && af.id === 'find' ? af.selectionStart : null;
  if (old) tops[s.el + old.dataset.k] = old.scrollTop;
  const st = el.querySelector('.sheet')?.scrollTop || 0;
  el.innerHTML = s.draw() + (s.toast ? `<div class="toast" role="status"><span>${s.toast.t}</span></div>` : '') + (s.sheet ? s.sheetHtml(s.sheet) : '') + (s === P && P.ask ? parentDialog(P.ask) : '');
  const now = el.querySelector('.scr');
  if (s.top) { s.top = false; } else now.scrollTop = tops[s.el + now.dataset.k] || 0;
  const sh = el.querySelector('.sheet');
  if (sh) sh.scrollTop = st;
  now.inert = el.querySelector('.tabs').inert = !!sh;
  if (s === P && P.ask) { if (sh) sh.inert = true; el.querySelector('.dlg button').focus({ preventScroll: true }); return; }
  if (key === null) return;
  const same = key[0] === '#' ? el.querySelector(key) : [...el.querySelectorAll('[data-a]')].find(x => x.dataset.a === key && x.tagName === 'BUTTON' && !x.closest('[inert]'));
  const to = same || (sh ? sh.querySelector('.cl') : [...el.querySelectorAll('[data-a]')].find(x => x.dataset.a === s.from));
  if (to) { to.focus({ preventScroll: true }); if (caret !== null) to.setSelectionRange(caret, caret); }
};
const say = (s, t) => { clearTimeout(s.timer); s.toast = { t }; s.timer = setTimeout(() => { s.toast = null; draw(s); }, 4000); };
const editable = id => { if (!C.work[id]) C.work[id] = { ...workOf(id) }; return C.work[id]; };
const act = (s, a, raw) => {
  const [k, x, y, z] = a;
  if (['tell', 'paid', 'paidp'].includes(k)) P.ask = null;
  if (k !== 'shut') s.toast = null;
  if (k === 'tab') { s.tab = x; s.child = null; s.sheet = null; s.top = true; }
  else if (k === 'sheet') { if (!s.sheet) s.from = raw; s.sheet = a.slice(1); }
  else if (k === 'shut') { s.sheet = s.sheet && s.sheet[0] === 'one' && C.from1 ? C.from1 : null; C.from1 = null; if (!s.sheet) C.q = ''; }
  else if (k === 'confirm') P.ask = x;
  else if (k === 'nope') P.ask = null;
  else if (k === 'call') { s.sheet = null; say(s, 'In the app, this calls the school'); }
  else if (k === 'child') { P.child = x || null; s.top = true; }
  else if (k === 'seg') { P.seg = x; s.top = true; }
  else if (k === 'who') P.who = x;
  else if (k === 'hist') { P.child = null; P.tab = 'les'; P.seg = y; P.who = x; s.top = true; }
  else if (k === 'cant') { if (!s.sheet) s.from = raw; const w = NEXT[x][0]; P.was = P.away.filter(i => NEXT[i][0] === w); P.pick = [...new Set([...P.was, +x])]; s.sheet = ['cant', x]; }
  else if (k === 'pick') P.pick = P.pick.includes(+x) ? P.pick.filter(i => i !== +x) : [...P.pick, +x];
  else if (k === 'tell') { P.away = [...new Set([...P.away.filter(i => !P.was.includes(i) || P.pick.includes(i)), ...P.pick])].sort((m, n) => m - n); s.sheet = null; say(s, P.pick.length ? 'Saved. The school can see it' : 'Saved'); }
  else if (k === 'back') { P.away = P.away.filter(i => i !== +x); s.sheet = null; say(s, `Saved. ${KID[NEXT[x][0]].n} is coming`); }
  else if (k === 'paid') { P.inv = 'claimed'; s.sheet = null; say(s, 'Thanks. The school will confirm it.'); }
  else if (k === 'buy' && P.pkg) say(s, 'This mock-up holds one new package. Press Normal week to start again');
  else if (k === 'buy') { s.from = raw; P.buyFor = null; s.sheet = ['buy', x]; }
  else if (k === 'for') P.buyFor = x;
  else if (k === 'ask') { P.pkg = { n: x, kid: P.buyFor, st: 'due' }; s.sheet = ['payp']; }
  else if (k === 'paidp') { P.pkg.st = 'claimed'; s.sheet = null; s.top = true; say(s, 'Thanks. The school will confirm it.'); }
  else if (k === 'dropp') { P.pkg = null; say(s, 'Package cancelled'); }
  else if (k === 'maps') say(s, 'In the app, this opens Google Maps');
  else if (k === 'wa') { s.sheet = null; say(s, 'In the app, this opens WhatsApp'); }
  else if (k === 'saveqr') { s.sheet = null; say(s, 'In the app, this saves the QR picture'); }
  else if (k === 'copyid') { s.sheet = null; say(s, 'In the app, this copies the PayNow ID'); }
  else if (k === 'stub') { s.sheet = null; say(s, 'Works as it does today'); }
  else if (k === 'one') { C.from1 = s.sheet; if (!s.sheet) s.from = raw; s.sheet = ['one', x, y]; }
  else if (k === 'mark') { const m = editable(x), v = z === 'here' && L[x].g[y] === 'Trial' ? 'ask' : z; if (m[y] === v) delete m[y]; else m[y] = v; if (s.sheet && s.sheet[0] === 'one') { s.sheet = C.from1; C.from1 = null; } }
  else if (k === 'all') { const m = editable(x); L[x].kids.forEach(c => { m[c] = y === 'away' || (isTold(x, c) && m[c] !== 'here') ? 'away' : L[x].g[c] === 'Trial' ? (m[c] === 'free' || m[c] === 'paid' ? m[c] : 'ask') : 'here'; }); }
  else if (k === 'mode') { if (y === 'ran' && done(x) && modeOf(x) !== 'ran') C.work[x] = {}; C.mode[x] = y; }
  else if (k === 'later') C.later[x] = !C.later[x];
  else if (k === 'also') C.also[x] = C.also[x] === false;
  else if (k === 'save') { const m = modeOf(x), ids = [x, ...(m !== 'ran' && C.later[x] ? laterOf(x) : [])]; const w = { ...workOf(x) }; ids.forEach(i => { C.marks[i] = m === 'ran' ? w : same(i, m); delete C.work[i]; delete C.mode[i]; C.open[i] = false; }); s.sheet = null; say(s, `Saved. ${ids.length > 1 ? `${ids.length} lessons: ` : ''}${tally(C.marks[x])}`); }
  else if (k === 'open') C.open[x] = true;
  else if (k === 'edit') { if (!s.sheet) s.from = raw; s.sheet = ['mark', x]; }
  else if (k === 'day') C.day = +x;
  else if (k === 'week') C.week = Math.max(-1, Math.min(1, C.week + +x));
  draw(s);
  if (['tell', 'back'].includes(k)) draw(C);
  drawAdmin();
};
for (const s of [P, C]) {
  const el = root(s);
  el.addEventListener('click', e => { const t = e.target.closest('[data-a]'); if (!t || t.disabled) return; if (t.classList.contains('veil') && e.target !== t) return; act(s, t.dataset.a.split(':'), t.dataset.a); });
  el.addEventListener('input', e => { if (e.target.dataset.in) { s[e.target.dataset.in] = e.target.value; draw(s); } });
  el.addEventListener('keydown', e => { if (e.key === 'Escape' && (s.sheet || P.ask)) act(s, [s === P && P.ask ? 'nope' : 'shut']); if (e.key === 'Tab' && s.sheet) { const f = [...el.querySelectorAll(el.querySelector('.dlg') ? '.dlg button' : '.sheet button,.sheet input')]; const i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } } });
  draw(s);
}
{
  const el = document.getElementById('a');
  el.addEventListener('click', e => { const t = e.target.closest('[data-a]'); if (!t || t.disabled) return; if (t.classList.contains('veil') && e.target !== t) return; adminAct(t.dataset.a.split(':'), t.dataset.a); });
  el.addEventListener('input', e => { if (e.target.id === 'ph') A.phone = e.target.value; });
  el.addEventListener('keydown', e => { if (e.key === 'Escape' && A.ask) adminAct(['nope']); if (e.key === 'Tab' && A.ask) { const f = [...el.querySelectorAll('.dlg button')], i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus(); } });
  drawAdmin();
}
const press = (sel, on) => document.querySelectorAll(sel).forEach(b => b.setAttribute('aria-pressed', b === on));
const show = w => { document.getElementById('duo').dataset.show = w; document.querySelectorAll('[data-show-app]').forEach(b => b.setAttribute('aria-pressed', b.dataset.showApp === w)); };
document.addEventListener('click', e => {
  const b = e.target.closest('[data-show-app],[data-p],[data-c],[data-go]');
  if (!b) return;
  if (b.dataset.showApp) show(b.dataset.showApp);
  if (b.dataset.p) { Object.assign(P, { scen: b.dataset.p, tab: 'home', child: null, sheet: null, toast: null, inv: b.dataset.p === 'fix' ? 'paid' : 'due', pkg: null, away: [], ask: null, seg: 'next', who: 'all', top: true }); A.ask = null; if (b.dataset.p === 'fix') P.tab = 'pay'; press('[data-p]', b); draw(P); draw(C); drawAdmin(); }
  if (b.dataset.c) { reset(b.dataset.c); C.top = true; press('[data-c]', b); draw(C); drawAdmin(); }
  if (b.dataset.go) {
    const [w, tab, sh, set] = b.dataset.go.split('|'), s = w === 'p' ? P : C;
    P.ask = A.ask = null; drawAdmin();
    if (sh === 'buy:10') P.pkg = null;
    if (w === 'a') {
      if (sh === 'inv') { P.scen = P.scen === 'new' ? 'normal' : P.scen; P.inv = 'claimed'; draw(P); }
      if (sh === 'pkg') { P.pkg = { n: '10', kid: 'ben', st: 'claimed' }; draw(P); }
      if (sh === 'ava') { if (!P.away.includes(1)) P.away = [1, ...P.away]; A.day = 'sat'; draw(P); draw(C); }
      A.tab = tab; A.ask = null; drawAdmin();
      return document.getElementById('admin').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    }
    if (s === P && P.scen === 'new') document.querySelector('[data-p=cancelled]').click();
    if (s === C && C.scen === 'off') document.querySelector('[data-c=day]').click();
    Object.assign(s, { tab, child: null, sheet: sh ? sh.split(':') : null, toast: null, top: true });
    if (sh && sh.startsWith('cant')) { const i = +sh.split(':')[1]; P.was = P.away.filter(j => NEXT[j][0] === NEXT[i][0]); P.pick = [...new Set([...P.was, i])]; }
    if (sh === 'buy:10') P.buyFor = 'ava';
    if (set) act(C, set.split(':'), set);
    if (tab === 'week') Object.assign(C, { week: 0, day: 5 });
    show(w); draw(s);
    document.getElementById('duo').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
});
}
