/* LMTS K1봇 — 경영자 질문 50선 (출하 시작 → 고객사 창고 도착)
 *  각 질문은 "필요 데이터 → 산출식 → 판정 → 답변"으로 모델링되어 있고, 수치는 시스템에 저장된 데이터(S)와 계산 모듈(DC)로만 산출한다.
 *  외부 AI 서비스(API) 호출 없음. 답변 구성: 결론(사실) → 원인 후보(가설) → 권장 조치 → 한계, 결론 아래 판정 근거 한 줄.
 *  결과 상태(띠): 사용자와 확정된 기준(지연=계획 도착 1초 초과, 시스템 설정 CFG)이 있는 질문만 녹·황·적, 나머지는 회색(기준 없음). */
(function () {
  'use strict';
  const E = s => DC.esc(s == null ? '' : s);
  const LN = () => { try { return localStorage.getItem('lmts_lang') || 'ko'; } catch (e) { return 'ko'; } };
  const T = (ko, en, vi) => { const l = LN(); return l === 'en' ? en : l === 'vi' ? vi : ko; };
  const CFG = DC.CFG, sn = DC.shortName, fd = DC.fmtDur;
  const O = () => S.orders(), EV = () => S.events(), PK = () => S.packings(), DP = () => S.dispatches(), AL = () => S.alarms();
  const A = () => DC.anchorDate(), REF = () => DC.refNow().t;
  const td = DC.toDate, mn = DC.mins, nodes = DC.nodes;
  const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
  const sum = a => a.reduce((x, y) => x + (+y || 0), 0);
  const grp = (arr, f) => { const m = {}; arr.forEach(x => { const k = f(x); (m[k] = m[k] || []).push(x); }); return m; };
  const PC = (n, d) => { const v = DC.pct(n, d); return v == null ? '-' : v.toFixed(1) + '%'; };
  const link = (u, t) => `<a href="${u}">${E(t)}</a>`;
  const mapL = no => 'map.html?order=' + encodeURIComponent(no);
  const dest = o => { const n = nodes(o); return n.length ? sn(n[n.length - 1]) : ''; };
  const stL = s => ({ 대기: T('대기', 'Waiting', 'Chờ'), 패킹완료: T('패킹완료', 'Packed', 'Đã đóng gói'), 배차완료: T('배차완료', 'Dispatched', 'Đã điều xe'), 운송중: T('운송중', 'In transit', 'Đang vận chuyển'), 도착완료: T('도착완료', 'Arrived', 'Đã đến'), 지연: T('지연', 'Delayed', 'Trễ') }[s] || s);
  const noData = () => T('해당 데이터가 없습니다.', 'No data.', 'Không có dữ liệu.');
  const oRow = (o, x) => `<li><b>${link(mapL(o.no), o.no)}</b> · ${E(o.customer)} → ${E(dest(o))} · ${E(stL(o.status))}${x ? ' · ' + x : ''}</li>`;
  const ol = (L, f, n) => { n = n || 10; return L.length ? `<ul>${L.slice(0, n).map(f).join('')}</ul>${L.length > n ? `<div class="ag-more">… +${L.length - n}</div>` : ''}` : `<div>${E(noData())}</div>`; };
  const tb = (heads, rows) => rows.length ? `<table class="tbl ag-tb"><thead><tr>${heads.map(h => `<th>${E(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${i ? ' style="text-align:center"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : `<div>${E(noData())}</div>`;
  const kv = (...p) => p.map(x => `${E(x[0])} <b>${x[1]}</b>`).join(' · ');
  const firstOut = o => DC.evsOf(o).find(e => e.event === 'OUT');
  const arrEv = o => { const ns = nodes(o), ev = DC.evsOf(o); return ev.find(e => e.hub === ns[ns.length - 1] && e.event === 'IN') || (o.status === '도착완료' ? [...ev].reverse().find(e => e.event === '도착완료') : null) || null; };
  const lead = o => { const a = firstOut(o), b = arrEv(o); return a && b ? mn(td(a.time), td(b.time)) : null; };
  const doneL = () => O().filter(o => o.status === '도착완료');
  const act = () => O().filter(o => o.status !== '도착완료');
  const lateAct = () => DC.kpi().lateActList;
  const R = (h, b, o) => Object.assign({ h, b, tone: 'n' }, o || {});
  const dayOf = t => String(t || '').slice(0, 10);
  const items = [];
  const Q = (g, ko, en, vi, kw, run) => items.push({ g, ko, en, vi, kw, run });

  // ═══ A. 출하 준비 (접수·재고·Packing) ═══
  Q(0, '기준일 출하 목표 대비 실적은?', 'Shipments vs target on the anchor day?', 'Xuất hàng so với mục tiêu ngày chuẩn?', [['출하/ship/xuất', '목표/target/mục tiêu'], ['오늘/기준일/today/hôm nay', '출하/ship/xuất']], () => {
    const d = A(), L = O().filter(o => o.date === d), sh = L.filter(o => firstOut(o));
    return R(`${d} ${T('출하 실적', 'shipped', 'đã xuất')} ${sh.length} / ${T('목표', 'target', 'mục tiêu')} ${L.length}`, kv([T('달성률', 'Achievement', 'Đạt'), L.length ? PC(sh.length, L.length) : '-']) + (L.some(o => !firstOut(o)) ? ol(L.filter(o => !firstOut(o)), oRow) : ''),
      { tone: L.length ? (sh.length >= L.length ? 'g' : sh.length / L.length >= 0.8 ? 'y' : 'r') : 'n', basis: T('달성률 100% 이상 녹 · 80~100% 황 · 80% 미만 적 (임시 적용, 변경 가능)', 'Achievement ≥100% green · 80–100% amber · <80% red (provisional)', 'Đạt ≥100% xanh · 80–100% vàng · <80% đỏ (tạm thời)'), act: T('미출하 오더는 Packing·배차 단계에서 막힌 곳부터 확인하세요.', 'Check where unshipped orders are stuck (packing/dispatch).', 'Kiểm tra đơn chưa xuất đang kẹt ở đóng gói/điều xe.'), go: ['ops.html', T('운영관제', 'Operations', 'Điều hành')] });
  });
  Q(0, '출하 대기(Packing 전) 오더와 가장 오래된 건은?', 'Orders waiting to be packed, and the oldest?', 'Đơn chờ đóng gói và đơn lâu nhất?', [['대기/waiting/chờ', '패킹/packing/đóng gói'], ['오래된/oldest/lâu nhất', '오더/order/đơn']], () => {
    const L = O().filter(o => o.status === '대기').sort((a, b) => String(a.created).localeCompare(String(b.created))), r = REF();
    const age = o => o.created ? mn(td(o.created), r) : null;
    return R(`${T('출하 대기', 'Waiting', 'Chờ')} ${L.length}${T('건', '', ' đơn')}`, L.length ? kv([T('가장 오래된 건', 'Oldest', 'Lâu nhất'), `${E(L[0].no)} (${fd(age(L[0]))})`]) + ol(L, o => oRow(o, `${T('접수 후', 'since order', 'từ khi nhận')} ${fd(age(o))}`)) : E(noData()), { act: T('오래된 건부터 재고 확인 후 Packing을 착수하세요.', 'Start packing the oldest first after checking stock.', 'Đóng gói đơn lâu nhất trước sau khi kiểm tra tồn kho.'), basis: T('접수시각 → 기준시각 경과', 'Elapsed since order time', 'Thời gian từ lúc nhận đơn'), go: ['packing.html', T('출하Packing', 'Packing', 'Đóng gói')] });
  });
  Q(0, 'Packing 완료 후 배차 대기 오더는?', 'Packed orders waiting for dispatch?', 'Đơn đã đóng gói chờ điều xe?', [['패킹완료/packed/đã đóng gói', '배차/dispatch/điều xe'], ['배차/dispatch/điều xe', '대기/waiting/chờ']], () => {
    const L = O().filter(o => o.status === '패킹완료');
    return R(`${T('배차 대기', 'Awaiting dispatch', 'Chờ điều xe')} ${L.length}`, ol(L, oRow), { act: T('차량·기사를 지정해 배차를 완료하세요.', 'Assign vehicle and driver.', 'Chỉ định xe và tài xế.'), go: ['dispatch.html', T('차량배차', 'Dispatch', 'Điều xe')] });
  });
  Q(0, '강제 Packing(예외 처리)은 몇 건이고 사유는?', 'How many forced packings and why?', 'Bao nhiêu lần đóng gói cưỡng chế và lý do?', [['강제/forced/cưỡng'], ['예외/exception/ngoại lệ', 'packing/패킹']], () => {
    const L = PK().filter(p => p.forced), m = grp(L, p => p.forcedReason || '-');
    return R(`${T('강제 Packing', 'Forced packing', 'Đóng gói cưỡng chế')} ${L.length}${T('건', '', ' lần')}`, L.length ? tb([T('사유', 'Reason', 'Lý do'), T('건수', 'Count', 'Số lần')], Object.keys(m).map(k => [E(k), m[k].length])) + ol(L, p => `<li><b>${E(p.orderNo)}</b> · ${E(p.forcedBy || p.person)} · ${E(p.doneAt)}</li>`, 5) : E(noData()),
      { hyp: L.length ? T('재고 미등록·입고 지연·시스템 입력 누락이 원인 후보입니다(사유별 건수 참고).', 'unregistered stock, late receipts, missing input.', 'tồn kho chưa đăng ký, nhập kho chậm, thiếu nhập liệu.') : '', basis: T('Packing 기록의 강제 처리 표시', 'Forced flag on packing records', 'Cờ cưỡng chế trong bản ghi đóng gói'), go: ['packing.html', T('출하Packing', 'Packing', 'Đóng gói')] });
  });
  Q(0, '재고 부족으로 출하가 막힐 제품은?', 'Which products will block shipments (low stock)?', 'Sản phẩm thiếu tồn kho sẽ chặn xuất hàng?', [['재고/stock/tồn kho', '부족/short/thiếu'], ['막힐/block/chặn']], () => {
    const L = stockShort();
    return R(`${T('재고 부족 제품', 'Short products', 'Sản phẩm thiếu')} ${L.length}`, L.length ? tb([T('제품', 'Product', 'Sản phẩm'), T('현재고', 'On hand', 'Tồn'), T('대기 오더 필요', 'Needed', 'Cần'), T('부족', 'Short', 'Thiếu')], L.map(x => [E(x.name), x.left, x.need, `<b style="color:#b91c1c">${x.short}</b>`])) : E(T('부족한 제품이 없습니다.', 'No shortage.', 'Không thiếu.')),
      { tone: L.length ? 'r' : 'g', basis: T('대기 오더 필요수량 > 창고 현재고(재고관리 대상 제품만) · 부족 1개 이상 적 (임시 적용)', 'Waiting-order need > warehouse stock (tracked products only)', 'Nhu cầu đơn chờ > tồn kho (sản phẩm có quản lý tồn)'), act: L.length ? T('부족 제품의 창고입고를 등록하거나 입고 일정을 확인하세요.', 'Register receipts or confirm inbound schedule.', 'Đăng ký nhập kho hoặc kiểm tra lịch nhập.') : '', lim: T('안전재고 개념은 적용하지 않습니다(배송용 창고).', 'No safety-stock concept (delivery warehouse).', 'Không áp dụng tồn kho an toàn (kho giao hàng).'), go: ['packing.html', T('창고입고', 'Warehouse receipt', 'Nhập kho')] });
  });
  Q(0, '접수에서 Packing 완료까지 평균 시간은?', 'Average time from order to packing done?', 'Thời gian trung bình từ nhận đơn đến đóng gói xong?', [['접수/order/nhận đơn', '패킹/packing/đóng gói', '시간/time/thời gian'], ['준비/prepar/chuẩn bị', '시간/time/thời gian']], () => {
    const xs = [], om = {}; O().forEach(o => om[o.no] = o);
    PK().forEach(p => { const o = om[p.orderNo]; if (o && o.created && p.doneAt) { const m = mn(td(o.created), td(p.doneAt)); if (m >= 0) xs.push({ no: p.orderNo, m }); } });
    return R(`${T('평균 준비 시간', 'Avg preparation', 'TB chuẩn bị')} ${xs.length ? fd(avg(xs.map(x => x.m))) : '-'}`, xs.length ? kv([T('최장', 'Max', 'Dài nhất'), `${E(xs.sort((a, b) => b.m - a.m)[0].no)} ${fd(xs[0].m)}`], [T('측정', 'Samples', 'Số mẫu'), xs.length]) : E(noData()), { basis: T('오더 접수시각 → Packing 완료시각', 'Order time → packing done', 'Giờ nhận đơn → đóng gói xong'), lim: T('Packing 완료 기록이 있는 오더만 계산', 'Only orders with a packing record', 'Chỉ đơn có bản ghi đóng gói') });
  });
  Q(0, 'Packing 취소(Unpacking)는 몇 건이고 사유는?', 'How many unpackings and why?', 'Bao nhiêu lần hủy đóng gói và lý do?', [['unpack/해제/취소+패킹/hủy+đóng gói'], ['패킹/packing/đóng gói', '취소/cancel/hủy']], () => reasonRes(AL().filter(a => a.type === 'UNPACK'), T('Packing 취소', 'Unpacking', 'Hủy đóng gói'), ['packing.html', T('출하Packing', 'Packing', 'Đóng gói')]));
  Q(0, '기준일 Packing 박스 수량과 담당자별 처리는?', 'Boxes packed on the anchor day by person?', 'Số thùng đóng gói ngày chuẩn theo người?', [['박스/box/thùng', '담당/person/người'], ['오늘/기준일/today/hôm nay', '패킹/packing/đóng gói']], () => {
    const d = A(), L = PK().filter(p => dayOf(p.doneAt) === d), m = grp(L, p => p.person || '-');
    return R(`${d} ${T('Packing 박스', 'Packed boxes', 'Thùng đóng gói')} ${sum(L.map(p => p.boxes))}`, L.length ? tb([T('담당', 'Person', 'Người'), T('오더', 'Orders', 'Đơn'), T('박스', 'Boxes', 'Thùng')], Object.keys(m).map(k => [E(k), m[k].length, sum(m[k].map(p => p.boxes))])) : E(noData()), { basis: T('Packing 완료일 = 기준일', 'Packing date = anchor day', 'Ngày đóng gói = ngày chuẩn') });
  });

  function reasonRes(L, name, go) {
    const m = grp(L, a => a.reason || '-');
    return R(`${name} ${L.length}${T('건', '', ' lần')}`, L.length ? tb([T('사유', 'Reason', 'Lý do'), T('건수', 'Count', 'Số lần')], Object.keys(m).sort((a, b) => m[b].length - m[a].length).map(k => [E(k), m[k].length])) + ol(L.slice().reverse(), a => `<li><b>${E(a.orderNo)}</b> · ${E(a.by || '-')} · ${E(String(a.time).slice(5, 16))}</li>`, 5) : E(noData()), { basis: T('사유·처리자는 알람 이력에 보존', 'Reason and handler kept in alarm history', 'Lý do/người xử lý lưu trong lịch sử cảnh báo'), go });
  }

  // ═══ B. 배차·차량 ═══
  Q(1, '배차가 안 된 구간이 있는 오더는?', 'Orders with undispatched legs?', 'Đơn có chặng chưa điều xe?', [['배차/dispatch/điều xe', '안/미/not/chưa'], ['배차+필요/dispatch+needed']], () => {
    const L = DC.kpi().dispNeedList;
    return R(`${T('배차 필요', 'Dispatch needed', 'Cần điều xe')} ${L.length}${T('건', '', ' đơn')} · ${T('구간', 'legs', 'chặng')} ${sum(L.map(x => x.miss.length))}`, ol(L, x => oRow(x.o, `${T('미배차 구간', 'undispatched', 'chưa điều')} ${x.miss.length}/${x.total}`)), { act: T('출발 전 구간부터 차량·기사를 지정하세요.', 'Assign vehicles starting with legs that depart first.', 'Chỉ định xe cho chặng xuất phát trước.'), go: ['dispatch.html', T('차량배차', 'Dispatch', 'Điều xe')] });
  });
  Q(1, '배차했는데 출발이 지연된 오더는?', 'Dispatched but late to depart?', 'Đã điều xe nhưng xuất phát trễ?', [['출발/depart/xuất phát', '지연/late/trễ'], ['배차/dispatch/điều xe', '미출발/not departed']], () => {
    const r = REF(), L = [];
    DP().forEach(d => { if (d.status === '취소' || !d.departPlan) return; const o = O().find(x => x.no === d.orderNo); if (!o || o.status === '도착완료') return;
      const out = EV().find(e => e.orderNo === d.orderNo && e.hub === d.fromHub && e.event === 'OUT'); const pl = td(d.departPlan.replace('T', ' '));
      if (!out && r > pl) L.push({ o, d, m: mn(pl, r) }); });
    return R(`${T('출발 지연', 'Late departures', 'Xuất phát trễ')} ${L.length}`, ol(L.sort((a, b) => b.m - a.m), x => oRow(x.o, `${E(sn(x.d.fromHub))} ${T('계획 대비', 'vs plan', 'so với KH')} +${fd(x.m)}`)), { tone: L.length ? (Math.max(...L.map(x => x.m)) > 60 ? 'r' : Math.max(...L.map(x => x.m)) > 15 ? 'y' : 'g') : 'g', basis: T('배차 계획 출발시각 < 기준시각이고 해당 거점 OUT 이벤트 없음 · 계획 +15분 초과 황 · +60분 초과 적 (임시 적용)', 'Planned departure passed and no OUT event at the hub', 'Quá giờ xuất phát KH và chưa có sự kiện OUT'), hyp: L.length ? T('기사 미배정·현장 상차 지연·OUT 스캔 누락이 원인 후보입니다.', 'no driver, loading delay, missed OUT scan.', 'thiếu tài xế, chậm xếp hàng, quên quét OUT.') : '', act: L.length ? T('거점 In/Out에서 실제 출발 여부를 확인하고 OUT을 등록하세요.', 'Confirm actual departure and register OUT.', 'Xác nhận xuất phát thực tế và đăng ký OUT.') : '', go: ['hubscan.html', T('거점 In/Out', 'Hub In/Out', 'Hub In/Out')] });
  });
  Q(1, '차량별 배차 건수와 가동 현황은?', 'Dispatches per vehicle and status?', 'Số lần điều xe theo xe và tình trạng?', [['차량/vehicle/xe', '배차/dispatch/điều'], ['차량/vehicle/xe', '가동/utiliz/hoạt động'], ['차량/vehicle/xe', '현황/status/tình trạng']], () => {
    const m = grp(DP().filter(d => d.status !== '취소'), d => d.vehicleNo || '-');
    return R(`${T('차량', 'Vehicles', 'Xe')} ${S.vehicles().length}${T('대', '', ' xe')}`, tb([T('차량', 'Vehicle', 'Xe'), T('기사', 'Driver', 'Tài xế'), T('배차 구간', 'Legs', 'Chặng'), T('상태', 'Status', 'Trạng thái')], S.vehicles().map(v => [E(v.no), E(v.driver), (m[v.no] || []).length, E(v.status || '-')])), { basis: T('배차 이력 건수, 차량 마스터 상태', 'Dispatch history, vehicle master status', 'Lịch sử điều xe, trạng thái xe'), go: ['dispatch.html', T('차량배차', 'Dispatch', 'Điều xe')] });
  });
  Q(1, '지금 배차 가능한(대기) 차량은 몇 대인가?', 'How many vehicles are available now?', 'Hiện có bao nhiêu xe sẵn sàng?', [['가용/available/sẵn sàng'], ['대기+차량/vehicle+waiting', '몇 대/how many']], () => {
    const V = S.vehicles(), m = grp(V, v => v.status || '-');
    return R(`${T('대기 차량', 'Available', 'Sẵn sàng')} ${(m['대기'] || []).length} / ${V.length}`, tb([T('상태', 'Status', 'Trạng thái'), T('대수', 'Count', 'Số xe')], Object.keys(m).map(k => [E(k), m[k].length])), { basis: T('차량 마스터 상태', 'Vehicle master status', 'Trạng thái xe'), lim: T('항공·선박은 차량 마스터에 없어 포함되지 않습니다.', 'Air/sea are not in the vehicle master.', 'Hàng không/tàu không có trong danh mục xe.') });
  });
  Q(1, '지금 운행 중인 기사와 담당 구간은?', 'Which drivers are on the road now?', 'Tài xế nào đang chạy và chặng nào?', [['기사/driver/tài xế'], ['운행/driving/đang chạy', '운전/driver']], () => {
    const L = DC.moving().filter(x => x.dp && x.dp.driver);
    return R(`${T('운행 중 기사', 'Drivers on road', 'Tài xế đang chạy')} ${new Set(L.map(x => x.dp.driver)).size}`, ol(L, x => `<li><b>${E(x.dp.driver)}</b> (${E(x.dp.vehicleNo || '')}) · ${link(mapL(x.o.no), x.o.no)} · ${E(sn(x.from))} → ${E(sn(x.to))}</li>`), { basis: T('거점 OUT 후 다음 거점 IN 전 + 배차 정보', 'After hub OUT, before next IN + dispatch', 'Sau OUT, trước IN kế tiếp + điều xe'), go: ['map.html', T('위치추적', 'Tracking', 'Theo dõi')] });
  });
  Q(1, '배차 취소는 몇 건이고 사유는?', 'How many dispatch cancellations and why?', 'Bao nhiêu lần hủy điều xe và lý do?', [['배차/dispatch/điều xe', '취소/cancel/hủy']], () => reasonRes(AL().filter(a => a.type === 'DISPATCH_CANCEL'), T('배차 취소', 'Dispatch cancel', 'Hủy điều xe'), ['dispatch.html', T('차량배차', 'Dispatch', 'Điều xe')]));
  Q(1, '수송수단(차량·항공·선박)별 구간 비중은?', 'Share of legs by transport mode?', 'Tỷ trọng chặng theo phương tiện?', [['수송수단/transport/phương tiện'], ['항공/air/hàng không', '선박/sea/tàu']], () => {
    const L = DP().filter(d => d.status !== '취소'), m = grp(L, d => d.transportType || 'truck'), lab = { truck: T('차량', 'Truck', 'Xe tải'), air: T('항공', 'Air', 'Hàng không'), sea: T('선박', 'Sea', 'Tàu') };
    return R(`${T('배차 구간', 'Dispatched legs', 'Chặng đã điều')} ${L.length}`, tb([T('수송수단', 'Mode', 'Phương tiện'), T('구간', 'Legs', 'Chặng'), T('비중', 'Share', 'Tỷ trọng')], Object.keys(m).map(k => [E(lab[k] || k), m[k].length, PC(m[k].length, L.length)])), { basis: T('배차 이력의 수송수단', 'Transport type in dispatch history', 'Phương tiện trong lịch sử điều xe') });
  });
  Q(1, '배차 계획 ETA와 실제 도착의 차이는?', 'Planned ETA vs actual arrival gap?', 'Chênh lệch giữa ETA kế hoạch và thực tế?', [['eta', '차이/gap/chênh', '계획/plan/kế hoạch'], ['계획/plan/kế hoạch', '실제/actual/thực tế']], () => {
    const xs = [];
    DP().forEach(d => { if (d.status === '취소' || !d.eta) return; const out = EV().find(e => e.orderNo === d.orderNo && e.hub === d.fromHub && e.event === 'OUT'); if (!out) return;
      const inn = EV().find(e => e.orderNo === d.orderNo && e.hub === d.toHub && e.event === 'IN' && e.time >= out.time); if (inn) xs.push({ d, m: mn(td(d.eta.replace('T', ' ')), td(inn.time)) }); });
    return R(`${T('ETA 오차 평균', 'Avg ETA gap', 'Chênh lệch ETA TB')} ${xs.length ? (avg(xs.map(x => x.m)) > 0 ? '+' : '') + fd(avg(xs.map(x => x.m))) : '-'}`, xs.length ? ol(xs.sort((a, b) => b.m - a.m), x => `<li>${E(x.d.orderNo)} · ${E(sn(x.d.fromHub))} → ${E(sn(x.d.toHub))} · ${x.m > 0 ? '+' : ''}${fd(x.m)}</li>`, 6) : E(noData()), { basis: T('배차 ETA vs 다음 거점 IN 실제 시각 (+는 늦음)', 'Dispatch ETA vs actual next-hub IN (+ = late)', 'ETA điều xe vs IN thực tế (+ = trễ)'), lim: T('도착이 확인된 구간만 계산', 'Only completed legs', 'Chỉ chặng đã hoàn tất') });
  });

  // ═══ C. 운송 진행·구간 ═══
  Q(2, '지금 운송 중인 오더는 어디에 있나?', 'Where are in-transit orders now?', 'Các đơn đang vận chuyển ở đâu?', [['운송중/운송 중/in transit/đang vận chuyển'], ['어디/where/ở đâu', '오더/order/đơn', '위치/position/vị trí']], () => {
    const L = DC.moving();
    return R(`${T('이동 중', 'Moving', 'Đang di chuyển')} ${L.length}${T('건', '', ' đơn')}`, ol(L, x => `<li><b>${link(mapL(x.o.no), x.o.no)}</b> · ${E(x.o.customer)} · ${E(sn(x.from))} → ${E(sn(x.to))} · ${x.elapsed != null ? fd(x.elapsed) : '-'} / ${T('표준', 'std', 'chuẩn')} ${x.std != null ? fd(x.std) : '-'}${x.over ? ' <b style="color:#b91c1c">' + T('초과', 'over', 'quá') + '</b>' : ''}</li>`), { basis: T('최근 OUT 이벤트 기준 위치', 'Position by latest OUT event', 'Vị trí theo OUT gần nhất'), go: ['map.html', T('위치추적', 'Tracking', 'Theo dõi')] });
  });
  Q(2, '기준일 고객사 창고 도착 예정 오더는?', 'Orders due at customer warehouses on the anchor day?', 'Đơn dự kiến đến kho khách hàng ngày chuẩn?', [['도착/arriv/đến', '예정/due/dự kiến'], ['도착/arriv/đến', '오늘/기준일/today/hôm nay']], () => {
    const d = A(), L = act().map(o => ({ o, p: DC.planArrival(o) })).filter(x => x.p && DC.dstr(x.p) === d);
    return R(`${d} ${T('도착 예정', 'due', 'dự kiến')} ${L.length}`, ol(L, x => oRow(x.o, `${T('계획', 'plan', 'KH')} ${DC.pad(x.p.getHours()) + ':' + DC.pad(x.p.getMinutes())}`)), { basis: T('계획 도착 = 최초 출발 + 구간 표준시간 합 + 중간 거점 체류 허용', 'Plan = first OUT + std times + dwell allowance', 'KH = OUT đầu + tổng thời gian chuẩn + cho phép lưu'), go: ['map.html', T('위치추적', 'Tracking', 'Theo dõi')] });
  });
  const legAgg = () => { const m = {}; O().forEach(o => DC.legs(o).forEach(l => { if (l.act == null) return; const k = sn(l.from) + ' → ' + sn(l.to); const x = m[k] = m[k] || { k, n: 0, a: [], s: [], over: 0 }; x.n++; x.a.push(l.act); if (l.std != null) { x.s.push(l.std); if (l.over) x.over++; } })); return Object.values(m); };
  Q(2, '가장 병목인 구간은 어디인가?', 'Which leg is the bottleneck?', 'Chặng nào là nút thắt?', [['병목/bottleneck/nút thắt'], ['구간/leg/chặng', '가장/most/nhất', '지연/late/trễ']], () => {
    const L = legAgg().filter(x => x.s.length).map(x => Object.assign(x, { r: x.over / x.s.length, ex: avg(x.a) - avg(x.s) })).sort((a, b) => b.r - a.r || b.ex - a.ex);
    return R(L.length ? `${T('병목 구간', 'Bottleneck', 'Nút thắt')}: ${L[0].k}` : T('병목 구간', 'Bottleneck', 'Nút thắt'), tb([T('구간', 'Leg', 'Chặng'), T('측정', 'N', 'Số mẫu'), T('초과율', 'Over %', 'Tỷ lệ quá'), T('평균 초과', 'Avg excess', 'Quá TB')], L.slice(0, 6).map(x => [E(x.k), x.n, PC(x.over, x.s.length), (x.ex > 0 ? '+' : '') + fd(x.ex)])), { basis: T('구간 표준시간 초과율(초과 건수 ÷ 표준 보유 측정 건수)', 'Over-standard rate per leg', 'Tỷ lệ vượt chuẩn theo chặng'), hyp: L.length && L[0].over ? T('해당 구간의 표준시간이 현실과 다르거나 운송 수단·시간대 문제가 원인 후보입니다.', 'unrealistic standard time, mode or time-of-day issue.', 'thời gian chuẩn không thực tế, phương tiện hoặc khung giờ.') : '', act: T('초과율이 높은 구간은 표준시간 재검토 또는 수송수단 변경을 검토하세요.', 'Review standard time or transport mode for high-excess legs.', 'Xem lại thời gian chuẩn hoặc phương tiện.'), lim: T('측정 건수가 적으면 우연일 수 있습니다.', 'Small samples may be noise.', 'Mẫu nhỏ có thể là ngẫu nhiên.'), go: ['analytics.html', T('물류분석', 'Analytics', 'Phân tích')] });
  });
  Q(2, '구간별 평균 소요시간과 표준시간 비교는?', 'Average leg time vs standard?', 'Thời gian chặng TB so với chuẩn?', [['구간/leg/chặng', '평균/average/trung bình'], ['소요/duration/thời gian', '표준/standard/chuẩn']], () => {
    const L = legAgg().sort((a, b) => b.n - a.n);
    return R(`${T('측정 구간', 'Measured legs', 'Chặng đã đo')} ${L.length}`, tb([T('구간', 'Leg', 'Chặng'), T('측정', 'N', 'Số mẫu'), T('평균', 'Avg', 'TB'), T('표준', 'Std', 'Chuẩn')], L.slice(0, 10).map(x => [E(x.k), x.n, fd(avg(x.a)), x.s.length ? fd(avg(x.s)) : '-'])), { basis: T('거점 OUT → 다음 거점 IN 실측 vs 경로 표준시간', 'Actual OUT→IN vs route standard', 'OUT→IN thực tế vs chuẩn') });
  });
  const dwellAgg = () => { const m = {}; const ev = EV().slice().sort((a, b) => a.time.localeCompare(b.time)); ev.forEach((e, k) => { if (e.event !== 'OUT') return; const inn = ev.slice(0, k).reverse().find(x => x.orderNo === e.orderNo && x.hub === e.hub && x.event === 'IN'); if (inn) { const mm = mn(td(inn.time), td(e.time)); if (mm >= 0) (m[e.hub] = m[e.hub] || []).push(mm); } }); return Object.keys(m).map(k => ({ k, n: m[k].length, a: avg(m[k]), mx: Math.max(...m[k]) })).sort((a, b) => b.a - a.a); };
  Q(2, '체류시간이 가장 긴 거점은?', 'Which hub has the longest dwell?', 'Hub nào lưu kho lâu nhất?', [['체류/dwell/lưu', '거점/hub'], ['체류/dwell/lưu', '가장/longest/nhất']], () => {
    const L = dwellAgg();
    return R(L.length ? `${T('체류 최장 거점', 'Longest dwell', 'Lưu lâu nhất')}: ${sn(L[0].k)} ${fd(L[0].a)}` : T('체류시간', 'Dwell', 'Lưu kho'), tb([T('거점', 'Hub', 'Hub'), T('측정', 'N', 'Số mẫu'), T('평균', 'Avg', 'TB'), T('최대', 'Max', 'Max')], L.slice(0, 8).map(x => [E(sn(x.k)), x.n, fd(x.a), fd(x.mx)])), { basis: T('같은 거점·오더의 IN → OUT 간격', 'IN→OUT gap per hub and order', 'Khoảng IN→OUT theo hub và đơn'), act: T('체류가 긴 거점은 상·하차·대기 원인을 현장 확인하세요.', 'Check loading/waiting causes at long-dwell hubs.', 'Kiểm tra nguyên nhân tại hub lưu lâu.') });
  });
  Q(2, '지금 거점에 오래 머무는 오더는?', 'Orders stuck at a hub now?', 'Đơn đang nằm lâu tại hub?', [['머무/stuck/nằm', '거점/hub'], ['체류/dwell/lưu', '오더/order/đơn', '지금/now/hiện']], () => {
    const r = REF(), L = [];
    act().forEach(o => { const p = DC.position(o); if (p.state === 'at') { const m = mn(td(p.last.time), r); if (m > CFG.dwellAllow) L.push({ o, p, m }); } });
    L.sort((a, b) => b.m - a.m);
    return R(`${T('체류 초과', 'Long dwell', 'Lưu quá')} ${L.length}`, ol(L, x => oRow(x.o, `${E(sn(x.p.last.hub))} ${fd(x.m)}${x.m > CFG.dwellWarn ? ' ⚠' : ''}`)), { tone: L.some(x => x.m > CFG.dwellWarn) ? 'r' : L.length ? 'y' : 'g', basis: T(`체류 허용 ${CFG.dwellAllow}분 초과 황 · ${CFG.dwellWarn}분 초과 적(시스템 설정)`, `Over ${CFG.dwellAllow} min amber · over ${CFG.dwellWarn} min red (system setting)`, `Quá ${CFG.dwellAllow} phút vàng · quá ${CFG.dwellWarn} phút đỏ (cài đặt)`), hyp: L.length ? T('OUT 스캔 누락 또는 차량 대기가 원인 후보입니다.', 'missed OUT scan or waiting vehicle.', 'quên quét OUT hoặc chờ xe.') : '', act: L.length ? T('현장에서 실제 출발 여부 확인 후 OUT을 등록하세요.', 'Verify actual departure and register OUT.', 'Xác nhận xuất phát thực tế và đăng ký OUT.') : '', go: ['hubscan.html', T('거점 In/Out', 'Hub In/Out', 'Hub In/Out')] });
  });
  Q(2, '표준시간을 넘겨 이동 중인 오더는?', 'In-transit orders over standard time?', 'Đơn đang chạy vượt thời gian chuẩn?', [['표준/standard/chuẩn', '초과/over/quá', '이동/moving/chạy'], ['표준/standard/chuẩn', '넘/exceed/vượt']], () => {
    const L = DC.moving().filter(x => x.over);
    return R(`${T('표준 초과 이동', 'Over standard', 'Vượt chuẩn')} ${L.length}`, ol(L, x => oRow(x.o, `${E(sn(x.from))} → ${E(sn(x.to))} ${fd(x.elapsed)} / ${fd(x.std)}`)), { tone: L.length ? 'r' : 'g', basis: T('OUT 후 경과 > 구간 표준시간 · 1건 이상 적 (임시 적용)', 'Elapsed since OUT > leg standard', 'Thời gian từ OUT > chuẩn chặng'), act: L.length ? T('운송 상황 확인, 고객 사전 안내, 필요 시 재배차를 검토하세요.', 'Check status, warn customer, consider re-dispatch.', 'Kiểm tra, báo khách hàng, cân nhắc điều xe lại.') : '', go: ['map.html', T('위치추적', 'Tracking', 'Theo dõi')] });
  });
  Q(2, '고객사 창고까지 평균 리드타임은?', 'Average lead time to customer warehouse?', 'Lead time TB đến kho khách hàng?', [['리드타임/lead time'], ['평균/average/trung bình', '도착/arriv/đến', '시간/time/thời gian']], () => {
    const xs = doneL().map(o => ({ o, m: lead(o) })).filter(x => x.m != null);
    return R(`${T('평균 리드타임', 'Avg lead time', 'Lead time TB')} ${xs.length ? fd(avg(xs.map(x => x.m))) : '-'}`, xs.length ? kv([T('도착 완료', 'Arrived', 'Đã đến'), xs.length], [T('최단', 'Min', 'Ngắn nhất'), fd(Math.min(...xs.map(x => x.m)))], [T('최장', 'Max', 'Dài nhất'), fd(Math.max(...xs.map(x => x.m)))]) : E(T('도착 완료 오더가 없어 계산할 수 없습니다.', 'No arrived orders yet.', 'Chưa có đơn đã đến.')), { basis: T('자사창고 최초 OUT → 고객사 거점 IN', 'First OUT at origin → IN at customer hub', 'OUT đầu → IN tại kho khách hàng'), lim: T('도착 완료 오더만 계산', 'Arrived orders only', 'Chỉ đơn đã đến') });
  });
  Q(2, '표준 리드타임 대비 실제 리드타임은?', 'Actual vs standard lead time?', 'Lead time thực tế so với chuẩn?', [['표준/standard/chuẩn', '리드타임/lead time'], ['계획/plan/kế hoạch', '리드타임/lead time']], () => {
    const xs = doneL().map(o => { const p = DC.planArrival(o), f = firstOut(o); return { o, std: p && f ? mn(td(f.time), p) : null, act: lead(o) }; }).filter(x => x.std != null && x.act != null);
    return R(`${T('실제', 'Actual', 'Thực tế')} ${xs.length ? fd(avg(xs.map(x => x.act))) : '-'} / ${T('표준', 'Std', 'Chuẩn')} ${xs.length ? fd(avg(xs.map(x => x.std))) : '-'}`, ol(xs, x => oRow(x.o, `${fd(x.act)} / ${fd(x.std)} (${x.act > x.std ? '+' : ''}${fd(x.act - x.std)})`)), { basis: T('표준 = 구간 표준시간 합 + 중간 거점 체류 허용', 'Std = leg standards + dwell allowance', 'Chuẩn = tổng chuẩn + cho phép lưu') });
  });
  Q(2, '경유지가 많은 복잡한 경로의 오더는?', 'Orders with the most complex routes?', 'Đơn có tuyến phức tạp nhất?', [['경유/via/trung chuyển', '많은/many/nhiều'], ['복잡/complex/phức tạp']], () => {
    const L = O().filter(o => o.route).sort((a, b) => (b.route.waypoints || []).length - (a.route.waypoints || []).length);
    return R(`${T('평균 경유지', 'Avg waypoints', 'TB điểm dừng')} ${DC.kpi().avgWp ?? '-'}`, ol(L, o => oRow(o, `${T('경유', 'via', 'dừng')} ${(o.route.waypoints || []).length}`), 5), { hyp: T('경유지가 많을수록 체류·지연 가능성이 커집니다(가설).', 'More stops → more dwell/delay risk (hypothesis).', 'Càng nhiều điểm dừng càng dễ chậm (giả thuyết).'), act: T('자주 쓰는 경로는 경유지 수를 줄이는 직송 Route를 검토하세요.', 'Consider direct routes.', 'Cân nhắc tuyến đi thẳng.'), go: ['master.html', T('기준정보', 'Master', 'Danh mục')] });
  });

  // ═══ D. 지연·리스크 ═══
  Q(3, '지금 지연된 오더는 몇 건이고 어디인가?', 'How many orders are late now?', 'Hiện có bao nhiêu đơn trễ?', [['지연/late/trễ', '오더/order/đơn'], ['지연/late/trễ', '몇/how many/bao nhiêu']], () => {
    const L = lateAct();
    return R(`${T('지연 오더', 'Late orders', 'Đơn trễ')} ${L.length}${T('건', '', ' đơn')}`, ol(L, x => oRow(x.o, x.over ? `+${fd(x.over)}` : T('지정 지연', 'flagged', 'đánh dấu'))), { tone: L.length ? 'r' : 'g', basis: T('계획 도착시각을 1초라도 넘기면 즉시 지연(도착 전 진행 오더)', 'Any second past plan arrival = late (in-progress orders)', 'Quá giờ đến KH dù 1 giây = trễ'), hyp: L.length ? T('구간 표준 초과, 거점 체류, OUT 스캔 누락. 오더별 구간 확인이 필요합니다.', 'leg over standard, dwell, missed scan.', 'vượt chuẩn chặng, lưu kho, quên quét.') : '', act: L.length ? T('고객사에 사전 안내하고 [추천 조치 실행]으로 지시를 등록하세요.', 'Notify customers and register directives.', 'Báo khách hàng và đăng ký chỉ thị.') : '', go: ['ops.html', T('운영관제', 'Operations', 'Điều hành')] });
  });
  Q(3, '곧 지연될 위험(지연 예상) 오더는?', 'Orders at risk of delay soon?', 'Đơn có nguy cơ trễ sắp tới?', [['예상/forecast/dự báo', '지연/late/trễ'], ['위험/risk/rủi ro', '지연/late/trễ'], ['곧/soon/sắp']], () => {
    const L = DC.kpi().etaWarnList;
    return R(`${T('지연 예상', 'Delay forecast', 'Dự báo trễ')} ${L.length}`, ol(L, f => oRow(f.o, `${E(sn(f.from))} → ${E(sn(f.to))} · ${T('예상 도착', 'ETA', 'ETA')} ${E(f.eta)}${f.delta > 0 ? ' (+' + fd(f.delta) + ')' : ''}${f.lv === 0 ? ' 🔴' : ' 🟡'}`)), { tone: L.some(f => f.lv === 0) ? 'r' : L.length ? 'y' : 'g', basis: T(`구간 표준의 ${CFG.warnPct}% 경과 황 · 표준 초과 후 예상 지연 ${CFG.bigDelay}분 이상 적(시스템 설정)`, `${CFG.warnPct}% of std elapsed amber · over std with ≥${CFG.bigDelay} min forecast delay red`, `Đã ${CFG.warnPct}% chuẩn vàng · quá chuẩn ≥${CFG.bigDelay} phút đỏ`), act: L.length ? T('도착 전에 고객사 사전 안내, 필요 시 대체 수단을 검토하세요.', 'Warn customers early; consider alternatives.', 'Báo khách sớm; xem xét phương án khác.') : '', go: ['ops.html', T('운영관제', 'Operations', 'Điều hành')] });
  });
  Q(3, '지연의 주요 원인 구간·거점은?', 'Main delay causes by leg or hub?', 'Nguyên nhân trễ chính theo chặng/hub?', [['지연/late/trễ', '원인/cause/nguyên nhân'], ['원인/cause/nguyên nhân']], () => {
    const m = {}; O().forEach(o => { if (!DC.lateInfo(o).late) return; const ov = DC.legs(o).filter(l => l.over); (ov.length ? ov : [null]).forEach(l => { const k = l ? sn(l.from) + ' → ' + sn(l.to) : T('구간 초과 없음(출발·체류 지연)', 'No leg over (departure/dwell)', 'Không chặng quá (xuất phát/lưu)'); m[k] = (m[k] || 0) + 1; }); });
    const L = Object.keys(m).sort((a, b) => m[b] - m[a]);
    return R(`${T('지연 원인 구간', 'Delay causes', 'Nguyên nhân trễ')} ${L.length}`, tb([T('구간/유형', 'Leg/type', 'Chặng/loại'), T('지연 오더', 'Late orders', 'Đơn trễ')], L.slice(0, 8).map(k => [E(k), m[k]])), { basis: T('지연 오더의 표준 초과 구간 집계', 'Over-standard legs of late orders', 'Chặng quá chuẩn của đơn trễ'), hyp: T('구간 초과가 없는 지연은 출발 지연·거점 체류가 원인 후보입니다.', 'Late without leg excess → departure delay or dwell.', 'Trễ không do chặng → xuất phát/lưu kho.'), lim: T('원인은 데이터로 확정할 수 없는 가설입니다(현장 확인 필요).', 'Causes are hypotheses; confirm on site.', 'Nguyên nhân là giả thuyết; cần xác nhận tại chỗ.') });
  });
  Q(3, '가장 많이 지연되는 고객사는?', 'Which customer has the most delays?', 'Khách hàng nào trễ nhiều nhất?', [['고객/customer/khách', '지연/late/trễ', '많이/most/nhiều'], ['고객사/customer/khách hàng', '지연/late/trễ']], () => {
    const m = grp(O().map(o => ({ o, i: DC.lateInfo(o) })).filter(x => x.i.cnt), x => x.o.customer), rows = Object.keys(m).map(k => ({ k, n: m[k].length, l: m[k].filter(x => x.i.late).length })).sort((a, b) => b.l - a.l);
    return R(rows.length ? `${T('지연 최다', 'Most late', 'Trễ nhiều nhất')}: ${rows[0].k} ${rows[0].l}${T('건', '', ' đơn')}` : T('지연 고객사', 'Late by customer', 'Trễ theo khách hàng'), tb([T('고객사', 'Customer', 'Khách hàng'), T('판정', 'Judged', 'Xét'), T('지연', 'Late', 'Trễ'), T('지연율', 'Rate', 'Tỷ lệ')], rows.map(x => [E(x.k), x.n, x.l, PC(x.l, x.n)])), { basis: T('판정 대상 오더 중 지연 비율', 'Late share of judged orders', 'Tỷ lệ trễ trong đơn được xét'), lim: T('오더 수가 적으면 비율이 크게 흔들립니다.', 'Ratios swing with few orders.', 'Tỷ lệ dao động khi ít đơn.') });
  });
  Q(3, '정시납품율은 얼마인가?', 'What is the on-time delivery rate?', 'Tỷ lệ giao đúng hạn là bao nhiêu?', [['정시/on-time/đúng hạn'], ['otd', '납품/deliver/giao']], () => {
    const k = DC.kpi();
    return R(`${T('정시납품율', 'On-time rate', 'Giao đúng hạn')} ${k.onTime == null ? '-' : k.onTime.toFixed(1) + '%'}`, kv([T('정시', 'On time', 'Đúng hạn'), k.onTimeN], [T('판정 대상', 'Judged', 'Xét'), k.onTimeD], [T('도착 후 지연', 'Late after arrival', 'Trễ sau khi đến'), k.lateDone]), { basis: T('정시 건수 ÷ 판정 대상(계획 도착 비교 가능한 오더)', 'On-time ÷ judged orders', 'Đúng hạn ÷ đơn được xét'), tone: k.onTime == null ? 'n' : k.onTime >= 95 ? 'g' : k.onTime >= 90 ? 'y' : 'r', lim: T('목표 95%: 이상 녹 · 90~95% 황 · 90% 미만 적 (임시 적용, 변경 가능)', 'Target 95%: ≥95 green · 90–95 amber · <90 red (provisional)', 'Mục tiêu 95%: ≥95 xanh · 90–95 vàng · <90 đỏ (tạm thời)'), go: ['analytics.html', T('물류분석', 'Analytics', 'Phân tích')] });
  });
  Q(3, '지연 시간이 가장 큰 오더는?', 'Which order has the biggest delay?', 'Đơn nào trễ nhiều nhất?', [['지연/late/trễ', '시간/time/thời gian', '가장/biggest/nhất'], ['가장/most/nhất', '늦/late/trễ']], () => {
    const L = O().map(o => ({ o, i: DC.lateInfo(o) })).filter(x => x.i.late && x.i.over > 0).sort((a, b) => b.i.over - a.i.over);
    return R(L.length ? `${T('최대 지연', 'Max delay', 'Trễ nhất')}: ${L[0].o.no} +${fd(L[0].i.over)}` : T('지연 오더 없음', 'No late orders', 'Không có đơn trễ'), ol(L, x => oRow(x.o, `+${fd(x.i.over)}${x.i.done ? ' (' + T('도착 후', 'arrived', 'đã đến') + ')' : ''}`), 5), { tone: L.length ? 'r' : 'g', basis: T('계획 도착 대비 초과 시간', 'Time past plan arrival', 'Thời gian quá KH') });
  });
  Q(3, '경로 외(비지정) 거점 이벤트가 있는가?', 'Any off-route hub events?', 'Có sự kiện hub ngoài tuyến không?', [['비지정/off-route/ngoài tuyến'], ['경로/route/tuyến', '외/off/ngoài']], () => {
    const L = AL().filter(a => a.type === 'OFF_ROUTE');
    return R(`${T('비지정 이벤트', 'Off-route events', 'Sự kiện ngoài tuyến')} ${L.length}`, ol(L, a => `<li><b>${E(a.orderNo)}</b> · ${E(a.hub || '')} ${E(a.event || '')} · ${E(String(a.time).slice(5, 16))}</li>`), { basis: T('오더 경로에 없는 거점 스캔', 'Scan at a hub not on the order route', 'Quét tại hub không thuộc tuyến'), hyp: L.length ? T('경로 변경 미반영 또는 거점 오입력이 원인 후보입니다.', 'route change not recorded or wrong hub.', 'đổi tuyến chưa cập nhật hoặc nhập sai hub.') : '', act: L.length ? T('출하오더 경로 변경 또는 이벤트 정정 후 처리하세요.', 'Update route or correct the event.', 'Cập nhật tuyến hoặc sửa sự kiện.') : '', go: ['order.html', T('출하오더', 'Orders', 'Đơn hàng')] });
  });
  Q(3, '스캔 누락이 의심되는 오더는?', 'Orders with suspected missing scans?', 'Đơn nghi thiếu quét?', [['스캔/scan/quét', '누락/missing/thiếu'], ['스캔/scan/quét']], () => {
    const L = DC.scanGaps();
    return R(`${T('스캔 누락 의심', 'Suspected scan gaps', 'Nghi thiếu quét')} ${L.length}`, ol(L, g => oRow(g.o, `${E(sn(g.from))} ${g.kind === 'arrive' ? '→ ' + E(sn(g.to)) + ' ' + T('도착 스캔 없음', 'no arrival scan', 'chưa quét đến') : T('출발(OUT) 스캔 없음', 'no OUT scan', 'chưa quét OUT')} · ${fd(g.el)}`)), { basis: T(`표준시간 ×${CFG.silentFactor} 초과 무소식, 또는 거점 체류 ${CFG.dwellWarn}분 초과`, `Silent > std ×${CFG.silentFactor}, or dwell > ${CFG.dwellWarn} min`, `Im lặng > chuẩn ×${CFG.silentFactor}, hoặc lưu > ${CFG.dwellWarn} phút`), act: L.length ? T('현장 확인 후 거점 In/Out에서 누락 이벤트를 보정하세요.', 'Verify on site and add the missing event.', 'Xác nhận tại chỗ và bổ sung sự kiện.') : '', go: ['hubscan.html', T('거점 In/Out', 'Hub In/Out', 'Hub In/Out')] });
  });
  Q(3, '기준일에 발생한 경보는 유형별로 몇 건인가?', 'Alarms on the anchor day by type?', 'Cảnh báo ngày chuẩn theo loại?', [['경보/alarm/cảnh báo', '유형/type/loại'], ['알람/alarm/cảnh báo', '오늘/today/hôm nay']], () => {
    const d = A(), L = AL().filter(a => dayOf(a.time) === d), m = grp(L, a => a.type);
    return R(`${d} ${T('경보', 'alarms', 'cảnh báo')} ${L.length}`, L.length ? tb([T('유형', 'Type', 'Loại'), T('건수', 'Count', 'Số lượng')], Object.keys(m).map(k => [E(k), m[k].length])) : E(noData()), { basis: T('알람 이력의 발생일 = 기준일', 'Alarm date = anchor day', 'Ngày cảnh báo = ngày chuẩn') });
  });

  // ═══ E. 도착·인수 (고객사 창고) ═══
  Q(4, '고객사 창고에 도착 완료한 건수는?', 'Deliveries completed at customer warehouses?', 'Số lần giao đến kho khách hàng?', [['도착/arriv/đến', '완료/done/hoàn tất'], ['도착/arriv/đến', '건수/count/số']], () => {
    const L = doneL(), d = A(), t = L.filter(o => { const a = arrEv(o); return a && dayOf(a.time) === d; });
    return R(`${T('도착 완료', 'Arrived', 'Đã đến')} ${L.length} (${d} ${t.length})`, ol(L, o => oRow(o, `${E((arrEv(o) || {}).time || '')}`)), { basis: T('고객사(최종 목적지) 거점 IN 이벤트', 'IN at final customer hub', 'IN tại hub khách hàng'), go: ['map.html', T('위치추적', 'Tracking', 'Theo dõi')] });
  });
  Q(4, '고객사별 도착·미도착 현황은?', 'Arrived vs pending by customer?', 'Đã đến / chưa đến theo khách hàng?', [['고객사/customer/khách hàng', '현황/status/tình hình'], ['고객/customer/khách', '도착/arriv/đến']], () => {
    const m = grp(O(), o => o.customer);
    return R(`${T('고객사', 'Customers', 'Khách hàng')} ${Object.keys(m).length}`, tb([T('고객사', 'Customer', 'Khách hàng'), T('전체', 'All', 'Tổng'), T('도착', 'Arrived', 'Đã đến'), T('진행', 'In progress', 'Đang xử lý')], Object.keys(m).map(k => [E(k), m[k].length, m[k].filter(o => o.status === '도착완료').length, m[k].filter(o => o.status !== '도착완료').length])), { basis: T('오더 상태 집계', 'Order status counts', 'Đếm trạng thái đơn') });
  });
  Q(4, '도착했지만 지연된 오더(고객 영향)는?', 'Delivered but late (customer impact)?', 'Đã giao nhưng trễ (ảnh hưởng khách hàng)?', [['도착/arriv/đến', '지연/late/trễ', '후/after/sau'], ['고객/customer/khách', '영향/impact/ảnh hưởng']], () => {
    const L = O().map(o => ({ o, i: DC.lateInfo(o) })).filter(x => x.i.done && x.i.late);
    return R(`${T('지연 도착', 'Late deliveries', 'Giao trễ')} ${L.length}`, ol(L, x => oRow(x.o, `+${fd(x.i.over)}`)), { basis: T('실제 도착 시각 > 계획 도착', 'Actual arrival > plan', 'Giờ đến thực tế > KH'), act: L.length ? T('해당 고객사에 지연 사유를 보고하고 재발 구간을 점검하세요.', 'Report reasons to the customer; check recurring legs.', 'Báo lý do cho khách; kiểm tra chặng lặp lại.') : '' });
  });
  Q(4, '고객사별 평균 리드타임은?', 'Average lead time by customer?', 'Lead time TB theo khách hàng?', [['고객/customer/khách', '리드타임/lead time'], ['고객사/customer/khách hàng', '평균/average/trung bình']], () => {
    const m = grp(doneL().map(o => ({ o, m: lead(o) })).filter(x => x.m != null), x => x.o.customer);
    return R(T('고객사별 리드타임', 'Lead time by customer', 'Lead time theo khách hàng'), tb([T('고객사', 'Customer', 'Khách hàng'), T('건수', 'N', 'Số đơn'), T('평균', 'Avg', 'TB')], Object.keys(m).map(k => [E(k), m[k].length, fd(avg(m[k].map(x => x.m)))])), { basis: T('최초 OUT → 고객사 IN', 'First OUT → customer IN', 'OUT đầu → IN khách hàng'), lim: T('도착 완료 오더만', 'Arrived orders only', 'Chỉ đơn đã đến') });
  });
  Q(4, '고객사별 수령확인 방식은?', 'Receipt confirmation method by customer?', 'Hình thức xác nhận nhận hàng theo khách hàng?', [['수령/receipt/nhận hàng'], ['확인/confirm/xác nhận', '방식/method/hình thức']], () => R(T('수령확인 방식', 'Confirmation methods', 'Hình thức xác nhận'), tb([T('고객사', 'Customer', 'Khách hàng'), T('방식', 'Method', 'Hình thức'), T('진행 오더', 'Open orders', 'Đơn đang chạy')], S.customers().map(c => [E(c.name), E(c.confirm || '-'), act().filter(o => o.customer === c.name).length])), { basis: T('고객사 기준정보', 'Customer master', 'Danh mục khách hàng'), go: ['master.html', T('기준정보', 'Master', 'Danh mục')] }));
  Q(4, '가장 오래 걸린 배송 TOP 3는?', 'Top 3 longest deliveries?', 'Top 3 chuyến giao lâu nhất?', [['오래/longest/lâu nhất', '배송/deliver/giao'], ['top', '배송/deliver/giao']], () => {
    const L = doneL().map(o => ({ o, m: lead(o) })).filter(x => x.m != null).sort((a, b) => b.m - a.m).slice(0, 3);
    return R(T('최장 배송 TOP 3', 'Longest deliveries', 'Giao lâu nhất'), ol(L, x => oRow(x.o, fd(x.m))), { basis: T('최초 OUT → 고객사 IN', 'First OUT → customer IN', 'OUT đầu → IN khách hàng') });
  });
  Q(4, '고객사별 출하 물량(박스) 순위는?', 'Customer ranking by shipped boxes?', 'Xếp hạng khách hàng theo số thùng?', [['고객/customer/khách', '물량/volume/khối lượng'], ['박스/box/thùng', '고객/customer/khách']], () => {
    const m = grp(O(), o => o.customer), rows = Object.keys(m).map(k => ({ k, b: sum(m[k].map(o => o.boxes)), n: m[k].length })).sort((a, b) => b.b - a.b);
    return R(T('고객사별 박스 수량', 'Boxes by customer', 'Thùng theo khách hàng'), tb([T('고객사', 'Customer', 'Khách hàng'), T('오더', 'Orders', 'Đơn'), T('박스', 'Boxes', 'Thùng')], rows.map(x => [E(x.k), x.n, x.b])), { basis: T('오더의 박스 수 합계', 'Sum of order boxes', 'Tổng thùng theo đơn') });
  });
  Q(4, '기준일 도착 예정인데 아직 출발 못한 오더는?', 'Due today but not departed yet?', 'Đến hạn hôm nay nhưng chưa xuất phát?', [['도착/arriv/đến', '출발/depart/xuất phát', '못/not/chưa'], ['미출발/not departed/chưa xuất phát']], () => {
    const L = act().filter(o => !firstOut(o) && o.date <= A());
    return R(`${T('미출발', 'Not departed', 'Chưa xuất phát')} ${L.length}`, ol(L, o => oRow(o, `${T('출하일', 'ship date', 'ngày xuất')} ${E(o.date)}`)), { tone: L.length ? 'r' : 'g', basis: T('출하 예정일 ≤ 기준일인데 자사창고 OUT 없음 · 1건 이상 적 (임시 적용)', 'Ship date ≤ anchor with no origin OUT', 'Ngày xuất ≤ ngày chuẩn nhưng chưa OUT'), act: L.length ? T('Packing·배차 상태를 확인해 오늘 출발 가능 여부를 정하세요.', 'Check packing/dispatch to decide if it can leave today.', 'Kiểm tra đóng gói/điều xe để quyết định xuất hôm nay.') : '', go: ['ops.html', T('운영관제', 'Operations', 'Điều hành')] });
  });

  // ═══ F. 재고·물량 ═══
  Q(5, '제품별 현재고는 얼마인가?', 'Current stock by product?', 'Tồn kho hiện tại theo sản phẩm?', [['현재고/on hand/tồn hiện tại'], ['재고/stock/tồn kho', '제품/product/sản phẩm']], () => R(T('제품별 현재고', 'Stock by product', 'Tồn theo sản phẩm'), tb([T('제품', 'Product', 'Sản phẩm'), T('기초', 'Base', 'Đầu kỳ'), T('입고', 'In', 'Nhập'), T('출고', 'Out', 'Xuất'), T('현재고', 'On hand', 'Tồn')], S.products().map(p => { const c = stockCalc(p.code); return [E(p.name), c.base, c.inn, c.out, c.tracked ? `<b>${c.left}</b>` : T('제한없음', 'untracked', 'không QL')]; })), { basis: T('기초 + 입고(누적) − Packing 출고(누적)', 'Base + receipts − packed', 'Đầu kỳ + nhập − đã đóng gói'), lim: T('기초·입고가 없는 제품은 재고 제한 없음', 'Products with no base/receipts are untracked', 'Sản phẩm không có đầu kỳ/nhập là không quản lý'), go: ['master.html', T('기준정보', 'Master', 'Danh mục')] }));
  Q(5, '제품별 출하(Packing) 수량 순위는?', 'Shipped quantity ranking by product?', 'Xếp hạng số lượng xuất theo sản phẩm?', [['제품/product/sản phẩm', '출하/ship/xuất'], ['제품/product/sản phẩm', '수량/quantity/số lượng']], () => {
    const m = {}; PK().forEach(p => (p.lines || []).forEach(l => { m[l.product] = (m[l.product] || 0) + (+l.qty || 0); }));
    const L = Object.keys(m).sort((a, b) => m[b] - m[a]);
    return R(T('제품별 Packing 수량', 'Packed qty by product', 'Số lượng đóng gói theo sản phẩm'), tb([T('제품', 'Product', 'Sản phẩm'), T('수량', 'Qty', 'SL')], L.map(k => [E(k), m[k]])), { basis: T('Packing 세부 이력의 수량 합계', 'Sum of packing line quantities', 'Tổng SL dòng đóng gói') });
  });
  Q(5, '최근 창고입고 현황은?', 'Recent warehouse receipts?', 'Tình hình nhập kho gần đây?', [['입고/receipt/nhập kho'], ['창고/warehouse/kho', '입고/receipt/nhập']], () => {
    const L = S.receipts().filter(r => r.status !== '취소').slice().sort((a, b) => String(b.time).localeCompare(String(a.time)));
    return R(`${T('입고', 'Receipts', 'Nhập kho')} ${L.length}${T('건', '', ' lần')} · ${T('수량', 'qty', 'SL')} ${sum(L.map(r => r.qty))}`, L.length ? tb([T('일시', 'Time', 'Thời gian'), T('제품', 'Product', 'Sản phẩm'), T('수량', 'Qty', 'SL'), T('출처', 'Source', 'Nguồn')], L.slice(0, 6).map(r => [E(String(r.time).slice(5, 16)), E(r.product), r.qty, E(r.src || '-')])) : E(noData()), { basis: T('창고입고 등록 이력(취소 제외)', 'Receipt log (excl. cancelled)', 'Nhật ký nhập kho (trừ hủy)'), go: ['packing.html', T('창고입고', 'Warehouse receipt', 'Nhập kho')] });
  });
  Q(5, '대기 오더가 필요로 하는 수량 대비 재고는?', 'Stock vs quantity needed by waiting orders?', 'Tồn kho so với nhu cầu đơn chờ?', [['필요/need/cần', '수량/quantity/số lượng'], ['대기/waiting/chờ', '재고/stock/tồn']], () => {
    const nb = needByProduct(), L = Object.keys(nb).map(n => { const p = S.products().find(x => x.name === n), c = p ? stockCalc(p.code) : null; return [E(n), nb[n], c && c.tracked ? c.left : T('제한없음', 'untracked', 'không QL'), c && c.tracked && c.left < nb[n] ? `<b style="color:#b91c1c">${T('부족', 'short', 'thiếu')}</b>` : 'OK']; });
    return R(T('필요 수량 vs 재고', 'Need vs stock', 'Nhu cầu vs tồn'), tb([T('제품', 'Product', 'Sản phẩm'), T('필요', 'Need', 'Cần'), T('현재고', 'On hand', 'Tồn'), T('판정', 'Result', 'Kết quả')], L), { basis: T('대기(Packing 전) 오더 수량 합 vs 현재고', 'Waiting-order qty vs stock', 'SL đơn chờ vs tồn kho'), go: ['packing.html', T('창고입고', 'Warehouse receipt', 'Nhập kho')] });
  });

  // ═══ G. 관리·통제 ═══
  Q(6, '미처리 지시는 몇 건인가?', 'How many directives are still open?', 'Còn bao nhiêu chỉ thị chưa xong?', [['지시/directive/chỉ thị'], ['미처리/open/chưa xử lý']], () => {
    const L = S.directives().filter(d => d.status !== '완료');
    return R(`${T('미완료 지시', 'Open directives', 'Chỉ thị chưa xong')} ${L.length}`, L.length ? ol(L, d => `<li><b>${E(d.id)}</b> · ${E(d.status)} · ${E(d.to)} · ${E(d.text)}</li>`) : E(T('모든 지시가 완료되었습니다.', 'All directives done.', 'Mọi chỉ thị đã xong.')), { tone: L.length ? (Math.max(...L.map(d => mn(td(d.time), REF()))) > 4320 ? 'r' : Math.max(...L.map(d => mn(td(d.time), REF()))) > 1440 ? 'y' : 'g') : 'g', basis: T('지시 상태 ≠ 완료 · 최장 경과 24시간 초과 황 · 72시간 초과 적 (임시 적용)', 'Status ≠ done', 'Trạng thái ≠ hoàn tất'), go: ['ops.html', T('운영관제', 'Operations', 'Điều hành')] });
  });
  Q(6, '데이터 신뢰도(누락·정정·예외) 현황은?', 'Data reliability (gaps, corrections, exceptions)?', 'Độ tin cậy dữ liệu (thiếu, sửa, ngoại lệ)?', [['신뢰/reliab/tin cậy'], ['데이터/data/dữ liệu', '누락/missing/thiếu', '정정/correct/sửa']], () => {
    const al = AL(), c = t => al.filter(a => a.type === t).length, k = DC.kpi();
    return R(T('데이터 신뢰도 점검', 'Data reliability check', 'Kiểm tra độ tin cậy dữ liệu'), tb([T('항목', 'Item', 'Mục'), T('건수', 'Count', 'Số lượng')], [[T('스캔 누락 의심', 'Suspected scan gaps', 'Nghi thiếu quét'), k.scanMiss], [T('비지정 거점 이벤트', 'Off-route events', 'Sự kiện ngoài tuyến'), c('OFF_ROUTE')], [T('이벤트 취소', 'Event cancellations', 'Hủy sự kiện'), c('EVENT_CANCEL')], [T('정정 열기', 'Corrections opened', 'Mở sửa'), c('CORRECT_OPEN')], [T('강제 Packing', 'Forced packing', 'Đóng gói cưỡng chế'), c('FORCED_PACK')], [T('Packing 취소', 'Unpacking', 'Hủy đóng gói'), c('UNPACK')], [T('배차 취소', 'Dispatch cancel', 'Hủy điều xe'), c('DISPATCH_CANCEL')]]), { basis: T('알람 이력 + 스캔 누락 판정', 'Alarm history + scan-gap rule', 'Lịch sử cảnh báo + quy tắc thiếu quét'), lim: T('건수가 많다고 곧 문제는 아닙니다. 정정 이력은 보존 목적의 기록입니다.', 'Counts are not problems per se; they are audit trail.', 'Số lượng cao không hẳn là vấn đề; đây là lịch sử kiểm toán.') });
  });
  Q(6, '최근 7일 출하·도착·지연 주간 요약은?', 'Weekly summary: shipped, arrived, late (7 days)?', 'Tóm tắt tuần: xuất, đến, trễ (7 ngày)?', [['주간/weekly/tuần'], ['최근/recent/gần đây', '7일/7 days/7 ngày'], ['이번 주/this week/tuần này']], () => {
    const e = A(), s0 = new Date(td(e + ' 00:00')); s0.setDate(s0.getDate() - 6); const s = DC.dstr(s0), inR = d => d >= s && d <= e;
    const ord = O().filter(o => inR(o.date)), out = EV().filter(x => x.event === 'OUT' && inR(dayOf(x.time))).length, inn = EV().filter(x => x.event === 'IN' && inR(dayOf(x.time))).length, arr = doneL().filter(o => { const a = arrEv(o); return a && inR(dayOf(a.time)); }).length, lt = O().filter(o => DC.lateInfo(o).late && inR(o.date)).length;
    return R(`${s} ~ ${e}`, kv([T('출하 오더', 'Orders', 'Đơn xuất'), ord.length], [T('거점 OUT', 'Hub OUT', 'Hub OUT'), out], [T('거점 IN', 'Hub IN', 'Hub IN'), inn], [T('도착 완료', 'Arrived', 'Đã đến'), arr], [T('지연', 'Late', 'Trễ'), lt]), { basis: T('기준일 포함 최근 7일(출하일·이벤트일 기준)', 'Last 7 days incl. anchor', '7 ngày gần nhất'), go: ['analytics.html', T('물류분석', 'Analytics', 'Phân tích')] });
  });


  // ═══ H. 개체 지정형 질문 — 거점·제품·차량·기사 이름이 들어간 질문 (예: "인천국제공항으로 가고 있는 오더") ═══
  const nz = x => String(x == null ? '' : x).toLowerCase().replace(/\s+/g, '');
  const hasAny = (n, arr) => arr.some(k => n.includes(k));
  const HUBNAMES = () => { const m = {}; S.hubs().forEach(h => { m[h.name] = 1; }); O().forEach(o => nodes(o).forEach(x => { m[x] = 1; })); return Object.keys(m); };
  function findHub(n) {
    let best = null, bl = 0;
    HUBNAMES().forEach(h => {
      const keys = [nz(h), nz(sn(h))]; const c = /\(([^)]+)\)/.exec(h); if (c) keys.push(nz(c[1])); const b0 = nz(sn(h)); [b0.replace(/국제/g, ''), b0.replace(/물류/g, ''), b0.replace(/국제|물류/g, '')].forEach(k => { if (k.length >= 3) keys.push(k); });   // 인천국제공항 → 인천공항 같은 줄임말
      keys.forEach(k => { if (k.length >= 2 && n.includes(k) && k.length > bl) { best = h; bl = k.length; } });
    });
    return best;
  }
  const IT = {
    head: ['배송', '운송', '수송', '운반', '보내', '출하중', '가고', '가는', '향하', '향해', '향한', '이동중', '오고', '들어오', '도착예정', '도착할', '가려', 'heading', 'toward', 'delivering', 'shippingto', 'intransit', 'đangvậnchuyển', 'đanggiao', 'goingto', 'tothe', 'đangđến', 'hướng', 'đếnkho'],
    at: ['있는', '있나', '체류', '머무', '머물', '도착해', '대기중', 'stuck', 'staying', 'waitingat', 'đangở', 'tại', 'ở'],
    passed: ['출발', '거쳐', '거친', '지나', '통과', '경유', '출발한', '떠난', 'passed', 'via', 'through', 'leftfrom', 'đãqua', 'quá']
  };
  function entity(raw) {
    const n = nz(raw); if (n.length < 2) return null;
    const act0 = act();
    // ① 거점
    const hub = findHub(n);
    if (hub) {
      const nm = sn(hub), kind = hasAny(n, IT.head) ? 'head' : hasAny(n, IT.passed) ? 'passed' : hasAny(n, IT.at) ? 'at' : 'all';
      const rowT = (o, x) => oRow(o, x);
      let rows = [], title, basis, hyp = '', actTx = '', lim = '';
      if (kind === 'head') {
        const mv = DC.moving().filter(x => x.to === hub);
        const later = act0.filter(o => { const i = nodes(o).indexOf(hub); if (i < 0 || mv.some(x => x.o.no === o.no)) return false; const p = DC.position(o); return p.state === 'none' || ((p.state === 'at' || p.state === 'out') && p.idx < i); });
        title = T(`${nm}(으)로 가고 있는 오더`, `Orders heading to ${nm}`, `Đơn đang đến ${nm}`);
        const a = mv.length ? `<div><b>${E(T('지금 이동 중 (다음 도착지가 이 거점)', 'Moving now (next stop is this hub)', 'Đang chạy (điểm đến kế tiếp là hub này)'))} ${mv.length}</b></div>` + ol(mv, x => oRow(x.o, `${E(sn(x.from))} → ${E(nm)} · ${x.elapsed != null ? fd(x.elapsed) : '-'} / ${T('표준', 'std', 'chuẩn')} ${x.std != null ? fd(x.std) : '-'}${x.over ? ' <b style="color:#b91c1c">' + T('초과', 'over', 'quá') + '</b>' : ''}`)) : `<div>${E(T('지금 이 거점을 향해 이동 중인 오더는 없습니다.', 'No order is moving toward this hub now.', 'Hiện không có đơn nào đang đến hub này.'))}</div>`;
        const b = later.length ? `<div style="margin-top:6px"><b>${E(T('경로상 이후 경유·도착 예정', 'Scheduled later on the route', 'Dự kiến đi qua/đến sau'))} ${later.length}</b></div>` + ol(later, o => oRow(o, `${T('현재', 'now', 'hiện')} ${E(DC.position(o).last ? sn(DC.position(o).last.hub) : T('출발 전', 'not departed', 'chưa xuất phát'))}`)) : '';
        return R(`${title} ${mv.length}${T('건', '', ' đơn')}`, a + b, { basis: T('거점 OUT 후 다음 거점 IN 전인 오더 중 다음 도착지 = 해당 거점. 이후 예정은 경로에 포함된 미도착 오더', 'In transit (after OUT, before next IN) whose next stop is the hub; later = hub still ahead on route', 'Đang chạy (sau OUT, trước IN kế tiếp) có điểm đến kế tiếp là hub; sau đó = hub còn phía trước'), go: ['map.html', T('위치추적', 'Tracking', 'Theo dõi')], q: { id: 'H', ko: raw } });
      }
      if (kind === 'at') {
        const L = act0.filter(o => { const p = DC.position(o); return p.state === 'at' && p.last.hub === hub; });
        const r = REF();
        return R(`${nm} ${T('체류 중 오더', 'Orders at hub', 'Đơn đang ở hub')} ${L.length}${T('건', '', ' đơn')}`, ol(L, o => oRow(o, `${T('체류', 'dwell', 'lưu')} ${fd(mn(td(DC.position(o).last.time), r))}`)), { basis: T('해당 거점 IN 이후 OUT이 없는 진행 오더', 'Open orders with IN at the hub and no OUT yet', 'Đơn có IN tại hub và chưa OUT'), go: ['hubscan.html', T('거점 In/Out', 'Hub In/Out', 'Hub In/Out')], q: { id: 'H', ko: raw } });
      }
      if (kind === 'passed') {
        const L = O().filter(o => DC.evsOf(o).some(e => e.hub === hub && e.event === 'OUT'));
        return R(`${nm} ${T('출발·경유 완료 오더', 'Orders that left the hub', 'Đơn đã rời hub')} ${L.length}${T('건', '', ' đơn')}`, ol(L, o => oRow(o, '')), { basis: T('해당 거점 OUT 이벤트가 있는 오더', 'Orders with an OUT event at the hub', 'Đơn có sự kiện OUT tại hub'), go: ['map.html', T('위치추적', 'Tracking', 'Theo dõi')], q: { id: 'H', ko: raw } });
      }
      const L = O().filter(o => nodes(o).includes(hub));
      return R(`${nm} ${T('관련 오더', 'Orders via hub', 'Đơn liên quan hub')} ${L.length}${T('건', '', ' đơn')}`, ol(L, o => oRow(o, '')), { basis: T('경로에 해당 거점이 포함된 오더', 'Orders whose route includes the hub', 'Đơn có tuyến chứa hub'), lim: T('"가고 있는/있는/거친"을 붙여 물으면 상태별로 좁혀 답합니다.', 'Add "heading to / at / passed" to narrow down.', 'Thêm "đang đến / đang ở / đã qua" để lọc.'), q: { id: 'H', ko: raw } });
    }
    // ② 제품
    const pr = S.products().filter(p => nz(p.name).length >= 2 && (n.includes(nz(p.name)) || (p.code && n.includes(nz(p.code))))).sort((a, b) => nz(b.name).length - nz(a.name).length)[0];
    if (pr) {
      const L = O().filter(o => ordItems(o).some(i => i.product === pr.name));
      const qty = sum(L.map(o => sum(ordItems(o).filter(i => i.product === pr.name).map(i => i.qty))));
      const m = grp(L, o => o.status);
      return R(`${pr.name} ${T('오더', 'orders', 'đơn')} ${L.length}${T('건', '', ' đơn')} · ${T('수량', 'qty', 'SL')} ${qty}`, kv(...Object.keys(m).map(k => [stL(k), m[k].length])) + ol(L, o => oRow(o, `${T('박스', 'boxes', 'thùng')} ${o.boxes}`)), { basis: T('오더 품목에 해당 제품이 포함된 오더', 'Orders containing this product', 'Đơn có chứa sản phẩm này'), go: ['order.html', T('출하오더', 'Orders', 'Đơn hàng')], q: { id: 'H', ko: raw } });
    }
    // ③ 차량·기사
    const vh = S.vehicles().find(v => (v.no && n.includes(nz(v.no))) || (v.driver && nz(v.driver).length >= 2 && n.includes(nz(v.driver))));
    if (vh) {
      const L = DP().filter(d => d.status !== '취소' && (d.vehicleNo === vh.no || d.driver === vh.driver)).map(d => ({ d, o: O().find(x => x.no === d.orderNo) })).filter(x => x.o);
      const run = L.filter(x => x.o.status !== '도착완료');
      return R(`${vh.driver} · ${vh.no} ${T('운행', 'trips', 'chuyến')} ${L.length}${T('건', '', ' chuyến')}`, kv([T('진행 중', 'Open', 'Đang chạy'), run.length], [T('완료', 'Done', 'Xong'), L.length - run.length], [T('차량 상태', 'Vehicle', 'Xe'), E(vh.status || '-')]) + ol(L, x => oRow(x.o, `${E(sn(x.d.fromHub))} → ${E(sn(x.d.toHub))}`)), { basis: T('배차 이력의 차량번호·기사명', 'Vehicle no. / driver in dispatch history', 'Số xe / tài xế trong lịch sử điều xe'), go: ['dispatch.html', T('차량배차', 'Dispatch', 'Điều xe')], q: { id: 'H', ko: raw } });
    }
    return null;
  }
  // 예시 문장(실제 기준정보 이름으로 생성) — 질문 50 목록의 H 영역에 표시
  function patterns() {
    const hubs = S.hubs().filter(h => O().some(o => nodes(o).includes(h.name)) && h.type !== '출발(자사창고)'), h = hubs[1] || hubs[0], p = S.products()[0], v = S.vehicles()[0], out = [];
    if (h) { const n = sn(h.name); out.push(T(`${n}(으)로 가고 있는 오더`, `Orders heading to ${n}`, `Đơn đang đến ${n}`), T(`${n}에 머물러 있는 오더`, `Orders staying at ${n}`, `Đơn đang ở ${n}`), T(`${n}을(를) 거쳐간 오더`, `Orders that passed ${n}`, `Đơn đã qua ${n}`)); }
    if (p) out.push(T(`${p.name} 출하 현황`, `${p.name} shipment status`, `Tình hình xuất ${p.name}`));
    if (v) out.push(T(`${v.driver} 기사 운행 현황`, `Trips of driver ${v.driver}`, `Chuyến của tài xế ${v.driver}`), T(`${v.no} 차량 배차 현황`, `Dispatches of ${v.no}`, `Điều xe của ${v.no}`));
    return out;
  }

  const GROUPS = [
    [T('A. 출하 준비 (접수·재고·Packing)', 'A. Shipment preparation', 'A. Chuẩn bị xuất hàng')],
    [T('B. 배차·차량', 'B. Dispatch & vehicles', 'B. Điều xe & phương tiện')],
    [T('C. 운송 진행·구간', 'C. Transport progress & legs', 'C. Tiến độ vận chuyển & chặng')],
    [T('D. 지연·리스크', 'D. Delay & risk', 'D. Trễ & rủi ro')],
    [T('E. 도착·인수 (고객사 창고)', 'E. Arrival at customer warehouse', 'E. Đến kho khách hàng')],
    [T('F. 재고·물량', 'F. Stock & volume', 'F. Tồn kho & khối lượng')],
    [T('G. 관리·통제', 'G. Control & governance', 'G. Kiểm soát & quản trị')]
  ];
  items.forEach((x, i) => { x.id = i + 1; });

  // ── 질문 문장 → 질문 번호 (키워드 규칙: 모든 묶음 항목이 문장에 있어야 점수, 묶음 안의 '/'는 대체어) ──
  const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  function match(q) {
    const n = norm(q); let best = null, bs = 0;
    items.forEach(it => {
      [it.ko, it.en, it.vi].forEach(t => { if (n === norm(t) || (n.length >= 6 && norm(t).includes(n))) { if (bs < 99) { best = it; bs = 99; } } });
      it.kw.forEach(pat => {
        let ok = true, sc = 0;
        pat.forEach(g => { const alts = g.split('/'), hit = alts.some(a => a && n.includes(a)); if (!hit) ok = false; else sc += 2; });
        if (ok && sc > bs) { best = it; bs = sc; }
      });
    });
    return bs >= 2 ? { it: best, score: bs } : null;
  }
  function run(id) { const it = items.find(x => x.id === +id); if (!it) return null; try { const r = it.run(); r.q = it; return r; } catch (e) { return { h: T('답변 계산 중 오류', 'Error while computing', 'Lỗi khi tính'), b: E(String(e && e.message || e)), tone: 'n', q: it }; } }
  const text = it => { const l = LN(); return (l === 'en' && it.en) || (l === 'vi' && it.vi) || it.ko; };
  window.AQ = { entity, patterns, items, groups: GROUPS, match, run, text };
})();
