(function () {
  "use strict";
  var E = window.BoardroomEngine;
  var $ = function (id) { return document.getElementById(id); };
  var proposal = $("proposal"), chat = $("chat"), startBtn = $("startBtn");
  var attempt = 0, lastProb = null, lastResult = null, timers = [], running = false;

  function setBadge(text, cls) {
    var b = $("engineBadge");
    b.textContent = text;
    b.className = "badge " + cls;
  }

  function updateCount() {
    $("charCount").textContent = proposal.value.length + " / 1200자";
    var m = E.maskSensitive(proposal.value);
    var note = $("maskNote");
    if (m.masked.length) {
      note.hidden = false;
      note.textContent = m.masked.join(", ") + " 마스킹 적용 예정";
    } else note.hidden = true;
  }
  proposal.addEventListener("input", updateCount);

  document.querySelectorAll(".preset").forEach(function (btn) {
    btn.addEventListener("click", function () {
      proposal.value = E.PRESETS[Number(btn.dataset.preset)].text;
      updateCount();
      proposal.focus();
    });
  });

  function clearTimers() { timers.forEach(clearTimeout); timers = []; }
  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }

  function bubble(who, text) {
    var wrap = document.createElement("div");
    wrap.className = "msg " + who;
    var av = document.createElement("span");
    av.className = "avatar";
    av.textContent = who === "cfo" ? "CFO" : "팀장";
    var bub = document.createElement("div");
    bub.className = "bubble";
    var name = document.createElement("span");
    name.className = "name";
    name.textContent = who === "cfo" ? "까칠한 AI CFO" : "현실파 팀장";
    bub.appendChild(name);
    bub.appendChild(document.createTextNode(text));
    wrap.appendChild(av); wrap.appendChild(bub);
    chat.appendChild(wrap);
    wrap.scrollIntoView({ behavior: "smooth", block: "nearest" });
    return wrap;
  }

  function typingBubble(who) {
    var wrap = document.createElement("div");
    wrap.className = "msg " + who;
    wrap.innerHTML = '<span class="avatar">' + (who === "cfo" ? "CFO" : "팀장") +
      '</span><div class="bubble typing" aria-label="입력 중"><i></i><i></i><i></i></div>';
    chat.appendChild(wrap);
    wrap.scrollIntoView({ behavior: "smooth", block: "nearest" });
    return wrap;
  }

  function playDebate(result, done) {
    chat.innerHTML = "";
    running = true;
    $("skipBtn").hidden = false;
    var i = 0;
    function next() {
      if (!running) return;
      if (i >= result.debate.length) { running = false; $("skipBtn").hidden = true; done(); return; }
      var turn = result.debate[i];
      var t = typingBubble(turn.who);
      later(function () {
        t.remove();
        bubble(turn.who, turn.text);
        i += 1;
        later(next, 650);
      }, 950);
    }
    next();
  }

  $("skipBtn").addEventListener("click", function () {
    if (!lastResult) return;
    running = false; clearTimers();
    chat.innerHTML = "";
    lastResult.debate.forEach(function (t) { bubble(t.who, t.text); });
    $("skipBtn").hidden = true;
    showResult(lastResult);
    resetBtn();
  });

  function esc(t){return String(t).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
  var DIM_INFO = [
    ["budget", "예산", "총비용 숫자와 회수 근거, 현행안 비교를 봅니다."],
    ["risk", "리스크", "성공 지표와 보안, 실패 대응, 사용자 근거를 봅니다."],
    ["execution", "실행력", "담당 지정과 일정, 파일럿, 투입 공수를 봅니다."]
  ];

  function showResult(result) {
    lastResult = result;
    var panel = $("resultPanel");
    panel.hidden = false;
    $("probValue").textContent = result.probability + "%";
    var delta = $("deltaValue");
    if (lastProb !== null && result.attempt > 1) {
      var d = result.probability - lastProb;
      delta.hidden = false;
      delta.textContent = (d >= 0 ? "+" : "") + d + "%p (직전 심의 대비)";
      delta.style.color = d >= 0 ? "var(--green)" : "var(--red)";
    } else delta.hidden = true;
    lastProb = result.probability;
    var vb = $("verdictBadge");
    vb.textContent = result.verdict;
    vb.className = "verdict-badge " + (result.verdict === "승인" ? "ok" : result.verdict === "조건부 승인" ? "cond" : "no");
    requestAnimationFrame(function () { $("gaugeFill").style.width = result.probability + "%"; });
    $("dims").innerHTML = DIM_INFO.map(function (info) {
      var v = result.dims[info[0]];
      return '<div class="dim"><div class="dim-head"><span>' + info[1] + '</span><span>' + v + '점</span></div>' +
        '<div class="dim-bar"><div class="dim-fill" style="width:' + v + '%"></div></div><p>' + info[2] + "</p></div>";
    }).join("");
    $("foundLine").textContent = result.found.length
      ? "확인된 근거: " + result.found.join(", ")
      : "확인된 근거가 아직 없습니다. 숫자와 일정부터 채워보세요.";
    $("fixes").innerHTML = result.fixes.map(function (f) {
      return "<li><strong>" + esc(f.label) + "</strong> - " + esc(f.fix) + "</li>";
    }).join("");
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function tryApi(text) {
    if (location.protocol === "file:") return Promise.reject(new Error("local file"));
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 12000);
    return fetch("api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text, attempt: attempt }),
      signal: ctrl.signal
    }).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error("api " + r.status);
      return r.json();
    }).then(function (data) {
      if (!data || typeof data.probability !== "number" || !Array.isArray(data.debate)) {
        throw new Error("bad api payload");
      }
      return data;
    });
  }

  function start() {
    var raw = proposal.value.trim();
    if (raw.length < 10) {
      proposal.focus();
      $("shareNote").textContent = "";
      alert("기획안을 10자 이상 입력해 주세요. 예시 프리셋을 눌러도 됩니다.");
      return;
    }
    attempt += 1;
    var ab = $("attemptBadge");
    ab.hidden = false;
    ab.textContent = attempt + "차 심의";
    startBtn.disabled = true;
    startBtn.textContent = "임원진 소집 중";
    var masked = E.maskSensitive(raw);
    if (masked.masked.length) proposal.value = masked.text;
    updateCount();
    tryApi(masked.text).then(function (result) {
      result.attempt = attempt;
      setBadge(result.engine === "llm" ? "AI 모델 연결됨" : "규칙 기반 엔진 (서버 폴백)",
        result.engine === "llm" ? "badge-api" : "badge-rule");
      lastResult = result;
      playDebate(result, function () { showResult(result); resetBtn(); });
    }).catch(function () {
      setBadge("규칙 기반 엔진 (API 폴백)", "badge-rule");
      var result = E.analyze(masked.text, attempt);
      lastResult = result;
      playDebate(result, function () { showResult(result); resetBtn(); });
    });
  }
  function resetBtn() {
    startBtn.disabled = false;
    startBtn.textContent = "회의실 입장하기";
  }
  startBtn.addEventListener("click", start);

  $("retryBtn").addEventListener("click", function () {
    if (!lastResult) return;
    var additions = lastResult.fixes.map(function (f) { return f.fixSentence; }).join("\n");
    var current = proposal.value.trim();
    proposal.value = (current + "\n" + additions).slice(0, 1200);
    updateCount();
    proposal.focus();
    proposal.setSelectionRange(proposal.value.length, proposal.value.length);
    document.querySelector(".input-panel").scrollIntoView({ behavior: "smooth", block: "start" });
    $("shareNote").textContent = "보완 문장을 입력칸에 넣었습니다. 다듬은 뒤 회의실 입장하기를 다시 누르세요.";
  });

  function shareUrl() {
    var payload = btoa(unescape(encodeURIComponent(JSON.stringify({
      t: E.maskSensitive(proposal.value).text, p: lastResult ? lastResult.probability : null,
      v: lastResult ? lastResult.verdict : null
    }))));
    return location.origin + location.pathname + "#r=" + payload;
  }

  $("copyLinkBtn").addEventListener("click", function () {
    var url = shareUrl();
    function done() { $("shareNote").textContent = "결과 링크를 복사했습니다."; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(function () { prompt("아래 링크를 복사하세요", url); });
    } else prompt("아래 링크를 복사하세요", url);
  });

  $("downloadBtn").addEventListener("click", function () {
    if (!lastResult) return;
    var c = document.createElement("canvas");
    c.width = 1080; c.height = 1350;
    var x = c.getContext("2d");
    x.fillStyle = "#141822"; x.fillRect(0, 0, 1080, 1350);
    x.strokeStyle = "#f5c451"; x.lineWidth = 6; x.strokeRect(36, 36, 1008, 1278);
    x.fillStyle = "#eef1f8"; x.font = "bold 54px sans-serif";
    x.fillText("까칠한 AI 임원진", 80, 140);
    x.fillStyle = "#9aa6bf"; x.font = "34px sans-serif";
    x.fillText("Boardroom 30s 결재 판정", 80, 196);
    x.fillStyle = "#f5c451"; x.font = "900 190px sans-serif";
    x.fillText(lastResult.probability + "%", 80, 430);
    x.fillStyle = "#eef1f8"; x.font = "bold 52px sans-serif";
    x.fillText(lastResult.verdict, 80, 520);
    x.font = "36px sans-serif"; x.fillStyle = "#9aa6bf";
    x.fillText("예산 " + lastResult.dims.budget + "점   리스크 " + lastResult.dims.risk +
      "점   실행력 " + lastResult.dims.execution + "점", 80, 610);
    x.fillStyle = "#eef1f8"; x.font = "bold 40px sans-serif";
    x.fillText("보완점 3가지", 80, 720);
    x.font = "34px sans-serif";
    lastResult.fixes.forEach(function (f, i) {
      var line = (i + 1) + ". " + f.label + " - " + f.fix;
      var words = line.split(" "), row = "", y = 800 + i * 130;
      words.forEach(function (w) {
        if (x.measureText(row + w).width > 900) { x.fillText(row, 80, y); y += 46; row = ""; }
        row += w + " ";
      });
      x.fillText(row, 80, y);
    });
    x.fillStyle = "#9aa6bf"; x.font = "30px sans-serif";
    x.fillText("기획안 3줄, 설전 30초, 결재 확률 판정", 80, 1240);
    var a = document.createElement("a");
    a.download = "boardroom-30s-result.png";
    a.href = c.toDataURL("image/png");
    a.click();
    $("shareNote").textContent = "결과 이미지를 저장했습니다.";
  });

  (function restoreFromHash() {
    var m = location.hash.match(/#r=([A-Za-z0-9+/=]+)/);
    if (!m) { updateCount(); return; }
    try {
      var data = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
      if (data.t) { proposal.value = data.t; updateCount(); }
      if (typeof data.p === "number") {
        $("shareNote").textContent = "공유된 결과입니다. 당시 통과 확률은 " + data.p + "%, 판정은 " + data.v + "이었습니다. 다시 심의해 보세요.";
      }
    } catch (e) { updateCount(); }
  })();
})();
