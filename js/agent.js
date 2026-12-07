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
    return `<div class="ag-box"><div class="ag-hd">🤖 ${E(T('에이전트 추천', 'Agent proposal', 'Đề xuất của tác tử'))}</div>` +
      `<div class="ag-tx">→ <b>${E(p.to)}</b> · ${E(p.priority)} · ${E(p.text)}</div>` +
      `<button type="button" class="btn btn-primary ag-btn" onclick="AG.run(${i})">${E(T('추천 조치 실행', 'Run proposed action', 'Thực hiện đề xuất'))}</button></div>`;
  }

  function run(i) {
    const x = LIST[i]; if (!x) return;
    const p = plan(x);
    const info = `<b>${E(x.t)}</b><br>${E(T('사실', 'Fact', 'Sự kiện'))}: ${E(x.fact)}<br>${E(T('지시 대상', 'To', 'Gửi tới'))}: <b>${E(p.to)}</b> · ${E(p.priority)}<br>${E(T('지시 내용', 'Instruction', 'Nội dung'))}: ${E(p.text)}<br>` +
      `<span style="color:#b91c1c">${E(T('승인하면 지시가 등록되고 이력이 남습니다. 지시는 접수 → 처리중 → 완료로 관리됩니다.', 'Approving registers the instruction and keeps a history. It is tracked as Received → In progress → Done.', 'Phê duyệt sẽ ghi chỉ thị và lưu lịch sử. Chỉ thị theo dõi: Tiếp nhận → Đang xử lý → Hoàn tất.'))}</span>`;
    askReason({
      title: '🤖 ' + T('추천 조치 승인', 'Approve proposed action', 'Phê duyệt đề xuất'), info,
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
    q = q.replace(/삼성전자|삼성/g, 'samsung').replace(/엘지디스플레이|엘지|엘쥐/g, 'lg').replace(/에스케이하이닉스|sk하이닉스|하이닉스/g, 'sk hynix');   // 영문 등록 고객명 대응
    const O = S.orders(), K = DC.kpi();
    // 1) 오더번호
    const byNo = O.find(o => q.includes(String(o.no).toLowerCase()));
    if (byNo) {
      const o = byNo, f = DC.forecast(o), li = DC.lateInfo(o);
      return { h: `${o.no} · ${o.customer}`, b: `<ul><li>${E(T('상태', 'Status', 'Trạng thái'))}: <b>${E(stL(o.status))}</b></li><li>${E(T('현재 위치', 'Position', 'Vị trí'))}: ${E(where(o))}</li><li>${E(T('도착지', 'Destination', 'Điểm đến'))}: ${E(dest(o))}</li>` +
        (f && f.eta ? `<li>${E(T('예상 도착', 'ETA', 'Dự kiến đến'))}: ${E(f.eta)}${f.delta > 0 ? ` (${E(T('표준 대비', 'vs standard', 'so với chuẩn'))} +${E(DC.fmtDur(f.delta))})` : ''}</li>` : '') +
        (li && li.cnt && li.late ? `<li style="color:#b91c1c">${E(T('지연 오더입니다', 'This order is late', 'Đơn này bị trễ'))}</li>` : '') + `</ul>` + link('map.html?order=' + encodeURIComponent(o.no), '🗺️ ' + T('위치추적에서 보기', 'View on map', 'Xem trên bản đồ')) };
    }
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

  function ask() {
    const inp = document.getElementById('ag-q'), out = document.getElementById('ag-a'); if (!inp || !out) return;
    const r = answer(inp.value);
    if (!inp.value.trim()) { out.innerHTML = ''; return; }
    out.innerHTML = r ? `<div class="ag-ans"><div class="ag-h">🤖 ${E(r.h)}</div><div>${r.b}</div><div class="ag-src">${E(T('※ 시스템에 저장된 데이터의 계산값입니다. 실행이 필요하면 아래 조치 목록의 [추천 조치 실행]에서 승인하세요.', '※ Values computed from data stored in this system. To act, approve in the action list below.', '※ Giá trị tính từ dữ liệu trong hệ thống. Cần xử lý, hãy phê duyệt ở danh sách bên dưới.'))}</div></div>`
      : `<div class="ag-ans"><div class="ag-h">🤖 ${E(T('모르겠습니다.', "I don't know.", 'Tôi không biết.'))}</div><div>${E(T('이해하지 못한 질문입니다. 추측하지 않고 시스템 데이터로 확인되는 것만 답합니다. 예시 질문:', "I couldn't understand that, and I don't guess. I only answer what the system data shows. Examples:", 'Tôi không hiểu câu hỏi và không đoán. Chỉ trả lời những gì dữ liệu hệ thống cho thấy. Ví dụ:'))}</div><div class="ag-ex">${EXAMPLES().map(e => `<button type="button" class="btn btn-ghost" onclick="AG.ex(this)">${E(e)}</button>`).join('')}</div></div>`;
    if (window.i18nApply) try { window.i18nApply(); } catch (e) {}
  }
  function ex(b) { const i = document.getElementById('ag-q'); i.value = b.textContent; ask(); }
  function bar() {
    return `<div class="ag-bar"><span class="ag-ic">🤖</span><input id="ag-q" placeholder="${E(T('무엇이든 물어보세요 — 예: 지연 오더 · 삼성 도착 현황 · 재고 부족 제품 · ORD-…', 'Ask anything — e.g. late orders · Samsung arrival status · stock shortage · ORD-…', 'Hỏi bất kỳ điều gì — vd: đơn trễ · tình trạng giao Samsung · thiếu tồn kho · ORD-…'))}" onkeydown="if(event.key==='Enter')AG.ask()">` +
      `<button type="button" class="btn btn-primary" onclick="AG.ask()">${E(T('질문', 'Ask', 'Hỏi'))}</button></div><div id="ag-a"></div>`;
  }
  window.AG = { setList: L => { LIST = L; }, btn, run, ask, ex, bar, answer, plan };
})();
