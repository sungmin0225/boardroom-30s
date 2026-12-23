const assert = require("assert");
const fs = require("fs");
const path = require("path");
const engine = require("../engine.js");

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log("ok - " + name);
}

check("masking phone email resident number", () => {
  const fakeResident = ["900101", "1234567"].join("-");
  const r = engine.maskSensitive("연락처 010-1234-5678, 메일 test@example.com, 번호 " + fakeResident);
  assert.ok(!r.text.includes("010-1234-5678"));
  assert.ok(!r.text.includes("test@example.com"));
  assert.ok(!r.text.includes("900101"));
  assert.ok(r.masked.length >= 3);
});

check("presets analyze with debate and 3 fixes", () => {
  engine.PRESETS.forEach((p) => {
    const r = engine.analyze(p.text, 1);
    assert.ok(r.probability >= 4 && r.probability <= 96, p.id);
    assert.strictEqual(r.fixes.length, 3, p.id);
    assert.ok(r.debate.length >= 4, p.id);
    assert.ok(["승인", "조건부 승인", "반려"].includes(r.verdict));
    ["budget", "risk", "execution"].forEach((k) => {
      assert.ok(r.dims[k] >= 5 && r.dims[k] <= 97, p.id + " " + k);
    });
  });
});

check("retry with fix sentences raises probability", () => {
  engine.PRESETS.forEach((p) => {
    const first = engine.analyze(p.text, 1);
    const improved = p.text + "\n" + first.fixes.map((f) => f.fixSentence).join("\n");
    const second = engine.analyze(improved, 2);
    assert.ok(second.probability > first.probability,
      p.id + " " + first.probability + " -> " + second.probability);
  });
});

check("weak input scores lower than strong input", () => {
  const weak = engine.analyze("좋은 아이디어입니다. 해보면 좋겠습니다.", 1);
  const strong = engine.analyze(
    "월 비용 300만원, 총예산 3600만원으로 AI 도구를 도입합니다. 절감액 추정식으로 6개월 회수를 제시하고 현행 유지안과 비교했습니다. " +
    "담당은 운영팀, 4주 파일럿 후 중단 기준을 정했습니다. 투입 공수는 주 4시간이며 기존 보고서 업무를 줄입니다. " +
    "성공 지표는 오류율과 절감 시간으로 매주 측정합니다. 보안 리스크와 롤백 계획을 세웠고 현업 인터뷰 근거를 첨부했습니다.", 1);
  assert.ok(strong.probability > weak.probability + 25,
    weak.probability + " vs " + strong.probability);
});

check("no middle dot character anywhere in app files", () => {
  const root = path.join(__dirname, "..");
  const files = ["index.html", "styles.css", "app.js", "engine.js", "api/analyze.js", "README.md"];
  const middleDot = String.fromCharCode(0x00b7);
  files.forEach((f) => {
    const content = fs.readFileSync(path.join(root, f), "utf8");
    assert.ok(!content.includes(middleDot), f + " contains middle dot");
  });
});

check("api is skipped on github.io and file:", () => {
  assert.strictEqual(engine.canUseApi("someone.github.io", "https:"), false);
  assert.strictEqual(engine.canUseApi("GITHUB.IO", "https:"), false);
  assert.strictEqual(engine.canUseApi("", "file:"), false);
  assert.strictEqual(engine.canUseApi("localhost", "http:"), true);
  assert.strictEqual(engine.canUseApi("demo.vercel.app", "https:"), true);
  assert.strictEqual(engine.canUseApi("notgithub.io.example.com", "https:"), true);
});

check("badge wording unified, no API fallback wording", () => {
  const root = path.join(__dirname, "..");
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.ok(!/API 폴백|서버 폴백/.test(app + html));
  assert.ok(html.includes("규칙 기반 심의"));
  assert.ok(app.includes("규칙 기반 심의"));
  assert.ok(/canUseApi\(location\.hostname, location\.protocol\)/.test(app));
});

check("debate turns carry valid moods and inferMood fallback works", () => {
  engine.PRESETS.concat([{ id: "weak", text: "좋은 아이디어입니다. 해보면 좋겠습니다." }]).forEach((p) => {
    const r = engine.analyze(p.text, 1);
    r.debate.forEach((t, i) => {
      assert.ok(engine.MOODS.includes(t.mood), p.id + " turn " + i);
      assert.strictEqual(engine.inferMood(t, i, r.debate.length, r.verdict), t.mood);
    });
  });
  const noMood = [{ who: "cfo", text: "총 얼마 듭니까?" }, { who: "lead", text: "일정이 궁금해요." },
    { who: "cfo", text: "숫자가 없으면 결재가 아니라 소원입니다." }, { who: "lead", text: "좋습니다, 인정합니다." }];
  const moods = noMood.map((t, i) => engine.inferMood(t, i, noMood.length, "조건부 승인"));
  moods.forEach((m) => assert.ok(engine.MOODS.includes(m)));
  assert.strictEqual(moods[2], "rebut");
  assert.strictEqual(moods[3], "convinced");
  assert.ok(engine.isImpact(noMood[2], "doubt"));
  assert.ok(engine.isImpact(noMood[0], "rebut"));
  assert.ok(!engine.isImpact(noMood[1], "doubt"));
});

check("weak input debate has at least one rebut punchline", () => {
  const r = engine.analyze("좋은 아이디어입니다. 해보면 좋겠습니다.", 1);
  assert.ok(r.debate.some((t) => t.mood === "rebut"));
});

const STRONG_TEXT =
  "월 비용 300만원, 총예산 3600만원으로 AI 도구를 도입합니다. 절감액 추정식으로 6개월 회수를 제시하고 현행 유지안과 비교했습니다. " +
  "담당은 운영팀, 4주 파일럿 후 중단 기준을 정했습니다. 투입 공수는 주 4시간이며 기존 보고서 업무를 줄입니다. " +
  "성공 지표는 오류율과 절감 시간으로 매주 측정합니다. 보안 리스크와 롤백 계획을 세웠고 현업 인터뷰 근거를 첨부했습니다.";

check("verdict thresholds 60 and 80 in engine and api", () => {
  assert.strictEqual(engine.verdictOf(59), "반려");
  assert.strictEqual(engine.verdictOf(60), "조건부 승인");
  assert.strictEqual(engine.verdictOf(79), "조건부 승인");
  assert.strictEqual(engine.verdictOf(80), "승인");
  const api = fs.readFileSync(path.join(__dirname, "..", "api/analyze.js"), "utf8");
  assert.ok(/engine\.verdictOf\(probability\)/.test(api));
  assert.ok(!/>= 72|>= 48/.test(api));
});

check("(a) all 3 presets are rejected on first run, under 60", () => {
  engine.PRESETS.forEach((p) => {
    const r = engine.analyze(p.text, 1);
    assert.strictEqual(r.verdict, "반려", p.id + " " + r.probability);
    assert.ok(r.probability < 60 && r.probability >= 35, p.id + " " + r.probability);
  });
});

check("(b) preset 1 debate quotes 360만원, 4,320만원 and 120명", () => {
  const r = engine.analyze(engine.PRESETS[0].text, 1);
  const cfo = r.debate.filter((t) => t.who === "cfo").map((t) => t.text).join(" ");
  const lead = r.debate.filter((t) => t.who === "lead").map((t) => t.text).join(" ");
  assert.ok(cfo.includes("360만원"), cfo);
  assert.ok(cfo.includes("4,320만원"), cfo);
  assert.ok(lead.includes("120명"), lead);
  assert.ok(r.debate.some((t) => t.text.includes("AI 문서 작성 도구")), "topic quoted");
});

check("(c) negated sentences are not signals and cost points", () => {
  const neg = engine.analyze("담당은 미정입니다. 일정은 모릅니다. 예산은 없다니요.", 1);
  ["담당 지정", "일정", "예산 숫자"].forEach((l) => assert.ok(!neg.found.includes(l), l));
  assert.strictEqual(neg.negations.length, 3);
  assert.ok(neg.debate.some((t) => /^'담당은 미정입니다'/.test(t.text)), "negation quoted");
  const base = engine.analyze(engine.PRESETS[0].text, 1);
  const withNeg = engine.analyze(engine.PRESETS[0].text + "\n담당은 미정입니다. 일정도 정해지지 않았습니다.", 1);
  assert.ok(withNeg.dims.risk === base.dims.risk - 8 && withNeg.dims.execution === base.dims.execution - 8,
    JSON.stringify([base.dims, withNeg.dims]));
  assert.ok(withNeg.probability < base.probability);
  assert.ok(!withNeg.found.includes("담당 지정") && !withNeg.found.includes("일정"));
  /* comparison phrases are not negation, and no fix or chip sentence reads as negation */
  assert.ok(!engine.isNegated("도입하지 않으면 야근이 계속됩니다."));
  assert.ok(!engine.isNegated("안 하면 비용이 더 듭니다."));
  assert.ok(engine.analyze("도입하지 않으면 야근이 계속됩니다. 현행 유지안과 비교했습니다.", 1).found.includes("대안 비교"));
  const sentences = [];
  engine.SIGNALS.forEach((s) => sentences.push(s.fixSentence, s.chip.sentence));
  engine.PRESETS.forEach((p) => engine.analyze(p.text, 1).chips.forEach((c) => sentences.push(c.sentence)));
  sentences.forEach((t) => assert.ok(!engine.isNegated(t), t));
});

check("(d) applying 3 chips lifts preset 1 to 70+ by 25p+", () => {
  engine.PRESETS.forEach((p) => {
    const r = engine.analyze(p.text, 1);
    assert.strictEqual(r.chips.length, 3, p.id);
    r.chips.forEach((c) => assert.ok(c.label && c.sentence, p.id));
  });
  const first = engine.analyze(engine.PRESETS[0].text, 1);
  const labels = first.chips.map((c) => c.label);
  assert.deepStrictEqual(labels, ["1년 총액 명시", "10명 파일럿 축소", "KPI 숫자 추가"]);
  const second = engine.analyze(engine.PRESETS[0].text + "\n" + first.chips.map((c) => c.sentence).join("\n"), 2);
  assert.ok(second.probability >= 70, String(second.probability));
  assert.ok(second.probability - first.probability >= 25, first.probability + " -> " + second.probability);
  assert.strictEqual(second.negations.length, 0);
});

check("(e) strong input is approved at 80+", () => {
  const r = engine.analyze(STRONG_TEXT, 1);
  assert.ok(r.probability >= 80, String(r.probability));
  assert.strictEqual(r.verdict, "승인");
});

check("(f) headline, stamp and punchline exist", () => {
  const samples = engine.PRESETS.map((p) => p.text).concat([STRONG_TEXT, "좋은 아이디어입니다. 해보면 좋겠습니다."]);
  samples.forEach((t) => {
    const r = engine.analyze(t, 1);
    assert.ok(r.headline && r.stamp, t);
    if (["tool", "project", "automation", "other"].includes(r.type)) {
      const meta = engine.verdictMeta(r.verdict);
      assert.strictEqual(r.headline, meta.headline);
      assert.strictEqual(r.stamp, meta.stamp);
    }
    assert.ok(r.punchline && r.punchline.text && ["cfo", "lead"].includes(r.punchline.who));
  });
  assert.strictEqual(engine.verdictMeta("반려").stamp, "결재판 분쇄기 직행");
  assert.strictEqual(engine.verdictMeta("조건부 승인").stamp, "내일 아침 재보고 각");
  assert.strictEqual(engine.verdictMeta("승인").stamp, "법인카드 봉인 해제");
});

check("(g) og:image meta present, footer has no portfolio wording", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.ok(html.includes('<meta property="og:image" content="https://sungmin0225.github.io/boardroom-30s/og.png">'));
  assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image">'));
  const footer = html.slice(html.indexOf("<footer>"), html.indexOf("</footer>"));
  assert.ok(!footer.includes("AX 포트폴리오"));
  assert.ok(footer.includes("서버에 저장하지 않으며"));
});

check("retry button no longer pastes fix sentences, chips drive retry", () => {
  const app = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  assert.ok(!/보완 문장을 입력칸에 넣었습니다/.test(app));
  assert.ok(/aria-pressed/.test(app));
  assert.ok(/예상 " \+ before \+ "% -> "/.test(app));
});


check("(h) compensation input keeps number roles and topic on track", () => {
  const text = "제가 올해 매출로 5억입니다\n연봉 6천만원은 너무 적은 것 같습니다";
  const r = engine.analyze(text, 1);
  assert.strictEqual(r.type, "compensation");
  assert.strictEqual(r.roles.revenue, 50000);
  assert.strictEqual(r.roles.currentSalary, 6000);
  assert.strictEqual(r.roles.desiredSalary, undefined);
  const all = r.debate.map((t) => t.text).join(" ");
  assert.ok(all.includes("매출 5억원"), all);
  assert.ok(all.includes("연봉 6,000만원"), all);
  assert.ok(all.includes("얼마를 원합니까"), all);
  assert.ok(all.includes("형평성") && all.includes("이탈"), all);
  ["요청이시네요", "회수 시점", "전사 적용", "보안", "야근", "일정도 없이"].forEach((w) =>
    assert.ok(!all.includes(w), "off-topic template leaked: " + w));
  assert.strictEqual(r.verdict, "반려");
  assert.deepStrictEqual(r.chips.map((c) => c.label), ["희망 연봉 명시", "본인 기여율 명시", "이익 기여 명시"]);
  const second = engine.analyze(text + "\n" + r.chips.map((c) => c.sentence).join("\n"), 2);
  assert.ok(second.probability >= 70, String(second.probability));
  assert.ok(second.probability - r.probability >= 25, r.probability + " -> " + second.probability);
  assert.strictEqual(second.roles.desiredSalary, 7500);
  assert.ok(second.debate[0].text.includes("희망 연봉 7,500만원"), second.debate[0].text);
});

check("(i) topic classification and role tagging across types", () => {
  assert.deepStrictEqual(engine.PRESETS.map((p) => engine.classifyTopic(p.text)),
    ["tool", "project", "automation"]);
  assert.strictEqual(engine.classifyTopic("연봉 인상을 요청합니다"), "compensation");
  assert.strictEqual(engine.classifyTopic("좋은 아이디어입니다"), "vague");
  const roles = engine.extractRoles(["현재 연봉 6천만원에서 희망 연봉 7,500만원으로 인상액 1,500만원을 요청합니다."]);
  assert.strictEqual(roles.currentSalary, 6000);
  assert.strictEqual(roles.desiredSalary, 7500);
  assert.strictEqual(roles.raiseAmount, 1500);
  engine.PRESETS.forEach((p) => assert.strictEqual(engine.analyze(p.text, 1).verdict, "반려", p.id));
});

check("(j) morale input stays on morale and money, no project templates", () => {
  const text = "회사가 노잼임\n돈 더줘요";
  const r = engine.analyze(text, 1);
  assert.strictEqual(r.type, "morale");
  const all = r.debate.map((t) => t.text).join(" ");
  assert.ok(all.includes("회사가 노잼임"), all);
  assert.ok(all.includes("얼마를, 왜"), all);
  assert.ok(all.includes("반복 업무") && all.includes("성장 정체"), all);
  assert.ok(all.includes("돈만 올리면"), all);
  ["총 얼마 듭니까", "일정도 없이", "야근으로 메우", "ROI가 감으로", "실패하면 누가 수습", "전사 적용", "보안이든"].forEach((w) =>
    assert.ok(!all.includes(w), "off-topic template leaked: " + w));
  assert.strictEqual(r.verdict, "반려");
  assert.deepStrictEqual(r.chips.map((c) => c.label), ["희망 금액 명시", "성과 근거 명시", "노잼인 이유 구체화"]);
  const second = engine.analyze(text + "\n" + r.chips.map((c) => c.sentence).join("\n"), 2);
  assert.strictEqual(second.type, "morale");
  assert.ok(second.probability >= 65, String(second.probability));
  assert.ok(second.probability - r.probability >= 25, r.probability + " -> " + second.probability);
});

check("(k) broad topic coverage from simulated cases, no generic leak", () => {
  const cases = [
    ["morale", "이번 기안 안 받아주시면 퇴사하겠습니다. 저 없으면 팀이 돌아가는지 봅시다."],
    ["morale", "회의 문화가 수직적이고 재미가 없습니다. 분위기 쇄신이 필요합니다."],
    ["hiring", "업무가 과중되어 경력직 개발자 2명 채용 승인해 주세요."],
    ["marketing", "브랜드 인지도를 위해 TV 광고 3억원을 집행하겠습니다."],
    ["office", "사무실을 강남으로 이전하겠습니다. 계약금 2억원 승인 부탁합니다."],
    ["welfare", "직원 사기 충전을 위해 매일 조식과 카페테리아를 운영하고 싶습니다."],
    ["remote", "주 5일 전면 재택근무 제도를 도입해 주십시오."],
    ["equipment", "팀원 전원에게 맥북 프로와 4K 모니터를 지급해 주세요."],
    ["education", "실리콘밸리 컨퍼런스에 다녀오겠습니다. 항공권과 숙박비 800만원입니다."],
    ["outsourcing", "홈페이지 리뉴얼을 외주 업체에 맡기려 합니다. 견적은 4천만원입니다."],
    ["pricing", "월 1만원 구독 가격을 2만원으로 인상하겠습니다."],
    ["newbiz", "펫푸드 구독 신규 사업에 진출하려 합니다. TF부터 꾸려주세요."],
    ["vague", "잘되면 좋고 아니면 말고"],
    ["vague", "100000000"],
    ["compensation", "물가도 오르고 성과도 좋았는데 연봉만 동결입니다. 연봉 재협상을 요청합니다."]
  ];
  const forbidden = ["일정도 없이", "야근으로 메우", "ROI가 감으로", "실패하면 누가 수습", "전사 적용은 무리", "보안이든 오류든"];
  cases.forEach(([type, text]) => {
    const r = engine.analyze(text, 1);
    assert.strictEqual(r.type, type, text + " -> " + r.type);
    const all = r.debate.map((t) => t.text).join(" ");
    forbidden.forEach((w) => assert.ok(!all.includes(w), type + " leaked " + w));
    assert.strictEqual(r.chips.length, 3, type);
    assert.strictEqual(r.fixes.length, 3, type);
    const second = engine.analyze(text + "\n" + r.chips.map((c) => c.sentence).join("\n"), 2);
    assert.ok(second.probability > r.probability + 15,
      type + " chips " + r.probability + " -> " + second.probability);
    r.chips.forEach((c) => assert.ok(!engine.isNegated(c.sentence), type + " " + c.sentence));
  });
  /* presets and compensation keep their types after chips */
  engine.PRESETS.forEach((p) => {
    const r = engine.analyze(p.text, 1);
    const second = engine.analyze(p.text + "\n" + r.chips.map((c) => c.sentence).join("\n"), 2);
    assert.strictEqual(second.type, r.type, p.id);
  });
});

check("(l) cat salary line is not misread as a pay negotiation", () => {
  const text = "탕비실에 고양이 입사, 월급 츄르 30만원";
  assert.notStrictEqual(engine.classifyTopic(text), "compensation");
  assert.strictEqual(engine.classifyTopic(text), "vague");
  const r = engine.analyze(text, 1);
  assert.strictEqual(r.type, "vague");
  assert.strictEqual(r.chips.length, 3);
  /* pay nouns with a bargaining cue still classify as compensation */
  assert.strictEqual(engine.classifyTopic("월급이 너무 적다, 올려주세요"), "compensation");
  assert.strictEqual(engine.classifyTopic("희망 연봉을 제시합니다"), "compensation");
});

console.log("selfcheck passed: " + passed + " checks");
