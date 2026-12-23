/* Boardroom 30s rule engine. Works in browser and Node. */
(function (global) {
  "use strict";

  function maskSensitive(text) {
    var out = String(text || "");
    var masked = [];
    function sub(re, label, replacement) {
      if (re.test(out) && masked.indexOf(label) === -1) masked.push(label);
      out = out.replace(re, replacement);
    }
    sub(/\b\d{6}\s*-\s*[1-4]\d{6}\b/g, "주민등록번호", "[주민번호 마스킹]");
    sub(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "이메일", "[이메일 마스킹]");
    sub(/\b01[016789][-\s]?\d{3,4}[-\s]?\d{4}\b/g, "전화번호", "[전화번호 마스킹]");
    sub(/\b0\d{1,2}[-\s]?\d{3,4}[-\s]?\d{4}\b/g, "전화번호", "[전화번호 마스킹]");
    sub(/\b\d{3,4}[-\s]\d{2,6}[-\s]\d{4,}\b/g, "계좌로 보이는 숫자", "[숫자 마스킹]");
    return { text: out, masked: masked };
  }

  var SIGNALS = [
    { key: "money", label: "예산 숫자", re: /(\d[\d,.]*\s*(만원|억원|원|달러|%|퍼센트)|예산|비용|단가|구독료)/, dim: "budget", points: 14,
      fix: "총비용과 월 비용을 숫자로 적기", fixSentence: "총비용과 월 운영비를 숫자로 명시하고 상한을 정하겠습니다." },
    { key: "roi", label: "회수 근거", re: /(ROI|회수|절감|매출|수익|전환율|비용 절감|시간 절약|생산성)/i, dim: "budget", points: 14,
      fix: "절감액이나 매출 기여를 추정식으로 보여주기", fixSentence: "예상 절감액과 회수 기간을 추정식으로 제시하겠습니다." },
    { key: "compare", label: "대안 비교", re: /(대안|비교|기존|현행|하지 않으면|안 하면|경쟁|타사)/, dim: "budget", points: 8,
      fix: "현행 유지안과 비교표 넣기", fixSentence: "현행 유지안과 비교해 비용과 효과를 나란히 보여주겠습니다." },
    { key: "owner", label: "담당 지정", re: /(담당|책임자|운영자|전담|R&R|주관)/i, dim: "execution", points: 13,
      fix: "담당자와 의사결정자 이름 대신 역할로 지정하기", fixSentence: "담당 역할과 의사결정자를 지정해 책임 소재를 분명히 하겠습니다." },
    { key: "schedule", label: "일정", re: /(\d+\s*(주|개월|일|분기)|일정|마감|로드맵|단계|파일럿|시범|PoC)/i, dim: "execution", points: 13,
      fix: "파일럿 기간과 중단 기준 정하기", fixSentence: "4주 파일럿 후 지표가 기준에 못 미치면 중단하겠습니다." },
    { key: "resource", label: "인력 계획", re: /(인력|투입|공수|시간|야근|업무량|자동화|외주)/, dim: "execution", points: 10,
      fix: "투입 공수와 기존 업무 조정안 적기", fixSentence: "투입 공수를 산정하고 기존 업무 중 무엇을 줄일지 정하겠습니다." },
    { key: "metric", label: "성과 지표", re: /(지표|KPI|측정|목표|달성|개선율|오류율|만족도)/i, dim: "risk", points: 12,
      fix: "성공 지표를 숫자로 정하기", fixSentence: "성공 지표를 숫자로 정해 매주 측정하겠습니다." },
    { key: "risk", label: "리스크 대응", re: /(리스크|위험|보안|개인정보|실패|백업|검증|승인|규정|컴플라이언스)/i, dim: "risk", points: 14,
      fix: "가장 큰 리스크와 대응책 적기", fixSentence: "보안과 실패 리스크를 점검하고 대응책과 롤백 계획을 세우겠습니다." },
    { key: "user", label: "사용자 근거", re: /(고객|사용자|직원|현업|수요|인터뷰|설문|요청)/, dim: "risk", points: 8,
      fix: "실제 사용자 수요 근거 붙이기", fixSentence: "현업 인터뷰와 수요 근거를 첨부하겠습니다." }
  ];

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, Math.round(n))); }

  function analyze(rawText, attempt) {
    var maskedResult = maskSensitive(rawText);
    var text = maskedResult.text.trim();
    var lines = text.split(/\n+/).filter(function (l) { return l.trim().length > 0; });
    var found = [], missing = [];
    var dims = { budget: 34, risk: 32, execution: 33 };
    SIGNALS.forEach(function (s) {
      if (s.re.test(text)) { found.push(s); dims[s.dim] += s.points; }
      else missing.push(s);
    });
    if (lines.length >= 3) { dims.execution += 6; dims.budget += 4; }
    if (text.length >= 180) { dims.risk += 5; dims.execution += 4; }
    if (text.length < 40) { dims.budget -= 8; dims.risk -= 8; dims.execution -= 8; }
    dims.budget = clamp(dims.budget, 5, 97);
    dims.risk = clamp(dims.risk, 5, 97);
    dims.execution = clamp(dims.execution, 5, 97);
    var probability = clamp(dims.budget * 0.38 + dims.risk * 0.30 + dims.execution * 0.32, 4, 96);
    var verdict = probability >= 72 ? "승인" : probability >= 48 ? "조건부 승인" : "반려";
    var fixes = missing.slice(0, 3);
    var polish = [
      { label: "숫자 출처", fix: "핵심 숫자의 출처와 측정 방법 적기", fixSentence: "핵심 숫자의 출처와 측정 방법을 함께 적겠습니다." },
      { label: "결정 요청", fix: "오늘 결정해 달라는 요청을 한 문장으로 적기", fixSentence: "이번 회의에서 결정해 주실 사항을 한 문장으로 적겠습니다." },
      { label: "확장 조건", fix: "파일럿 성공 시 확장 조건과 예산 상한 적기", fixSentence: "파일럿이 성공하면 확장 조건과 예산 상한을 다시 승인받겠습니다." }
    ];
    while (fixes.length < 3) fixes.push(polish[fixes.length]);
    var topic = (lines[0] || "이 기획안").slice(0, 42);
    var has = function (k) { return found.some(function (s) { return s.key === k; }); };
    var debate = [];
    debate.push({ who: "cfo", mood: has("money") ? "doubt" : "rebut", text: has("money")
      ? "숫자는 있네요. 그런데 그 돈이 언제 돌아옵니까? 회수 시점이 안 보이면 예산은 그냥 지출입니다."
      : "잠깐요. \"" + topic + "\" 좋다 칩시다. 총 얼마 듭니까? 숫자가 없으면 결재가 아니라 소원입니다." });
    debate.push({ who: "lead", mood: has("schedule") ? "doubt" : "rebut", text: has("schedule")
      ? "일정은 잡혀 있어요. 다만 그 기간에 누가 붙습니까? 담당이 비면 일정은 장식입니다."
      : "현장은 더 급해요. 언제 시작해서 언제 끝납니까? 기간이 없으면 팀원들 야근으로 메우게 됩니다." });
    debate.push({ who: "cfo", mood: has("roi") ? "doubt" : "rebut", text: has("roi")
      ? "회수 근거는 인정합니다. 그래도 현행 유지안과 비교했습니까? 안 하는 선택지도 공짜는 아니지만 비교는 해야죠."
      : "ROI가 감으로 쓰여 있어요. 절감액이든 매출이든 추정식 하나는 있어야 임원진이 움직입니다." });
    debate.push({ who: "lead", mood: has("risk") ? "convinced" : "rebut", text: has("risk")
      ? "리스크 대응까지 적었네요. 그럼 파일럿으로 작게 검증하고 지표로 판단합시다."
      : "실패하면 누가 수습합니까? 보안이든 오류든 대응책 없이 전사 적용은 무리예요." });
    debate.push({ who: "cfo", mood: verdict === "승인" ? "convinced" : verdict === "조건부 승인" ? "doubt" : "rebut", text: verdict === "승인"
      ? "좋습니다. 숫자와 일정과 리스크가 맞물려요. 이 정도면 결재 도장 찍을 수 있습니다."
      : verdict === "조건부 승인"
        ? "조건부입니다. 아래 보완점 세 가지만 채우면 통과 확률이 확 오릅니다."
        : "반려입니다. 아이디어가 나쁜 게 아니라 근거가 비어 있어요. 보완해서 다시 오세요." });
    return {
      maskedText: text, maskedKinds: maskedResult.masked, topic: topic,
      dims: dims, probability: probability, verdict: verdict,
      found: found.map(function (s) { return s.label; }),
      fixes: fixes.map(function (s) { return { label: s.label, fix: s.fix, fixSentence: s.fixSentence }; }),
      debate: debate, attempt: attempt || 1
    };
  }

  var MOODS = ["neutral", "doubt", "rebut", "convinced"];
  var STRONG_RE = /(반려|소원|장식|무리|감으로|지출|야근으로|누가 수습)/;

  /* Mood for a turn. Uses turn.mood when valid, otherwise guesses from wording and order. */
  function inferMood(turn, index, total, verdict) {
    if (turn && MOODS.indexOf(turn.mood) !== -1) return turn.mood;
    var text = String((turn && turn.text) || "");
    if (STRONG_RE.test(text)) return "rebut";
    if (/(좋습니다|인정|맞물려|통과|도장)/.test(text)) return "convinced";
    if (index === total - 1) {
      return verdict === "승인" ? "convinced" : verdict === "반려" ? "rebut" : "doubt";
    }
    if (index === 0) return "doubt";
    return index % 2 === 1 ? "doubt" : "rebut";
  }

  /* Strong punchline turns get the shake impact. */
  function isImpact(turn, mood) {
    return mood === "rebut" || STRONG_RE.test(String((turn && turn.text) || ""));
  }

  /* API is only attempted on a real server, never on GitHub Pages or file:. */
  function canUseApi(hostname, protocol) {
    if (protocol === "file:") return false;
    if (/(^|\.)github\.io$/i.test(String(hostname || ""))) return false;
    return true;
  }

  var PRESETS = [
    { id: "ai-tool", title: "AI 도구 도입안",
      text: "전 직원에게 AI 문서 작성 도구를 도입하겠습니다.\n월 구독료는 인당 3만원, 전체 120명 기준 월 360만원입니다.\n회의록과 보고서 작성 시간을 줄여 야근을 줄이는 것이 목표입니다." },
    { id: "new-project", title: "신규 프로젝트 예산안",
      text: "신규 고객 온보딩 서비스를 만들겠습니다.\n개발 기간은 3개월, 예산은 8천만원을 요청합니다.\n출시 후 신규 가입 전환율을 높이는 것이 목표입니다." },
    { id: "automation", title: "야근 줄이는 자동화 제안",
      text: "주간 정산 보고서를 자동 생성하는 시스템을 만들겠습니다.\n현재 매주 6시간이 걸리는 수작업을 자동화합니다.\n담당은 운영팀, 4주 파일럿 후 오류율과 절감 시간을 측정하겠습니다." }
  ];

  var api = { maskSensitive: maskSensitive, analyze: analyze, PRESETS: PRESETS, SIGNALS: SIGNALS,
    MOODS: MOODS, inferMood: inferMood, isImpact: isImpact, canUseApi: canUseApi };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.BoardroomEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
