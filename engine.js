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
      : "실패하면 누가 수습합니까? 보안이든 오류든 대응책 없이 전사 적용은 무리예요." });
    debate.push({ who: "cfo", mood: verdict === "승인" ? "convinced" : verdict === "조건부 승인" ? "doubt" : "rebut", text: verdict === "승인"
      ? "좋습니다. \"" + topic + "\" 건은 숫자와 일정과 리스크가 맞물려요. 이 정도면 결재 도장 찍을 수 있습니다."
      : verdict === "조건부 승인"
        ? "\"" + topic + "\" 건은 조건부입니다. 아래 보완점 세 가지만 채우면 통과 확률이 확 오릅니다."
        : "\"" + topic + "\" 건은 반려입니다. 아이디어가 나쁜 게 아니라 근거가 비어 있어요. 보완해서 다시 오세요." });
    var meta = verdictMeta(verdict);
    return {
      maskedText: text, maskedKinds: maskedResult.masked, topic: topic,
      dims: dims, probability: probability, verdict: verdict,
      headline: meta.headline, stamp: meta.stamp,
      found: found.map(function (s) { return s.label; }),
      foundKeys: found.map(function (s) { return s.key; }),
      facts: facts, negations: negSentences,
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
    isNegated: isNegated, extractFacts: extractFacts, fmtMan: fmtMan };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.BoardroomEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
