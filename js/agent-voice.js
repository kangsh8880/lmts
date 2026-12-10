/* LMTS K1봇 음성 — 음성 질문(마이크) + 답변 읽어주기(자연스러운 음성 자동 선택)
 *  · 음성 인식·합성은 브라우저(Chrome/Edge) 내장 기능을 사용합니다. 별도 AI 서비스(API) 호출·키·비용 없음.
 *  · 읽어주기는 가장 자연스러운 음성을 자동 선택(Natural/Neural/Google 우선)하고, 보조창에서 직접 바꿀 수도 있습니다.
 *  · 괄호 안 보조 표기는 읽지 않고, 긴 문장은 나누어 끊김 없이 읽습니다. 새로 읽기 시작하면 이전 음성은 즉시 중단(이중 재생 방지). */
(function () {
  'use strict';
  const LN = () => { try { return localStorage.getItem('lmts_lang') || 'ko'; } catch (e) { return 'ko'; } };
  const T = (ko, en, vi) => { const l = LN(); return l === 'en' ? en : l === 'vi' ? vi : ko; };
  const LC = () => ({ ko: 'ko-KR', en: 'en-US', vi: 'vi-VN' }[LN()] || 'ko-KR');
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const TTS = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  const store = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } } };

  // ── 음성 선택: 자연스러운 음성 우선 ──
  const score = v => { const n = (v.name || '').toLowerCase(); let s = 0;
    if (/natural/.test(n)) s += 6; if (/neural/.test(n)) s += 5; if (/online/.test(n)) s += 3; if (/google/.test(n)) s += 3;
    if (/sunhi|injoon|hyunsu|jimin|seoyeon|hoaimy|namminh|aria|jenny|guy|libby/.test(n)) s += 2;
    if (/heami|zira|david|hazel|desktop/.test(n)) s -= 2; if (v.localService === false) s += 1; return s; };
  const voicesFor = () => { if (!TTS) return []; const p = LC().slice(0, 2); return speechSynthesis.getVoices().filter(v => (v.lang || '').toLowerCase().replace('_', '-').startsWith(p)).sort((a, b) => score(b) - score(a)); };
  function pick() { const L = voicesFor(), want = store.get('lmts_voice_' + LN(), ''); return L.find(v => v.name === want) || L[0] || null; }

  // ── 읽을 문장 만들기: 결론 → 핵심 목록(최대 5) → 권장 조치. 구절마다 "쉼(ms)"을 붙여 띄어 읽게 한다 ──
  const ko = () => LN() === 'ko';
  const clean = s => { let t = String(s || '').replace(/\([^)]*\)/g, '').replace(/https?:\/\/\S+/g, '').replace(/[▶➡️ℹ️※•⚠🔴🟡📋🗺️\[\]]/g, ' ');
    const dg = x => x.split('').join(' ');
    t = t.replace(/ORD-(\d+)-(\d+)/g, (m, a, b) => ko() ? `오더번호 ${dg(a)} 의 ${dg(b)}` : LN() === 'vi' ? `đơn ${dg(a)} ${dg(b)}` : `order ${dg(a)} ${dg(b)}`);   // 번호는 쉼표 없이 한 덩어리로
    t = t.replace(/→/g, ko() ? ' 에서 ' : LN() === 'vi' ? ' đến ' : ' to ').replace(/\+(\d)/g, (m, d) => (ko() ? '플러스 ' : '+') + d).replace(/\s*\/\s*/g, ' 대 ');
    return t.replace(/\s{2,}/g, ' ').trim(); };
  // 한 덩어리를 구절로 쪼개 쉼을 붙인다: 쉼표·가운뎃점·콜론 = 짧은 쉼, 마침표 = 긴 쉼, 마지막 = end
  function phrase(text, end) {
    const out = [], t = clean(text); if (!t) return out;
    let parts = t.split(/(?<=[,;:])\s+|\s+[·|]\s+|(?<=[.!?。])\s+/).map(x => x.trim()).filter(Boolean);
    for (let i = 0; i < parts.length - 1; i++) if (parts[i].replace(/[,;:.]+$/, '').length < 5) { parts[i + 1] = parts[i] + ' ' + parts[i + 1]; parts.splice(i, 1); i--; }   // 너무 짧은 조각은 다음과 합쳐 뚝뚝 끊기지 않게
    parts.forEach((x, i) => { const last = i === parts.length - 1, mark = /[.!?。]$/.test(x) ? 1 : 0;
      let y = x.replace(/[,;:]+$/, ''); while (y.length > 120) { let k = y.lastIndexOf(' ', 120); if (k < 30) k = 120; out.push({ t: y.slice(0, k), p: 150 }); y = y.slice(k).trim(); }
      out.push({ t: y, p: last ? end : mark ? Math.max(450, end * 0.8) : 280 }); });
    return out;
  }
  function speechOf(r) {
    if (!r) return [];
    const doc = new DOMParser().parseFromString('<div>' + (r.b || '') + '</div>', 'text/html'), seg = [];
    seg.push(...phrase(r.h, 800));                                                                     // 결론(제목) 뒤 가장 길게
    const lead = clean([...doc.body.firstChild.childNodes].filter(n => n.nodeType === 3 || (n.nodeType === 1 && !/^(UL|TABLE|OL|A)$/.test(n.tagName))).map(n => n.textContent).join(' '));
    if (lead && lead !== clean(r.h)) seg.push(...phrase(lead, 650));
    // 항목 하나 = 하나의 절: 번호표 → 항목 번호(ID) → 항목 내용(칸별 짧은 쉼) → 항목 끝(긴 쉼). 항목끼리 내용이 섞이지 않게 한다.
    const item = (fields, idx, many) => { const o = [], f = fields.map(x => clean(x)).filter(Boolean), pre = many ? T(`${idx + 1}번, `, `Number ${idx + 1}, `, `Thứ ${idx + 1}, `) : '';
      const isId = /^(오더번호|order |đơn )/.test(f[0] || ''), head = isId ? [pre + f[0]] : [], body = (isId ? f.slice(1) : f).join(', ');
      if (head.length) o.push({ t: head[0], p: 450 });                                      // ① 항목 번호(ID)만 먼저 한 절
      let y = (head.length ? '' : pre) + body;                                              // ② 그 항목의 내용은 한 절(쉼표로만 이어 읽음)
      while (y.length > 130) { let k = y.lastIndexOf(',', 130); if (k < 30) k = y.lastIndexOf(' ', 130); if (k < 30) k = 130; o.push({ t: y.slice(0, k + 1).replace(/,$/, ''), p: 200 }); y = y.slice(k + 1).trim(); }
      if (y) o.push({ t: y, p: 750 });                                                      // ③ 항목이 끝나면 길게 쉰 뒤 다음 항목
      return o; };
    const li = [...doc.querySelectorAll('li')].slice(0, 5), tr = [...doc.querySelectorAll('tbody tr')].slice(0, 4), hd = [...doc.querySelectorAll('thead th')].map(c => c.textContent.trim());
    li.forEach((x, i) => seg.push(...item(x.textContent.split(/\s+[·]\s+/), i, li.length > 1)));
    tr.forEach((x, i) => { const c = [...x.children].map(y => y.textContent.trim()); seg.push(...item(c.map((v, k) => k && hd[k] ? `${hd[k]} ${v}` : v), i, tr.length > 1)); });
    const total = doc.querySelectorAll('li').length + doc.querySelectorAll('tbody tr').length, shown = li.length + tr.length;
    if (total > shown) seg.push(...phrase(T(`그 밖에 ${total - shown}건은 화면을 확인하세요.`, `${total - shown} more are on the screen.`, `${total - shown} mục khác xem trên màn hình.`), 600));
    if (r.act) { seg.push({ t: T('권장 조치', 'Recommended action', 'Đề xuất'), p: 450 }); seg.push(...phrase(r.act, 500)); }
    return seg.filter(x => x.t);
  }
  const segsOf = x => Array.isArray(x) ? x : phrase(String(x || ''), 600);
  const pmul = () => parseFloat(store.get('lmts_voice_pause', '1')) || 1;

  let playing = false, gen = 0;
  function stop() { gen++; if (TTS) { speechSynthesis.cancel(); } playing = false; ui(); }
  function speak(input) {
    const segs = segsOf(input); if (!TTS || !segs.length) return false;
    stop(); if (rec) { try { rec.abort(); } catch (e) { } }
    const my = gen, v = pick(), rate = parseFloat(store.get('lmts_voice_rate', '1')) || 1; playing = true; ui();
    (function next(i) {
      if (my !== gen) return;
      if (i >= segs.length) { playing = false; ui(); return; }
      const u = new SpeechSynthesisUtterance(segs[i].t); u.lang = v ? v.lang : LC(); if (v) u.voice = v; u.rate = rate; u.pitch = 1;
      let done = false; const go = () => { if (done || my !== gen) return; done = true; setTimeout(() => next(i + 1), Math.round(segs[i].p * pmul())); };
      u.onend = go; u.onerror = go; speechSynthesis.speak(u);
    })(0);
    return true;
  }

  // ── 음성 인식 ──
  let rec = null, listening = false, onFinal = null;
  function mic(cb) {
    if (!SR) { note(T('이 브라우저는 음성 인식을 지원하지 않습니다. Chrome 또는 Edge를 사용하세요.', 'Speech recognition is not supported here. Use Chrome or Edge.', 'Trình duyệt này không hỗ trợ nhận dạng giọng nói. Hãy dùng Chrome hoặc Edge.')); return; }
    if (listening) { try { rec.stop(); } catch (e) { } return; }
    stop(); onFinal = cb || null;
    rec = new SR(); rec.lang = LC(); rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    const inp = () => document.getElementById('ag-pq');
    rec.onstart = () => { listening = true; note(T('듣고 있습니다… 질문을 말씀하세요', 'Listening… ask your question', 'Đang nghe… hãy nói câu hỏi')); ui(); };
    rec.onresult = e => { let t = '', fin = false; for (let i = e.resultIndex; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) fin = true; } const i = inp(); if (i) i.value = t; if (fin && onFinal) { const f = onFinal; onFinal = null; f(t.trim()); } };
    rec.onerror = e => { const m = { 'not-allowed': T('마이크 사용이 차단되었습니다. 주소창 왼쪽 자물쇠에서 마이크를 허용하세요.', 'Microphone is blocked. Allow it from the lock icon in the address bar.', 'Micro bị chặn. Hãy cho phép ở biểu tượng ổ khóa.'), 'no-speech': T('음성이 들리지 않았습니다. 다시 눌러 말씀하세요.', 'No speech heard. Press the mic and try again.', 'Không nghe thấy gì. Nhấn micro và thử lại.'), 'audio-capture': T('마이크를 찾을 수 없습니다.', 'No microphone found.', 'Không tìm thấy micro.'), 'network': T('음성 인식 서비스에 연결할 수 없습니다(인터넷 필요).', 'Cannot reach the speech service (internet needed).', 'Không kết nối được dịch vụ giọng nói (cần internet).') }; note(m[e.error] || (T('음성 인식 오류: ', 'Speech error: ', 'Lỗi giọng nói: ') + e.error)); };
    rec.onend = () => { listening = false; ui(); const n = document.getElementById('agv-note'); if (n && /듣고|Listening|Đang nghe/.test(n.textContent)) n.textContent = ''; };
    try { rec.start(); } catch (e) { note(String(e.message || e)); }
  }
  function note(t) { const n = document.getElementById('agv-note'); if (n) n.textContent = t; }
  function ui() { document.querySelectorAll('.agv-mic').forEach(b => b.classList.toggle('on', listening)); document.querySelectorAll('.agv-stop').forEach(b => { b.style.display = playing ? '' : 'none'; }); }

  // 보조창에 들어가는 음성 도구줄 HTML
  function bar() {
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const V = voicesFor(), cur = pick(), auto = store.get('lmts_voice_auto', '0') === '1', rate = store.get('lmts_voice_rate', '1');
    return `<div class="agv-bar">` +
      (SR ? `<button type="button" class="btn btn-ghost agv-mic" onclick="AGV.micAsk()" title="${esc(T('음성으로 질문', 'Ask by voice', 'Hỏi bằng giọng nói'))}">🎤 ${esc(T('음성 질문', 'Voice', 'Nói'))}</button>` : '') +
      (TTS ? `<label class="agv-chk"><input type="checkbox" id="agv-auto" ${auto ? 'checked' : ''} onchange="AGV.setAuto(this.checked)"> ${esc(T('답변 자동 읽기', 'Read answers', 'Tự đọc'))}</label>` +
        `<button type="button" class="btn btn-ghost agv-stop" style="display:none" onclick="AGV.stop()">⏹ ${esc(T('중지', 'Stop', 'Dừng'))}</button>` +
        `<select id="agv-voice" onchange="AGV.setVoice(this.value)" title="${esc(T('읽어주는 음성', 'Voice', 'Giọng đọc'))}">${V.length ? V.map(v => `<option value="${esc(v.name)}" ${cur && v.name === cur.name ? 'selected' : ''}>${esc(v.name.replace(/^Microsoft |^Google /, ''))}</option>`).join('') : `<option>${esc(T('기본 음성', 'Default voice', 'Giọng mặc định'))}</option>`}</select>` +
        `<select id="agv-rate" onchange="AGV.setRate(this.value)" title="${esc(T('속도', 'Speed', 'Tốc độ'))}">${['0.85', '1', '1.15'].map(x => `<option value="${x}" ${rate === x ? 'selected' : ''}>${x === '1' ? esc(T('보통', 'Normal', 'Vừa')) : x < 1 ? esc(T('느리게', 'Slow', 'Chậm')) : esc(T('빠르게', 'Fast', 'Nhanh'))}</option>`).join('')}</select>` : '') +
      `<select id="agv-pause" onchange="AGV.setPause(this.value)" title="${esc(T('띄어 읽기(쉬는 길이)', 'Pauses', 'Ngắt nghỉ'))}">${['0.6', '1', '1.5'].map(x => `<option value="${x}" ${store.get('lmts_voice_pause', '1') === x ? 'selected' : ''}>${esc(T('띄어읽기 ', 'Pause ', 'Ngắt '))}${x === '1' ? esc(T('보통', 'Normal', 'Vừa')) : x < 1 ? esc(T('좁게', 'Short', 'Ngắn')) : esc(T('넓게', 'Long', 'Dài'))}</option>`).join('')}</select>` +
      `<span id="agv-note" class="agv-note"></span></div>`;
  }
  const api = {
    SR: !!SR, TTS, speak, stop, speechOf, bar, pick, voicesFor, note,
    isAuto: () => store.get('lmts_voice_auto', '0') === '1',
    setAuto: on => store.set('lmts_voice_auto', on ? '1' : '0'),
    setVoice: n => { store.set('lmts_voice_' + LN(), n); speak(T('이 목소리로 읽어드립니다.', 'I will read in this voice.', 'Tôi sẽ đọc bằng giọng này.')); },
    setRate: r => store.set('lmts_voice_rate', r),
    setPause: r => { store.set('lmts_voice_pause', r); speak(T('띄어 읽기 간격을 이렇게 조절합니다. 문장 사이에 잠시 쉬고, 다음 내용을 읽습니다.', 'This is the pause length between phrases.', 'Đây là độ dài ngắt nghỉ giữa các cụm từ.')); },
    micAsk: () => mic(t => { if (window.AG) AG.ask('ag-pq', true); }),
    mic
  };
  if (TTS) { speechSynthesis.onvoiceschanged = () => { const s = document.getElementById('agv-voice'); if (s) { const b = document.querySelector('.agv-bar'); if (b) b.outerHTML = bar(); } }; }
  window.AGV = api;
})();
