// Printed exams, bubble answer sheets and scanning
const paperKey = id => 'stp_paper:' + id;
const L = 'ABCD';
// Text format: "# Section title", "Q: question [marks]", "- option", "* correct option", "= True"
function readPaper(text) {
  const sections = [];
  text.split('\n').map(x => x.trim()).filter(Boolean).forEach(line => {
    if (line.startsWith('#')) return sections.push({ title: line.slice(1).trim(), items: [] });
    if (!sections.length) sections.push({ title: 'Section A', items: [] });
    const items = sections.at(-1).items, q = items.at(-1);
    if (/^q:/i.test(line)) {
      const m = line.slice(2).match(/^(.*?)(?:\[(\d+(?:\.\d+)?)\])?$/);
      items.push({ text: m[1].trim(), marks: Number(m[2] || 1), options: [], answer: '' });
    } else if (q && /^[-*]/.test(line)) { q.options.push(line.slice(1).trim()); if (line[0] === '*') q.answer = L[q.options.length - 1]; }
    else if (q && line.startsWith('=')) { q.options = ['True', 'False']; q.answer = /^=\s*t/i.test(line) ? 'A' : 'B'; q.tf = true; }
  });
  return sections;
}
// Only questions with choices are scanned, numbered in the order they appear
const scannable = sections => sections.flatMap(s => s.items).filter(q => q.options.length);

// One layout is used both to draw the sheet and to read it
const ROWS = 30;
const idSpot = (c, n) => [64 + c * 26, 262 + n * 24];
const qSpot = (q, i) => [(q < ROWS ? 322 : 456) + i * 22, 228 + (q % ROWS) * 18.5];
const MARKS = [[35, 35], [561, 35], [35, 803], [561, 803]];
function sheetSvg(p, inst) {
  const qs = scannable(readPaper(p.questions)), digits = p.digits;
  const T = (x, y, t, s = 11, extra = '') => `<text x="${x}" y="${y}" font-size="${s}" ${extra}>${h(t)}</text>`;
  const C = (x, y) => `<circle cx="${x}" cy="${y}" r="8" fill="none" stroke="#000"/>`;
  let o = MARKS.map(([x, y]) => `<rect x="${x - 11}" y="${y - 11}" width="22" height="22"/>`).join('');
  o += T(298, 48, inst, 14, 'text-anchor="middle" font-weight="bold"') + T(298, 68, 'ANSWER SHEET: ' + p.title, 12, 'text-anchor="middle"') + T(298, 86, p.course, 11, 'text-anchor="middle"');
  o += T(70, 130, 'Shade one circle fully with a blue or black pen. Do not fold. Do not write your name.') + T(52, 206, 'STUDENT ID', 12, 'font-weight="bold"');
  for (let c = 0; c < digits; c++) for (let n = 0; n < 10; n++) { const [x, y] = idSpot(c, n); o += C(x, y) + T(x, y + 3, n, 8, 'text-anchor="middle" fill="#999"'); }
  qs.forEach((q, k) => {
    const [x, y] = qSpot(k, 0);
    o += T(x - 13, y + 4, k + 1, 10, 'text-anchor="end"');
    q.options.slice(0, 4).forEach((_, i) => { const [cx, cy] = qSpot(k, i); o += C(cx, cy) + T(cx, cy + 3, q.tf ? 'TF'[i] : L[i], 8, 'text-anchor="middle" fill="#999"'); });
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 596 842" width="100%" font-family="sans-serif" style="background:#fff">${o}</svg>`;
}

async function paperInfo() {
  const saved = load('stp_inst');
  try {
    const p = check(await db.from('profiles').select('institutions(name, logo, instructions, id_digits)').eq('id', me.id).single()).institutions;
    store('stp_inst', p || {}); return p || {};
  } catch { return saved || {}; }
}

async function paperForm(c) {
  const inst = await paperInfo();
  const p = load(paperKey(c.id)) || {};
  header('Printed exam', () => (navigator.onLine ? classScreen(c, true) : home()));
  const f = (id, label, v, type = 'text') => `<label for="${id}">${label}</label><input id="${id}" type="${type}" value="${h(v ?? '')}">`;
  view.insertAdjacentHTML('beforeend', `<form>${f('title', 'Exam title', p.title)}${f('department', 'Department', p.department)}${f('course', 'Course', p.course || c.name)}
    ${f('date', 'Date', p.date, 'date')}${f('duration', 'Duration', p.duration || '3 hours')}${f('mode', 'Mode of study', p.mode || 'Full-time')}
    ${f('digits', 'Digits in Student ID (up to 8)', p.digits || inst.id_digits || 5, 'number')}
    <label for="instr">Instructions</label><textarea id="instr" rows="6">${h(p.instr ?? inst.instructions ?? '')}</textarea>
    <label for="questions">Sections and questions</label><textarea id="questions" rows="14" placeholder="# Section A: Multiple choice&#10;Q: Question text [1]&#10;- wrong choice&#10;* correct choice&#10;Q: A true statement&#10;= True&#10;# Section B: Answer all&#10;Q: Explain... [10]">${h(p.questions)}</textarea>
    <button>Save exam</button></form>`);
  const read = () => {
    const d = Object.fromEntries(['title', 'department', 'course', 'date', 'duration', 'mode', 'instr', 'questions'].map(k => [k, val(k)]));
    d.digits = Math.min(8, Math.max(1, Number(val('digits')) || 5));
    const qs = scannable(readPaper(d.questions));
    if (!d.title || !readPaper(d.questions).length) throw new Error('Enter a title and at least one question.');
    if (qs.length > ROWS * 2) throw new Error('The answer sheet takes up to 60 choice questions.');
    if (qs.some(q => !q.answer || q.options.length > 4)) throw new Error('Each choice question needs up to 4 choices, with * on the correct one.');
    store(paperKey(c.id), d); return d;
  };
  onSubmit(async () => { read(); say('Saved on this phone.'); });
  view.append(btn('Add choice questions from the bank', async () => {
    const list = await loadBank();
    const add = list.filter(q => ['multiple_choice', 'true_false', 'essay', 'short_answer'].includes(q.kind)).map(q => `Q: ${q.prompt.replace(/\n/g, ' ')} [${q.marks}]` +
      (q.kind === 'multiple_choice' ? '\n' + q.options.slice(0, 4).map(o => (o.toLowerCase() === q.correct_answer.toLowerCase() ? '* ' : '- ') + o).join('\n') : q.kind === 'true_false' ? '\n= ' + q.correct_answer : ''));
    if (!add.length) throw new Error('The question bank has no suitable questions.');
    document.getElementById('questions').value += '\n# From the question bank\n' + add.join('\n'); say('Added. Delete any you do not need.');
  }), btn('Question paper', () => printout(c, read(), inst, 'paper'), false), btn('Answer sheet', () => printout(c, read(), inst, 'sheet')),
    btn('Marking guide (keep private)', () => printout(c, read(), inst, 'guide')), btn('Scan answer sheets', () => paperScan(c)));
}

function printout(c, p, inst, kind) {
  const sections = readPaper(p.questions), total = sections.flatMap(s => s.items).reduce((n, q) => n + q.marks, 0);
  let n = 0, body = '';
  if (kind === 'sheet') body = sheetSvg(p, inst.name || '');
  else {
    const qs = sections.map(s => `<h3 style="color:#000">${h(s.title)} (${s.items.reduce((a, q) => a + q.marks, 0)} marks)</h3>` + s.items.map(q => {
      n++;
      if (kind === 'guide') return `<p>${n}. ${q.answer ? (q.tf ? q.options[L.indexOf(q.answer)] : q.answer) : h(q.text)} (${q.marks})</p>`;
      return `<p style="break-inside:avoid">${n}. ${h(q.text)} (${q.marks})${q.tf ? '' : q.options.map((o, i) => `<br>&emsp;${L[i].toLowerCase()}) ${h(o)}`).join('')}</p>`;
    }).join('')).join('');
    const pages = kind === 'paper' ? Array(4).fill(`<div style="break-before:page"><p>STUDENT ID ${'☐'.repeat(p.digits)}</p>${'<div style="border-bottom:1px solid #999;height:32px"></div>'.repeat(26)}</div>`).join('') : '';
    body = `<div style="text-align:center">${inst.logo?.startsWith('data:image/') ? `<img src="${h(inst.logo)}" alt="" style="width:140px">` : ''}<h2>${h(inst.name)}</h2><h3 style="color:#000">${h(p.department)}</h3><p>${h(p.title)}${kind === 'guide' ? ': MARKING GUIDE' : ''}</p></div>
      <p>Course: ${h(p.course)}<br>Date: ${h(p.date)}<br>Duration: ${h(p.duration)}<br>Total marks: ${total}<br>${h(p.mode)}</p>
      ${kind === 'paper' ? `<h3 style="color:#000">Instructions to candidates</h3><p style="white-space:pre-wrap">${h(p.instr)}</p><div style="break-before:page"></div>` : ''}${qs}${kind === 'paper' ? '<p style="text-align:center">ALL THE BEST!</p>' : ''}${pages}`;
  }
  header('Preview', () => paperForm(c));
  view.insertAdjacentHTML('beforeend', `<div style="background:#fff;color:#000;padding:10px">${body}</div>`);
  view.append(btn('Print or save as PDF', () => print(), false));
}

// Reads a photo of a sheet: find the four black squares, then measure how dark each circle is
function readSheet(canvas, digits, qs) {
  const { width: w, height: ht } = canvas, px = canvas.getContext('2d').getImageData(0, 0, w, ht).data;
  const sum = new Float64Array((w + 1) * (ht + 1)), grey = new Uint8Array(w * ht);
  for (let y = 0; y < ht; y++) for (let x = 0, row = 0; x < w; x++) {
    const i = y * w + x; grey[i] = (px[i * 4] * 3 + px[i * 4 + 1] * 6 + px[i * 4 + 2]) / 10; row += grey[i];
    sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row;
  }
  const dark = new Uint8Array(w * ht), R = Math.round(w / 12);
  for (let y = 0; y < ht; y++) for (let x = 0; x < w; x++) {
    const a = Math.max(0, x - R), b = Math.min(w, x + R), c = Math.max(0, y - R), d = Math.min(ht, y + R), W = w + 1;
    const mean = (sum[d * W + b] - sum[c * W + b] - sum[d * W + a] + sum[c * W + a]) / ((b - a) * (d - c));
    dark[y * w + x] = grey[y * w + x] < mean * 0.72 ? 1 : 0;
  }
  const seen = new Uint8Array(w * ht), squares = [];
  for (let s = 0; s < w * ht; s++) {
    if (!dark[s] || seen[s]) continue;
    const stack = [s]; seen[s] = 1; let n = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = ht, y1 = 0;
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0; n++; sx += x; sy += y;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * ht && dark[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (bw > w * 0.018 && bw < w * 0.07 && bw / bh > 0.7 && bw / bh < 1.4 && n / (bw * bh) > 0.75) squares.push([sx / n, sy / n]);
  }
  const found = [[0, 0], [w, 0], [0, ht], [w, ht]].map(([cx, cy]) => squares.slice().sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy))[0]);
  if (squares.length < 4 || new Set(found).size < 4) throw new Error('All four black squares must be visible. Take the photo again, flat and in good light.');
  // Perspective mapping from sheet positions to photo positions
  const m = MARKS.flatMap(([x, y], k) => { const [u, v] = found[k]; return [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]]; });
  for (let c = 0; c < 8; c++) {
    let best = c; for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[best][c])) best = r;
    [m[c], m[best]] = [m[best], m[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = m[r][c] / m[c][c]; for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k]; }
  }
  const H = m.map((r, i) => r[8] / r[i]);
  const ink = ([x, y]) => {
    let hit = 0, all = 0;
    for (let dx = -5; dx <= 5; dx++) for (let dy = -5; dy <= 5; dy++) {
      if (dx * dx + dy * dy > 25) continue;
      const X = x + dx, Y = y + dy, z = H[6] * X + H[7] * Y + 1;
      all++; hit += dark[Math.round((H[3] * X + H[4] * Y + H[5]) / z) * w + Math.round((H[0] * X + H[1] * Y + H[2]) / z)] || 0;
    }
    return hit / all;
  };
  const pick = list => { const v = list.map(ink), top = Math.max(...v); return top > 0.5 && v.filter(x => x > Math.max(0.35, top * 0.7)).length === 1 ? v.indexOf(top) : -1; };
  return {
    id: Array.from({ length: digits }, (_, c) => { const d = pick(Array.from({ length: 10 }, (_, n) => idSpot(c, n))); return d < 0 ? '?' : d; }).join(''),
    answers: qs.map((q, k) => { const a = pick(q.options.slice(0, 4).map((_, i) => qSpot(k, i))); return a < 0 ? '' : L[a]; })
  };
}

async function paperScan(c) {
  const p = load(paperKey(c.id));
  if (!p) return say('Save the exam on this phone first.');
  const qs = scannable(readPaper(p.questions));
  const students = load('stp_cache')?.classes.find(k => k.id === c.id)?.students || (await roster(c)).map(e => ({ id: e.student_id, sid: e.profiles.student_id, name: e.profiles.full_name }));
  header('Scan answer sheets', () => paperForm(c));
  view.insertAdjacentHTML('beforeend', `<p>${h(p.title)}. Lay the sheet flat, show all four squares. ${(load('stp_scans') || []).length} mark(s) waiting to send.</p><label for="shot">Photo of one sheet</label><input id="shot" type="file" accept="image/*" capture="environment"><div id="result"></div>`);
  let auto = false, stream;
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.style.width = '100%'; video.hidden = true;
  const box = document.getElementById('result');
  box.before(video);
  const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; video.hidden = true; };
  const frame = (source, w, ht) => { const cv = document.createElement('canvas'); cv.width = 900; cv.height = Math.round(900 * ht / w); cv.getContext('2d').drawImage(source, 0, 0, cv.width, cv.height); return readSheet(cv, p.digits, qs); };
  const beep = () => { try { const ac = new AudioContext(), o = ac.createOscillator(); o.connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.15); } catch {} navigator.vibrate?.(100); };
  // Every result is checked by the lecturer before it saves
  const show = r => {
      const match = students.find(s => String(s.sid).replace(/\D/g, '').slice(-p.digits).padStart(p.digits, '0') === r.id);
      box.innerHTML = `<p>ID read: <b>${h(r.id)}</b>. Check every answer against the sheet.</p><label for="who2">Student</label><select id="who2"><option value="">Choose the student</option>${students.map(s => `<option value="${s.id}" ${s === match ? 'selected' : ''}>${h(s.sid)} ${h(s.name)}</option>`).join('')}</select>` +
        qs.map((q, k) => `<label class="${r.answers[k] ? '' : 'bad'}">Question ${k + 1}${r.answers[k] ? '' : ': blank or unclear'}<select data-k="${k}"><option value="">Blank</option>${q.options.slice(0, 4).map((_, i) => `<option value="${L[i]}" ${r.answers[k] === L[i] ? 'selected' : ''}>${q.tf ? q.options[i] : L[i]}</option>`).join('')}</select></label>`).join('');
      box.append(btn('Save this mark', async () => {
        const student = document.getElementById('who2').value;
        if (!student) throw new Error('Choose the student.');
        const chosen = [...box.querySelectorAll('[data-k]')].map(x => x.value);
        const mark = qs.reduce((n, q, k) => n + (chosen[k] === q.answer ? q.marks : 0), 0), out = qs.reduce((n, q) => n + q.marks, 0);
        store('stp_scans', [...(load('stp_scans') || []).filter(x => !(x.cls === c.id && x.student === student && x.title === p.title)), { uid: me?.id || load('stp_cache')?.uid, cls: c.id, student, mark, out, title: p.title }]);
        await sendScans();
        box.innerHTML = `<p><b>${mark} out of ${out}</b> saved. Scan the next sheet.</p>`; document.getElementById('shot').value = ''; if (auto) await camera();
      }, false));
  };
  async function camera() {
    auto = true;
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } } }); }
    catch { say('The camera could not start. Take a photo instead.'); return; }
    video.srcObject = stream; video.hidden = false; await video.play();
    let last = '';
    const look = () => {
      if (!video.isConnected || !stream) return stop();
      try {
        const r = frame(video, video.videoWidth, video.videoHeight), key = JSON.stringify(r);
        // Two identical reads in a row, so a moving sheet is not accepted
        if (key === last && !r.id.includes('?')) { stop(); beep(); return show(r); }
        last = key;
      } catch { last = ''; }
      setTimeout(look, 600);
    };
    look();
    const poll = setInterval(() => { if (!video.isConnected) { stop(); clearInterval(poll); } }, 1000);
  }
  box.before(btn('Start automatic scanning', async () => { stop(); box.innerHTML = ''; await camera(); }, false), btn('Stop camera', () => { auto = false; stop(); }));
  document.getElementById('shot').onchange = async e => {
    try { const img = await createImageBitmap(e.target.files[0]); auto = false; stop(); show(frame(img, img.width, img.height)); }
    catch (err) { box.innerHTML = ''; say(err.message || 'That photo could not be read.'); }
  };
}

// Scanned marks go to the gradebook when there is internet
async function sendScans() {
  const queue = load('stp_scans') || [];
  if (!queue.length || !navigator.onLine) return;
  const { data: { session } } = await db.auth.getSession(), left = [];
  for (const x of queue) {
    try {
      if (x.uid !== session?.user.id) throw 0;
      const title = x.title + ' (paper, scanned)';
      let item = check(await db.from('grade_items').select('id').eq('class_id', x.cls).eq('title', title).limit(1))[0];
      if (!item) item = check(await db.from('grade_items').insert({ class_id: x.cls, category: 'exam', title, max_mark: x.out }).select('id').single());
      check(await db.rpc('set_grade', { p_item: item.id, p_student: x.student, p_mark: x.mark, p_reason: 'Scanned answer sheet' }));
    } catch (err) { left.push(x); if (err?.message) say('A scanned mark is still waiting: ' + err.message); }
  }
  store('stp_scans', left);
}
addEventListener('online', () => sendScans().catch(() => {}));
