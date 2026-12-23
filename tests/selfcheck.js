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

console.log("selfcheck passed: " + passed + " checks");
