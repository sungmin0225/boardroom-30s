(function () {
  "use strict";
  var E = window.BoardroomEngine;
  var $ = function (id) { return document.getElementById(id); };
  var proposal = $("proposal"), chat = $("chat"), startBtn = $("startBtn");
  var attempt = 0, lastProb = null, lastResult = null, timers = [], running = false;
  var lastInput = "";
  var resultToken = 0;
  var RULE_BADGE = "규칙 기반 심의";
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var NAMES = { cfo: "까칠한 AI CFO", lead: "현실파 팀장" };

  /* ---------- character avatars (inline SVG) ---------- */
  function face(mood, ey, my) {
    var lx = 25.5, rx = 38.5, by = ey - 6.5, s = 'stroke="#1b1d24" stroke-width="1.8" stroke-linecap="round" fill="none"';
    var brows, eyes, mouth;
    if (mood === "doubt") {
      brows = '<path ' + s + ' d="M' + (lx - 3.5) + ' ' + (by + 1) + ' L' + (lx + 3.5) + ' ' + (by + 1.2) + '"/>' +
        '<path ' + s + ' d="M' + (rx - 3.5) + ' ' + (by - 0.5) + ' Q' + rx + ' ' + (by - 4) + ' ' + (rx + 3.5) + ' ' + (by - 1) + '"/>';
      eyes = '<ellipse cx="' + lx + '" cy="' + (ey + 0.3) + '" rx="1.9" ry="0.9" fill="#1b1d24"/>' +
        '<circle cx="' + rx + '" cy="' + ey + '" r="1.8" fill="#1b1d24"/>';
      mouth = '<path ' + s + ' d="M27.5 ' + (my + 1) + ' Q32 ' + (my + 0.4) + ' 36.5 ' + (my - 1.6) + '"/>';
    } else if (mood === "rebut") {
      brows = '<path ' + s + ' stroke-width="2.2" d="M' + (lx - 3.5) + ' ' + (by - 1.5) + ' L' + (lx + 3.5) + ' ' + (by + 1.8) + '"/>' +
        '<path ' + s + ' stroke-width="2.2" d="M' + (rx - 3.5) + ' ' + (by + 1.8) + ' L' + (rx + 3.5) + ' ' + (by - 1.5) + '"/>';
      eyes = '<ellipse cx="' + lx + '" cy="' + (ey + 0.4) + '" rx="2" ry="1.1" fill="#1b1d24"/>' +
        '<ellipse cx="' + rx + '" cy="' + (ey + 0.4) + '" rx="2" ry="1.1" fill="#1b1d24"/>';
      mouth = '<path fill="#5a1a16" stroke="#1b1d24" stroke-width="1.2" stroke-linejoin="round" d="M27.5 ' + (my + 2) +
        ' Q32 ' + (my - 2.6) + ' 36.5 ' + (my + 2) + ' Q32 ' + (my + 0.6) + ' 27.5 ' + (my + 2) + ' Z"/>';
    } else if (mood === "convinced") {
      brows = '<path ' + s + ' d="M' + (lx - 3.5) + ' ' + (by - 0.5) + ' Q' + lx + ' ' + (by - 3) + ' ' + (lx + 3.5) + ' ' + (by - 0.5) + '"/>' +
        '<path ' + s + ' d="M' + (rx - 3.5) + ' ' + (by - 0.5) + ' Q' + rx + ' ' + (by - 3) + ' ' + (rx + 3.5) + ' ' + (by - 0.5) + '"/>';
      eyes = '<path ' + s + ' d="M' + (lx - 2.3) + ' ' + (ey + 0.9) + ' Q' + lx + ' ' + (ey - 1.9) + ' ' + (lx + 2.3) + ' ' + (ey + 0.9) + '"/>' +
        '<path ' + s + ' d="M' + (rx - 2.3) + ' ' + (ey + 0.9) + ' Q' + rx + ' ' + (ey - 1.9) + ' ' + (rx + 2.3) + ' ' + (ey + 0.9) + '"/>';
      mouth = '<path fill="#fff" stroke="#1b1d24" stroke-width="1.4" stroke-linejoin="round" d="M27 ' + (my - 1) +
        ' Q32 ' + (my + 5) + ' 37 ' + (my - 1) + ' Z"/>';
    } else {
      brows = '<path ' + s + ' d="M' + (lx - 3.5) + ' ' + by + ' L' + (lx + 3.5) + ' ' + by + '"/>' +
        '<path ' + s + ' d="M' + (rx - 3.5) + ' ' + by + ' L' + (rx + 3.5) + ' ' + by + '"/>';
      eyes = '<circle cx="' + lx + '" cy="' + ey + '" r="1.7" fill="#1b1d24"/><circle cx="' + rx + '" cy="' + ey + '" r="1.7" fill="#1b1d24"/>';
      mouth = '<path ' + s + ' d="M28.5 ' + my + ' L35.5 ' + my + '"/>';
    }
    return '<g class="brows">' + brows + '</g><g class="eyes">' + eyes + '</g><g class="mouth">' + mouth + "</g>";
  }

  function avatarSvg(who, mood) {
    mood = E.MOODS.indexOf(mood) === -1 ? "neutral" : mood;
    var skin = "#f2c9a5", parts;
    if (who === "cfo") {
      parts =
        '<path d="M8 64 C10 50 21 45.5 32 45.5 C43 45.5 54 50 56 64 Z" fill="#232838"/>' +
        '<path d="M24 46.5 L32 60 L40 46.5 Z" fill="#f1f3f8"/>' +
        '<path d="M30.4 49 H33.6 L34.6 58 L32 61.5 L29.4 58 Z" fill="#ff7a6b"/>' +
        '<path d="M24 46.5 L29 56 L22 52 Z M40 46.5 L35 56 L42 52 Z" fill="#171b27"/>' +
        '<rect x="28" y="38" width="8" height="9" rx="3" fill="' + skin + '"/>' +
        '<ellipse cx="32" cy="27.5" rx="13" ry="14" fill="' + skin + '"/>' +
        '<path d="M19 26 C18.5 14 26 10.5 33 10.5 C41 10.5 46 15.5 45 26 C43 19 37 16.5 29 17.8 C24.5 18.6 21 21.5 19 26 Z" fill="#2a2d36"/>' +
        face(mood, 28, 36) +
        '<g fill="rgba(200,230,255,.16)" stroke="#11131a" stroke-width="1.6">' +
        '<rect x="20.5" y="24.3" width="10" height="7.4" rx="2.2"/><rect x="33.5" y="24.3" width="10" height="7.4" rx="2.2"/></g>' +
        '<path d="M30.5 27 Q32 26 33.5 27 M20.5 26.5 L19 25.8 M43.5 26.5 L45 25.8" stroke="#11131a" stroke-width="1.4" fill="none"/>';
    } else {
      parts =
        '<path d="M8 64 C10 51 21 46 32 46 C43 46 54 51 56 64 Z" fill="#2a6f6a"/>' +
        '<path d="M26 46.6 L32 52 L38 46.6" stroke="#e8f4f2" stroke-width="2.4" fill="none" stroke-linejoin="round"/>' +
        '<rect x="28" y="39" width="8" height="8.5" rx="3" fill="' + skin + '"/>' +
        '<ellipse cx="32" cy="28.5" rx="13" ry="13.6" fill="' + skin + '"/>' +
        '<path d="M18.6 28 C17 18 22 12 28 12.5 C29 10 33 9.6 35 11.5 C39 10.5 45.5 14 45.4 27 C44 22 41.5 19.5 38.5 19 C36 21 31 21.5 27 19.8 C23 20.5 20 23.5 18.6 28 Z" fill="#4a3426"/>' +
        '<path d="M29 12.5 L27.5 9 L31.5 11.4 Z M35.5 11.6 L38 8.6 L38.4 12.4 Z" fill="#4a3426"/>' +
        face(mood, 29, 37) +
        '<rect x="41" y="51" width="19" height="10.5" rx="1.6" fill="#b9c3d6" stroke="#5d6780" stroke-width="1"/>' +
        '<rect x="39" y="61" width="23" height="2.6" rx="1.2" fill="#8e98ad"/>' +
        '<circle cx="50.5" cy="56.2" r="1.6" fill="#eef1f8"/>' +
        '<rect x="5" y="50" width="10.5" height="12" rx="2.2" fill="#fff8ee" stroke="#c49a6c" stroke-width="1"/>' +
        '<path d="M15.5 53 Q19.5 53.5 19 56.5 Q18.6 59 15.5 59" stroke="#c49a6c" stroke-width="1.6" fill="none"/>' +
        '<rect x="5" y="53.5" width="10.5" height="3" fill="#c46a3a"/>' +
        '<path class="steam" d="M8.5 48 Q7 45.5 8.8 43.5 M12 48 Q10.5 45.2 12.4 42.8" stroke="#cfd6e4" stroke-width="1.2" fill="none" stroke-linecap="round"/>';
    }
    return '<svg class="face-svg mood-' + mood + '" viewBox="0 0 64 64" role="img" aria-label="' +
      NAMES[who] + " " + moodLabel(mood) + ' 표정">' + parts + "</svg>";
  }

  function moodLabel(m) {
    return { neutral: "기본", doubt: "의심", rebut: "반박", convinced: "납득" }[m] || "기본";
  }

  function avatarEl(who, mood) {
    var av = document.createElement("span");
    av.className = "avatar";
    av.innerHTML = avatarSvg(who, mood);
    return av;
  }

  var memberCards = { cfo: document.querySelector(".member.cfo"), lead: document.querySelector(".member.lead") };
  function setMemberMood(who, mood) {
    var av = memberCards[who] && memberCards[who].querySelector(".avatar");
    if (!av) return;
    av.innerHTML = avatarSvg(who, mood);
    if (!reduceMotion) { av.classList.remove("mood-pop"); void av.offsetWidth; av.classList.add("mood-pop"); }
  }
  function setSpeaking(who, mood) {
    ["cfo", "lead"].forEach(function (k) {
      if (!memberCards[k]) return;
      memberCards[k].classList.toggle("speaking", k === who);
    });
    if (who) setMemberMood(who, mood);
  }
  setMemberMood("cfo", "neutral");
  setMemberMood("lead", "neutral");

  /* ---------- badge and input ---------- */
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

  /* ---------- chat ---------- */
  function bubble(who, text, mood, impact) {
    var wrap = document.createElement("div");
    wrap.className = "msg " + who + (impact ? " impact" : "") + " mood-" + mood;
    var bub = document.createElement("div");
    bub.className = "bubble";
    var name = document.createElement("span");
    name.className = "name";
    name.textContent = NAMES[who];
    var tag = document.createElement("em");
    tag.className = "mood-tag";
    tag.textContent = moodLabel(mood);
    name.appendChild(tag);
    bub.appendChild(name);
    bub.appendChild(document.createTextNode(text));
    wrap.appendChild(avatarEl(who, mood)); wrap.appendChild(bub);
    chat.appendChild(wrap);
    wrap.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
    return wrap;
  }

  function typingBubble(who, mood) {
    var wrap = document.createElement("div");
    wrap.className = "msg " + who + " is-typing";
    wrap.appendChild(avatarEl(who, mood));
    var bub = document.createElement("div");
    bub.className = "bubble typing";
    bub.setAttribute("aria-label", "입력 중");
    bub.innerHTML = "<i></i><i></i><i></i>";
    wrap.appendChild(bub);
    chat.appendChild(wrap);
    wrap.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
    return wrap;
  }

  function turnInfo(result, i) {
    var turn = result.debate[i];
    var who = turn.who === "lead" ? "lead" : "cfo";
    var mood = E.inferMood(turn, i, result.debate.length, result.verdict);
    return { who: who, text: turn.text, mood: mood, impact: E.isImpact(turn, mood) };
  }

  function playDebate(result, done) {
    chat.innerHTML = "";
    running = true;
    $("skipBtn").hidden = false;
    var i = 0;
    function next() {
      if (!running) return;
      if (i >= result.debate.length) {
        running = false; $("skipBtn").hidden = true; setSpeaking(null); done(); return;
      }
      var t = turnInfo(result, i);
      setSpeaking(t.who, t.mood);
      var typing = typingBubble(t.who, t.mood);
      later(function () {
        typing.remove();
        bubble(t.who, t.text, t.mood, t.impact);
        i += 1;
        later(next, t.impact ? 820 : 650);
      }, 950);
    }
    next();
  }

  $("skipBtn").addEventListener("click", function () {
    if (!lastResult) return;
    running = false; clearTimers();
    chat.innerHTML = "";
    lastResult.debate.forEach(function (_, i) {
      var t = turnInfo(lastResult, i);
      bubble(t.who, t.text, t.mood, false);
    });
    var lastTurn = turnInfo(lastResult, lastResult.debate.length - 1);
    setMemberMood(lastTurn.who, lastTurn.mood);
    setSpeaking(null);
    $("skipBtn").hidden = true;
    showResult(lastResult);
    resetBtn();
  });

  /* ---------- result ---------- */
  function esc(t){return String(t).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
  var DIM_INFO = [
    ["budget", "예산", "총비용 숫자와 회수 근거, 현행안 비교를 봅니다."],
    ["risk", "리스크", "성공 지표와 보안, 실패 대응, 사용자 근거를 봅니다."],
    ["execution", "실행력", "담당 지정과 일정, 파일럿, 투입 공수를 봅니다."]
  ];
  var RING_C = 2 * Math.PI * 52;

  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function tween(ms, onStep, onDone, token) {
    if (reduceMotion || ms <= 0) { onStep(1); if (onDone) onDone(); return; }
    var t0 = null;
    function frame(ts) {
      if (token !== resultToken) return;
      if (t0 === null) t0 = ts;
      var p = Math.min(1, (ts - t0) / ms);
      onStep(easeOut(p));
      if (p < 1) requestAnimationFrame(frame); else if (onDone) onDone();
    }
    requestAnimationFrame(frame);
  }
  function wait(ms, fn, token) {
    if (reduceMotion) { fn(); return; }
    setTimeout(function () { if (token === resultToken) fn(); }, ms);
  }
  function retrigger(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

  function showResult(result) {
    lastResult = result;
    var token = ++resultToken;
    var panel = $("resultPanel");
    panel.hidden = false;
    var prob = Math.max(0, Math.min(100, Math.round(result.probability)));
    var cls = result.verdict === "승인" ? "ok" : result.verdict === "조건부 승인" ? "cond" : "no";

    var ring = $("ringFill"), probEl = $("probValue");
    $("scoreRing").className = "ring " + cls;
    ring.style.strokeDasharray = RING_C.toFixed(2);
    ring.style.strokeDashoffset = RING_C.toFixed(2);
    probEl.textContent = "0%";
    $("scoreRing").setAttribute("aria-label", "결재 통과 확률 " + prob + "%");

    var vb = $("verdictBadge");
    vb.textContent = result.verdict;
    vb.className = "verdict-badge " + cls + " pending";
    var meta = E.verdictMeta(result.verdict);
    var ms = $("memeStamp");
    ms.textContent = result.stamp || meta.stamp;
    ms.className = "verdict-badge meme-stamp " + cls + " pending";
    $("verdictHeadline").textContent = result.headline || meta.headline;

    var delta = $("deltaValue");
    delta.hidden = true;
    var d = null;
    if (lastProb !== null && result.attempt > 1) d = result.probability - lastProb;
    lastProb = result.probability;

    $("dims").innerHTML = DIM_INFO.map(function (info) {
      var v = result.dims[info[0]];
      return '<div class="dim"><div class="dim-head"><span>' + info[1] + '</span><span class="dim-val" data-v="' + v + '">0점</span></div>' +
        '<div class="dim-bar"><div class="dim-fill dim-' + info[0] + '" data-v="' + v + '"></div></div><p>' + info[2] + "</p></div>";
    }).join("");
    $("foundLine").textContent = result.found.length
      ? "확인된 근거: " + result.found.join(", ")
      : "확인된 근거가 아직 없습니다. 숫자와 일정부터 채워보세요.";
    $("fixes").innerHTML = result.fixes.map(function (f) {
      return "<li><strong>" + esc(f.label) + "</strong> - " + esc(f.fix) + "</li>";
    }).join("");
    renderChips(result);
    panel.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });

    /* 1. probability count up with ring fill */
    wait(250, function () {
      tween(1200, function (p) {
        probEl.textContent = Math.round(prob * p) + "%";
        ring.style.strokeDashoffset = (RING_C * (1 - (prob / 100) * p)).toFixed(2);
      }, function () {
        /* 2. stamp */
        vb.classList.remove("pending");
        if (!reduceMotion) { retrigger(vb, "stamp"); retrigger(panel, "thud"); }
        wait(300, function () {
          ms.classList.remove("pending");
          if (!reduceMotion) retrigger(ms, "stamp");
        }, token);
        /* 3. delta chip */
        if (d !== null) wait(380, function () { showDelta(delta, d); }, token);
      }, token);
    }, token);

    /* 4. dims bars one after another from 0 */
    var fills = $("dims").querySelectorAll(".dim-fill"), vals = $("dims").querySelectorAll(".dim-val");
    Array.prototype.forEach.call(fills, function (fill, i) {
      wait(500 + i * 260, function () {
        var v = Number(fill.dataset.v);
        tween(750, function (p) {
          fill.style.width = (v * p) + "%";
          vals[i].textContent = Math.round(v * p) + "점";
        }, null, token);
      }, token);
    });
  }

  /* ---------- retry chips ---------- */
  function chipsFor(result) {
    if (Array.isArray(result.chips) && result.chips.length) return result.chips.slice(0, 3);
    return (result.fixes || []).slice(0, 3).map(function (f) {
      return { label: f.label, sentence: f.fixSentence || f.fix };
    });
  }
  function selectedChips() {
    return Array.prototype.filter.call($("chips").querySelectorAll(".chip"), function (b) {
      return b.getAttribute("aria-pressed") === "true";
    }).map(function (b) { return b.dataset.sentence; });
  }
  function retryText(sentences) {
    return (lastInput + "\n" + sentences.join("\n")).slice(0, 1200);
  }
  function updateChipPreview() {
    var el = $("chipPreview"), picked = selectedChips();
    if (!lastResult) { el.textContent = ""; return; }
    if (!picked.length) {
      el.textContent = "보완 칩을 하나 이상 고르면 예상 확률을 미리 보여드립니다.";
      return;
    }
    var before = Math.round(lastResult.probability);
    var after = E.analyze(retryText(picked), attempt + 1).probability;
    el.innerHTML = "선택 " + picked.length + "개 반영 시 <b>예상 " + before + "% -> " + after + "%</b>";
  }
  function renderChips(result) {
    var box = $("chips");
    box.innerHTML = "";
    chipsFor(result).forEach(function (c) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.setAttribute("aria-pressed", "false");
      b.dataset.sentence = c.sentence;
      b.title = c.sentence;
      b.textContent = c.label;
      b.addEventListener("click", function () {
        b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") === "true" ? "false" : "true");
        updateChipPreview();
      });
      box.appendChild(b);
    });
    updateChipPreview();
  }

  function showDelta(el, d) {
    el.hidden = false;
    el.className = "delta-chip " + (d > 0 ? "up" : d < 0 ? "down" : "flat");
    el.innerHTML = '<b>' + (d > 0 ? "+" : "") + d + '%p</b><small>직전 심의 대비</small>';
    if (d > 0 && !reduceMotion) retrigger(el, "sparkle");
  }

  /* ---------- engine selection ---------- */
  function tryApi(text) {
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
      if (!data || typeof data.probability !== "number" || !Array.isArray(data.debate) || !data.debate.length) {
        throw new Error("bad api payload");
      }
      return data;
    });
  }

  function runResult(result, isLlm) {
    result.attempt = attempt;
    setBadge(isLlm ? "AI 모델 심의" : RULE_BADGE, isLlm ? "badge-api" : "badge-rule");
    lastResult = result;
    playDebate(result, function () { showResult(result); resetBtn(); });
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
    lastInput = masked.text.trim();
    updateCount();
    var ruleRun = function () { runResult(E.analyze(masked.text, attempt), false); };
    if (!E.canUseApi(location.hostname, location.protocol)) { ruleRun(); return; }
    tryApi(masked.text).then(function (result) {
      runResult(result, result.engine === "llm");
    }).catch(ruleRun);
  }
  function resetBtn() {
    startBtn.disabled = false;
    startBtn.textContent = "회의실 입장하기";
  }
  startBtn.addEventListener("click", start);

  $("retryBtn").addEventListener("click", function () {
    if (!lastResult || startBtn.disabled) return;
    var picked = selectedChips();
    if (!picked.length) {
      $("chipPreview").textContent = "재도전 전에 보완 칩을 하나 이상 골라 주세요.";
      return;
    }
    proposal.value = retryText(picked);
    updateCount();
    $("shareNote").textContent = "선택한 보완 문장을 붙여 재심의합니다.";
    document.querySelector(".room-panel").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    start();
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

  /* ---------- share card (PNG) ---------- */
  function loadFace(who, mood) {
    return new Promise(function (resolve) {
      /* standalone SVG is strict XML: drop duplicate attributes (keep the first, like the HTML parser) */
      var svg = avatarSvg(who, mood).replace(/<[a-zA-Z][^>]*>/g, function (tag) {
        var seen = {};
        return tag.replace(/\s([a-zA-Z:-]+)="[^"]*"/g, function (m, name) {
          if (seen[name]) return "";
          seen[name] = true;
          return m;
        });
      }).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" ');
      var img = new Image(), settled = false;
      function finish(v) { if (!settled) { settled = true; resolve(v); } }
      img.onload = function () { finish(img); };
      img.onerror = function () { finish(null); };
      setTimeout(function () { finish(null); }, 2000);
      try { img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); } catch (e) { finish(null); }
    });
  }

  function roundRect(x, l, t, w, h, r) {
    x.beginPath();
    x.moveTo(l + r, t); x.lineTo(l + w - r, t); x.quadraticCurveTo(l + w, t, l + w, t + r);
    x.lineTo(l + w, t + h - r); x.quadraticCurveTo(l + w, t + h, l + w - r, t + h);
    x.lineTo(l + r, t + h); x.quadraticCurveTo(l, t + h, l, t + h - r);
    x.lineTo(l, t + r); x.quadraticCurveTo(l, t, l + r, t); x.closePath();
  }

  /* wraps by words, then by characters for long tokens */
  function textRows(x, text, maxW) {
    var rows = [], row = "";
    String(text).split(/\s+/).forEach(function (w) {
      var tryRow = row ? row + " " + w : w;
      if (x.measureText(tryRow).width <= maxW) { row = tryRow; return; }
      if (row) rows.push(row);
      row = "";
      Array.prototype.forEach.call(w, function (ch) {
        if (x.measureText(row + ch).width > maxW) { rows.push(row); row = ""; }
        row += ch;
      });
    });
    if (row) rows.push(row);
    return rows;
  }

  /* draws wrapped text; returns next y */
  function wrapText(x, text, left, y, maxW, lineH, maxLines) {
    var rows = textRows(x, text, maxW);
    if (maxLines && rows.length > maxLines) {
      rows = rows.slice(0, maxLines);
      var last = rows[maxLines - 1];
      while (last.length && x.measureText(last + "...").width > maxW) last = last.slice(0, -1);
      rows[maxLines - 1] = last + "...";
    }
    rows.forEach(function (r) { x.fillText(r, left, y); y += lineH; });
    return y;
  }

  var CARD_COLORS = { ok: "#57d977", cond: "#ffb84d", no: "#ff7a6b" };
  var FACE_STYLE = { cfo: { bg: "#5a2c27", line: "#ff7a6b" }, lead: { bg: "#1d4f4b", line: "#3fd0c9" } };

  function drawCard(r, faces) {
    var c = document.createElement("canvas");
    c.width = 1080; c.height = 1350;
    var x = c.getContext("2d");
    var cls = r.verdict === "승인" ? "ok" : r.verdict === "조건부 승인" ? "cond" : "no";
    var tone = CARD_COLORS[cls], meta = E.verdictMeta(r.verdict);
    var prob = Math.max(0, Math.min(100, Math.round(r.probability)));
    x.textBaseline = "alphabetic";
    x.fillStyle = "#141822"; x.fillRect(0, 0, 1080, 1350);
    x.strokeStyle = "#f5c451"; x.lineWidth = 6; x.strokeRect(36, 36, 1008, 1278);

    x.fillStyle = "#eef1f8"; x.font = "bold 50px sans-serif";
    x.fillText("까칠한 AI 임원진", 80, 125);
    x.fillStyle = "#9aa6bf"; x.font = "30px sans-serif";
    x.fillText("Boardroom 30s 결재 판정", 80, 172);

    x.fillStyle = tone; x.font = "900 170px sans-serif";
    x.fillText(prob + "%", 72, 360);
    x.fillStyle = "#9aa6bf"; x.font = "bold 26px sans-serif";
    x.fillText("결재 통과 확률", 84, 402);
    x.fillStyle = tone; x.font = "900 52px sans-serif";
    x.fillText(r.verdict, 80, 470);

    /* meme stamp, tilted double box */
    var stamp = r.stamp || meta.stamp;
    x.save();
    x.font = "900 40px sans-serif";
    var sw = x.measureText(stamp).width + 64, sh = 92;
    x.translate(790, 330); x.rotate(-8 * Math.PI / 180);
    x.fillStyle = "rgba(255,255,255,0.04)";
    roundRect(x, -sw / 2, -sh / 2, sw, sh, 14); x.fill();
    x.strokeStyle = tone; x.lineWidth = 5; x.stroke();
    roundRect(x, -sw / 2 + 9, -sh / 2 + 9, sw - 18, sh - 18, 9); x.lineWidth = 2; x.stroke();
    x.fillStyle = tone; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText(stamp, 0, 2);
    x.restore();

    var topic = String(r.topic || "이 기획안").replace(/\u00B7/g, " ").replace(/\s+/g, " ").trim();
    x.fillStyle = "#9aa6bf"; x.font = "bold 24px sans-serif";
    wrapText(x, "안건: " + topic, 80, 512, 920, 30, 1);
    x.fillStyle = "#eef1f8"; x.font = "bold 34px sans-serif";
    wrapText(x, r.headline || meta.headline, 80, 552, 920, 40, 2);

    /* faces and punchline */
    var punch = r.punchline || E.pickPunchline(r.debate) || { who: "cfo", text: "" };
    if (typeof punch === "string") punch = { who: "cfo", text: punch };
    var bubbleLeft = 80;
    if (faces) {
      [["cfo", 80], ["lead", 230]].forEach(function (f) {
        var img = faces[f[0]], cx = f[1] + 65, cy = 690, rad = 65;
        x.save();
        x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.closePath();
        x.fillStyle = FACE_STYLE[f[0]].bg; x.fill();
        x.clip();
        if (img) x.drawImage(img, cx - rad, cy - rad, rad * 2, rad * 2);
        x.restore();
        x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2);
        x.strokeStyle = FACE_STYLE[f[0]].line; x.lineWidth = punch.who === f[0] ? 6 : 3; x.stroke();
        x.fillStyle = "#9aa6bf"; x.font = "bold 22px sans-serif"; x.textAlign = "center";
        x.fillText(NAMES[f[0]], cx, cy + rad + 32);
        x.textAlign = "left";
      });
      bubbleLeft = 400;
    }
    var bw = 1000 - bubbleLeft;
    x.fillStyle = "#1d2435";
    roundRect(x, bubbleLeft, 600, bw, 228, 22); x.fill();
    x.strokeStyle = FACE_STYLE[punch.who === "lead" ? "lead" : "cfo"].line; x.lineWidth = 3; x.stroke();
    x.fillStyle = FACE_STYLE[punch.who === "lead" ? "lead" : "cfo"].line; x.font = "bold 24px sans-serif";
    x.fillText(NAMES[punch.who === "lead" ? "lead" : "cfo"], bubbleLeft + 26, 640);
    /* shrink the punchline until every line fits, so the last line is never cut */
    var punchText = String(punch.text || "").replace(/\u00B7/g, " ");
    var sizes = [[29, 38], [26, 34], [23, 30], [20, 27], [18, 24], [16, 22], [14, 19]];
    var chosen = sizes[sizes.length - 1], punchRows = [];
    for (var si = 0; si < sizes.length; si++) {
      x.font = "bold " + sizes[si][0] + "px sans-serif";
      punchRows = textRows(x, punchText, bw - 52);
      chosen = sizes[si];
      if (punchRows.length * sizes[si][1] <= 158) break;
    }
    x.fillStyle = "#eef1f8"; x.font = "bold " + chosen[0] + "px sans-serif";
    var punchY = 656 + chosen[0];
    punchRows.forEach(function (row) { x.fillText(row, bubbleLeft + 26, punchY); punchY += chosen[1]; });

    /* three axes */
    DIM_INFO.forEach(function (info, i) {
      var left = 80 + i * 315, v = Math.max(0, Math.min(100, Number(r.dims[info[0]]) || 0));
      x.fillStyle = "#eef1f8"; x.font = "bold 30px sans-serif";
      x.fillText(info[1], left, 880);
      x.fillStyle = "#f5c451"; x.textAlign = "right";
      x.fillText(v + "점", left + 285, 880);
      x.textAlign = "left";
      x.fillStyle = "#20283c"; roundRect(x, left, 898, 285, 14, 7); x.fill();
      if (v > 0) { x.fillStyle = "#f5c451"; roundRect(x, left, 898, Math.max(14, 285 * v / 100), 14, 7); x.fill(); }
    });

    x.fillStyle = "#eef1f8"; x.font = "bold 36px sans-serif";
    x.fillText("보완점 3가지", 80, 990);
    x.font = "30px sans-serif";
    var y = 1045;
    (r.fixes || []).slice(0, 3).forEach(function (f, i) {
      x.fillStyle = "#f5c451"; x.fillText((i + 1) + ".", 80, y);
      x.fillStyle = "#eef1f8";
      y = wrapText(x, f.label + " - " + f.fix, 120, y, 880, 40, 2) + 18;
    });
    x.fillStyle = "#9aa6bf"; x.font = "28px sans-serif";
    x.fillText("기획안 3줄, 설전 30초, 결재 확률 판정", 80, 1272);
    return c;
  }

  $("downloadBtn").addEventListener("click", function () {
    if (!lastResult) return;
    var r = lastResult;
    var punch = r.punchline || E.pickPunchline(r.debate) || {};
    var speaker = punch.who === "lead" ? "lead" : "cfo";
    var happy = r.verdict === "승인";
    var moodFor = function (who) { return happy ? "convinced" : who === speaker ? "rebut" : "doubt"; };
    $("shareNote").textContent = "결과 이미지를 만드는 중입니다.";
    Promise.all([loadFace("cfo", moodFor("cfo")), loadFace("lead", moodFor("lead"))]).then(function (imgs) {
      var faces = imgs[0] || imgs[1] ? { cfo: imgs[0], lead: imgs[1] } : null;
      var url;
      try { url = drawCard(r, faces).toDataURL("image/png"); }
      catch (e) { url = drawCard(r, null).toDataURL("image/png"); }
      var a = document.createElement("a");
      a.download = "boardroom-30s-result.png";
      a.href = url;
      document.body.appendChild(a); a.click(); a.remove();
      $("shareNote").textContent = "결과 이미지를 저장했습니다.";
    });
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
