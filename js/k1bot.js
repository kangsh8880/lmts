/* K1봇 AI 아이콘 (공용). css/k1bot.css 필요.
   lamp(외부 연결): g 연결 · y 지연/키워드 모드 · r 끊김/오류 · o 꺼짐
   ring(결과 상태): g 양호 · y 주의 · r 위험 · n 판정 기준 없음
   line: solid=사실(데이터 계산) · dash=가설(추정)   busy: 분석 중이면 공전 점 표시 */
const K1Bot={
 icon(size,o){o=o||{};const l=o.lamp||'g',r=o.ring||'n';
  return `<span class="k1 l${l} r${r}${o.line==='dash'?' ds':''}${o.busy?' busy':''}" style="--s:${size}px"><span class="fl"><i class="ant"></i><i class="ball"></i><i class="ring"></i><i class="head"></i><i class="eye e1"></i><i class="eye e2"></i><i class="ring f"></i><i class="orb"><i class="ox"><i class="oy"></i></i></i></span><i class="sh"></i></span>`},
 ringName:{g:'양호',y:'주의',r:'위험',n:'기준 없음'},
 lampName:{g:'연결됨',y:'지연 · 키워드 모드',r:'끊김 · 오류',o:'꺼짐'}
};
if(typeof window!=='undefined')window.K1Bot=K1Bot;
