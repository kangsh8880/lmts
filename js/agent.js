/* LMTS 운영 에이전트 — 외부 AI 서비스(API) 호출 없이, 이 시스템에 저장된 데이터와 규칙만으로 동작한다.
 *  A. 추천 조치 실행: 조치 목록의 각 항목에 대해 실행 안(지시)을 제시 → 사람이 사유·처리자를 넣고 승인해야 실행(이력 보존)
 *  B. 질문창: 지연·재고·오더·고객 등을 시스템 계산값으로만 답한다. 모르면 '모르겠습니다'와 예시 질문. 추측하지 않는다.
 *  ※ 에이전트는 스스로 실행하지 않는다. 모든 실행은 사람의 승인(버튼 + 사유·처리자 입력)이 필요하다. */
(function () {
  'use strict';
  const E = s => DC.esc(s == null ? '' : s);
  const LN = () => { try { return localStorage.getItem('lmts_lang') || 'ko'; } catch (e) { return 'ko'; } };
  const T = (ko, en, vi) => { const l = LN(); return l === 'en' ? en : l === 'vi' ? vi : ko; };
  let LIST = [];
  // K1봇 표준 아이콘(css/k1bot.css·js/k1bot.js). LMTS 에이전트는 외부 연결 없이 키워드·규칙으로 동작 → 전등 황색. 결과 판정 기준이 확정되기 전이라 띠는 회색(가짜 신호 금지)
  const ico = (px, o) => (window.K1Bot ? K1Bot.icon(px, Object.assign({ lamp: 'y', ring: 'n', line: 'solid' }, o || {})) : '');

  // ── A. 추천 조치 실행 ─────────────────────────────────────
  // 항목 유형 → 지시 대상 · 우선순위 · 지시 문구(규칙표)
  function plan(x) {
    const t = x.t || '', no = x.no || '';
    let to = '운영관제', text = x.act;
    if (/^비지정/.test(t)) { to = '거점 담당'; text = `${no} 비지정 거점 이벤트 확인 — 경로 변경 또는 이벤트 정정 후 보고`; }
    else if (/^지연·스캔|^스캔 누락/.test(t)) { to = '거점 담당'; text = `${no} 현재 위치 확인 — 스캔 누락이면 거점 In/Out 보정 등록, 지연이면 사유 보고`; }
    else if (/^(지연|표준시간)/.test(t)) { to = '운영관제'; text = `${no} 지연 원인 확인 — 출발거점 OUT 시각 점검, 필요 시 재배차 검토 후 고객 안내`; }
    else if (/^지연 (예상|진행)/.test(t)) { to = '운영관제'; text = `${no} 운송 상황 확인 및 고객 사전 안내, 필요 시 대체 수단 검토`; }
    else if (/^패킹 미착수/.test(t)) { to = '패킹 담당'; text = `${no} 패킹 착수`; }
    else if (/^배차 미완료/.test(t)) { to = '배차 담당'; text = `${no} 미배차 구간 차량 지정`; }
    else if (/^재고 부족/.test(t)) { to = '창고 담당'; text = `${t.replace('재고 부족 · ', '')} 입고 등록 또는 입고 일정 확인 — ${x.fact}`; }
    return { to, text, priority: x.lv === 0 ? '긴급' : '일반' };
  }
  const openDir = x => S.directives().find(d => d.status !== '완료' && d.ref === x.t);

  function btn(i) {
    const x = LIST[i]; if (!x) return '';
    const d = openDir(x);
    if (d) return `<span class="ag-done">✅ ${E(T('지시됨', 'Instructed', 'Đã chỉ thị'))} · ${E(d.id)} · ${E(d.status)}</span>`;
    const p = plan(x);
    return `<div class="ag-box"><div class="ag-hd">${ico(34, { line: 'dash' })} ${E(T('K1봇 추천 (원인은 가설)', 'K1Bot proposal (cause = hypothesis)', 'K1Bot đề xuất (nguyên nhân = giả thuyết)'))}</div>` +
      `<div class="ag-tx">→ <b>${E(p.to)}</b> · ${E(p.priority)} · ${E(p.text)}</div>` +
      `<button type="button" class="btn btn-primary ag-btn" onclick="AG.run(${i})">${E(T('추천 조치 실행', 'Run proposed action', 'Thực hiện đề xuất'))}</button></div>`;
  }

  function run(i) {
    const x = LIST[i]; if (!x) return;
    const p = plan(x);
    const info = `<b>${E(x.t)}</b><br>${E(T('사실', 'Fact', 'Sự kiện'))}: ${E(x.fact)}<br>${E(T('지시 대상', 'To', 'Gửi tới'))}: <b>${E(p.to)}</b> · ${E(p.priority)}<br>${E(T('지시 내용', 'Instruction', 'Nội dung'))}: ${E(p.text)}<br>` +
      `<span style="color:#b91c1c">${E(T('승인하면 지시가 등록되고 이력이 남습니다. 지시는 접수 → 처리중 → 완료로 관리됩니다.', 'Approving registers the instruction and keeps a history. It is tracked as Received → In progress → Done.', 'Phê duyệt sẽ ghi chỉ thị và lưu lịch sử. Chỉ thị theo dõi: Tiếp nhận → Đang xử lý → Hoàn tất.'))}</span>`;
    askReason({
      title: 'K1봇 · ' + T('추천 조치 승인', 'Approve proposed action', 'Phê duyệt đề xuất'), info,
      reasons: ['지연 대응', '스캔 누락 확인', '재고 확보', '패킹·배차 독촉', '경로·이벤트 정정', '기타'],
      okText: T('승인 · 지시 등록', 'Approve · Register', 'Phê duyệt · Ghi chỉ thị'),
      onOk: r => {
        const o = S.orders().find(y => y.no === x.no);
        const ctx = { alarm: x.t, fact: x.fact, cause: x.cause, proposed: x.act, level: x.lv, orderStatus: o ? o.status : '', customer: o ? o.customer : '', at: now(), agent: true, reason: r.reason, detail: r.detail };
        const d = addDirective({ to: p.to, priority: p.priority, text: p.text, ref: x.t, orderNo: x.no || '', customer: o ? o.customer : '', ctx, from: '에이전트(승인 ' + r.by + ')' });
        const al = S.alarms();
        al.push({ id: 'ALM-AG-' + Date.now(), time: now(), type: 'AGENT_ACTION', orderNo: x.no || '', customer: o ? o.customer : '',
          message: `[에이전트 조치 승인] ${x.t} → ${p.to} 지시(${d.id}) · 사유: ${r.reason}${r.detail ? ' / ' + r.detail : ''} · 승인자 ${r.by}`, reason: r.reason, detail: r.detail, by: r.by, record: { directive: d.id, proposal: x }, read: true });
        S.set('alarms', al);
        if (typeof renderOps === 'function') renderOps();
        if (window.i18nApply) try { window.i18nApply(); } catch (e) {}
      }
    });
  }

  // ── B. 질문 에이전트 ──────────────────────────────────────
  const has = (q, arr) => arr.some(k => q.includes(k));
  const KW = {
    late: ['지연', '늦', 'late', 'delay', 'trễ', 'chậm'],
    scan: ['스캔', '누락', 'scan', 'missing', 'quét', 'thiếu'],
    stock: ['재고', '부족', 'stock', 'shortage', 'tồn kho', 'thiếu hàng', 'hết hàng'],
    off: ['비지정', '경로 외', 'off-route', 'off route', 'ngoài tuyến'],
    move: ['운송중', '운송 중', '이동', 'in transit', 'transit', 'đang vận chuyển', 'đang chạy'],
    arrive: ['도착', 'arriv', 'delivered', 'đến', 'giao'],
    dir: ['지시', 'directive', 'instruction', 'chỉ thị'],
    ev: ['이벤트', 'event', 'sự kiện'],
    sum: ['현황', '요약', '전체', 'summary', 'overview', 'status', 'tổng quan', 'tình hình'],
    pack: ['패킹', 'packing', 'đóng gói'],
    disp: ['배차', 'dispatch', 'điều xe']
  };
  const EXAMPLES = () => [T('지연 오더', 'late orders', 'đơn trễ'), T('스캔 누락 오더', 'scan gaps', 'đơn thiếu quét'), T('재고 부족 제품', 'stock shortage', 'sản phẩm thiếu tồn kho'), T('운송중 오더', 'orders in transit', 'đơn đang vận chuyển'), T('삼성 도착 현황', 'Samsung arrival status', 'tình trạng giao Samsung'), 'ORD-…', T('전체 현황', 'overall summary', 'tổng quan')];
  const stL = s => ({ 대기: T('대기', 'Waiting', 'Chờ'), 패킹완료: T('패킹완료', 'Packed', 'Đã đóng gói'), 배차완료: T('배차완료', 'Dispatched', 'Đã điều xe'), 운송중: T('운송중', 'In transit', 'Đang vận chuyển'), 도착완료: T('도착완료', 'Arrived', 'Đã đến'), 지연: T('지연', 'Delayed', 'Trễ') }[s] || s);
  const where = o => { const p = DC.position(o); if (p.state === 'at') return '📍 ' + DC.shortName(p.last.hub) + T(' 체류 중', ' (at hub)', ' (đang ở kho)'); if (p.state === 'out') { const ns = DC.nodes(o); return '🚚 ' + DC.shortName(p.last.hub) + ' → ' + DC.shortName(ns[p.idx + 1] || ''); } if (p.state === 'off') return '⚠ ' + DC.shortName(p.last.hub); return T('⏳ 출발 전', '⏳ Not departed', '⏳ Chưa xuất phát'); };
  const dest = o => { const n = DC.nodes(o); return n.length ? DC.shortName(n[n.length - 1]) : ''; };
  const link = (u, t) => `<a href="${u}">${E(t)}</a>`;
  const row = o => `<li><b>${link('map.html?order=' + encodeURIComponent(o.no), o.no)}</b> · ${E(o.customer)} → ${E(dest(o))} · ${E(stL(o.status))} · ${E(where(o))}</li>`;
  const list = (L, n) => L.length ? `<ul>${L.slice(0, n || 12).map(row).join('')}</ul>${L.length > (n || 12) ? `<div class="ag-more">… ${E(T('외', '+', '+'))} ${L.length - (n || 12)} ${E(T('건', 'more', 'đơn nữa'))}</div>` : ''}` : '';

  function answer(raw) {
    let q = String(raw || '').trim().toLowerCase(); if (!q) return null;
    const cq0 = cqMatch(q);      // 등록 질문은 별칭 치환 전의 원문으로 판정
    q = q.replace(/삼성전자|삼성/g, 'samsung').replace(/엘지디스플레이|엘지|엘쥐/g, 'lg').replace(/에스케이하이닉스|sk하이닉스|하이닉스/g, 'sk hynix');   // 영문 등록 고객명 대응
    const O = S.orders(), K = DC.kpi();
    // 0) 사용자가 등록한 질문
    if (cq0) return cqAnswer(cq0);
    // 1) 오더번호
    const byNo = O.find(o => q.includes(String(o.no).toLowerCase()));
    if (byNo) {
      const o = byNo, f = DC.forecast(o), li = DC.lateInfo(o);
      return { h: `${o.no} · ${o.customer}`, b: `<ul><li>${E(T('상태', 'Status', 'Trạng thái'))}: <b>${E(stL(o.status))}</b></li><li>${E(T('현재 위치', 'Position', 'Vị trí'))}: ${E(where(o))}</li><li>${E(T('도착지', 'Destination', 'Điểm đến'))}: ${E(dest(o))}</li>` +
        (f && f.eta ? `<li>${E(T('예상 도착', 'ETA', 'Dự kiến đến'))}: ${E(f.eta)}${f.delta > 0 ? ` (${E(T('표준 대비', 'vs standard', 'so với chuẩn'))} +${E(DC.fmtDur(f.delta))})` : ''}</li>` : '') +
        (li && li.cnt && li.late ? `<li style="color:#b91c1c">${E(T('지연 오더입니다', 'This order is late', 'Đơn này bị trễ'))}</li>` : '') + `</ul>` + link('map.html?order=' + encodeURIComponent(o.no), '🗺️ ' + T('위치추적에서 보기', 'View on map', 'Xem trên bản đồ')) };
    }
    // 1-2) 경영 질문 50선
    if (window.AQ && !byNo) { const en = AQ.entity(raw); if (en) return en; const m = AQ.match(raw); if (m) return AQ.run(m.it.id); }
    // 2) 고객명 (+ 도착/지연 등)
    const cu = [...new Set(O.map(o => o.customer).filter(Boolean))].find(c => q.includes(String(c).toLowerCase()) || String(c).toLowerCase().split(/[\s()]/).filter(w => w.length >= 2).some(w => q.includes(w)));
    if (cu) {
      let L = O.filter(o => o.customer === cu);
      if (has(q, KW.arrive) && !has(q, KW.late)) { /* 도착 현황: 전체 상태 분포 */ }
      if (has(q, KW.late)) L = L.filter(o => o.status === '지연' || DC.legs(o).some(l => l.over));
      const cnt = {}; O.filter(o => o.customer === cu).forEach(o => cnt[o.status] = (cnt[o.status] || 0) + 1);
      return { h: `${cu} ${E(T('현황', 'status', 'tình hình'))}`, b: `<div>${Object.keys(cnt).map(k => `${E(stL(k))} <b>${cnt[k]}</b>`).join(' · ')}</div>${list(L)}` + (L.length ? '' : `<div>${E(T('해당 오더가 없습니다.', 'No matching orders.', 'Không có đơn phù hợp.'))}</div>`) };
    }
    // 3) 주제
    if (has(q, KW.off)) { const L = S.alarms().filter(a => a.type === 'OFF_ROUTE'); return { h: T('비지정 이벤트', 'Off-route events', 'Sự kiện ngoài tuyến') + ` ${L.length}`, b: L.length ? `<ul>${L.slice(0, 12).map(a => `<li><b>${E(a.orderNo)}</b> · ${E(a.hub)} ${E(a.event)}</li>`).join('')}</ul>` : E(T('없습니다.', 'None.', 'Không có.')) }; }
    if (has(q, KW.stock)) { const L = DC.stockShort ? DC.stockShort() : []; return { h: T('재고 부족 제품', 'Stock shortage', 'Thiếu tồn kho') + ` ${L.length}`, b: L.length ? `<ul>${L.map(x => `<li><b>${E(x.name)}</b> · ${E(T('현재고', 'on hand', 'tồn'))} ${x.left} · ${E(T('필요', 'need', 'cần'))} ${x.need} · <span style="color:#b91c1c">${E(T('부족', 'short', 'thiếu'))} ${x.short}</span></li>`).join('')}</ul>` + link('packing.html', '📦 ' + T('창고입고로 이동', 'Go to warehouse receipt', 'Tới nhập kho')) : E(T('재고가 부족한 제품이 없습니다.', 'No product is short.', 'Không có sản phẩm thiếu.')) }; }
    if (has(q, KW.scan)) { const L = DC.scanGaps().map(g => g.o); return { h: T('스캔 누락 의심 오더', 'Suspected scan gaps', 'Đơn nghi thiếu quét') + ` ${L.length}`, b: L.length ? list(L) : E(T('없습니다.', 'None.', 'Không có.')) }; }
    if (has(q, KW.late)) { const L = O.filter(o => o.status === '지연' || DC.legs(o).some(l => l.over && o.status !== '도착완료')); return { h: T('지연 오더', 'Late orders', 'Đơn trễ') + ` ${L.length}`, b: L.length ? list(L) : E(T('지연 오더가 없습니다.', 'No late orders.', 'Không có đơn trễ.')) }; }
    if (has(q, KW.move)) { const L = O.filter(o => o.status === '운송중'); return { h: T('운송중 오더', 'Orders in transit', 'Đơn đang vận chuyển') + ` ${L.length}`, b: L.length ? list(L) : E(T('없습니다.', 'None.', 'Không có.')) }; }
    if (has(q, KW.arrive)) { const L = O.filter(o => o.status === '도착완료'); return { h: T('도착완료 오더', 'Arrived orders', 'Đơn đã đến') + ` ${L.length}`, b: list(L) }; }
    if (has(q, KW.pack)) { const L = O.filter(o => o.status === '대기'); return { h: T('패킹 전(대기) 오더', 'Orders awaiting packing', 'Đơn chờ đóng gói') + ` ${L.length}`, b: list(L) + link('packing.html', '📦 ' + T('패킹으로 이동', 'Go to Packing', 'Tới Packing')) }; }
    if (has(q, KW.disp)) { const L = O.filter(o => o.status === '패킹완료'); return { h: T('배차 대기 오더', 'Orders awaiting dispatch', 'Đơn chờ điều xe') + ` ${L.length}`, b: list(L) + link('dispatch.html', '🚛 ' + T('배차로 이동', 'Go to Dispatch', 'Tới điều xe')) }; }
    if (has(q, KW.dir)) { const L = S.directives().filter(d => d.status !== '완료'); return { h: T('미완료 지시', 'Open directives', 'Chỉ thị chưa xong') + ` ${L.length}`, b: L.length ? `<ul>${L.slice(0, 12).map(d => `<li><b>${E(d.id)}</b> · ${E(d.status)} · ${E(d.to)} · ${E(d.text)}</li>`).join('')}</ul>` : E(T('없습니다.', 'None.', 'Không có.')) }; }
    if (has(q, KW.ev)) { const a = DC.anchorDate(), n = S.events().filter(e => (e.event === 'IN' || e.event === 'OUT') && e.time.slice(0, 10) === a); return { h: `${a} ` + T('이벤트', 'events', 'sự kiện') + ` ${n.length}`, b: `IN <b>${n.filter(e => e.event === 'IN').length}</b> · OUT <b>${n.filter(e => e.event === 'OUT').length}</b>` }; }
    if (has(q, KW.sum)) {
      const c = {}; O.forEach(o => c[o.status] = (c[o.status] || 0) + 1);
      return { h: T('전체 현황', 'Overall summary', 'Tổng quan') + ` · ${O.length}`, b: Object.keys(c).map(k => `${E(stL(k))} <b>${c[k]}</b>`).join(' · ') + `<br>${E(T('조치 필요', 'Actions needed', 'Cần xử lý'))} <b>${DC.actions().length}</b> · ${E(T('스캔 누락', 'Scan gaps', 'Thiếu quét'))} <b>${K.scanMiss}</b> · ${E(T('재고 부족', 'Stock short', 'Thiếu tồn kho'))} <b>${K.stockShort}</b>` };
    }
    return null;
  }

  const TONE = { g: '녹', y: '황', r: '적', n: '회색' };
  function render(r) {
    const ring = r.tone && r.tone !== 'n' ? r.tone : 'n', dash = r.hyp ? '' : '';
    const sec = (ic, t, x) => `<div class="ag-sec"><span class="ag-sic">${ic}</span><div><b>${E(t)}</b> ${x}</div></div>`;
    let h = `<div class="ag-ans"><div class="ag-ai">${ico(56, { ring })}</div><div class="ag-bd">` +
      (r.q ? `<div class="ag-qt">${r.q.id > 0 ? 'Q' + r.q.id + '. ' : ''}${E(window.AQ.text(r.q))}</div>` : '') +
      `<div class="ag-h">${E(r.h)}</div>` +
      (r.basis ? `<div class="ag-basis">${E(T('판정 근거', 'Basis', 'Căn cứ'))}: ${E(r.basis)}</div>` : '') +
      `<div>${r.b}</div>`;
    if (r.hyp) h += `<div class="ag-sec"><span class="ag-sic">${ico(30, { ring: 'n', line: 'dash' })}</span><div><b>${E(T('원인 후보(가설)', 'Possible causes (hypothesis)', 'Nguyên nhân có thể (giả thuyết)'))}</b> ${E(r.hyp)}</div></div>`;
    if (r.act) h += `<div class="ag-sec"><span class="ag-sic">➡️</span><div><b>${E(T('권장 조치', 'Recommended action', 'Hành động đề xuất'))}</b> ${E(r.act)}</div></div>`;
    if (r.lim) h += `<div class="ag-sec"><span class="ag-sic">ℹ️</span><div><b>${E(T('한계', 'Limits', 'Giới hạn'))}</b> ${E(r.lim)}</div></div>`;
    if (r.go) h += `<div style="margin-top:6px"><a href="${r.go[0]}">▶ ${E(r.go[1])}</a></div>`;
    return h + `<div class="ag-src">${E(T('※ 시스템에 저장된 데이터의 계산값입니다. 실행이 필요하면 아래 조치 목록의 [추천 조치 실행]에서 승인하세요.', '※ Values computed from data stored in this system. To act, approve in the action list below.', '※ Giá trị tính từ dữ liệu trong hệ thống. Cần xử lý, hãy phê duyệt ở danh sách bên dưới.'))}<br>${E(T('K1봇 표시: 전등 황색 = 외부 연결 없이 키워드 모드 · 띠 실선 = 사실(계산값) · 띠 녹/황/적 = 확정된 판정 기준 결과 · 띠 회색 = 판정 기준 없음', 'K1Bot: amber lamp = keyword mode · solid band = fact · green/amber/red band = result by agreed criteria · grey band = no criteria', 'K1Bot: đèn vàng = chế độ từ khóa · vòng liền = sự thật · xanh/vàng/đỏ = theo tiêu chí đã chốt · xám = chưa có tiêu chí'))}</div></div></div>`;
  }
  // ── K1봇 보조창: 좌측 = 질문 이력, 우측 = 답변, 하단 = 질문 입력 (이동·크기 조절) ──
  let LOG = [], SEL = 0;
  function pop() {
    let w = document.getElementById('ag-pop');
    if (!w) {
      w = document.createElement('div'); w.id = 'ag-pop'; w.className = 'ag-pop';
      w.innerHTML = `<div class="ag-pop-hd" id="ag-pop-hd">${ico(30)}<b>K1봇 ${E(T('질문·답변', 'Q&A', 'Hỏi đáp'))}</b><span class="ag-pop-sp"></span><button type="button" class="btn btn-ghost" onclick="AG.list50()">📋 ${E(T('경영 질문 50', 'Executive Q 50', '50 câu hỏi'))}</button><button type="button" class="btn btn-ghost" onclick="AG.clearLog()">${E(T('지우기', 'Clear', 'Xóa'))}</button><button type="button" class="btn btn-ghost" onclick="AG.closePop()">✕</button></div>` +
        `<div class="ag-pf"><input id="ag-pq" placeholder="${E(T('여기에 질문을 입력하고 Enter', 'Type a question and press Enter', 'Nhập câu hỏi rồi nhấn Enter'))}" onkeydown="if(event.key==='Enter')AG.ask('ag-pq')"><button type="button" class="btn btn-primary" onclick="AG.ask('ag-pq')">${E(T('질문', 'Ask', 'Hỏi'))}</button></div>` +
        `${window.AGV ? AGV.bar() : ''}` +
        `<div class="ag-pop-main"><div class="ag-pl" id="ag-pl"></div><div class="ag-pop-bd" id="ag-a"></div></div>`;
      document.body.appendChild(w);
      try { const g = JSON.parse(localStorage.getItem('lmts_agpop') || 'null'); if (g && innerWidth > 900) { w.style.left = Math.max(0, Math.min(g.x, innerWidth - 120)) + 'px'; w.style.top = Math.max(0, Math.min(g.y, innerHeight - 60)) + 'px'; w.style.right = 'auto'; if (g.w) { w.style.width = g.w + 'px'; w.style.height = g.h + 'px'; } } } catch (e) { }
      const hd = w.querySelector('#ag-pop-hd'); let d = null;
      hd.addEventListener('pointerdown', e => { if (innerWidth <= 900 || e.target.closest('button')) return; const r = w.getBoundingClientRect(); d = { dx: e.clientX - r.left, dy: e.clientY - r.top }; hd.setPointerCapture(e.pointerId); });
      hd.addEventListener('pointermove', e => { if (!d) return; w.style.left = Math.max(0, Math.min(e.clientX - d.dx, innerWidth - 80)) + 'px'; w.style.top = Math.max(0, Math.min(e.clientY - d.dy, innerHeight - 40)) + 'px'; w.style.right = 'auto'; });
      const save = () => { try { const r = w.getBoundingClientRect(); localStorage.setItem('lmts_agpop', JSON.stringify({ x: r.left, y: r.top, w: r.width, h: r.height })); } catch (e) { } };
      hd.addEventListener('pointerup', () => { if (d) { d = null; save(); } }); w.addEventListener('mouseup', save);
      paint();
    }
    w.style.display = 'flex'; document.body.classList.add('ag-open'); return w;
  }
  function paint() {
    const l = document.getElementById('ag-pl'), a = document.getElementById('ag-a'); if (!l || !a) return;
    l.innerHTML = LOG.length ? LOG.map((x, i) => `<button type="button" class="ag-pli${i === SEL ? ' on' : ''}" onclick="AG.sel(${i})"><span>${LOG.length - i}</span>${E(x.q)}</button>`).join('') : `<div class="ag-pe">${E(T('질문 이력이 여기에 쌓입니다.', 'Your questions appear here.', 'Câu hỏi sẽ hiện ở đây.'))}</div>`;
    a.innerHTML = LOG.length ? (window.AGV && AGV.TTS ? `<div class="agv-rd"><button type="button" class="btn btn-ghost" onclick="AG.readSel()">🔊 ${E(T('이 답변 읽어주기', 'Read this answer', 'Đọc câu trả lời'))}</button></div>` : '') + LOG[SEL].html : `<div class="ag-pe">${E(T('아래 입력칸에 질문하세요. 예: 지연 오더 · 정시납품율 · 병목 구간', 'Ask below. e.g. late orders · on-time rate · bottleneck', 'Hãy hỏi bên dưới. vd: đơn trễ · giao đúng hạn · nút thắt'))}</div>`;
    a.scrollTop = 0;
  }
  function put(html, q, sp) {
    q = String(q || '').trim() || '-';
    const i = LOG.findIndex(x => x.q === q); if (i >= 0) LOG.splice(i, 1);     // 같은 질문은 한 줄만 유지(최신 답으로 교체)
    LOG.unshift({ q, html, sp: sp || '' }); LOG = LOG.slice(0, 30); SEL = 0; pop(); paint();
  }
  function askText(t) { const m = document.getElementById('aq50-modal'); if (m) m.remove(); const i = document.getElementById('ag-pq') || document.getElementById('ag-q'); if (!i) return; i.value = t; ask(i.id); }
  function readSel() { if (window.AGV && LOG[SEL]) AGV.speak(LOG[SEL].sp); }
  function micMain() { openPop(); if (window.AGV) AGV.micAsk(); }
  function sel(i) { SEL = i; paint(); }
  function openPop() { pop(); const q = document.getElementById('ag-pq'); if (q) q.focus(); }
  function closePop() { const w = document.getElementById('ag-pop'); if (w) w.style.display = 'none'; document.body.classList.remove('ag-open'); }
  function clearLog() { LOG = []; SEL = 0; paint(); }
  function askQ(id) { const r = AQ.run(id), inp = document.getElementById('ag-q'); const m = document.getElementById('aq50-modal'); if (m) m.remove(); if (!r) return; if (inp) inp.value = AQ.text(r.q); const sp = window.AGV ? AGV.speechOf(r) : ''; put(render(r), AQ.text(r.q), sp); if (window.AGV && sp && AGV.isAuto()) AGV.speak(sp); }
  function list50() {
    let body = ''; AQ.groups.forEach((g, gi) => { const L = AQ.items.filter(x => x.g === gi); body += `<div class="ag-g50"><b>${E(g[0])}</b> (${L.length})</div>` + L.map(x => `<button type="button" class="ag-q50" onclick="AG.askQ(${x.id})"><span>Q${x.id}</span> ${E(AQ.text(x))}</button>`).join(''); });
    if (AQ.patterns) { const P = AQ.patterns(); if (P.length) body += `<div class="ag-g50"><b>${E(T('H. 이름을 넣어 묻는 질문 (거점·제품·차량·기사) — 예시', 'H. Ask with a name (hub · product · vehicle · driver) — examples', 'H. Hỏi kèm tên (hub · sản phẩm · xe · tài xế) — ví dụ'))}</b></div>` + P.map(x => `<button type="button" class="ag-q50" onclick="AG.askText(this.dataset.q)" data-q="${E(x)}"><span>▶</span> ${E(x)}</button>`).join('') + `<div class="ag-src">${E(T('거점·제품·차량·기사 이름은 기준정보에 등록된 이름 그대로, 뒤에 "가고 있는 / 있는 / 거쳐간"을 붙이면 상태별로 답합니다.', 'Use names as registered in master data; add "heading to / at / passed" to narrow.', 'Dùng tên như trong danh mục; thêm "đang đến / đang ở / đã qua" để lọc.'))}</div>`; }
    mdl('aq50-modal', `<div class="modal-title">📋 ${E(T('경영자 질문 50', 'Executive questions (50)', '50 câu hỏi quản trị'))} <button class="btn btn-ghost" style="float:right" onclick="document.getElementById('aq50-modal').remove()">✕</button></div><div class="ag-src" style="margin-bottom:8px">${E(T('출하 시작 → 고객사 창고 도착까지. 누르면 K1봇이 시스템 데이터로 바로 답합니다.', 'From shipment start to customer warehouse. Click to get an answer from system data.', 'Từ lúc xuất hàng đến kho khách hàng. Bấm để nhận câu trả lời từ dữ liệu.'))}</div>${body}`);
  }
  function ask(id, voice) {
    const inp = document.getElementById(id || 'ag-q'); if (!inp) return;
    const raw = inp.value.trim(); if (!raw) { openPop(); return; }
    const r = answer(raw);
    const html = r ? render(r)
      : `<div class="ag-ans"><div class="ag-ai">${ico(56)}</div><div class="ag-bd"><div class="ag-h">${E(T('모르겠습니다.', "I don't know.", 'Tôi không biết.'))}</div><div>${E(T('이해하지 못한 질문입니다. 추측하지 않고 시스템 데이터로 확인되는 것만 답합니다. 예시 질문:', "I couldn't understand that, and I don't guess. I only answer what the system data shows. Examples:", 'Tôi không hiểu câu hỏi và không đoán. Chỉ trả lời những gì dữ liệu hệ thống cho thấy. Ví dụ:'))}</div><div class="ag-ex">${chips()}</div><div class="ag-src">${E(T('※ 이 질문은 [질문 관리]의 미답 기록에 남았습니다. 자주 쓰는 질문이면 [질문 등록]으로 추가할 수 있습니다.', '※ This question was saved to the unanswered log in [Manage]. You can add it with [Register question].', '※ Câu hỏi đã lưu vào nhật ký chưa trả lời ở [Quản lý]. Có thể thêm bằng [Đăng ký câu hỏi].'))}</div></div></div>`;
    const sp = window.AGV ? (r ? AGV.speechOf(r) : T('모르겠습니다. 이해하지 못한 질문입니다. 추측하지 않고 시스템 데이터로 확인되는 것만 답합니다.', "I don't know. I could not understand that question.", 'Tôi không biết. Tôi không hiểu câu hỏi này.')) : '';
    put(html, raw, sp);
    if (window.AGV && sp && (voice || AGV.isAuto())) AGV.speak(sp);
    if (id === 'ag-pq') inp.value = '';
    if (!r) { logMiss(raw); refresh(); }
  }
  function ex(b) { const i = document.getElementById('ag-q'); i.value = b.textContent.replace(/^⭐\s*/, ''); ask(); }
  // ── 질문 등록 · 관리 · 미답 기록 ──────────────────────────
  const normQ = x => String(x == null ? '' : x).trim().toLowerCase().replace(/\s+/g, ' ');
  const CQ = () => S.agentQs(), MISS = () => S.agentMiss();
  const STS = [['', '전체', 'Any', 'Tất cả'], ['진행중', '진행중(도착 전 전체)', 'Active (not arrived)', 'Đang xử lý (chưa đến)'], ['대기', '대기', 'Waiting', 'Chờ'], ['패킹완료', '패킹완료', 'Packed', 'Đã đóng gói'], ['배차완료', '배차완료', 'Dispatched', 'Đã điều xe'], ['운송중', '운송중', 'In transit', 'Đang vận chuyển'], ['도착완료', '도착완료', 'Arrived', 'Đã đến'], ['late', '지연(지연·표준시간 초과)', 'Late', 'Trễ']];
  const PDS = [['', '전체 기간', 'All time', 'Mọi thời gian'], ['day', '기준일', 'Anchor day', 'Ngày chuẩn'], ['week', '최근 7일(기준일까지)', 'Last 7 days', '7 ngày gần nhất'], ['month', '기준일이 속한 달', 'Anchor month', 'Tháng của ngày chuẩn']];
  const lbl = a => T(a[1], a[2], a[3]);
  const fd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function filt(c) {
    const k = c.cond || {}, a = DC.anchorDate(); let L = S.orders();
    if (k.customer) L = L.filter(o => o.customer === k.customer);
    if (k.product) L = L.filter(o => ordItems(o).some(i => i.product === k.product));
    if (k.status === '진행중') L = L.filter(o => o.status !== '도착완료');
    else if (k.status === 'late') L = L.filter(o => o.status === '지연' || (o.status !== '도착완료' && DC.legs(o).some(l => l.over)));
    else if (k.status) L = L.filter(o => o.status === k.status);
    if (k.period) {
      const d = o => String(o.date || '').slice(0, 10), t = new Date(a + 'T00:00:00');
      if (k.period === 'day') L = L.filter(o => d(o) === a);
      else if (k.period === 'week') { const s0 = new Date(t); s0.setDate(s0.getDate() - 6); const s1 = fd(s0); L = L.filter(o => d(o) >= s1 && d(o) <= a); }
      else if (k.period === 'month') L = L.filter(o => d(o).slice(0, 7) === a.slice(0, 7));
    }
    return L;
  }
  const condTx = c => { const k = c.cond || {}, r = []; if (k.customer) r.push(k.customer); if (k.product) r.push(k.product); if (k.status) r.push(lbl(STS.find(x => x[0] === k.status) || ['', k.status, k.status, k.status])); if (k.period) r.push(lbl(PDS.find(x => x[0] === k.period))); return r.join(' · '); };
  const nameOf = c => { const l = LN(); return (l === 'en' && c.en) || (l === 'vi' && c.vi) || c.ko; };
  function cqMatch(q) {
    const n = normQ(q); let best = null, bl = 0;
    CQ().forEach(c => [c.ko, c.en, c.vi].forEach(p => { const m = normQ(p); if (m.length >= 2 && n.includes(m) && m.length > bl) { best = c; bl = m.length; } }));
    return best;
  }
  function cqAnswer(c) { const L = filt(c); return { h: `${nameOf(c)} · ${L.length}`, b: `<div style="color:#6b7280;font-size:13px">${E(condTx(c))}</div>` + (L.length ? list(L) : E(T('해당 오더가 없습니다.', 'No matching orders.', 'Không có đơn phù hợp.'))) }; }
  function logMiss(raw) {
    const n = normQ(raw); if (n.length < 2) return;
    const L = MISS().slice(), r = L.find(x => x.q === n), t = now();
    if (r) { r.count = (r.count || 1) + 1; r.last = t; } else { L.unshift({ q: n, raw: String(raw).trim().slice(0, 100), count: 1, first: t, last: t, lang: LN() }); if (L.length > 100) L.length = 100; }
    S.set('agentMiss', L);
  }
  function chips() {
    const base = EXAMPLES().filter(e => e !== 'ORD-…');
    return base.map(e => `<button type="button" class="btn btn-ghost ag-chip" onclick="AG.ex(this)">${E(e)}</button>`).join('') +
      CQ().map(c => `<button type="button" class="btn btn-ghost ag-chip ag-cq" title="${E(T('등록한 질문', 'Registered question', 'Câu hỏi đã đăng ký'))}" onclick="AG.ex(this)">⭐ ${E(nameOf(c))}</button>`).join('');
  }
  const mdl = (id, html) => { let m = document.getElementById(id); if (m) m.remove(); m = document.createElement('div'); m.id = id; m.className = 'modal-bg'; m.innerHTML = `<div class="modal" style="max-width:680px;width:94vw;max-height:88vh;overflow:auto">${html}</div>`; document.body.appendChild(m); m.addEventListener('mousedown', ev => { m._d = ev.target === m; }); m.addEventListener('click', ev => { if (m._d && ev.target === m) m.remove(); }); return m; };
  const fld = (l, h) => `<label style="font-weight:700;font-size:13px;color:#111;display:block;margin-top:8px">${l}</label>${h}`;
  const IN = 'style="width:100%;padding:8px;border:1.5px solid #9ca3af;border-radius:6px;font-size:14px"';
  function reg(pre) {
    let who = ''; try { who = localStorage.getItem('lmts-handler') || ''; } catch (e) {}
    const cu = S.customers().map(c => c.name).filter(Boolean), pr = S.products().map(p => p.name).filter(Boolean);
    const opt = (arr, v) => arr.map(x => `<option value="${E(x)}"${x === v ? ' selected' : ''}>${E(x)}</option>`).join('');
    const m = mdl('aq-modal', `<div class="modal-title">➕ ${E(T('질문 등록', 'Register a question', 'Đăng ký câu hỏi'))} <button class="btn btn-ghost" style="float:right" onclick="document.getElementById('aq-modal').remove()">✕</button></div>` +
      `<div style="background:#f4f6f8;border:1.5px solid #9ca3af;border-radius:8px;padding:8px 10px;font-size:13px;line-height:1.6">${E(T('질문 문구와 조회 조건을 정하면, 그 문구가 포함된 질문에 시스템 계산값(오더 목록)으로 답합니다. 문구는 한국어·영어·베트남어를 모두 등록할 수 있습니다.', 'Set a phrase and filter; any question containing the phrase is answered from system data (order list). You can register Korean, English and Vietnamese phrases.', 'Đặt cụm từ và điều kiện; câu hỏi chứa cụm từ sẽ được trả lời bằng dữ liệu hệ thống (danh sách đơn). Có thể đăng ký cả Hàn, Anh, Việt.'))}</div>` +
      fld(T('질문 문구 (한국어) *', 'Phrase (Korean) *', 'Cụm từ (tiếng Hàn) *'), `<input id="aq-ko" ${IN} value="${E(pre || '')}" placeholder="${E(T('예: 이번 주 삼성 출하', 'e.g. 이번 주 삼성 출하', 'vd: 이번 주 삼성 출하'))}">`) +
      fld(T('English 문구 (선택)', 'English phrase (optional)', 'Cụm từ tiếng Anh (tùy chọn)'), `<input id="aq-en" ${IN} placeholder="this week Samsung shipments">`) +
      fld(T('Tiếng Việt 문구 (선택)', 'Vietnamese phrase (optional)', 'Cụm từ tiếng Việt (tùy chọn)'), `<input id="aq-vi" ${IN} placeholder="xuất hàng Samsung tuần này">`) +
      `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">` +
      `<div>${fld(T('고객사', 'Customer', 'Khách hàng'), `<select id="aq-cu" ${IN}><option value="">${E(T('전체', 'Any', 'Tất cả'))}</option>${opt(cu)}</select>`)}</div>` +
      `<div>${fld(T('제품', 'Product', 'Sản phẩm'), `<select id="aq-pr" ${IN}><option value="">${E(T('전체', 'Any', 'Tất cả'))}</option>${opt(pr)}</select>`)}</div>` +
      `<div>${fld(T('오더 상태', 'Order status', 'Trạng thái'), `<select id="aq-st" ${IN}>${STS.map(x => `<option value="${x[0]}">${E(lbl(x))}</option>`).join('')}</select>`)}</div>` +
      `<div>${fld(T('출하예정일 기간', 'Ship-date period', 'Kỳ ngày xuất'), `<select id="aq-pd" ${IN}>${PDS.map(x => `<option value="${x[0]}">${E(lbl(x))}</option>`).join('')}</select>`)}</div></div>` +
      fld(T('등록자 *', 'Registered by *', 'Người đăng ký *'), `<input id="aq-by" ${IN} value="${E(who)}">`) +
      `<div id="aq-err" style="color:#c0392b;font-weight:700;font-size:13px;min-height:18px;margin-top:6px"></div>` +
      `<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn btn-ghost" onclick="document.getElementById('aq-modal').remove()">${E(T('닫기', 'Close', 'Đóng'))}</button><button class="btn btn-primary" id="aq-ok">${E(T('등록', 'Register', 'Đăng ký'))}</button></div>`);
    const v = i => m.querySelector('#' + i).value.trim(), err = t => { m.querySelector('#aq-err').textContent = '⚠ ' + t; };
    m.querySelector('#aq-ok').onclick = () => {
      const ko = v('aq-ko'), en = v('aq-en'), vi = v('aq-vi'), by = v('aq-by'), cond = { customer: v('aq-cu'), product: v('aq-pr'), status: v('aq-st'), period: v('aq-pd') };
      if (normQ(ko).length < 2) return err(T('질문 문구(한국어)를 2자 이상 입력하세요.', 'Enter the Korean phrase (2+ chars).', 'Nhập cụm từ tiếng Hàn (từ 2 ký tự).'));
      if (!cond.customer && !cond.product && !cond.status && !cond.period) return err(T('조회 조건을 하나 이상 선택하세요.', 'Choose at least one filter.', 'Chọn ít nhất một điều kiện.'));
      if (!by) return err(T('등록자를 입력하세요.', 'Enter your name.', 'Nhập tên người đăng ký.'));
      const dup = [ko, en, vi].filter(Boolean).find(p => CQ().some(c => [c.ko, c.en, c.vi].some(q => q && normQ(q) === normQ(p))));
      if (dup) return err(T('이미 등록된 문구입니다: ', 'Phrase already registered: ', 'Cụm từ đã đăng ký: ') + dup);
      try { localStorage.setItem('lmts-handler', by); } catch (e) {}
      const L = CQ().slice(), mx = L.reduce((a, c) => Math.max(a, parseInt(String(c.id || '').replace(/\D/g, ''), 10) || 0), 0);
      L.push({ id: 'AQ-' + String(mx + 1).padStart(3, '0'), ko, en, vi, cond, by, time: now() });
      S.set('agentQs', L);
      const ph = [ko, en, vi].filter(Boolean).map(normQ);      // 이 문구로 답할 수 있게 된 미답 기록은 정리
      S.set('agentMiss', MISS().filter(x => !ph.some(p => x.q.includes(p))));
      m.remove(); refresh(); if (document.getElementById('aqm-modal')) manage();
    };
  }
  function manage() {
    const Q = CQ(), M = MISS().slice().sort((a, b) => (b.count || 0) - (a.count || 0) || String(b.last).localeCompare(String(a.last)));
    const tb = (h, rows) => `<table class="tbl" style="width:100%;font-size:13px"><thead><tr>${h.map(x => `<th>${E(x)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
    mdl('aqm-modal', `<div class="modal-title">🛠 ${E(T('질문 관리', 'Manage questions', 'Quản lý câu hỏi'))} <button class="btn btn-ghost" style="float:right" onclick="document.getElementById('aqm-modal').remove()">✕</button></div>` +
      `<div style="font-weight:800;margin:6px 0">⭐ ${E(T('등록한 질문', 'Registered questions', 'Câu hỏi đã đăng ký'))} (${Q.length})</div>` +
      (Q.length ? tb([T('문구', 'Phrase', 'Cụm từ'), T('조건', 'Filter', 'Điều kiện'), T('등록자', 'By', 'Người ĐK'), ''], Q.map((c, i) => `<tr><td>${E([c.ko, c.en, c.vi].filter(Boolean).join(' / '))}</td><td>${E(condTx(c))}</td><td>${E(c.by)}<br><small>${E(String(c.time || '').slice(0, 10))}</small></td><td><button class="btn btn-ghost" onclick="AG.delQ(${i})">${E(T('삭제', 'Delete', 'Xóa'))}</button></td></tr>`).join('')) : `<div style="color:#6b7280">${E(T('아직 없습니다. [질문 등록]으로 추가하세요.', 'None yet. Add with [Register question].', 'Chưa có. Thêm bằng [Đăng ký câu hỏi].'))}</div>`) +
      `<div style="font-weight:800;margin:14px 0 6px">❓ ${E(T('답하지 못한 질문 기록', 'Unanswered question log', 'Nhật ký câu hỏi chưa trả lời'))} (${M.length}) <small style="font-weight:400;color:#6b7280">${E(T('— 많이 물어본 순', '— most asked first', '— hỏi nhiều nhất trước'))}</small></div>` +
      (M.length ? tb([T('질문', 'Question', 'Câu hỏi'), T('횟수', 'Count', 'Số lần'), T('최근', 'Last', 'Gần nhất'), ''], M.map((x, i) => `<tr><td>${E(x.raw || x.q)}</td><td style="text-align:center"><b>${x.count || 1}</b></td><td>${E(String(x.last || '').slice(5, 16))}</td><td style="white-space:nowrap"><button class="btn btn-primary" onclick="AG.regMiss(${i})">${E(T('질문 등록', 'Register', 'Đăng ký'))}</button> <button class="btn btn-ghost" onclick="AG.delMiss(${i})">${E(T('삭제', 'Delete', 'Xóa'))}</button></td></tr>`).join('')) + `<div style="text-align:right;margin-top:6px"><button class="btn btn-ghost" onclick="AG.clearMiss()">${E(T('기록 모두 삭제', 'Clear log', 'Xóa toàn bộ'))}</button></div>` : `<div style="color:#6b7280">${E(T('없습니다. "모르겠습니다"가 나온 질문이 여기에 자동으로 쌓입니다.', 'None. Questions answered with "I don\'t know" accumulate here automatically.', 'Chưa có. Câu hỏi "Tôi không biết" sẽ tự động được ghi ở đây.'))}</div>`) +
      `<div style="font-size:12px;color:#6b7280;margin-top:8px">${E(T('※ 자주 나오는 질문 중 조건 조합(고객·제품·상태·기간)으로 답할 수 없는 것은 개발 추가를 요청하세요.', '※ For frequent questions that filters cannot answer, request a development addition.', '※ Câu hỏi thường gặp mà bộ lọc không trả lời được, hãy yêu cầu phát triển thêm.'))}</div>`);
    if (window.LMTS_I18N && LN() !== 'ko') try { window.LMTS_I18N.set(LN()); } catch (e) {}
  }
  const sortedMiss = () => MISS().slice().sort((a, b) => (b.count || 0) - (a.count || 0) || String(b.last).localeCompare(String(a.last)));
  function delQ(i) { const L = CQ().slice(); const c = L[i]; if (!c || !confirm(T('이 질문을 삭제할까요?\n', 'Delete this question?\n', 'Xóa câu hỏi này?\n') + c.ko)) return; L.splice(i, 1); S.set('agentQs', L); refresh(); manage(); }
  function regMiss(i) { const x = sortedMiss()[i]; if (x) reg(x.raw || x.q); }
  function delMiss(i) { const x = sortedMiss()[i]; if (!x) return; S.set('agentMiss', MISS().filter(y => y.q !== x.q)); refresh(); manage(); }
  function clearMiss() { if (!confirm(T('미답 기록을 모두 삭제할까요?', 'Clear the whole unanswered log?', 'Xóa toàn bộ nhật ký?'))) return; S.set('agentMiss', []); refresh(); manage(); }
  function refresh() { const w = document.getElementById('ag-wrap'), i = document.getElementById('ag-q'), a = document.getElementById('ag-a'); if (!w || !i) return; const v = i.value; w.innerHTML = bar(); document.getElementById('ag-q').value = v; }
  function bar() {
    return `<div class="ag-bar"><span class="ag-ic" title="${E(T('K1봇 — 외부 연결 없이 시스템 데이터로만 답합니다(키워드 모드)', 'K1Bot — answers from system data only, no external link (keyword mode)', 'K1Bot — chỉ trả lời từ dữ liệu hệ thống, không kết nối ngoài (chế độ từ khóa)'))}">${ico(40)}</span><b class="ag-nm">K1봇</b><input id="ag-q" placeholder="${E(T('무엇이든 물어보세요 — 예: 지연 오더 · 삼성 도착 현황 · 재고 부족 제품 · ORD-…', 'Ask anything — e.g. late orders · Samsung arrival status · stock shortage · ORD-…', 'Hỏi bất kỳ điều gì — vd: đơn trễ · tình trạng giao Samsung · thiếu tồn kho · ORD-…'))}" onkeydown="if(event.key==='Enter')AG.ask()">` +
      `${window.AGV && AGV.SR ? `<button type="button" class="btn btn-ghost agv-mic" onclick="AG.micMain()" title="${E(T('음성으로 질문', 'Ask by voice', 'Hỏi bằng giọng nói'))}">🎤</button>` : ''}<button type="button" class="btn btn-primary" onclick="AG.ask()">${E(T('질문', 'Ask', 'Hỏi'))}</button></div>` +
      `<div class="ag-chips">${chips()}<span class="ag-tools"><button type="button" class="btn btn-ghost" onclick="AG.list50()">📋 ${E(T('경영 질문 50', 'Executive Q 50', '50 câu hỏi'))}</button><button type="button" class="btn btn-ghost" onclick="AG.reg()">➕ ${E(T('질문 등록', 'Register question', 'Đăng ký câu hỏi'))}</button><button type="button" class="btn btn-ghost" onclick="AG.manage()">🛠 ${E(T('질문 관리', 'Manage', 'Quản lý'))}${MISS().length ? ` <b class="ag-miss">${MISS().length}</b>` : ''}</button></span></div>`;
  }
  window.AG = { readSel, micMain, askText, sel, openPop, closePop, clearLog, put, askQ, list50, reg, manage, delQ, regMiss, delMiss, clearMiss, refresh, setList: L => { LIST = L; }, btn, run, ask, ex, bar, answer, plan };
})();
