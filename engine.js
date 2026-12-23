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

  /* chip: strong retry sentence that actually fills the signal */
  var SIGNALS = [
    { key: "money", label: "예산 숫자", re: /(\d[\d,.]*\s*(천만원|만원|억원|원|달러|%|퍼센트)|예산|비용|단가|구독료)/, dim: "budget", points: 22,
      fix: "총비용과 월 비용을 숫자로 적기", fixSentence: "총비용과 월 운영비를 숫자로 명시하고 상한을 정하겠습니다.",
      chip: { label: "총비용 숫자 명시", sentence: "총비용과 월 운영비를 숫자로 명시하고 예산 상한을 넘으면 집행을 멈추겠습니다." } },
    { key: "roi", label: "회수 근거", re: /(ROI|회수|절감|매출|수익|전환율|비용 절감|시간 절약|생산성)/i, dim: "budget", points: 22,
      fix: "절감액이나 매출 기여를 추정식으로 보여주기", fixSentence: "예상 절감액과 회수 기간을 추정식으로 제시하겠습니다.",
      chip: { label: "회수 기간 계산", sentence: "절감 시간을 금액으로 환산해 6개월 안에 회수되는지 추정식으로 제시하겠습니다." } },
    { key: "compare", label: "대안 비교", re: /(대안|비교|기존|현행|하지 않으면|안 하면|경쟁|타사)/, dim: "budget", points: 14,
      fix: "현행 유지안과 비교표 넣기", fixSentence: "현행 유지안과 비교해 비용과 효과를 나란히 보여주겠습니다.",
      chip: { label: "현행안 비교표", sentence: "현행 유지안과 비교해 비용과 효과를 표로 나란히 보여주겠습니다." } },
    { key: "owner", label: "담당 지정", re: /(담당|책임자|운영자|전담|R&R|주관)/i, dim: "execution", points: 20,
      fix: "담당자와 의사결정자 이름 대신 역할로 지정하기", fixSentence: "담당 역할과 의사결정자를 지정해 책임 소재를 분명히 하겠습니다.",
      chip: { label: "담당 역할 지정", sentence: "운영팀이 전담하고 의사결정은 부서장이 주관해 책임 소재를 분명히 하겠습니다." } },
    { key: "schedule", label: "일정", re: /(\d+\s*(주|개월|일|분기)|일정|마감|로드맵|단계|파일럿|시범|PoC)/i, dim: "execution", points: 20,
      fix: "파일럿 기간과 중단 기준 정하기", fixSentence: "4주 파일럿 후 지표가 기준에 못 미치면 중단하겠습니다.",
      chip: { label: "4주 파일럿 일정", sentence: "4주 파일럿 일정으로 먼저 검증하고 기준에 못 미치면 중단하겠습니다." } },
    { key: "resource", label: "인력 계획", re: /(인력|투입|공수|시간|야근|업무량|자동화|외주)/, dim: "execution", points: 16,
      fix: "투입 공수와 기존 업무 조정안 적기", fixSentence: "투입 공수를 산정하고 기존 업무 중 무엇을 줄일지 정하겠습니다.",
      chip: { label: "투입 공수 산정", sentence: "투입 공수는 주 4시간으로 산정하고 기존 업무 중 무엇을 줄일지 정하겠습니다." } },
    { key: "metric", label: "성과 지표", re: /(지표|KPI|측정|개선율|오류율|만족도|\d+\s*(%|퍼센트))/i, dim: "risk", points: 20,
      fix: "성공 지표를 숫자로 정하기", fixSentence: "성공 지표를 숫자로 정해 매주 측정하겠습니다.",
      chip: { label: "KPI 숫자 추가", sentence: "성공 지표는 작업 시간 30% 절감으로 정하고 매주 측정해 기준에 못 미치면 중단하겠습니다." } },
    { key: "risk", label: "리스크 대응", re: /(리스크|위험|보안|개인정보|실패|백업|검증|승인|규정|컴플라이언스)/i, dim: "risk", points: 22,
      fix: "가장 큰 리스크와 대응책 적기", fixSentence: "보안과 실패 리스크를 점검하고 대응책과 롤백 계획을 세우겠습니다.",
      chip: { label: "리스크 대응책", sentence: "보안과 개인정보 리스크를 점검하고 실패 시 롤백 계획을 세우겠습니다." } },
    { key: "user", label: "사용자 근거", re: /(고객|사용자|직원|현업|수요|인터뷰|설문|요청)/, dim: "risk", points: 14,
      fix: "실제 사용자 수요 근거 붙이기", fixSentence: "현업 인터뷰와 수요 근거를 첨부하겠습니다.",
      chip: { label: "현업 수요 근거", sentence: "현업 인터뷰와 설문으로 수요 근거를 첨부하겠습니다." } }
  ];

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, Math.round(n))); }

  /* ---------- negation ---------- */
  /* comparison and conditional phrases are not negation */
  var NOT_NEG_RE = /(하지 않으면|안 하면|않으면|없으면|못 미치면|없이도)/g;
  var NEG_RE = /(없다니|없다|없습니다|없어요|없음|없고|없는데|모른다|모릅니다|모르겠|모름|안 ?했|하지 않았|미정|미확정|정해지지|정하지 않|미지정|미수립)/;

  function isNegated(sentence) {
    return NEG_RE.test(String(sentence || "").replace(NOT_NEG_RE, " "));
  }

  function splitSentences(text) {
    var out = [];
    String(text || "").split(/\n+/).forEach(function (line) {
      line.replace(/([.!?])\s+/g, "$1\n").split("\n").forEach(function (s) {
        s = s.trim();
        if (s) out.push(s);
      });
    });
    return out;
  }

  /* ---------- number facts ---------- */
  function toMan(num, unit) {
    var n = parseFloat(String(num).replace(/,/g, ""));
    if (!isFinite(n)) return null;
    if (unit === "억") return n * 10000;
    if (unit === "천만") return n * 1000;
    if (unit === "백만") return n * 100;
    return n;
  }
  function comma(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  function fmtMan(v) {
    v = Math.round(v);
    if (v >= 10000) {
      var eok = Math.floor(v / 10000), rest = v % 10000;
      return eok + "억" + (rest ? " " + comma(rest) + "만원" : "원");
    }
    return comma(v) + "만원";
  }

  var AMOUNT = "(\\d[\\d,.]*)\\s*(억|천만|백만|만)\\s*원";
  function extractFacts(text) {
    var f = {};
    var m = text.match(new RegExp("(?:^|[^개])월\\s*(?:구독료|비용|운영비|예산|사용료|이용료)?\\s*(?:은|는|이|가)?\\s*" + AMOUNT));
    if (m) f.monthly = toMan(m[1], m[2]);
    m = text.match(new RegExp("인당\\s*(?:월\\s*)?" + AMOUNT));
    if (m) f.perPerson = toMan(m[1], m[2]);
    m = text.match(new RegExp("(?:총|1년|연간|연)\\s*(?:예산|비용|총액)?\\s*(?:은|는|이|가)?\\s*" + AMOUNT));
    if (m) f.annualOrTotal = toMan(m[1], m[2]);
    m = text.match(new RegExp(AMOUNT));
    if (m) f.amount = toMan(m[1], m[2]);
    m = text.match(/(\d[\d,]*)\s*명/);
    if (m) f.people = parseInt(m[1].replace(/,/g, ""), 10);
    m = text.match(/(\d+)\s*(개월|주|일)/);
    if (m) f.period = m[1] + m[2];
    m = text.match(/(\d+(?:\.\d+)?)\s*(%|퍼센트)/);
    if (m) f.percent = m[1] + "%";
    m = text.match(/(\d+(?:\.\d+)?)\s*시간/);
    if (m) f.hours = m[1] + "시간";
    return f;
  }

  /* ---------- topic type and number roles ---------- */
  function classifyTopic(text) {
    var t = String(text || "");
    /* culture and morale complaints first, so a salary mention inside a
       no-fun complaint does not turn it into a pay negotiation */
    if (/(노잼|재미없|재미 없|재미가 없|지루|몰입이 안|몰입도|번아웃|조직문화|분위기|수직적|성장 정체|의욕이 없|사기가 떨어)/.test(t)) return "morale";
    if (/(채용\s*(승인|해|하|을|요청)|사람을 뽑|인력 충원|헤드카운트|신규 인력|증원)/.test(t)) return "hiring";
    /* Pay nouns alone are not a negotiation: require a bargaining cue, so
       a playful line mentioning a salary is not read as a pay claim. */
    if (/(연봉|월급|급여|성과급|보너스|인센티브|처우)/.test(t) &&
        /(적은|적다|올려|인상|보상|동결|재협상|희망|원하는|협상)/.test(t)) return "compensation";
    if (/(돈\s*(좀\s*)?(더|올려)|돈\s*주세요|돈\s*줘|퇴사|이직|사직|그만두겠|그만둘|보상해\s*주세요|보상해줘)/.test(t)) return "morale";
    if (/(외주|아웃소싱|업체에 맡|프리랜서 계약|파트너사 계약)/.test(t)) return "outsourcing";
    if (/(가격\s*(을\s*)?(인상|올리)|요금 인상|이용료[^.]{0,12}인상|구독[^.]{0,12}가격[^.]{0,12}(인상|올리)|단가 인상)/.test(t)) return "pricing";
    if (/(마케팅|광고|캠페인|브랜드 인지도|전광판|인플루언서|프로모션)/.test(t)) return "marketing";
    if (/(사무실 이전|사무 공간|오피스 이전|사무실[^.]{0,10}(이사|이전|좁)|임대 계약)/.test(t)) return "office";
    if (/(재택|원격 근무|하이브리드 근무)/.test(t)) return "remote";
    if (/(복지|회식|워크샵|조식|카페테리아|간식|휴가 제도|연차 제도|사기 충전)/.test(t)) return "welfare";
    if (/(장비|노트북|맥북|모니터|의자|키보드|컴퓨터 교체|기기 지급|하드웨어)/.test(t)) return "equipment";
    if (/(교육|컨퍼런스|강의|코칭|세미나|자격증|연수|워크숍 참석)/.test(t)) return "education";
    if (/(신규 사업|신사업|시장 진출|새로운 사업|사업 아이디어|사업 확장)/.test(t)) return "newbiz";
    if (/(자동화|수작업|반복 업무|자동 생성|RPA|챗봇)/i.test(t)) return "automation";
    if (/(도구|구독|라이선스|소프트웨어|솔루션|플랫폼 도입|툴을|툴 도입)/.test(t)) return "tool";
    if (/(프로젝트|서비스|개발|출시|신규|예산)/.test(t)) return "project";
    var stripped = t.replace(/[\s\d,.!?~\-]/g, "");
    if (t.trim().length < 25 || stripped.length < 6) return "vague";
    return "other";
  }

  /* Tag each amount with its role from nearby keywords, so a revenue
     figure or a current salary is never read as a budget request. */
  function extractRoles(sentences) {
    var roles = {};
    var re = /(\d[\d,.]*)\s*(억|천만|백만|만)(?:\s*원)?/g;
    (sentences || []).forEach(function (s) {
      var m;
      re.lastIndex = 0;
      while ((m = re.exec(s)) !== null) {
        var v = toMan(m[1], m[2]);
        if (v == null) continue;
        var before = s.slice(Math.max(0, m.index - 26), m.index);
        var after = s.slice(m.index + m[0].length, m.index + m[0].length + 14);
        var ctx = before + " " + after;
        if (/(인상액|인상분|인상 요구액)/.test(before)) { if (roles.raiseAmount == null) roles.raiseAmount = v; }
        else if (/(희망|목표|원하는)[^0-9]{0,6}(연봉|급여|월급)/.test(before)) { if (roles.desiredSalary == null) roles.desiredSalary = v; }
        else if (/현재\s*(연봉|급여|월급)/.test(before)) { if (roles.currentSalary == null) roles.currentSalary = v; }
        else if (/(연봉|급여|월급)/.test(before)) {
          if (/(올려|인상|까지|원합니다|희망)/.test(after) && roles.desiredSalary == null) roles.desiredSalary = v;
          else if (roles.currentSalary == null) roles.currentSalary = v;
        }
        else if (/(영업이익|이익|마진)/.test(before)) { if (roles.profit == null) roles.profit = v; }
        else if (/(매출|성과|수익)/.test(before)) { if (roles.revenue == null) roles.revenue = v; }
        else if (/(비용|예산|구독료|요청|총액)/.test(ctx)) { if (roles.cost == null) roles.cost = v; }
      }
      var pc = s.match(/(?:기여율|기여도)[^0-9]{0,6}(\d+(?:\.\d+)?)\s*(%|퍼센트)/);
      if (pc && roles.contributionPercent == null) roles.contributionPercent = pc[1] + "%";
    });
    return roles;
  }

  var COMP_SIGNALS = [
    { key: "desired", label: "희망 연봉", re: /(희망|목표|원하는)\s*(연봉|급여|월급)|인상액|인상 요구액/, dim: "budget", points: 22,
      fix: "희망 연봉과 인상액을 숫자로 명시하기",
      fixSentence: "희망 연봉과 인상액을 숫자로 명시하고 업계 시장 밴드와 동료 형평성 기준으로 비교하겠습니다.",
      chip: { label: "희망 연봉 명시", sentence: "희망 연봉과 인상액을 숫자로 명시하고 업계 시장 밴드와 동료 형평성 기준으로 비교하겠습니다." } },
    { key: "profit", label: "이익 기여", re: /(영업이익|이익 기여|마진|원가)/, dim: "budget", points: 22,
      fix: "매출이 아니라 이익 기여액 보여주기",
      fixSentence: "영업이익 기여액을 숫자로 제시하고 대체 채용 비용과 이탈 리스크를 함께 계산하겠습니다.",
      chip: { label: "이익 기여 명시", sentence: "영업이익 기여액을 숫자로 제시하고 대체 채용 비용과 이탈 리스크를 함께 계산하겠습니다." } },
    { key: "contribution", label: "본인 기여", re: /(기여율|본인 기여|기여도|담당 매출|주도)/, dim: "execution", points: 20,
      fix: "성과 중 본인 기여율 명시하기",
      fixSentence: "성과 중 본인 기여율을 숫자로 명시하고 핵심 계약이 내년에도 지속되는지 보여주겠습니다.",
      chip: { label: "본인 기여율 명시", sentence: "성과 중 본인 기여율을 숫자로 명시하고 핵심 계약이 내년에도 지속되는지 보여주겠습니다." } },
    { key: "fairness", label: "형평성 기준", re: /(형평|시장|업계|동료|밴드|비교)/, dim: "risk", points: 16,
      fix: "동료와 시장 기준 대비 형평성 보여주기",
      fixSentence: "동료 형평성과 업계 시장 밴드 기준으로 비교하겠습니다.",
      chip: { label: "형평성 기준 명시", sentence: "동료 형평성과 업계 시장 밴드 기준으로 비교하겠습니다." } },
    { key: "sustainability", label: "성과 지속성", re: /(지속|내년|반복 매출|계약 유지|파이프라인|재계약)/, dim: "risk", points: 16,
      fix: "성과가 내년에도 지속되는지 보여주기",
      fixSentence: "핵심 계약이 내년에도 지속되는지 보여주겠습니다.",
      chip: { label: "성과 지속성 명시", sentence: "핵심 계약이 내년에도 지속되는지 보여주겠습니다." } },
    { key: "retention", label: "이탈 리스크", re: /(이탈|대체|채용 비용|인수인계|핵심 인력|퇴사)/, dim: "execution", points: 16,
      fix: "대체 인력과 이탈 비용 계산하기",
      fixSentence: "대체 채용 비용과 이탈 리스크를 함께 계산하겠습니다.",
      chip: { label: "이탈 비용 명시", sentence: "대체 채용 비용과 이탈 리스크를 함께 계산하겠습니다." } }
  ];

  var COMP_META = {
    "반려": { stamp: "연봉 협상 결렬", headline: "희망액이 없어서 협상이 시작도 못 했습니다." },
    "조건부 승인": { stamp: "인사팀 재검토 각", headline: "조금만 채우면 됩니다. 인사팀 재검토 각입니다." },
    "승인": { stamp: "연봉 인상 확정", headline: "성과와 이익과 희망액이 맞물렸습니다. 연봉 인상 확정입니다." }
  };

  function analyzeCompensation(ctx) {
    var roles = ctx.roles, plain = ctx.plain;
    var found = [], missing = [];
    var dims = { budget: 26, risk: 26, execution: 26 };
    COMP_SIGNALS.forEach(function (s) {
      if (plain.some(function (p) { return s.re.test(p); })) { found.push(s); dims[s.dim] += s.points; }
      else missing.push(s);
    });
    if (roles.revenue != null) dims.budget += 18;
    if (roles.currentSalary != null) dims.budget += 10;
    if (roles.desiredSalary != null) dims.budget += 6;
    if (roles.profit != null) dims.budget += 6;
    if (roles.contributionPercent) dims.execution += 6;
    var negPenalty = Math.min(12, ctx.negSentences.length * 4);
    dims.risk -= negPenalty;
    dims.execution -= negPenalty;
    dims.budget = clamp(dims.budget, 5, 97);
    dims.risk = clamp(dims.risk, 5, 97);
    dims.execution = clamp(dims.execution, 5, 97);
    var probability = clamp(dims.budget * 0.40 + dims.risk * 0.32 + dims.execution * 0.28, 4, 96);
    var verdict = verdictOf(probability);
    var has = function (k) { return found.some(function (s) { return s.key === k; }); };
    var rev = roles.revenue != null ? fmtMan(roles.revenue) : null;
    var cur = roles.currentSalary != null ? fmtMan(roles.currentSalary) : null;
    var want = roles.desiredSalary != null ? fmtMan(roles.desiredSalary) : null;
    var debate = [];
    var cfo1;
    if (want && cur && roles.desiredSalary > roles.currentSalary) {
      cfo1 = "희망 연봉 " + want + ", 현재 " + cur + " 대비 인상액은 " +
        fmtMan(roles.desiredSalary - roles.currentSalary) + "입니다. " +
        (rev ? "매출 " + rev + " 중 이익과 본인 기여가 그 인상액을 감당합니까?" : "그 인상액을 감당할 이익 근거가 어디 있습니까?");
    } else if (rev && cur) {
      cfo1 = "매출 " + rev + "은 성과로 인정합니다. 그런데 그 매출에서 이익이 얼마 남았고, 본인 기여는 몇 퍼센트입니까? 연봉 " +
        cur + "이 적다는 말만으로는 인상액을 정할 수 없습니다. 그래서 얼마를 원합니까?";
    } else if (cur) {
      cfo1 = "연봉 " + cur + "이 적다는 주장은 알겠습니다. 그런데 희망 연봉이 얼마입니까? 인상액이 없으면 협상 테이블에 올릴 숫자가 없습니다.";
    } else if (rev) {
      cfo1 = "매출 " + rev + "은 성과로 인정합니다. 그런데 현재 연봉과 희망 연봉이 둘 다 없네요. 얼마에서 얼마로 올리자는 겁니까?";
    } else {
      cfo1 = "연봉 얘기인 건 알겠습니다. 그런데 현재 연봉도, 희망 연봉도, 성과 숫자도 없네요. 숫자가 없으면 협상이 아니라 하소연입니다.";
    }
    debate.push({ who: "cfo", mood: want ? "doubt" : "rebut", text: cfo1 });
    var lead1 = (has("fairness") && has("sustainability"))
      ? "형평성 기준과 성과 지속성까지 적었네요. 그럼 팀 안에서도 설명이 됩니다. 같은 기준을 동료에게도 적용할 수 있는지만 확인합시다."
      : "팀 입장에서는 형평성이 먼저예요. 같은 성과를 낸 동료와 기준이 다르면 팀이 흔들립니다. 그리고 이 성과가 내년에도 지속됩니까, 올해 한 번입니까?";
    debate.push({ who: "lead", mood: (has("fairness") && has("sustainability")) ? "doubt" : "rebut", text: lead1 });
    if (ctx.negSentences.length) {
      var q = ctx.negSentences[0].replace(/[.!?\s]+$/, "");
      if (q.length > 26) q = q.slice(0, 26) + "...";
      debate.push({ who: "lead", mood: "rebut",
        text: "'" + q + "'라고 쓰셨네요. 정해지지 않은 숫자로는 연봉 협상을 시작할 수 없습니다." });
    }
    var cfo2 = (has("profit") && has("contribution"))
      ? "이익 기여와 본인 기여율이 보이니 숫자는 맞물립니다. 남은 건 인건비 비중이 매출 대비 적정한지, 형평성 기준과 어긋나지 않는지입니다."
      : (rev ? "매출 " + rev + "이어도 남는 이익이 안 보이면 인상 재원이 없습니다. 매출이 아니라 이익 기여와 본인 기여율로 다시 가져오세요."
             : "성과 숫자가 이익으로 이어지는지 안 보입니다. 매출이 아니라 이익 기여와 본인 기여율로 다시 가져오세요.");
    debate.push({ who: "cfo", mood: (has("profit") && has("contribution")) ? "doubt" : "rebut", text: cfo2 });
    var lead2 = has("retention")
      ? "대체 인력과 이탈 리스크까지 계산했네요. 핵심 인력이 빠지는 비용이 더 크다는 논리는 통합니다."
      : "솔직히 이탈하면 대체 인력을 뽑는 비용이 더 큽니다. 다만 그 논리만으로 올리면 다음 사람도 같은 카드를 꺼냅니다. 성과 기준을 같이 정합시다.";
    debate.push({ who: "lead", mood: has("retention") ? "convinced" : "rebut", text: lead2 });
    debate.push({ who: "cfo", mood: verdict === "승인" ? "convinced" : verdict === "조건부 승인" ? "doubt" : "rebut", text: verdict === "승인"
      ? "좋습니다. 성과와 이익과 희망액이 맞물려요. 이 정도면 연봉 인상안 결재하겠습니다."
      : verdict === "조건부 승인"
        ? "조건부입니다. 아래 보완점 세 가지만 채우면 인상 폭을 확정할 수 있습니다."
        : "반려입니다. 매출 자랑만으로는 연봉을 올릴 수 없습니다. 희망액과 기여율과 이익을 적어 다시 오세요." });
    var fixes = missing.slice(0, 3);
    var polish = [
      { label: "숫자 출처", fix: "성과 숫자의 출처와 측정 방법 적기", fixSentence: "성과 숫자의 출처와 측정 방법을 함께 적겠습니다." },
      { label: "인상 시점", fix: "인상 적용 시점과 소급 여부 적기", fixSentence: "인상 적용 시점과 소급 여부를 함께 적겠습니다." },
      { label: "다음 목표", fix: "인상 후 다음 성과 목표 적기", fixSentence: "인상 후 다음 성과 목표를 숫자로 적겠습니다." }
    ];
    while (fixes.length < 3) fixes.push(polish[fixes.length]);
    var wantAmt = roles.currentSalary != null ? Math.round(roles.currentSalary * 1.25 / 100) * 100 : 7500;
    var profitAmt = roles.revenue != null ? Math.round(roles.revenue * 0.2 / 100) * 100 : 10000;
    var numericSentence = {
      desired: "희망 연봉은 " + fmtMan(wantAmt) + "이며 인상액은 " +
        fmtMan(Math.max(100, wantAmt - (roles.currentSalary || 6000))) +
        "입니다. 업계 시장 밴드와 동료 형평성 기준으로 비교했습니다.",
      contribution: "성과 중 본인 기여율은 60%이며 핵심 계약이 내년에도 지속됩니다.",
      profit: "영업이익 기여액은 " + fmtMan(profitAmt) + "이며 대체 채용 비용과 이탈 리스크를 함께 계산했습니다."
    };
    fixes.forEach(function (f) { if (numericSentence[f.key]) f.fixSentence = numericSentence[f.key]; });
    var chips = [];
    ["desired", "contribution", "profit", "fairness", "sustainability", "retention"].forEach(function (k) {
      if (chips.length >= 3) return;
      var s = COMP_SIGNALS.filter(function (x) { return x.key === k; })[0];
      if (!has(k)) chips.push({ label: s.chip.label, sentence: numericSentence[k] || s.chip.sentence });
    });
    polish.forEach(function (p) { if (chips.length < 3) chips.push({ label: p.label, sentence: p.fixSentence }); });
    var meta = COMP_META[verdict];
    return {
      maskedText: ctx.text, maskedKinds: ctx.maskedKinds, topic: ctx.topic, type: "compensation",
      dims: dims, probability: probability, verdict: verdict,
      headline: meta.headline, stamp: meta.stamp,
      found: found.map(function (s) { return s.label; }),
      foundKeys: found.map(function (s) { return s.key; }),
      facts: ctx.facts, roles: roles, negations: ctx.negSentences,
      fixes: fixes.map(function (s) { return { label: s.label, fix: s.fix, fixSentence: s.fixSentence }; }),
      chips: chips, debate: debate, punchline: pickPunchline(debate), attempt: ctx.attempt
    };
  }

  /* ---------- typed topics beyond project, tool, automation ---------- */
  /* Each type gets its own questions and retry chips, so a morale or
     hiring case never hears project schedule and security templates. */
  var TYPE_DEFS = {
    morale: {
      cfo: "노잼은 감상이지 결재 사유가 아닙니다. 돈 얘기라면 얼마를, 왜 원하는지부터 적으세요. 성과, 시장 기준, 이탈 비용 중 근거가 하나는 있어야 합니다.",
      lead: "재미없다는 게 반복 업무 때문입니까, 성장 정체입니까? 팀 몰입이 떨어지는 신호인지, 본인만 그런지도 봐야 해요. 돈만 올리면 해결됩니까, 역할이 그대로면 한 달 뒤 또 노잼입니다.",
      cfo2: "희망 금액도 성과 근거도 없으면 인사팀도 숫자를 못 만듭니다. 얼마를 원하는지, 그 금액의 시장 기준이 뭔지 가져오세요.",
      lead2: "노잼인 이유를 구체화하세요. 반복인지 과중인지 성장인지에 따라 답이 돈, 역할 조정, 성장 계획으로 갈립니다. 퇴사 신호라면 그 신호의 근거도 같이 적어야 합니다.",
      cfo2ok: "희망 금액과 성과 근거가 보이니 숫자는 잡힙니다. 남은 건 시장 기준과 동료 형평성에 어긋나지 않는지입니다.",
      lead2ok: "이유와 개선안이 같이 있네요. 돈만이 아니라 역할과 성장까지 건드리면 팀 몰입이 실제로 움직입니다.",
      stamps: { "반려": "노잼 사유 반려", "조건부 승인": "인사팀 면담 각", "승인": "처우 개선 확정" },
      headlines: { "반려": "노잼과 돈 요구만으로는 결재가 안 됩니다.", "조건부 승인": "근거를 채우면 인사팀 면담 각입니다.", "승인": "금액과 근거와 이유가 맞물렸습니다. 처우 개선 확정입니다." },
      chips: [
        { label: "희망 금액 명시", sentence: "희망 금액은 연 1,500만원 인상이며 업계 시장 밴드와 동료 형평성 기준으로 비교했습니다. 현업 설문으로 수요 근거도 첨부하겠습니다." },
        { label: "성과 근거 명시", sentence: "영업이익 기여액은 1억원이며 본인 기여율은 60%입니다. 핵심 계약이 내년에도 지속되고 대체 채용 비용과 이탈 리스크를 함께 계산했습니다." },
        { label: "노잼인 이유 구체화", sentence: "노잼인 이유는 반복 업무와 성장 정체입니다. 역할 조정과 성장 계획을 4주 단위로 측정하고 담당 역할과 의사결정자를 지정하겠습니다." }
      ]
    },
    hiring: {
      cfo: "채용은 고정 인건비가 늘어나는 결정입니다. 연봉 총액과 그 사람이 창출할 매출이나 절감액, 손익분기 시점을 숫자로 보여주세요.",
      lead: "급한 공백인 건 알겠어요. 기존 인력 재배치나 업무 축소로 버틸 수 있는지도 봤습니까? 뽑은 뒤 온보딩은 누가 맡습니까?",
      cfo2: "사람이 필요하다는 말과 채용이 답이라는 말은 다릅니다. 외주나 계약직과 비용을 비교한 표가 있어야 합니다.",
      lead2: "역할 정의가 흐리면 뽑아도 일이 안 줄어요. 첫 3개월에 맡길 업무와 성과 지표를 적어 주세요.",
      cfo2ok: "인건비와 기대 성과가 숫자로 맞물리네요. 남은 건 채용 시점과 예산 상한입니다.",
      lead2ok: "역할과 온보딩 담당이 잡혀 있으니 현장 부담은 관리 가능합니다.",
      stamps: { "반려": "채용 보류 각", "조건부 승인": "헤드카운트 재검토", "승인": "채용 승인 확정" },
      headlines: { "반려": "인건비 근거가 없어 채용이 보류됩니다.", "조건부 승인": "비교표만 채우면 헤드카운트 재검토 각입니다.", "승인": "역할과 인건비와 성과가 맞물렸습니다. 채용 승인입니다." },
      chips: [
        { label: "인건비와 성과 명시", sentence: "인건비 총액과 채용 비용을 숫자로 명시하고, 절감액 추정식으로 6개월 안에 회수되는지 현행 유지안과 비교해 제시하겠습니다." },
        { label: "역할과 지표 명시", sentence: "첫 3개월 역할과 성공 지표를 숫자로 정해 매주 측정하고, 온보딩 담당 역할과 의사결정자를 지정하겠습니다." },
        { label: "대안 비교 명시", sentence: "계약직과 업무 축소 대안을 비용으로 비교하고, 현업 인터뷰와 설문으로 수요 근거를 첨부하겠습니다." }
      ]
    },
    marketing: {
      cfo: "광고비는 쓰고 나면 사라지는 돈입니다. 고객 획득 비용과 전환율, 매출 기여를 추정식으로 보여주세요. 인지도만으로는 결재가 안 됩니다.",
      lead: "캠페인이 터져도 받을 준비가 됐습니까? 문의와 주문이 몰릴 때 운영팀이 버틸 수 있는지부터 확인합시다.",
      cfo2: "타겟이 누구인지, 채널별 단가가 얼마인지 없으면 예산 배분이 감으로 갑니다. 소규모 테스트로 단가부터 검증하세요.",
      lead2: "소재 제작과 검수 일정이 캠페인 날짜와 맞물립니까? 담당이 비면 광고만 나가고 현장은 터집니다.",
      cfo2ok: "획득 비용과 전환 근거가 보이니 예산 배분이 가능합니다. 남은 건 중단 기준입니다.",
      lead2ok: "운영 대응까지 잡혀 있으니 캠페인 리스크는 관리 가능합니다.",
      stamps: { "반려": "광고비 동결", "조건부 승인": "테스트 집행 각", "승인": "캠페인 집행 확정" },
      headlines: { "반려": "전환 근거가 없어 광고비가 동결됩니다.", "조건부 승인": "테스트로 단가를 검증하면 집행 각입니다.", "승인": "타겟과 단가와 전환이 맞물렸습니다. 캠페인 집행 확정입니다." },
      chips: [
        { label: "획득 비용 명시", sentence: "고객 획득 비용과 전환율을 숫자로 제시하고 절감액과 매출 기여를 추정식으로 계산해 현행 유지안과 비교하겠습니다." },
        { label: "소규모 테스트 명시", sentence: "4주 파일럿 일정으로 소규모 테스트를 먼저 검증하고 성공 지표를 숫자로 정해 매주 측정하겠습니다." },
        { label: "운영 대응 명시", sentence: "운영팀이 전담하고 문의 급증 리스크와 대응책을 세우며 현업 인터뷰로 수요 근거를 첨부하겠습니다." }
      ]
    },
    office: {
      cfo: "사무실 이전은 보증금, 임대료, 인테리어까지 고정비가 통째로 바뀝니다. 총비용과 현 사무실 대비 월 차이, 계약 기간을 숫자로 보여주세요.",
      lead: "위치가 바뀌면 출퇴근이 바뀌어요. 팀원 동선과 고객 방문, 이전 기간 업무 공백을 어떻게 메울지부터 적어 주세요.",
      cfo2: "쾌적하다는 말로는 임대료 인상을 정당화할 수 없습니다. 채용 효과든 생산성이든 측정 가능한 근거가 필요합니다.",
      lead2: "이사 일정과 네트워크, 장비 이전 담당이 잡혀야 합니다. 이전 주에 업무가 멈추면 그 비용도 계산해야 해요.",
      cfo2ok: "총비용과 비교 근거가 보이니 판단이 가능합니다. 남은 건 계약 조건 리스크입니다.",
      lead2ok: "이전 계획과 담당이 잡혀 있으니 현장 혼란은 줄일 수 있습니다.",
      stamps: { "반려": "이전 보류 각", "조건부 승인": "임대 조건 재검토", "승인": "이전 계약 확정" },
      headlines: { "반려": "총비용 근거가 없어 이전이 보류됩니다.", "조건부 승인": "임대 조건만 채우면 재검토 각입니다.", "승인": "비용과 동선과 일정이 맞물렸습니다. 이전 계약 확정입니다." },
      chips: [
        { label: "총비용 비교 명시", sentence: "보증금과 월 임대료, 인테리어 총비용을 숫자로 명시하고 현 사무실 유지안과 비교해 절감액과 회수 기간을 제시하겠습니다." },
        { label: "이전 일정 명시", sentence: "이전 일정은 4주 파일럿처럼 단계로 나누고 담당 역할과 의사결정자를 지정해 업무 공백 리스크와 대응책을 세우겠습니다." },
        { label: "직원 영향 명시", sentence: "직원 설문으로 출퇴근 영향과 수요 근거를 첨부하고 성공 지표를 숫자로 정해 매주 측정하겠습니다." }
      ]
    },
    welfare: {
      cfo: "복지는 한 번 시작하면 줄이기 어려운 고정비입니다. 인당 비용과 연간 총액, 기대 효과를 숫자로 보여주세요.",
      lead: "팀원들이 정말 원하는 복지인지 확인했습니까? 형식적인 회식보다 실속 있는 선택지를 설문으로 골라야 해요.",
      cfo2: "사기 충전은 측정하기 어렵습니다. 만족도나 이직률 같은 지표와 연결하지 않으면 매년 비용만 늘어납니다.",
      lead2: "운영 담당과 신청 절차가 없으면 복지가 아니라 민원 창구가 됩니다. 누가 운영합니까?",
      cfo2ok: "인당 비용과 지표가 보이니 판단이 가능합니다. 남은 건 운영 방식입니다.",
      lead2ok: "선호 조사와 운영 담당이 잡혀 있으니 실속 있는 복지가 됩니다.",
      stamps: { "반려": "복지 예산 반려", "조건부 승인": "선택 복지 재검토", "승인": "복지 제도 확정" },
      headlines: { "반려": "총액과 효과가 없어 복지 예산이 반려됩니다.", "조건부 승인": "선호 조사만 채우면 재검토 각입니다.", "승인": "비용과 선호와 지표가 맞물렸습니다. 복지 제도 확정입니다." },
      chips: [
        { label: "인당 총액 명시", sentence: "인당 비용과 연간 총액을 숫자로 명시하고 현행 유지안과 비교해 예산 상한을 정하겠습니다." },
        { label: "선호 조사 명시", sentence: "직원 설문과 현업 인터뷰로 선호 근거를 첨부하고 만족도 지표를 숫자로 정해 매주 측정하겠습니다." },
        { label: "운영 담당 명시", sentence: "운영팀이 전담하고 신청 절차와 리스크 대응책을 세워 4주 파일럿 후 중단 기준을 정하겠습니다." }
      ]
    },
    remote: {
      cfo: "재택은 비용이 아니라 생산성 제도입니다. 협업 효율과 성과 지표가 떨어지지 않는다는 근거를 숫자로 보여주세요.",
      lead: "원격에서 커뮤니케이션 공백과 근태를 어떻게 관리합니까? 회의와 응답 시간 규칙이 없으면 팀이 흩어져요.",
      cfo2: "출퇴근 절약은 개인 편익입니다. 회사 성과와 연결되는 지표, 보안 비용까지 같이 계산하세요.",
      lead2: "전면 재택과 하이브리드 중 무엇이 팀 업무에 맞습니까? 대면이 필요한 업무 목록부터 적어 주세요.",
      cfo2ok: "성과 지표와 보안 비용이 보이니 제도 판단이 가능합니다.",
      lead2ok: "협업 규칙과 담당이 잡혀 있으니 원격 운영이 가능합니다.",
      stamps: { "반려": "재택 반려 각", "조건부 승인": "하이브리드 재검토", "승인": "재택 제도 확정" },
      headlines: { "반려": "성과 근거가 없어 재택이 반려됩니다.", "조건부 승인": "규칙만 채우면 하이브리드 재검토 각입니다.", "승인": "지표와 규칙이 맞물렸습니다. 재택 제도 확정입니다." },
      chips: [
        { label: "성과 지표 명시", sentence: "성공 지표를 숫자로 정해 매주 측정하고 현행 유지안과 비교해 생산성 변화를 제시하겠습니다." },
        { label: "협업 규칙 명시", sentence: "일일 업무 공유와 응답 시간 규칙을 정하고 담당 역할과 의사결정자를 지정하겠습니다." },
        { label: "보안 비용 명시", sentence: "보안과 개인정보 리스크를 점검하고 장비 비용 총액을 숫자로 명시해 4주 파일럿 후 중단 기준을 정하겠습니다." }
      ]
    },
    equipment: {
      cfo: "장비는 사양이 아니라 총비용으로 봅니다. 대당 가격, 대수, 교체 주기, 기존 장비 처리까지 숫자로 보여주세요.",
      lead: "장비가 좋아지면 업무 속도가 얼마나 오릅니까? 전원 지급인지 필수 인원부터인지 기준이 필요합니다.",
      cfo2: "최신 모델이라는 말은 근거가 아닙니다. 렌탈과 구매, 중고 매각까지 비교한 표를 가져오세요.",
      lead2: "설치와 데이터 이전, 고장 대응 담당이 없으면 장비만 쌓입니다. 운영 계획부터 적어 주세요.",
      cfo2ok: "총비용과 비교표가 보이니 판단이 가능합니다. 남은 건 지급 기준입니다.",
      lead2ok: "운영 담당과 기준이 잡혀 있으니 현장 혼란은 없습니다.",
      stamps: { "반려": "장비 구매 반려", "조건부 승인": "선지급 재검토", "승인": "장비 지급 확정" },
      headlines: { "반려": "총비용 근거가 없어 장비 구매가 반려됩니다.", "조건부 승인": "기준만 채우면 선지급 재검토 각입니다.", "승인": "비용과 기준과 운영이 맞물렸습니다. 장비 지급 확정입니다." },
      chips: [
        { label: "총비용 비교 명시", sentence: "대당 가격과 총비용을 숫자로 명시하고 렌탈안과 현행 유지안을 비교해 절감액을 추정식으로 제시하겠습니다." },
        { label: "지급 기준 명시", sentence: "필수 업무 인원부터 지급하는 기준을 정하고 현업 인터뷰로 수요 근거를 첨부하겠습니다." },
        { label: "운영 계획 명시", sentence: "운영팀이 전담하고 설치 일정과 고장 리스크 대응책을 세워 성공 지표를 숫자로 측정하겠습니다." }
      ]
    },
    education: {
      cfo: "교육비는 다녀온 뒤 남는 게 있어야 합니다. 총비용과 업무 적용 계획, 지식 공유 방식까지 숫자와 일정으로 보여주세요.",
      lead: "교육 기간 업무 공백은 누가 메웁니까? 다녀온 내용을 팀에 전파할 계획이 없으면 개인 스펙만 오릅니다.",
      cfo2: "트렌드를 익힌다는 말로는 항공권과 숙박비를 정당화할 수 없습니다. 온라인 대안과 비용을 비교하세요.",
      lead2: "참석자 선정 기준이 공정해야 합니다. 왜 이 사람인지, 다음 순번은 누구인지 적어 주세요.",
      cfo2ok: "비용과 적용 계획이 보이니 판단이 가능합니다. 남은 건 공유 방식입니다.",
      lead2ok: "공백 대응과 선정 기준이 잡혀 있으니 팀 반발은 줄일 수 있습니다.",
      stamps: { "반려": "교육비 반려", "조건부 승인": "온라인 대안 재검토", "승인": "교육 참석 확정" },
      headlines: { "반려": "적용 계획이 없어 교육비가 반려됩니다.", "조건부 승인": "대안 비교만 채우면 재검토 각입니다.", "승인": "비용과 적용과 공유가 맞물렸습니다. 교육 참석 확정입니다." },
      chips: [
        { label: "총비용과 대안 명시", sentence: "항공권과 숙박비 총비용을 숫자로 명시하고 온라인 대안과 현행 유지안을 비교해 절감액을 제시하겠습니다." },
        { label: "적용 계획 명시", sentence: "다녀온 뒤 사내 강의와 지식 공유 일정을 정하고 성공 지표를 숫자로 정해 매주 측정하겠습니다." },
        { label: "공백 대응 명시", sentence: "교육 기간 업무 공백 담당 역할과 의사결정자를 지정하고 리스크 대응책을 세우겠습니다." }
      ]
    },
    outsourcing: {
      cfo: "외주는 견적서가 아니라 총비용으로 봅니다. 계약 기간 총액과 내부 수행 비용, 검수 기준을 숫자로 비교해 주세요.",
      lead: "업체 커뮤니케이션과 납기 지연은 결국 우리 팀이 감당합니다. 검수 담당과 마일스톤이 잡혀 있습니까?",
      cfo2: "전문가라는 말만으로는 부족합니다. 산출물 소유권과 유지보수 비용까지 계약에 넣어야 합니다.",
      lead2: "요구사항이 흐리면 외주는 수정 지옥이 됩니다. 범위와 제외 항목부터 적어 주세요.",
      cfo2ok: "총비용과 검수 기준이 보이니 판단이 가능합니다. 남은 건 계약 조건입니다.",
      lead2ok: "마일스톤과 검수 담당이 잡혀 있으니 납기 리스크는 관리 가능합니다.",
      stamps: { "반려": "외주 계약 반려", "조건부 승인": "견적 재검토 각", "승인": "외주 계약 확정" },
      headlines: { "반려": "비교 근거가 없어 외주 계약이 반려됩니다.", "조건부 승인": "검수 기준만 채우면 재검토 각입니다.", "승인": "비용과 범위와 검수가 맞물렸습니다. 외주 계약 확정입니다." },
      chips: [
        { label: "총비용 비교 명시", sentence: "계약 총비용과 내부 수행 비용을 숫자로 비교하고 절감액을 추정식으로 제시해 현행 유지안과 나란히 보여주겠습니다." },
        { label: "검수 기준 명시", sentence: "단계별 마일스톤과 검수 기준, 성공 지표를 숫자로 정해 매주 측정하겠습니다." },
        { label: "계약 조건 명시", sentence: "산출물 소유권과 유지보수 리스크 대응책을 계약에 넣고 담당 역할과 의사결정자를 지정하겠습니다." }
      ]
    },
    pricing: {
      cfo: "가격 인상은 매출이 아니라 이탈률과 같이 봐야 합니다. 인상 폭, 예상 이탈, 그래도 남는 매출을 시뮬레이션으로 보여주세요.",
      lead: "고객에게 뭐라고 설명합니까? 가격이 오르는 만큼 추가 가치와 CS 대응책이 같이 나가야 합니다.",
      cfo2: "비용이 올랐다는 사정은 고객 사정이 아닙니다. 경쟁사 가격과 비교한 근거가 필요합니다.",
      lead2: "기존 고객과 신규 고객을 같은 폭으로 올립니까? 단계 적용과 사전 공지 일정부터 적어 주세요.",
      cfo2ok: "이탈 시뮬레이션과 비교 근거가 보이니 판단이 가능합니다.",
      lead2ok: "고객 대응과 공지 일정이 잡혀 있으니 반발은 관리 가능합니다.",
      stamps: { "반려": "가격 인상 반려", "조건부 승인": "단계 인상 재검토", "승인": "가격 인상 확정" },
      headlines: { "반려": "이탈 근거가 없어 가격 인상이 반려됩니다.", "조건부 승인": "시뮬레이션만 채우면 재검토 각입니다.", "승인": "인상 폭과 이탈과 대응이 맞물렸습니다. 가격 인상 확정입니다." },
      chips: [
        { label: "이탈 시뮬레이션 명시", sentence: "인상 폭과 예상 이탈률을 숫자로 제시하고 매출 기여를 추정식으로 계산해 현행 유지안과 비교하겠습니다." },
        { label: "경쟁 비교 명시", sentence: "경쟁사 가격과 비교한 표를 첨부하고 고객 인터뷰와 설문으로 수요 근거를 제시하겠습니다." },
        { label: "고객 대응 명시", sentence: "기존 고객 단계 적용 일정과 CS 대응 담당 역할을 지정하고 리스크 대응책을 세우겠습니다." }
      ]
    },
    newbiz: {
      cfo: "신규 사업은 시장 크기와 초기 자본, 손익분기 시점, 철수 기준이 한 세트입니다. 숫자 없이 TF부터 꾸리자는 건 순서가 반대입니다.",
      lead: "본업 리소스를 빼앗기지 않으면서 누가 전담합니까? 전담 인력과 기존 업무 조정안부터 적어 주세요.",
      cfo2: "유행이라는 말은 시장 근거가 아닙니다. 타겟 고객 인터뷰와 지불 의사 확인이 먼저입니다.",
      lead2: "작게 검증할 MVP 범위가 어디까지입니까? 범위 없이 시작하면 본업까지 흔들립니다.",
      cfo2ok: "시장 근거와 철수 기준이 보이니 판단이 가능합니다. 남은 건 전담 인력입니다.",
      lead2ok: "MVP 범위와 전담 담당이 잡혀 있으니 본업 리스크는 줄일 수 있습니다.",
      stamps: { "반려": "신규 사업 반려", "조건부 승인": "MVP 검증 각", "승인": "신규 사업 착수 확정" },
      headlines: { "반려": "시장 근거가 없어 신규 사업이 반려됩니다.", "조건부 승인": "MVP 검증만 채우면 착수 각입니다.", "승인": "시장과 자본과 철수 기준이 맞물렸습니다. 착수 확정입니다." },
      chips: [
        { label: "시장 근거 명시", sentence: "타겟 고객 인터뷰와 설문으로 수요 근거를 첨부하고 시장 규모와 매출 기여를 추정식으로 제시하겠습니다." },
        { label: "MVP 범위 명시", sentence: "4주 파일럿 일정으로 MVP를 검증하고 성공 지표를 숫자로 정해 매주 측정하며 기준에 못 미치면 중단하겠습니다." },
        { label: "자본과 철수 명시", sentence: "초기 자본 총비용과 예산 상한을 숫자로 명시하고 리스크 대응책과 철수 기준, 담당 역할을 지정하겠습니다." }
      ]
    },
    vague: {
      cfo: "이 안건의 목적이 뭡니까? 숫자도, 원하는 결정도 안 보입니다. 한 문장으로 무엇을 결정해 달라는 건지부터 적으세요.",
      lead: "그래서 통과되면 우리 팀이 당장 뭘 해야 합니까? 액션이 없으면 회의만 늘어나요.",
      cfo2: "근거 없는 숫자는 숫자 흉내입니다. 출처와 계산식이 있어야 판단할 수 있습니다.",
      lead2: "담당과 기한이 없으면 아무도 안 움직입니다. 누가, 언제까지 합니까?",
      cfo2ok: "목적과 근거가 보이니 이제 판단할 수 있습니다. 남은 건 담당과 기한입니다.",
      lead2ok: "액션과 담당이 잡혀 있으니 실행은 가능합니다.",
      stamps: { "반려": "안건 자체 반려", "조건부 승인": "다시 써오세요 각", "승인": "안건 통과 확정" },
      headlines: { "반려": "목적이 안 보여 안건 자체가 반려됩니다.", "조건부 승인": "한 문장으로 다시 쓰면 재검토 각입니다.", "승인": "목적과 근거와 액션이 맞물렸습니다. 안건 통과입니다." },
      chips: [
        { label: "목적 한 문장 명시", sentence: "목적은 작업 시간 30% 절감이며 성공 지표를 숫자로 정해 매주 측정하겠습니다. 현행 유지안과 비교한 표도 첨부하겠습니다." },
        { label: "비용 숫자 명시", sentence: "총비용과 월 운영비를 숫자로 명시하고 절감액을 추정식으로 계산해 6개월 회수 기간을 제시하겠습니다." },
        { label: "담당과 일정 명시", sentence: "운영팀이 전담하고 4주 파일럿 일정으로 검증하며 보안 리스크 대응책과 롤백 계획을 세우겠습니다." }
      ]
    },
    other: {
      cfo: "안건의 목적과 비용이 같이 보여야 판단합니다. 총 얼마가 들고, 무엇이 좋아지는지 숫자로 적어 주세요.",
      lead: "통과되면 누가, 언제까지, 무엇을 합니까? 액션과 담당이 없으면 결정이 아니라 선언입니다.",
      cfo2: "효과 근거가 감으로 쓰여 있으면 임원진이 움직이지 않습니다. 비교 대상 하나는 있어야 합니다.",
      lead2: "가장 큰 리스크 하나와 대응책은 적어 주세요. 그게 없으면 현장에서 터집니다.",
      cfo2ok: "비용과 효과 근거가 보이니 판단이 가능합니다. 남은 건 실행 계획입니다.",
      lead2ok: "담당과 대응책이 잡혀 있으니 실행 리스크는 관리 가능합니다.",
      stamps: { "반려": "결재판 분쇄기 직행", "조건부 승인": "내일 아침 재보고 각", "승인": "법인카드 봉인 해제" },
      headlines: { "반려": "근거가 비어서 결재판이 분쇄기로 갑니다.", "조건부 승인": "조금만 채우면 됩니다. 내일 아침 재보고 각입니다.", "승인": "숫자와 일정이 맞물렸습니다. 법인카드 봉인 해제입니다." },
      chips: [
        { label: "비용 숫자 명시", sentence: "총비용과 월 운영비를 숫자로 명시하고 절감액을 추정식으로 계산해 현행 유지안과 비교하겠습니다." },
        { label: "지표 숫자 명시", sentence: "성공 지표를 숫자로 정해 매주 측정하고 현업 인터뷰와 설문으로 수요 근거를 첨부하겠습니다." },
        { label: "담당과 일정 명시", sentence: "운영팀이 전담하고 4주 파일럿 일정으로 검증하며 리스크 대응책과 롤백 계획을 세우겠습니다." }
      ]
    }
  };

  function analyzeTyped(ctx, def) {
    var plain = ctx.plain;
    var found = [], missing = [];
    var dims = { budget: 22, risk: 22, execution: 22 };
    SIGNALS.forEach(function (s) {
      if (plain.some(function (p) { return s.re.test(p); })) { found.push(s); dims[s.dim] += s.points; }
      else missing.push(s);
    });
    if (ctx.facts.amount != null) dims.budget += 4;
    if (ctx.facts.period) dims.execution += 3;
    if (ctx.facts.percent) dims.risk += 3;
    if (ctx.text.length < 40) { dims.budget -= 6; dims.risk -= 6; dims.execution -= 6; }
    if (ctx.text.length >= 180) { dims.risk += 5; dims.execution += 4; }
    var negPenalty = Math.min(12, ctx.negSentences.length * 4);
    dims.risk -= negPenalty;
    dims.execution -= negPenalty;
    dims.budget = clamp(dims.budget, 5, 97);
    dims.risk = clamp(dims.risk, 5, 97);
    dims.execution = clamp(dims.execution, 5, 97);
    var probability = clamp(dims.budget * 0.40 + dims.risk * 0.32 + dims.execution * 0.28, 4, 96);
    var verdict = verdictOf(probability);
    var topic = ctx.topic;
    var strong = probability >= 60;
    var debate = [];
    debate.push({ who: "cfo", mood: strong ? "doubt" : "rebut",
      text: "\"" + topic + "\" 건부터 봅시다. " + def.cfo });
    debate.push({ who: "lead", mood: strong ? "doubt" : "rebut", text: def.lead });
    if (ctx.negSentences.length) {
      var q = ctx.negSentences[0].replace(/[.!?\s]+$/, "");
      if (q.length > 26) q = q.slice(0, 26) + "...";
      debate.push({ who: "lead", mood: "rebut",
        text: "'" + q + "'라고 쓰셨네요. 정해지지 않은 건 근거로 칠 수 없습니다." });
    }
    debate.push({ who: "cfo", mood: strong ? "doubt" : "rebut", text: strong ? def.cfo2ok : def.cfo2 });
    debate.push({ who: "lead", mood: strong ? "convinced" : "rebut", text: strong ? def.lead2ok : def.lead2 });
    debate.push({ who: "cfo", mood: verdict === "승인" ? "convinced" : verdict === "조건부 승인" ? "doubt" : "rebut",
      text: verdict === "승인"
        ? "좋습니다. \"" + topic + "\" 건은 근거와 실행이 맞물려요. 결재하겠습니다."
        : verdict === "조건부 승인"
          ? "\"" + topic + "\" 건은 조건부입니다. 아래 보완점 세 가지만 채우면 통과 확률이 확 오릅니다."
          : "\"" + topic + "\" 건은 반려입니다. 감상과 요구만으로는 결재할 수 없습니다. 보완해서 다시 오세요." });
    var fixes = def.chips.map(function (c) {
      return { label: c.label, fix: c.label + "로 보완하기", fixSentence: c.sentence };
    });
    return {
      maskedText: ctx.text, maskedKinds: ctx.maskedKinds, topic: topic, type: ctx.type,
      dims: dims, probability: probability, verdict: verdict,
      headline: def.headlines[verdict], stamp: def.stamps[verdict],
      found: found.map(function (s) { return s.label; }),
      foundKeys: found.map(function (s) { return s.key; }),
      facts: ctx.facts, roles: ctx.roles, negations: ctx.negSentences,
      fixes: fixes, chips: def.chips, debate: debate,
      punchline: pickPunchline(debate), attempt: ctx.attempt
    };
  }

  /* ---------- verdict ---------- */
  function verdictOf(probability) {
    return probability >= 80 ? "승인" : probability >= 60 ? "조건부 승인" : "반려";
  }
  var VERDICT_META = {
    "반려": { stamp: "결재판 분쇄기 직행", headline: "근거가 비어서 결재판이 분쇄기로 갑니다." },
    "조건부 승인": { stamp: "내일 아침 재보고 각", headline: "조금만 채우면 됩니다. 내일 아침 재보고 각입니다." },
    "승인": { stamp: "법인카드 봉인 해제", headline: "숫자와 일정이 맞물렸습니다. 법인카드 봉인 해제입니다." }
  };
  function verdictMeta(verdict) {
    return VERDICT_META[verdict] || VERDICT_META["반려"];
  }

  function analyze(rawText, attempt) {
    var maskedResult = maskSensitive(rawText);
    var text = maskedResult.text.trim();
    var lines = text.split(/\n+/).filter(function (l) { return l.trim().length > 0; });
    var sentences = splitSentences(text);
    var negSentences = sentences.filter(isNegated);
    var plain = sentences.filter(function (s) { return !isNegated(s); });
    var facts = extractFacts(plain.join("\n"));
    var roles = extractRoles(plain);
    var type = classifyTopic(text);
    if (type === "compensation") {
      var earlyTopic = ((sentences[0] || "").replace(/[.!?\s]+$/, "") || "이 기획안").slice(0, 42);
      return analyzeCompensation({ text: text, maskedKinds: maskedResult.masked, topic: earlyTopic,
        plain: plain, negSentences: negSentences, facts: facts, roles: roles, attempt: attempt || 1 });
    }
    if (TYPE_DEFS[type]) {
      var typedTopic = ((sentences[0] || "").replace(/[.!?\s]+$/, "") || "이 기획안").slice(0, 42);
      return analyzeTyped({ text: text, maskedKinds: maskedResult.masked, topic: typedTopic, type: type,
        plain: plain, negSentences: negSentences, facts: facts, roles: roles, attempt: attempt || 1 }, TYPE_DEFS[type]);
    }
    var found = [], missing = [];
    var dims = { budget: 18, risk: 18, execution: 18 };
    SIGNALS.forEach(function (s) {
      if (plain.some(function (p) { return s.re.test(p); })) { found.push(s); dims[s.dim] += s.points; }
      else missing.push(s);
    });
    if (facts.amount != null) dims.budget += 4; else dims.budget -= 8;
    if (facts.period) dims.execution += 3;
    if (facts.percent) dims.risk += 3;
    if (lines.length >= 3 || sentences.length >= 3) { dims.execution += 6; dims.budget += 4; }
    if (text.length >= 180) { dims.risk += 5; dims.execution += 4; }
    if (text.length < 40) { dims.budget -= 8; dims.risk -= 8; dims.execution -= 8; }
    var negPenalty = Math.min(12, negSentences.length * 4);
    dims.risk -= negPenalty;
    dims.execution -= negPenalty;
    dims.budget = clamp(dims.budget, 5, 97);
    dims.risk = clamp(dims.risk, 5, 97);
    dims.execution = clamp(dims.execution, 5, 97);
    var probability = clamp(dims.budget * 0.40 + dims.risk * 0.32 + dims.execution * 0.28, 4, 96);
    var verdict = verdictOf(probability);
    var fixes = missing.slice(0, 3);
    var polish = [
      { label: "숫자 출처", fix: "핵심 숫자의 출처와 측정 방법 적기", fixSentence: "핵심 숫자의 출처와 측정 방법을 함께 적겠습니다." },
      { label: "결정 요청", fix: "오늘 결정해 달라는 요청을 한 문장으로 적기", fixSentence: "이번 회의에서 결정해 주실 사항을 한 문장으로 적겠습니다." },
      { label: "확장 조건", fix: "파일럿 성공 시 확장 조건과 예산 상한 적기", fixSentence: "파일럿이 성공하면 확장 조건과 예산 상한을 다시 승인받겠습니다." }
    ];
    while (fixes.length < 3) fixes.push(polish[fixes.length]);
    var topic = ((sentences[0] || "").replace(/[.!?\s]+$/, "") || "이 기획안").slice(0, 42);
    var has = function (k) { return found.some(function (s) { return s.key === k; }); };
    var debate = [];
    /* turn 1: CFO quotes the money */
    var cfoText, cfoMood;
    if (facts.monthly != null) {
      var yearly = fmtMan(facts.monthly * 12), monthly = fmtMan(facts.monthly);
      var check = "";
      if (facts.perPerson != null && facts.people) {
        var calc = facts.perPerson * facts.people;
        check = Math.abs(calc - facts.monthly) < 0.5
          ? " 인당 " + fmtMan(facts.perPerson) + "에 " + comma(facts.people) + "명이면 " + fmtMan(calc) + ", 곱셈은 맞네요."
          : " 그리고 인당 " + fmtMan(facts.perPerson) + "에 " + comma(facts.people) + "명이면 " + fmtMan(calc) + "인데 숫자가 안 맞습니다.";
      }
      if (facts.annualOrTotal != null) {
        cfoMood = has("roi") ? "doubt" : "rebut";
        cfoText = "월 " + monthly + ", 1년 " + yearly + "까지 적으셨네요." + check +
          (has("roi") ? " 이제 회수 시점만 맞으면 됩니다." : " 그런데 그 돈이 언제 돌아옵니까? 회수 시점이 없으면 그냥 지출입니다.");
      } else {
        cfoMood = "rebut";
        cfoText = "월 " + monthly + "이라고 작게 쓰셨네요. 1년이면 " + yearly + "입니다. 일부러 월로 쓰셨죠?" + check;
      }
    } else if (facts.amount != null && roles.revenue != null && roles.cost == null && facts.amount === roles.revenue) {
      cfoMood = "doubt";
      cfoText = "매출 " + fmtMan(roles.revenue) + "은 성과 숫자네요. 그런데 이 안건에 드는 비용은 얼마입니까? 성과와 비용을 섞으면 판단이 안 됩니다.";
    } else if (facts.amount != null) {
      cfoMood = has("roi") ? "doubt" : "rebut";
      cfoText = "\"" + topic + "\"에 " + fmtMan(facts.amount) + " 요청이시네요. 그 돈이 언제 돌아옵니까? 회수 시점이 안 보이면 예산은 그냥 지출입니다.";
    } else if (has("money")) {
      cfoMood = "doubt";
      cfoText = "예산 얘기는 있는데 금액이 없네요. 총 얼마입니까? 숫자 없는 예산은 결재가 아니라 소원입니다.";
    } else {
      cfoMood = "rebut";
      cfoText = "잠깐요. \"" + topic + "\" 좋다 칩시다. 총 얼마 듭니까? 숫자가 없으면 결재가 아니라 소원입니다.";
    }
    debate.push({ who: "cfo", mood: cfoMood, text: cfoText });

    /* turn 2: team lead quotes people and period */
    var ready = has("owner") && has("schedule");
    var leadText;
    if (facts.people) {
      leadText = ready
        ? comma(facts.people) + "명 규모라도 담당과 일정이 잡혀 있으니 현장은 버틸 만합니다. 교육 시간만 일정에 넣어 주세요."
        : comma(facts.people) + "명한테 깔아주고 교육은 누가 합니까? " + (facts.period
          ? facts.period + " 안에 누가 붙는지부터 적어 주세요. 안 그러면 결국 우리 팀만 밤샙니다."
          : "일정도 없이 던지면 결국 우리 팀만 밤샙니다.");
    } else if (facts.period) {
      leadText = ready
        ? facts.period + " 일정에 담당까지 있네요. 그 기간에 기존 업무는 누가 메우는지만 확인합시다."
        : facts.period + "이라고 하셨는데, 그 기간에 누가 붙습니까? 담당이 비면 일정은 장식입니다.";
    } else if (has("schedule")) {
      leadText = "일정은 잡혀 있어요. 다만 그 기간에 누가 붙습니까? 담당이 비면 일정은 장식입니다.";
    } else {
      leadText = "현장은 더 급해요. 언제 시작해서 언제 끝납니까? 기간이 없으면 팀원들 야근으로 메우게 됩니다.";
    }
    debate.push({ who: "lead", mood: ready ? "doubt" : "rebut", text: leadText });

    /* negation quote turn */
    if (negSentences.length) {
      var q = negSentences[0].replace(/[.!?\s]+$/, "");
      if (q.length > 26) q = q.slice(0, 26) + "...";
      debate.push({ who: "lead", mood: "rebut",
        text: "'" + q + "'라고 쓰셨네요. 그게 제일 무서운 말입니다. 정해지지 않은 건 결재판에 올리면 안 됩니다." });
    }

    debate.push({ who: "cfo", mood: has("roi") ? "doubt" : "rebut", text: has("roi")
      ? "회수 근거는 인정합니다. 그래도 현행 유지안과 비교했습니까? 안 하는 선택지도 공짜는 아니지만 비교는 해야죠."
      : "ROI가 감으로 쓰여 있어요. 절감액이든 매출이든 추정식 하나는 있어야 임원진이 움직입니다." });
    debate.push({ who: "lead", mood: has("risk") ? "convinced" : "rebut", text: has("risk")
      ? "리스크 대응까지 적었네요. 그럼 파일럿으로 작게 검증하고 지표로 판단합시다."
      : type === "other"
        ? "실패하면 누가 수습합니까? 가장 큰 리스크 하나와 대응책은 적어 주세요."
        : "실패하면 누가 수습합니까? 보안이든 오류든 대응책 없이 전사 적용은 무리예요." });
    debate.push({ who: "cfo", mood: verdict === "승인" ? "convinced" : verdict === "조건부 승인" ? "doubt" : "rebut", text: verdict === "승인"
      ? "좋습니다. \"" + topic + "\" 건은 숫자와 일정과 리스크가 맞물려요. 이 정도면 결재 도장 찍을 수 있습니다."
      : verdict === "조건부 승인"
        ? "\"" + topic + "\" 건은 조건부입니다. 아래 보완점 세 가지만 채우면 통과 확률이 확 오릅니다."
        : "\"" + topic + "\" 건은 반려입니다. 아이디어가 나쁜 게 아니라 근거가 비어 있어요. 보완해서 다시 오세요." });
    var meta = verdictMeta(verdict);
    return {
      maskedText: text, maskedKinds: maskedResult.masked, topic: topic, type: type,
      dims: dims, probability: probability, verdict: verdict,
      headline: meta.headline, stamp: meta.stamp,
      found: found.map(function (s) { return s.label; }),
      foundKeys: found.map(function (s) { return s.key; }),
      facts: facts, roles: roles, negations: negSentences,
      fixes: fixes.map(function (s) { return { label: s.label, fix: s.fix, fixSentence: s.fixSentence }; }),
      chips: buildChips(facts, found, missing),
      debate: debate, punchline: pickPunchline(debate), attempt: attempt || 1
    };
  }

  /* ---------- retry chips ---------- */
  function chipSignals(sentence) {
    return SIGNALS.filter(function (s) { return s.re.test(sentence); }).map(function (s) { return s.key; });
  }
  function buildChips(facts, found, missing) {
    var chips = [], covered = found.map(function (s) { return s.key; });
    function add(label, sentence) {
      if (chips.length >= 3 || chips.some(function (c) { return c.label === label; })) return;
      chips.push({ label: label, sentence: sentence });
      chipSignals(sentence).forEach(function (k) { if (covered.indexOf(k) === -1) covered.push(k); });
    }
    if (facts.monthly != null && facts.annualOrTotal == null) {
      add("1년 총액 명시", "1년 총액은 " + fmtMan(facts.monthly * 12) +
        "이며, 절감 시간을 금액으로 환산한 회수 기간을 현행 유지안과 비교해 제시하겠습니다.");
    }
    if (facts.people && facts.people >= 30) {
      add("10명 파일럿 축소", "먼저 10명 대상 4주 파일럿으로 검증하고, 운영팀이 담당해 보안 점검과 롤백 계획까지 책임지겠습니다.");
    }
    if (missing.some(function (s) { return s.key === "metric"; })) {
      add("KPI 숫자 추가", SIGNALS.filter(function (s) { return s.key === "metric"; })[0].chip.sentence);
    }
    missing.slice().sort(function (a, b) { return b.points - a.points; }).forEach(function (s) {
      if (covered.indexOf(s.key) === -1) add(s.chip.label, s.chip.sentence);
    });
    var polish = [
      { label: "숫자 출처 명시", sentence: "핵심 숫자의 출처와 측정 방법을 함께 적겠습니다." },
      { label: "확장 조건 명시", sentence: "파일럿이 성공하면 확장 조건과 예산 상한을 다시 승인받겠습니다." },
      { label: "결정 요청 한 줄", sentence: "이번 회의에서 결정해 주실 사항을 한 문장으로 적겠습니다." }
    ];
    polish.forEach(function (p) { add(p.label, p.sentence); });
    return chips;
  }

  var MOODS = ["neutral", "doubt", "rebut", "convinced"];
  var STRONG_RE = /(반려|소원|장식|무리|감으로|지출|야근으로|누가 수습|밤샙니다|무서운|일부러)/;

  /* Strongest line of the debate for share cards. */
  function pickPunchline(debate) {
    var best = null, bestScore = -1;
    (debate || []).forEach(function (t, i) {
      var text = String((t && t.text) || "");
      if (!text) return;
      var score = 0;
      if (t.mood === "rebut") score += 2;
      if (STRONG_RE.test(text)) score += 2;
      if (/\d/.test(text)) score += 2;
      if (/^'/.test(text)) score += 3;
      if (i === debate.length - 1) score -= 1;
      if (score > bestScore) { bestScore = score; best = { who: t.who === "lead" ? "lead" : "cfo", text: text }; }
    });
    return best;
  }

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
    MOODS: MOODS, inferMood: inferMood, isImpact: isImpact, canUseApi: canUseApi,
    verdictOf: verdictOf, verdictMeta: verdictMeta, pickPunchline: pickPunchline,
    isNegated: isNegated, extractFacts: extractFacts, fmtMan: fmtMan,
    classifyTopic: classifyTopic, extractRoles: extractRoles, COMP_SIGNALS: COMP_SIGNALS, TYPE_DEFS: TYPE_DEFS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.BoardroomEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
