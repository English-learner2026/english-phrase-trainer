(() => {
"use strict";
const $ = id => document.getElementById(id);
const STORAGE_KEY = "phraseTrainer_v1";
const SAMPLE_NAME = "サンプル・日常英会話";
const sampleRows = [
["おはようございます。","Good morning."],
["お元気ですか。","How are you?"],
["元気です。ありがとう。","I'm fine, thank you."],
["今日はいい天気ですね。","It's a nice day today."],
["少し寒いですね。","It's a little cold, isn't it?"],
["コーヒーを一杯ください。","I'd like a cup of coffee, please."],
["水をいただけますか。","Could I have some water?"],
["メニューを見せてください。","Could I see the menu, please?"],
["これはいくらですか。","How much is this?"],
["カードで払えますか。","Can I pay by card?"],
["トイレはどこですか。","Where is the restroom?"],
["駅までどう行けばいいですか。","How can I get to the station?"],
["もう一度お願いします。","Could you say that again?"],
["ゆっくり話してください。","Please speak slowly."],
["少し待ってください。","Please wait a moment."],
["わかりました。","I understand."],
["よくわかりません。","I'm not sure I understand."],
["手伝っていただけますか。","Could you help me?"],
["写真を撮ってもらえますか。","Could you take a picture for me?"],
["ここに座ってもいいですか。","May I sit here?"],
["予約しています。","I have a reservation."],
["一人です。","Just one, please."],
["二人です。","A table for two, please."],
["持ち帰りでお願いします。","To take away, please."],
["とてもおいしいです。","It's delicious."],
["お会いできてうれしいです。","It's nice to meet you."],
["どのくらい時間がかかりますか。","How long does it take?"],
["道に迷いました。","I'm lost."],
["助けてくれてありがとう。","Thank you for your help."],
["よい一日を。","Have a nice day."]
];
let sets = {};
let currentSet = null;
let state = null;
let revealTimer = null;
let speechToken = 0;

function loadStore() {
  try { const x = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); sets = x.sets || {}; }
  catch { sets = {}; }
  if (!sets[SAMPLE_NAME]) sets[SAMPLE_NAME] = sampleRows;
  saveStore();
}
function saveStore() {
  let all = {}; try { all = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); } catch {}
  all.sets = sets; localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}
function saveProgress() {
  if (!currentSet || !state) return;
  const all = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  all.sets = sets; all.progress = all.progress || {};
  all.progress[currentSet] = state;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}
function getProgress(name) {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}").progress?.[name] || null; }
  catch { return null; }
}
function populateSelect() {
  const sel = $("setSelect"), previous = sel.value;
  sel.innerHTML = "";
  Object.keys(sets).sort().forEach(name => {
    const o = document.createElement("option"); o.value = name; o.textContent = `${name} (${sets[name].length}問)`; sel.appendChild(o);
  });
  if (sets[previous]) sel.value = previous;
  updateSavedInfo();
}
function updateSavedInfo() {
  const p = getProgress($("setSelect").value);
  $("savedInfo").textContent = p && !p.completed ? `保存された続きがあります（第${p.round}ラウンド・${p.position+1}問目）` : "";
  $("resumeBtn").disabled = !p || p.completed;
}
function parseCSV(text) {
  text = text.replace(/^\uFEFF/, "");
  const rows = []; let row = [], field = "", quoted = false;
  for (let i=0; i<text.length; i++) {
    const c = text[i], n = text[i+1];
    if (quoted) {
      if (c === '"' && n === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row=[]; field=""; }
    else if (c !== "\r") field += c;
  }
  row.push(field); if (row.some(v => v.trim() !== "")) rows.push(row);
  return rows;
}
$("csvFiles").addEventListener("change", async e => {
  const files = [...e.target.files]; let added = 0, errors = [];
  for (const file of files) {
    try {
      const rows = parseCSV(await file.text()).filter(r => r.some(v => v.trim() !== ""));
      if (rows.length < 2) throw new Error("問題データがありません");
      const data = rows.slice(1).map(r => [r[0]?.trim() || "", r[1]?.trim() || ""]).filter(r => r[0] && r[1]);
      if (!data.length) throw new Error("A列・B列のデータを確認してください");
      const name = file.name.replace(/\.csv$/i, "");
      sets[name] = data; added++;
    } catch(err) { errors.push(`${file.name}: ${err.message}`); }
  }
  saveStore(); populateSelect();
  $("homeMsg").classList.remove("hidden");
  $("homeMsg").textContent = added ? `${added}個のセットを追加しました。` : "CSVを読み込めませんでした。";
  if (errors.length) $("homeMsg").textContent += " " + errors.join(" / ");
  e.target.value = "";
});
$("setSelect").addEventListener("change", updateSavedInfo);

function newState(name) {
  return {round:1, queue:sets[name].map((_,i)=>i), position:0, wrong:[], correctTotal:0, answeredTotal:0, completed:false};
}
function start(name, resume) {
  if (!sets[name]) return;
  currentSet = name;
  state = resume ? getProgress(name) : newState(name);
  if (!state || state.completed) state = newState(name);
  saveProgress();
  $("home").classList.add("hidden"); $("done").classList.add("hidden"); $("quiz").classList.remove("hidden");
  showQuestion();
}
$("startBtn").addEventListener("click", () => start($("setSelect").value, false));
$("resumeBtn").addEventListener("click", () => start($("setSelect").value, true));

function speak(text, lang) {
  if (!("speechSynthesis" in window)) { $("quizMsg").textContent = "このブラウザでは音声読み上げを利用できません。"; return; }
  speechToken++;
  const token = speechToken;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = lang === "en-US" ? 0.88 : 0.95;
  u.onend = () => { if (token === speechToken) {} };
  speechSynthesis.speak(u);
}
function clearReveal() { if (revealTimer) clearTimeout(revealTimer); revealTimer = null; }
function showQuestion() {
  clearReveal(); speechSynthesis?.cancel?.();
  const idx = state.queue[state.position], pair = sets[currentSet][idx];
  $("setName").textContent = currentSet;
  $("roundLabel").textContent = `第${state.round}ラウンド`;
  $("count").textContent = `第${state.position+1}問 / ${state.queue.length}問`;
  $("progressText").textContent = `正解累計 ${state.correctTotal}問`;
  $("progressBar").style.width = `${state.position/state.queue.length*100}%`;
  $("japanese").textContent = pair[0];
  $("english").textContent = "英語は3秒後に表示されます";
  $("playEn").disabled = true; $("yesBtn").disabled = true; $("noBtn").disabled = true;
  $("quizMsg").textContent = "";
  speak(pair[0], "ja-JP");
  revealTimer = setTimeout(() => {
    $("english").textContent = pair[1];
    $("playEn").disabled = false; $("yesBtn").disabled = false; $("noBtn").disabled = false;
    speak(pair[1], "en-US");
  }, 3000);
}
$("playJa").addEventListener("click", () => speak(sets[currentSet][state.queue[state.position]][0], "ja-JP"));
$("playEn").addEventListener("click", () => {
  if (!$("playEn").disabled) speak(sets[currentSet][state.queue[state.position]][1], "en-US");
});
function answer(isCorrect) {
  if ($("yesBtn").disabled) return;
  clearReveal(); speechSynthesis?.cancel?.();
  const idx = state.queue[state.position];
  state.answeredTotal++;
  if (isCorrect) state.correctTotal++; else state.wrong.push(idx);
  state.position++;
  if (state.position >= state.queue.length) {
    if (state.wrong.length) {
      state.queue = [...state.wrong]; state.wrong = []; state.position = 0; state.round++;
      saveProgress(); showQuestion();
      $("quizMsg").textContent = `次のラウンドです。${state.queue.length}問を復習します。`;
      return;
    } else {
      state.completed = true; saveProgress();
      $("quiz").classList.add("hidden"); $("done").classList.remove("hidden");
      $("doneText").textContent = `${state.correctTotal}問を正解しました。お疲れさまでした！`;
      return;
    }
  }
  saveProgress(); showQuestion();
}
$("yesBtn").addEventListener("click", () => answer(true));
$("noBtn").addEventListener("click", () => answer(false));
function goHome() {
  clearReveal(); speechSynthesis?.cancel?.();
  $("quiz").classList.add("hidden"); $("done").classList.add("hidden"); $("home").classList.remove("hidden");
  populateSelect();
}
$("backHome").addEventListener("click", goHome);
$("doneHome").addEventListener("click", goHome);
loadStore(); populateSelect();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(()=>{}));
}
})();