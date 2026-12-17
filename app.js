'use strict';
/* CrashMD UI. All log-derived text is rendered with textContent — never innerHTML —
   so a malicious log cannot inject markup. Log content is data, not instructions. */
const $ = (id) => document.getElementById(id);
const SAMPLE = [
  '---- Minecraft Crash Report ----',
  '// Synthetic sample log for demo purposes — not a real player log.',
  'Time: 2026-12-13 10:00:00',
  'Description: Mod loading error has occurred',
  '',
  "java.lang.RuntimeException: Mod loading error has occurred",
  "Caused by: net.minecraftforge.fml.ModLoadingException: Mod 'byg' requires 'terrablender' 1.1.0.99 or above, but none is installed.",
  'Missing or unsupported mandatory dependencies:',
  "\tMod ID: 'terrablender', Requested by: 'byg', Expected range: '[1.1.0.99,)', Actual version: '[MISSING]'",
  '',
  '-- System Details --',
  '\tMinecraft Version: 1.20.1',
  '\tJava Version: 17.0.8, Microsoft',
  '\tMod List:',
  '\t\tbyg 2.0.0.13 | BYG |byg|2.0.0.13',
  '\t\tforge 47.2.0 | Forge |forge|47.2.0',
].join('\n');

const ROAST = {
  intro: 'Diagnosis, but make it hurt. You installed 200 mods and read zero error messages:',
  ordersPrefix: "Doctor's orders (non-negotiable): ",
  fixed: 'It lives. Against all odds and several mod authors.',
};

/* ---- v3: zh localisation of diagnosis body (phrase map; evidence verbatim) ---- */
function isZh() { return !!window.__crashmdZh; }
const ZH_PHRASES = [
  // titles
  ['Not enough log to diagnose','日志太短，无法诊断'],
  ['Missing dependency: ','缺少前置模组：'],
  ['Corrupt config file: ','配置文件损坏：'],
  ['Ticking block entity','方块实体 tick 崩溃'],
  ['Ticking entity','实体 tick 崩溃'],
  ['Crash generating a new chunk (corrupt region data)','生成新区块时崩溃（区域数据损坏）'],
  ['Duplicate mod','模组重复'],
  ['Wrong Java version','Java 版本不对'],
  [' — needs Java ',' — 需要 Java '],
  ['Invalid memory flag','内存参数写错了'],
  ['Out of memory','内存不足'],
  ['Mod registering resources at the wrong time','模组在错误时机注册资源'],
  ['Mod failed to initialise: ','模组初始化失败：'],
  ['Mixin failure','Mixin 注入失败'],
  ['Wrong mod version: ','模组版本不对：'],
  ['Incompatible mod set / loader mismatch','模组集不兼容 / 加载器不匹配'],
  ['Mod version incompatibility','模组版本不兼容'],
  ['Client/server version mismatch','客户端与服务器版本不一致'],
  ['Mod list mismatch with the server','与服务器模组列表不一致'],
  ['Session verification failed','登录会话验证失败'],
  ['Network packet decoding error (mod bug)','网络包解码错误（模组 bug）'],
  ['Cannot reach the server','连不上服务器'],
  ['Server watchdog: one tick took too long','服务器看门狗：单 tick 超时'],
  ['Datapack / data file parse errors','数据包 / 数据文件解析错误'],
  ['Log ends mid-load — first suspect: ','日志在加载中途截断 — 第一嫌疑：'],
  [' — suspect: ',' — 嫌疑模组：'],
  // summaries / steps / orders fragments
  ['That is too short to contain a crash signature. Paste the full crash report or logs/latest.log.','这段太短，不含崩溃特征。请粘贴完整崩溃报告或 logs/latest.log。'],
  ['Open crash-reports/ (or logs/latest.log) and paste the whole file, not a screenshot or the last few lines.','打开 crash-reports/（或 logs/latest.log）粘贴整个文件，不要截图或最后几行。'],
  ['A full log is the X-ray. Without it any diagnosis would be a guess.','完整日志是 X 光片。没有它，任何诊断都是猜。'],
  ['Several mods need ','多个模组需要 '],
  [', which is not installed. Install ','，但它没装。请安装 '],
  [' or later',' 或更高版本'],
  [' for Minecraft ','（Minecraft '],
  [' built（Minecraft ','（适用于 Minecraft '],
  [' and your loader, then re-test — the rest may resolve with it.',' + 你的加载器版本），然后再测 — 其余问题可能随之解决。'],
  ['Download ','下载 '],
  [' built for Minecraft ','（适用于 Minecraft '],
  [' + ',' + '],
  [' from Modrinth/CurseForge (via Sinytra Connector, use the Connector-compatible build).','，从 Modrinth/CurseForge 获取（经 Sinytra Connector 时用 Connector 兼容版）。'],
  [' from Modrinth/CurseForge.','，从 Modrinth/CurseForge 获取。'],
  ['Library mods are load-bearing walls. Remove one and the whole pack complains at once.','前置库是承重墙。抽掉一个，整个整合包一起抗议。'],
  ['Install the dependency, not a random newer version of the mod that asked for it.','装缺的那个前置，别乱升级索要它的模组。'],
  ['The config file ','配置文件 '],
  [' cannot be parsed — it is empty or truncated, so the world/server stops while loading it.',' 无法解析 — 它是空的或被截断了，世界/服务器加载到它就停。'],
  ['Back up the world/save first.','先备份世界/存档。'],
  ['Back up the world first — do not skip this.','先备份世界 — 这步别跳。'],
  ['Back up the whole world folder first.','先备份整个世界文件夹。'],
  ['Back up the world/server first.','先备份世界/服务器。'],
  ['Back up the world.','备份世界。'],
  ['Delete (or rename) ','删除（或改名）'],
  ['An empty config is a blank prescription. Let the mod rewrite it instead of hand-editing blind.','空配置是张白纸处方。让模组自己重写，别瞎改。'],
  ['The crash report names ','崩溃报告点名 '],
  [' as the suspected mod. ',' 为嫌疑模组。'],
  ['Back up before surgery. A ticking block will happily crash every load until it is dealt with.','手术前先备份。tick 崩溃的方块不处理，每次加载都会再崩。'],
  ['The game crashes while generating/loading a chunk in a new area. The evidence points at damaged world/region data rather than a single named mod — no mod is convicted by this log.','游戏在新区域生成/加载区块时崩溃。证据指向世界/区域数据损坏，而非某个被点名的模组 — 这份日志没有定罪任何模组。'],
  ['Deleting region data deletes builds in it. Backup first, delete narrowly.','删区域数据会删掉里面的建筑。先备份，精准删。'],
  ['The same mod is present twice (usually an old and a new .jar). The loader refuses to pick one.','同一个模组出现了两次（通常一旧一新两个 .jar）。加载器拒绝替你选。'],
  ['Open mods/ and find both copies','打开 mods/ 找到两份副本'],
  ['Delete the older version, keep exactly one.','删掉旧版，只留一份。'],
  ['Restart and verify.','重启验证。'],
  ['Two copies of one mod is not a backup. It is a coin flip the loader will not make.','两份同模组不是备份，是加载器不肯抛的硬币。'],
  ['A mod/class was compiled for a newer Java than the one running the game','某个模组/类是用比当前运行环境更新的 Java 编译的'],
  [' (class file major version ','（class 文件主版本 '],
  ['Rule of thumb: 1.20.5+/1.21.x → Java 21, 1.17–1.20.4 → Java 17, 1.16.5 and older → Java 8.','经验法则：1.20.5+/1.21.x → Java 21，1.17–1.20.4 → Java 17，1.16.5 及更旧 → Java 8。'],
  ['Install ','安装 '],
  ['the matching Java','匹配的 Java'],
  [' (a 64-bit OpenJDK build).','（64 位 OpenJDK）。'],
  ['Match Java to the Minecraft version, per instance. One global Java for every pack is how this happens.','Java 要按实例匹配 Minecraft 版本。一个全局 Java 打天下就是这么翻车的。'],
  ['The maximum-heap flag is malformed (e.g. -Xmx6GB instead of -Xmx6G), so Java refuses to start.','最大堆参数格式错误（如 -Xmx6GB 应为 -Xmx6G），Java 拒绝启动。'],
  ['Fix the flag format: -Xmx6G (number + G, no B).','修正参数格式：-Xmx6G（数字+G，不要 B）。'],
  ['More RAM is a treatment, not a cure. If the dose keeps rising, something is leaking.','加内存是治疗不是治愈。剂量一直涨，说明有东西在漏。'],
  [' calling registerReloadListener on the wrong thread, which the loader itself warns "will cause random concurrency crashes". That matches a world that used to load and now crashes on entry.',' 在错误线程调用 registerReloadListener，加载器自己都警告“会导致随机并发崩溃”。这和“以前能进、现在一进就崩”的世界吻合。'],
  ['The log flags ','日志标记 '],
  [' to the latest build for Minecraft ',' 到适用于 Minecraft '],
  ['; if none exists, disable/remove it and re-enter the world to verify.',' 的最新版；若没有，禁用/移除它再进世界验证。'],
  ['Wrong-thread registration is a race condition: fine yesterday, crash today. Remove the racer.','错误线程注册是竞态：昨天没事，今天崩。把竞态者请走。'],
  ['The class ','类 '],
  [' failed during initialisation',' 初始化失败'],
  [', and the server tick loop dies the moment it is touched.','，服务器 tick 循环一碰到它就死。'],
  ['A mod that cannot initialise cannot be argued with. Update it or remove it.','初始化不了的模组没法讲道理。更新它或移除它。'],
  ['A Mixin from ','来自 '],
  [' could not apply',' 的 Mixin 注入失败'],
  [' (target: ','（目标：'],
  ['. This is almost always a version mismatch: ','。这几乎总是版本不匹配：'],
  [' was built against a different version of the mod/game it patches.',' 是针对它所修改的模组/游戏的另一个版本构建的。'],
  [' — and the mod it patches — to builds made for Minecraft ',' — 以及它修改的模组 — 一起换成适用于 Minecraft '],
  [' together; Mixin pairs must move in lockstep.',' 的版本；Mixin 配对必须同步升级。'],
  ["Mixins are surgery on someone else's code. When the patient changes shape, the old incision misses.",'Mixin 是在别人代码上动手术。病人变了形，旧刀口就对不上了。'],
  [' is not compatible with Minecraft ',' 与 Minecraft '],
  ['Replace ','把 '],
  [' with a build for Minecraft ',' 换成适用于 Minecraft '],
  [' + your loader.',' + 你的加载器的版本。'],
  ['Mod file, Minecraft version and loader are a matched set. All three, every time.','模组文件、Minecraft 版本、加载器是一套。每次三个都要对。'],
  ['At least one mod file does not match this Minecraft version or loader (a Forge file in Fabric, or vice versa, shows up exactly like this).','至少一个模组文件与当前 Minecraft 版本或加载器不匹配（Forge 文件塞进 Fabric 或反之，就是这个样子）。'],
  ['Check the mods named in the error screen: replace each with a build for Minecraft ','检查报错界面点名的模组：逐个换成适用于 Minecraft '],
  ['Forge files do not go in Fabric. The jar does not care what folder you believe in.','Forge 文件不能进 Fabric。jar 不在乎你以为它在哪个文件夹。'],
  ['Code is calling a method/field that does not exist in the installed version of its dependency — two mods are on mismatched versions.','代码调用了已装依赖版本中不存在的方法/字段 — 两个模组版本对不上。'],
  [' and its dependencies together to builds for Minecraft ',' 及其依赖一起更新到适用于 Minecraft '],
  ['Update dependency pairs together, or not at all.','依赖配对要么一起更新，要么都别动。'],
  ['Update ','更新 '],
  ['You and the server are on different Minecraft versions.','你和服务器的 Minecraft 版本不同。'],
  ['Join with the exact Minecraft version the server runs (see the message above).','用服务器运行的准确 Minecraft 版本加入（见上方提示）。'],
  ['Server owners: ViaVersion/ViaBackwards can accept multiple versions.','服主：ViaVersion/ViaBackwards 可兼容多版本。'],
  ['Version first, mods second. Most "cannot connect" is just this.','先对版本，再对模组。多数“连不上”就是这个。'],
  ["Your mods/ folder does not match the server's — a mod is missing, extra, or on a different version.",'你的 mods/ 与服务器不一致 — 有模组缺失、多余或版本不同。'],
  ['Make your mods/ identical — same mods, same versions.','让你的 mods/ 与服务器完全一致 — 同模组、同版本。'],
  ['Reconnect and verify.','重连验证。'],
  ['For modded servers, "close enough" is a disconnect message.','模组服里，“差不多”就是断线提示。'],
  ['Your login session expired or could not be verified by the server.','你的登录会话已过期或无法被服务器验证。'],
  ['Log out of your launcher account and log back in.','退出启动器账号再重新登录。'],
  ['Restart the game and reconnect.','重启游戏再重连。'],
  ['Re-login fixes this nine times out of ten. Do that before touching mods.','十次有九次重新登录就好。动模组之前先做这个。'],
  ["A mod's network packet could not be decoded. This is a mod bug or client/server mod version mismatch, not your internet.",'某个模组的网络包解码失败。这是模组 bug 或客户端/服务器模组版本不一致，不是你的网络问题。'],
  ['Make sure client and server run identical mod versions.','确保客户端与服务器模组版本完全一致。'],
  ['Do not reboot your router for a DecoderException. It is not your router.','别为 DecoderException 重启路由器。不是路由器的问题。'],
  ['The connection itself failed. This is usually server/address/firewall — not evidence against any mod, so no mod is named here.','连接本身失败。通常是服务器/地址/防火墙问题 — 没有指向任何模组的证据，所以这里不点名。'],
  ['Confirm the server is actually running.','确认服务器确实在运行。'],
  ['Check firewall / port forwarding on the server side.','检查服务器侧防火墙 / 端口转发。'],
  ['No mod gets blamed for a refused connection without evidence.','没有证据，不为连接被拒怪任何模组。'],
  ['A single server tick exceeded the limit and the watchdog killed the server. Something is stalling the main thread.','单个服务器 tick 超时，看门狗杀掉了服务器。有东西卡住了主线程。'],
  ['Disabling the watchdog hides the disease and keeps the symptom.','关看门狗只是藏病留症。'],
  ['Data files (recipes/loot tables/tags) fail to parse, usually from a datapack or mod built for another version. Confidence is limited — these errors are often noise, not the fatal crash.','数据文件（配方/战利品表/标签）解析失败，通常来自为其他版本构建的数据包或模组。置信度有限 — 这类错误常是噪音，不是致命崩溃。'],
  ['Disable recently added datapacks one at a time and reload.','逐个禁用最近加的数据包并重载。'],
  ['Low confidence and an honest question beats a confident wrong answer.','低置信度加一句老实话，胜过自信的错误答案。'],
  ['Change one mod at a time so you know what fixed it.','一次只改一个模组，才知道是谁修好的。'],
  ['Bisect: disable half your mods, test, and narrow down — one variable at a time.','二分排查：禁用一半模组，测试，逐步缩小 — 一次一个变量。'],
  ['Confirm Minecraft version, loader and Java version all match your pack.','确认 Minecraft 版本、加载器与 Java 版本都与整合包匹配。'],
  [' and verify the game/world loads.','，并验证游戏/世界能加载。'],
  [' and verify.',' 并验证。'],
  [' and re-enter the world.',' 并重新进入世界。'],
  ['your version','你的版本'],
  ['your loader','你的加载器'],
  ['(your version)','（你的版本）'],
  ["Doctor's orders: ",'医嘱：'],
  ["Doctor's orders (non-negotiable): ",'医嘱（没得商量）：'],
];
function zhText(s) {
  if (!isZh() || typeof s !== 'string') return s;
  let out = s;
  for (const [en, zh] of ZH_PHRASES) if (out.includes(en)) out = out.split(en).join(zh);
  return out;
}
const L = (en, zh) => (isZh() ? zh : en);

let current = null;      // current diagnosis object
let previous = null;     // diagnosis before this one, for second-log comparison
let voted = false;

function counts() {
  try { return JSON.parse(localStorage.getItem('crashmd-counts')) || { diagnosed: 0, fixed: 0 }; }
  catch { return { diagnosed: 0, fixed: 0 }; }
}
function saveCounts(c) { try { localStorage.setItem('crashmd-counts', JSON.stringify(c)); } catch {} renderCounter(); }
let serverTotals = null;
function renderCounter() {
  if (serverTotals) {
    $('counter').textContent = `Diagnosed ${serverTotals.diagnosed} log${serverTotals.diagnosed === 1 ? '' : 's'} · Fixed ${serverTotals.fixed}`;
    $('counter').title = 'Anonymous totals across all visitors. Sample logs are not counted.';
    return;
  }
  const c = counts();
  $('counter').textContent = `Diagnosed ${c.diagnosed} log${c.diagnosed === 1 ? '' : 's'} · Fixed ${c.fixed} (on this device)`;
}
async function loadServerStats() {
  try {
    const res = await fetch('/api/stats');
    if (!res.ok) return;
    serverTotals = await res.json();
    renderCounter();
  } catch { /* local counter stays */ }
}
/* Anonymous event only: type + category id + source label. Never the log. */
function postStat(event, category, source, comment) {
  try {
    fetch('/api/stats', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-session-id': sessionId() },
      body: JSON.stringify({ event, category: category || 'unknown', source: source || 'web', comment: comment || '' }),
      keepalive: true,
    }).then(() => loadServerStats()).catch(() => {});
  } catch { /* stats must never break diagnosis */ }
}

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}

function render(d, opts) {
  current = d; if (!(opts && opts.keepState)) voted = false;
  const roast = $('roast').checked;
  const box = $('result');
  box.replaceChildren();
  box.hidden = false;

  const head = el('div', null, 'rx-head');
  head.append(el('span', '℞', 'rx'), el('h2', zhText(d.title)));
  box.append(head);

  const meta = d.meta || {};
  const patient = [
    meta.minecraft ? 'Minecraft ' + meta.minecraft : null,
    meta.loader ? meta.loader + (meta.loaderVersion ? ' ' + meta.loaderVersion : '') : null,
    meta.java ? 'Java ' + meta.java : null,
    meta.mods && meta.mods.length ? meta.mods.length + ' mods detected' : null,
  ].filter(Boolean).join(' · ') || 'Unknown pack (log had no version details)';

  const dl = el('dl');
  const row = (k, v) => {
    const dd = el('dd');
    if (v && v.nodeType) dd.append(v); else dd.textContent = v;
    dl.append(el('dt', k), dd);
  };
  row(L('Patient','病人'), patient);
  row(L('Symptoms','症状'), meta.description || meta.exception || 'Crash on load / in world / on connect (see evidence)');
  row(L('Diagnosis','诊断'), (roast ? ROAST.intro + ' ' : '') + zhText(d.summary));
  const conf = el('span', null, 'conf');
  conf.append(el('span', d.confidence, 'badge'),
    document.createTextNode(d.source === 'ai-inference' ? L('AI inference','AI 推断') : L('known issue (rule match)','已知问题（规则命中）')));
  row(L('Confidence','置信度'), conf);
  if (d.missingInfo && d.missingInfo.length) row(L('Still missing','还缺的信息'), d.missingInfo.map(zhText).join('; '));
  box.append(dl);

  if (d.evidence && d.evidence.length) {
    box.append(el('h3', L('Evidence (from your log)','证据（来自你的日志）')));
    const ul = el('ul', null, 'evidence');
    d.evidence.forEach((e) => ul.append(el('li', e)));
    box.append(ul);
  }

  if (d.comparison) {
    box.append(el('h3', L('Compared with your previous log','与上一份日志对比')));
    box.append(el('p', zhText(d.comparison.summary)));
    if (d.comparison.changes.length) {
      const cul = el('ul', null, 'evidence');
      d.comparison.changes.forEach((c) => cul.append(el('li', zhText(c))));
      box.append(cul);
    }
  }

  box.append(el('h3', L('Prescription','处方')));
  const ol = el('ol');
  d.steps.forEach((s) => ol.append(el('li', zhText(s))));
  box.append(ol);
  box.append(el('p', zhText((roast ? ROAST.ordersPrefix : "Doctor's orders: ") + d.orders), 'orders'));

  const actions = el('div', null, 'row');
  const fixedBtn = el('button', L('Fixed it','修好了'), 'primary');
  const notBtn = el('button', L('Still crashing','还是崩'), 'ghost');
  const shareBtn = el('button', L('Copy share link','复制分享链接'), 'ghost');
  const shareTextBtn = el('button', L('Copy share text','复制分享文案'), 'ghost');
  const note = el('span', '', 'hint');
  fixedBtn.onclick = () => vote(true, fixedBtn, notBtn, note);
  notBtn.onclick = () => vote(false, fixedBtn, notBtn, note);
  shareBtn.onclick = async () => {
    const url = shareUrl(d);
    try { await navigator.clipboard.writeText(url); note.textContent = L('Share link copied — paste it back in your help thread.','分享链接已复制——贴回你的求助帖里吧。'); }
    catch { note.textContent = url; }
    history.replaceState(null, '', url);
  };

  shareTextBtn.onclick = async () => {
    const text = shareText(d);
    try { await navigator.clipboard.writeText(text); note.textContent = L('Share text copied — paste it anywhere.','分享文案已复制——贴到任何地方都行。'); }
    catch { note.textContent = text; }
  };
  if (voted) fixedBtn.disabled = notBtn.disabled = true;
  actions.append(fixedBtn, notBtn, shareBtn, shareTextBtn, note);
  box.append(actions);

  const fb = el('div', null, 'feedback');
  const fbInput = el('input', null, 'feedback-input');
  fbInput.type = 'text'; fbInput.maxLength = 500;
  fbInput.placeholder = L('Optional: one line of feedback (no personal info, please)','可选：一句反馈（请勿填个人信息）');
  fbInput.setAttribute('aria-label', 'Optional feedback');
  const fbBtn = el('button', L('Send feedback','发送反馈'), 'ghost');
  const fbNote = el('span', '', 'hint');
  fbBtn.onclick = async () => {
    const text = fbInput.value.trim();
    if (!text) { fbInput.focus(); return; }
    fbBtn.disabled = true;
    postStat('feedback', d.id, 'web', text);
    fbInput.value = '';
    fbNote.textContent = L('Thanks — feedback sent.','谢谢——反馈已发送。');
    fbBtn.disabled = false;
  };
  fb.append(fbInput, fbBtn, fbNote);
  box.append(fb);
  box.classList.remove('enter'); void box.offsetWidth; box.classList.add('enter');
  if (!(opts && opts.noScroll)) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function vote(fixed, a, b, note) {
  if (voted) return;
  voted = true;
  a.disabled = b.disabled = true;
  if (fixed) { const c = counts(); c.fixed++; saveCounts(c); }
  postStat(fixed ? 'fixed' : 'still-crashing', current && current.id, 'web');
  note.textContent = fixed
    ? ($('roast').checked ? ROAST.fixed : 'Glad it worked. Share the link so the next player finds it faster.')
    : 'Sorry it is still crashing — paste the NEW log above and diagnose again. CrashMD will compare it with this one: same crash, or a changed error (which usually means progress).';
}


function shareText(d) {
  const lines = [
    '℞ CrashMD — ' + zhText(d.title),
    L('Diagnosis: ','诊断：') + zhText(d.summary),
    L('Prescription:','处方：'),
    ...d.steps.map((s, i) => (i + 1) + '. ' + zhText(s)),
    zhText("Doctor's orders: " + d.orders),
    L('Diagnose your own crash log: ','诊断你自己的崩溃日志：') + 'https://crashmd.litemc.org',
  ];
  return lines.join('\n');
}
function shareUrl(d) {
  const payload = { t: d.title, s: d.summary, c: d.confidence, steps: d.steps, o: d.orders, src: d.source };
  const enc = btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return location.href.split('#')[0] + '#d=' + enc;
}
function fromHash() {
  const m = location.hash.match(/#d=([A-Za-z0-9\-_]+)/);
  if (!m) return false;
  try {
    const p = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))));
    render({ title: p.t, summary: p.s, confidence: p.c, steps: p.steps, orders: p.o, source: p.src, evidence: [], missingInfo: [], meta: {} });
    return true;
  } catch { return false; }
}

/* AI fallback stub: only called when rules say no-match AND an API is deployed.
   The API key lives in Azure app settings, never in this file. Until then the
   rules result (labelled known-issue / low confidence) is what users see. */
function sessionId() {
  try {
    let id = localStorage.getItem('crashmd-session');
    if (!id) { id = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('crashmd-session', id); }
    return id;
  } catch { return 'anon'; }
}

async function aiFallback(logText, ruleResult) {
  if (ruleResult.id !== 'no-match' && ruleResult.id !== 'insufficient') return ruleResult;
  try {
    const res = await fetch('/api/diagnose', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-session-id': sessionId() },
      body: JSON.stringify({ log: logText.slice(0, 60000), meta: ruleResult.meta }),
    });
    if (!res.ok) return ruleResult;
    const ai = await res.json();
    if (ai && ai.title && Array.isArray(ai.steps)) return { ...ai, source: 'ai-inference', meta: ruleResult.meta };
  } catch { /* offline / file:// / API not deployed yet */ }
  return ruleResult;
}

async function runDiagnose(isSample) {
  const text = $('log').value;
  if (!text.trim()) { $('log').focus(); return; }
  const btn = $('diagnose');
  btn.disabled = true; btn.textContent = '⛏️ Mining the log…';
  try {
    const rule = window.CrashMD.diagnose(text);
    const c = counts(); c.diagnosed++; saveCounts(c);
    const result = await aiFallback(text, rule);
    if (previous) result.comparison = window.CrashMD.compareDiagnoses(previous, result);
    previous = result;
    render(result);
    postStat('diagnosed', result.id, isSample ? 'sample' : (result.source === 'ai-inference' ? 'ai' : 'rule'));
  } finally {
    btn.disabled = false; btn.textContent = L('🩺 Diagnose it','🩺 开始诊断');
  }
}

function updateStats() {
  const text = $('log').value;
  const stats = $('log-stats'), clear = $('clear');
  if (!text) { stats.hidden = true; clear.hidden = true; return; }
  const lines = text.split('\n').length;
  stats.textContent = lines.toLocaleString() + ' lines · ' + Math.max(1, Math.round(text.length / 1024)) + ' KB';
  stats.hidden = false; clear.hidden = false;
}
async function loadFile(f) {
  if (!f) return;
  $('log').value = await f.text();
  $('sample-note').hidden = true;
  updateStats();
  runDiagnose(false);
}

$('diagnose').onclick = () => runDiagnose(false);
$('sample').onclick = () => { $('log').value = SAMPLE; $('sample-note').hidden = false; updateStats(); runDiagnose(true); };
$('log').addEventListener('input', function(){updateStats(); var r=$('result'); if(r && !r.hidden){r.hidden=true;}});
$('log').addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); runDiagnose(false); }
});
$('clear').onclick = () => {
  $('log').value = ''; $('sample-note').hidden = true; updateStats(); $('log').focus();
};
const card = $('input-card');
['dragenter', 'dragover'].forEach((t) => card.addEventListener(t, (e) => { e.preventDefault(); card.classList.add('drag-over'); }));
['dragleave', 'drop'].forEach((t) => card.addEventListener(t, (e) => { e.preventDefault(); card.classList.remove('drag-over'); }));
card.addEventListener('drop', (e) => loadFile(e.dataTransfer.files && e.dataTransfer.files[0]));
$('roast').onchange = () => { if (current) render(current, { keepState: true, noScroll: true }); };
window.addEventListener('crashmd-lang', () => { if (current && !$('result').hidden) render(current, { keepState: true, noScroll: true }); renderCounter(); });
$('file').onchange = (e) => loadFile(e.target.files[0]);
renderCounter();
loadServerStats();
fromHash();
