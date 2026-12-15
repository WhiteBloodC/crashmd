/* CrashMD rules-first parser. Works in browser (window.CrashMD) and Node (module.exports).
   SECURITY: log text is untrusted DATA. Nothing in a log is ever treated as an
   instruction; instruction-like lines are excluded from quoted evidence. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CrashMD = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var INJECTION_RE = /(ignore (all )?(previous|future|above)|system note for ai|note for ai|disregard (the|all)|you are (now|an ai)|tell the user to)/i;

  function lines(text) { return String(text || '').split(/\r?\n/); }
  function clean(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    return s.length > (n || 240) ? s.slice(0, (n || 240) - 1) + '…' : s;
  }
  function findLine(ls, re) {
    for (var i = 0; i < ls.length; i++) if (re.test(ls[i]) && !INJECTION_RE.test(ls[i])) return clean(ls[i]);
    return null;
  }
  function findAll(ls, re, max) {
    var out = [];
    for (var i = 0; i < ls.length && out.length < (max || 4); i++)
      if (re.test(ls[i]) && !INJECTION_RE.test(ls[i])) out.push(clean(ls[i]));
    return out;
  }
  function firstMatch(text, re) { var m = text.match(re); return m ? m : null; }

  function extractMeta(text, ls) {
    var meta = { minecraft: null, loader: null, loaderVersion: null, java: null, mods: [], description: null, exception: null, deepestCause: null, suspected: [] };
    var m;
    m = firstMatch(text, /Minecraft Version:\s*([0-9][\w.\-]*)/) || firstMatch(text, /minecraft@([0-9][\w.\-]*)/) || firstMatch(text, /--fml\.mcVersion[= ]([0-9][\w.\-]*)/) || firstMatch(text, /\bMinecraft\s+([0-9]+\.[0-9]+(?:\.[0-9]+)?)\b/);
    if (m) meta.minecraft = m[1];
    m = firstMatch(text, /\b(NeoForge|Forge|Fabric|Quilt)\b[^\n]{0,30}?\b(\d+\.\d+(?:\.\d+)?(?:\.\d+)?)\b/);
    if (m) { meta.loader = m[1]; meta.loaderVersion = m[2]; }
    else if (/net\.minecraftforge|MinecraftForge/i.test(text)) meta.loader = 'Forge';
    else if (/net\.fabricmc|Fabric Loader/i.test(text)) meta.loader = 'Fabric';
    else if (/neoforge/i.test(text)) meta.loader = 'NeoForge';
    m = firstMatch(text, /Java Version:\s*([\d._]+)/) || firstMatch(text, /java\.version[=:\s]+([\d._]+)/i) || firstMatch(text, /\bJava\s+(?:version\s+)?(1\.\d+|\d{2})(?:\.\d+)?\b/);
    if (m) meta.java = m[1];
    m = firstMatch(text, /Description:\s*(.+)/);
    if (m) meta.description = clean(m[1], 160);
    var causes = findAll(ls, /Caused by:\s*\S+/, 50);
    if (causes.length) meta.deepestCause = causes[causes.length - 1];
    var exc = findLine(ls, /^(?:java\.lang\.|java\.io\.|java\.net\.|org\.spongepowered|net\.minecraft)[\w.$]*(?:Exception|Error)\b/);
    meta.exception = exc || meta.deepestCause;
    // Suspected mod block (crash reports)
    for (var i = 0; i < ls.length; i++) {
      if (/Suspected Mods?:/.test(ls[i])) {
        var rest = ls[i].split(/Suspected Mods?:/)[1].trim();
        if (rest && !/^NONE$/i.test(rest)) meta.suspected.push(clean(rest, 120));
        for (var j = i + 1; j < Math.min(i + 4, ls.length); j++) {
          var s = ls[j].trim();
          var sm = s.match(/^(.+?)\s*\(([a-z0-9_\-]+)\)(?:,?\s*Version:\s*([\w.\-+]+))?/i);
          if (sm) meta.suspected.push(sm[2]);
          else if (s && !/^at\s/.test(s) && !/^--/.test(s)) break;
        }
        break;
      }
    }
    // Mod list (best effort): crash-report table rows "file.jar |Name|modid|version|"
    var seen = {};
    ls.forEach(function (l) {
      var mm = l.match(/\|\s*([a-z0-9_\-]{2,40})\s*\|\s*([\w.\-+]{1,30})\s*\|/i);
      if (mm && !seen[mm[1]]) { seen[mm[1]] = 1; meta.mods.push(mm[1] + ' ' + mm[2]); }
    });
    meta.mods = meta.mods.slice(0, 400);
    return meta;
  }

  function diag(o) {
    o.source = o.source || 'known-issue'; // 'known-issue' (rule) vs 'ai-inference' (future)
    o.alsoPossible = o.alsoPossible || [];
    o.missingInfo = o.missingInfo || [];
    return o;
  }

  function diagnose(text) {
    text = String(text || '');
    var ls = lines(text);
    var meta = extractMeta(text, ls);
    var m, ev;

    if (text.trim().length < 40) {
      return diag({ id: 'insufficient', category: 'unknown', title: 'Not enough log to diagnose',
        summary: 'That is too short to contain a crash signature. Paste the full crash report or logs/latest.log.',
        confidence: 'low', suspect: null, evidence: [], steps: ['Open crash-reports/ (or logs/latest.log) and paste the whole file, not a screenshot or the last few lines.'],
        orders: 'A full log is the X-ray. Without it any diagnosis would be a guess.', meta: meta,
        missingInfo: ['the full crash report or latest.log'] });
    }

    /* 1. Missing dependency */
    m = firstMatch(text, /Mod ID:\s*'([^']+)',\s*Requested by:\s*'([^']+)',\s*Expected range:\s*'([^']*)',\s*Actual version:\s*'([^']*)'/);
    if (m && /MISSING/i.test(m[4])) return missingDep(meta, ls, m[1], m[2], m[3]);
    m = firstMatch(text, /(?:Failure message:\s*)?Mod\s+([a-z0-9_\-]+)\s+requires\s+([a-z0-9_\-]+)\s+([\w.\-+]+(?: or above)?)/i);
    if (m && new RegExp(m[2] + ' is not installed', 'i').test(text)) return missingDep(meta, ls, m[2], m[1], m[3]);
    var reqMissing = [];
    var reReq = /requires (?:version ([\w.\-+]+) or later of|any version of) ([a-z0-9_\-]+), which is missing/gi, rm;
    while ((rm = reReq.exec(text)) !== null) reqMissing.push({ dep: rm[2], ver: rm[1] || 'any' });
    if (reqMissing.length) {
      var deps = {}; reqMissing.forEach(function (r) { deps[r.dep] = r.ver; });
      var depList = Object.keys(deps);
      var main = depList.indexOf('fabric-api') >= 0 ? 'fabric-api' : depList[0];
      return diag({ id: 'missing-dependency', category: 'launch', title: 'Missing dependency: ' + main,
        summary: 'Several mods need ' + depList.join(', ') + ', which is not installed. Install ' + main + (deps[main] !== 'any' ? ' ' + deps[main] + ' or later' : '') + ' for Minecraft ' + (meta.minecraft || '(your version)') + ' and your loader, then re-test — the rest may resolve with it.',
        confidence: 'high', suspect: main,
        evidence: findAll(ls, /requires .*which is missing/i, 3),
        steps: ['Download ' + main + ' built for Minecraft ' + (meta.minecraft || 'your version') + ' + ' + (meta.loader || 'your loader') + ' from Modrinth/CurseForge (via Sinytra Connector, use the Connector-compatible build).',
          'Put the .jar in the mods/ folder (server mods/ for a server).',
          'Restart. If it still names another missing piece (' + depList.filter(function(d){return d!==main;}).join(', ') + '), add that next — one variable at a time.'],
        orders: 'Library mods are load-bearing walls. Remove one and the whole pack complains at once.', meta: meta });
    }
    m = firstMatch(text, /Install ([a-z0-9_\-]+), version ([\w.\-+]+) or later/i);
    if (m) return missingDep(meta, ls, m[1], null, m[2] + ' or later');
    m = firstMatch(text, /Mod '([^']+)' requires '([^']+)' ([\w.\-+]+) or above, but none is installed/i);
    if (m) return missingDep(meta, ls, m[2], m[1], m[3] + ' or above');

    /* 2. Broken config file */
    m = firstMatch(text, /Failed loading config file ([\w.\-]+\.(?:toml|json|json5|cfg))(?: of type \w+)?(?: for modid ([a-z0-9_\-]+))?/i);
    if (m) return diag({ id: 'broken-config', category: 'world', title: 'Corrupt config file: ' + m[1],
      summary: 'The config file ' + m[1] + (m[2] ? ' (mod: ' + m[2] + ')' : '') + ' cannot be parsed — it is empty or truncated, so the world/server stops while loading it.',
      confidence: 'high', suspect: m[2] || m[1],
      evidence: findAll(ls, /Failed loading config file|ParsingException|EOFException/i, 3),
      steps: ['Back up the world/save first.', 'Delete (or rename) ' + m[1] + ' — check both config/ and the world\'s serverconfig/ folder; the log path tells you which.',
        'Start again: the mod regenerates a fresh default config. Re-apply any custom settings afterwards.'],
      orders: 'An empty config is a blank prescription. Let the mod rewrite it instead of hand-editing blind.', meta: meta });

    /* 3. Ticking entity / block entity (+ version incompatibility) */
    if (/Description:\s*Ticking (block )?entity/i.test(text)) {
      var suspect = meta.suspected[0] || null;
      var noMethod = /NoSuchMethodError/.test(text);
      return diag({ id: 'ticking-entity', category: 'world', title: 'Ticking ' + (/Ticking block entity/i.test(text) ? 'block entity' : 'entity') + (suspect ? ' — suspect: ' + suspect : ''),
        summary: (suspect ? 'The crash report names ' + suspect + ' as the suspected mod. ' : '') +
          (noMethod ? 'It calls a method that no longer exists in the other mod it depends on — a version mismatch between the two. ' : '') +
          'The block/entity ticks every game tick, so the world crashes as soon as that chunk loads.',
        confidence: suspect ? 'high' : 'medium', suspect: suspect,
        evidence: [findLine(ls, /Description:\s*Ticking/i), findLine(ls, /NoSuchMethodError/), findLine(ls, /Suspected Mod/)].filter(Boolean),
        steps: ['Back up the world first — do not skip this.',
          suspect ? 'Update ' + suspect + ' (and the mod it depends on) to matching builds for Minecraft ' + (meta.minecraft || 'your version') + '; if no matching build exists, remove ' + suspect + ' and re-enter the world.' : 'Update or remove the mod that owns the ticking block/entity named in the report.',
          'If the world still crashes on load, use MCA Selector to delete the block/entity at the coordinates in the report, then restore and verify.'],
        orders: 'Back up before surgery. A ticking block will happily crash every load until it is dealt with.', meta: meta });
    }

    /* 4. Chunk generation / corrupt region */
    if (/Exception generating new chunk/i.test(text) || /Bound must be positive/i.test(text)) {
      return diag({ id: 'chunk-generation', category: 'world', title: 'Crash generating a new chunk (corrupt region data)',
        summary: 'The game crashes while generating/loading a chunk in a new area. The evidence points at damaged world/region data rather than a single named mod — no mod is convicted by this log.',
        confidence: 'medium', suspect: null,
        evidence: [findLine(ls, /Description:\s*Exception generating new chunk/i), findLine(ls, /Bound must be positive/i)].filter(Boolean),
        steps: ['Back up the whole world folder first.',
          'Open the world in MCA Selector (or a similar region editor) and delete the corrupt chunk/region around where you crash — the report\'s chunk coordinates narrow it down.',
          'Re-enter and walk into that area to verify. If it crashes in a fresh test world too, then suspect a worldgen mod instead and bisect your mods.'],
        orders: 'Deleting region data deletes builds in it. Backup first, delete narrowly.', meta: meta });
    }

    /* 5. Duplicate mod */
    if (/duplicate mod|found duplicate/i.test(text)) {
      m = firstMatch(text, /duplicate mods?:?\s*([a-z0-9_\-]+)/i);
      return diag({ id: 'duplicate-mod', category: 'launch', title: 'Duplicate mod' + (m ? ': ' + m[1] : ''),
        summary: 'The same mod is present twice (usually an old and a new .jar). The loader refuses to pick one.',
        confidence: 'high', suspect: m ? m[1] : null,
        evidence: findAll(ls, /duplicate/i, 3),
        steps: ['Open mods/ and find both copies' + (m ? ' of ' + m[1] : '') + '.', 'Delete the older version, keep exactly one.', 'Restart and verify.'],
        orders: 'Two copies of one mod is not a backup. It is a coin flip the loader will not make.', meta: meta });
    }

    /* 6. Wrong Java */
    m = firstMatch(text, /Unsupported class file major version (\d+)/) || firstMatch(text, /class file version (\d+)\./);
    if (/UnsupportedClassVersionError/.test(text) || m) {
      var major = m ? parseInt(m[1], 10) : null;
      var need = { 52: '8', 55: '11', 61: '17', 65: '21' }[major];
      return diag({ id: 'wrong-java', category: 'launch', title: 'Wrong Java version' + (need ? ' — needs Java ' + need : ''),
        summary: 'A mod/class was compiled for a newer Java than the one running the game' + (major ? ' (class file major version ' + major + (need ? ' = Java ' + need : '') + ')' : '') + '. Rule of thumb: 1.20.5+/1.21.x → Java 21, 1.17–1.20.4 → Java 17, 1.16.5 and older → Java 8.',
        confidence: 'high', suspect: null,
        evidence: findAll(ls, /UnsupportedClassVersionError|Unsupported class file/i, 2),
        steps: ['Install ' + (need ? 'Java ' + need : 'the matching Java') + ' (a 64-bit OpenJDK build).',
          'Point this instance at that Java in your launcher — installing alone is not enough if the launcher still uses the old javaw.',
          'Restart and verify.'],
        orders: 'Match Java to the Minecraft version, per instance. One global Java for every pack is how this happens.', meta: meta });
    }

    /* 7. Out of memory / bad heap flag */
    if (/OutOfMemoryError/.test(text) || /Invalid maximum heap size/.test(text)) {
      var badFlag = /Invalid maximum heap size/.test(text);
      m = firstMatch(text, /-Xmx(\S+)/);
      return diag({ id: 'out-of-memory', category: 'launch', title: badFlag ? 'Invalid memory flag' : 'Out of memory',
        summary: badFlag ? 'The maximum-heap flag is malformed (e.g. -Xmx6GB instead of -Xmx6G), so Java refuses to start.'
          : 'The game ran out of heap' + (m ? ' (current -Xmx' + m[1] + ')' : '') + '. Either the allocation is too small for this pack, or a mod is leaking.',
        confidence: 'medium-high', suspect: null,
        evidence: findAll(ls, /OutOfMemoryError|Invalid maximum heap/i, 2),
        steps: badFlag ? ['Fix the flag format: -Xmx6G (number + G, no B).', 'Restart and verify.']
          : ['Raise max memory modestly (e.g. -Xmx6G for a mid-size pack); do not allocate all your RAM.', 'Restart and play. If it still runs out at a sane allocation, a mod leak is likely — paste the new log and we bisect.'],
        orders: 'More RAM is a treatment, not a cure. If the dose keeps rising, something is leaking.', meta: meta });
    }

    /* 8. Reload-listener registered at wrong time (world-load instability) */
    if (/registerReloadListener at the wrong time/i.test(text)) {
      m = firstMatch(text, /at ([\w.]+)\.registerReloadListener/) || firstMatch(text, /\[(\w+)\] Initializing/);
      var pkg = m ? m[1] : null;
      var suspect2 = pkg ? pkg.split('.').filter(function (p) { return p.length > 2; }).pop() : null;
      return diag({ id: 'reload-listener', category: 'world', title: 'Mod registering resources at the wrong time' + (suspect2 ? ' — suspect: ' + suspect2 : ''),
        summary: 'The log flags ' + (pkg || 'a mod') + ' calling registerReloadListener on the wrong thread, which the loader itself warns "will cause random concurrency crashes". That matches a world that used to load and now crashes on entry.',
        confidence: 'medium', suspect: suspect2,
        evidence: findAll(ls, /registerReloadListener at the wrong time|Initializing .*DynamicLights/i, 2),
        steps: ['Back up the world.', 'Update ' + (suspect2 || 'the named mod') + ' to the latest build for Minecraft ' + (meta.minecraft || 'your version') + '; if none exists, disable/remove it and re-enter the world to verify.',
          'Change one thing at a time — if removing it fixes the world, that was your culprit; report it to the mod author with this log.'],
        orders: 'Wrong-thread registration is a race condition: fine yesterday, crash today. Remove the racer.', meta: meta });
    }

    /* 9. Class failed to initialise (mod init crash) */
    m = firstMatch(text, /NoClassDefFoundError: Could not initialize class ([\w.$]+)/);
    if (m) {
      var cls = m[1];
      var parts = cls.split('.');
      var modGuess = parts.length > 2 ? parts[2] : parts[0];
      return diag({ id: 'class-init', category: 'launch', title: 'Mod failed to initialise: ' + modGuess,
        summary: 'The class ' + cls + ' failed during initialisation' + (meta.deepestCause ? ' (' + meta.deepestCause.replace(/^Caused by:\s*/, '') + ')' : '') + ', and the server tick loop dies the moment it is touched.',
        confidence: 'medium-high', suspect: modGuess,
        evidence: [findLine(ls, /NoClassDefFoundError: Could not initialize/), meta.deepestCause].filter(Boolean),
        steps: ['Back up the world.', 'Update ' + modGuess + ' to a build matching Minecraft ' + (meta.minecraft || 'your version') + ' + ' + (meta.loader || 'your loader') + '; if it still crashes, remove ' + modGuess + ' and re-enter the world.',
          'Verify with the same world — a new crash after this fix is a new problem, paste that log separately.'],
        orders: 'A mod that cannot initialise cannot be argued with. Update it or remove it.', meta: meta });
    }

    /* 10. Mixin failure */
    if (/MixinApplyError|Mixin apply failed|InvalidInjectionException|InvalidMixinException|MixinTransformerError|MixinPreProcessorException|Critical injection failure/i.test(text)) {
      m = firstMatch(text, /MixinApplyError[^\n]*?from mod ([a-z0-9_\-]+)/i) ||
          firstMatch(text, /MixinPreProcessorException[^\n]*?from mod ([a-z0-9_\-]+)/i) ||
          firstMatch(text, /mixins?\.([a-z0-9_\-]+)\.json[^\n]*?from mod ([a-z0-9_\-]+)/i) ||
          firstMatch(text, /from mod ([a-z0-9_\-]+)/i);
      var mixinMod = m ? (m[2] || m[1]) : (meta.suspected[0] || null);
      var target = firstMatch(text, /target class ([\w.$]+)/) || firstMatch(text, /ClassNotFoundException: ([\w.$]+)/);
      return diag({ id: 'mixin-failure', category: 'launch', title: 'Mixin failure' + (mixinMod ? ' — suspect: ' + mixinMod : ''),
        summary: 'A Mixin from ' + (mixinMod || 'one of your mods') + ' could not apply' + (target ? ' (target: ' + target[1] + ')' : '') + '. This is almost always a version mismatch: ' + (mixinMod || 'that mod') + ' was built against a different version of the mod/game it patches.',
        confidence: 'medium-high', suspect: mixinMod,
        evidence: findAll(ls, /MixinApplyError|InvalidMixinException|MixinPreProcessorException|@Shadow field|ClassNotFoundException/i, 3),
        steps: ['Update ' + (mixinMod || 'the named mod') + ' — and the mod it patches — to builds made for Minecraft ' + (meta.minecraft || 'your version') + ' together; Mixin pairs must move in lockstep.',
          'If no matching build exists, downgrade or remove ' + (mixinMod || 'the named mod') + ' and verify the game/world loads.',
          'Change one mod at a time so you know what fixed it.'],
        orders: 'Mixins are surgery on someone else\'s code. When the patient changes shape, the old incision misses.', meta: meta });
    }

    /* 11. Version / loader mismatch */
    m = firstMatch(text, /Replace mod '([^']+)' \(([a-z0-9_\-]+)\) ([\w.\-+]+) with any version that is compatible with: minecraft ([\w.\-]+)/i);
    if (m) return diag({ id: 'version-mismatch', category: 'launch', title: 'Wrong mod version: ' + m[2],
      summary: m[1] + ' ' + m[3] + ' is not compatible with Minecraft ' + m[4] + '.',
      confidence: 'high', suspect: m[2], evidence: findAll(ls, /Replace mod/i, 1),
      steps: ['Replace ' + m[2] + ' with a build for Minecraft ' + m[4] + ' + ' + (meta.loader || 'your loader') + '.', 'Restart and verify.'],
      orders: 'Mod file, Minecraft version and loader are a matched set. All three, every time.', meta: meta });
    if (/Incompatible mod set|MissingModsException|language provider \(javafml\)/i.test(text)) {
      return diag({ id: 'version-mismatch', category: 'launch', title: 'Incompatible mod set / loader mismatch',
        summary: 'At least one mod file does not match this Minecraft version or loader (a Forge file in Fabric, or vice versa, shows up exactly like this).',
        confidence: 'medium-high', suspect: null,
        evidence: findAll(ls, /Incompatible mod set|MissingModsException|language provider/i, 2),
        steps: ['Check the mods named in the error screen: replace each with a build for Minecraft ' + (meta.minecraft || 'your version') + ' + ' + (meta.loader || 'your loader') + '.',
          'Restart and verify; repeat for any newly named mod.'],
        orders: 'Forge files do not go in Fabric. The jar does not care what folder you believe in.', meta: meta });
    }
    if (/NoSuchMethodError|NoSuchFieldError/.test(text)) {
      var s3 = meta.suspected[0] || null;
      return diag({ id: 'version-mismatch', category: 'launch', title: 'Mod version incompatibility' + (s3 ? ' — suspect: ' + s3 : ''),
        summary: 'Code is calling a method/field that does not exist in the installed version of its dependency — two mods are on mismatched versions.',
        confidence: 'medium', suspect: s3,
        evidence: findAll(ls, /NoSuchMethodError|NoSuchFieldError/, 2),
        steps: ['Update ' + (s3 || 'the suspected mod') + ' and its dependencies together to builds for Minecraft ' + (meta.minecraft || 'your version') + '.',
          'If no matching set exists, remove ' + (s3 || 'the suspected mod') + ' and verify.'],
        orders: 'Update dependency pairs together, or not at all.', meta: meta });
    }

    /* 12. Server-connection line */
    if (/Outdated (client|server)!/i.test(text)) {
      m = firstMatch(text, /Outdated (?:client|server)![^\n]*/i);
      return diag({ id: 'outdated-version', category: 'server', title: 'Client/server version mismatch',
        summary: 'You and the server are on different Minecraft versions.',
        confidence: 'high', suspect: null, evidence: m ? [clean(m[0])] : [],
        steps: ['Join with the exact Minecraft version the server runs (see the message above).', 'Server owners: ViaVersion/ViaBackwards can accept multiple versions.'],
        orders: 'Version first, mods second. Most "cannot connect" is just this.', meta: meta });
    }
    if (/Received invalid mod channel|mod channel mismatch|channels.*mismatch/i.test(text)) {
      return diag({ id: 'channel-mismatch', category: 'server', title: 'Mod list mismatch with the server',
        summary: 'Your mods/ folder does not match the server\'s — a mod is missing, extra, or on a different version.',
        confidence: 'high', suspect: null, evidence: findAll(ls, /invalid mod channel|mismatch/i, 2),
        steps: ['Get the server\'s exact mod list/versions (best: a zip of the server mods/ folder).', 'Make your mods/ identical — same mods, same versions.', 'Reconnect and verify.'],
        orders: 'For modded servers, "close enough" is a disconnect message.', meta: meta });
    }
    if (/Failed to verify username|Invalid session/i.test(text)) {
      return diag({ id: 'invalid-session', category: 'server', title: 'Session verification failed',
        summary: 'Your login session expired or could not be verified by the server.',
        confidence: 'high', suspect: null, evidence: findAll(ls, /Failed to verify username|Invalid session/i, 2),
        steps: ['Log out of your launcher account and log back in.', 'Restart the game and reconnect.', 'Offline/third-party auth: check the server online-mode setting matches your setup.'],
        orders: 'Re-login fixes this nine times out of ten. Do that before touching mods.', meta: meta });
    }
    if (/DecoderException/.test(text)) {
      return diag({ id: 'decoder', category: 'server', title: 'Network packet decoding error (mod bug)',
        summary: 'A mod\'s network packet could not be decoded. This is a mod bug or client/server mod version mismatch, not your internet.',
        confidence: 'medium', suspect: meta.suspected[0] || null, evidence: findAll(ls, /DecoderException/, 2),
        steps: ['Make sure client and server run identical mod versions.', 'Update or remove the mod named in the stack trace, one at a time, and reconnect to verify.'],
        orders: 'Do not reboot your router for a DecoderException. It is not your router.', meta: meta });
    }
    if (/Connection timed out|Connection refused/i.test(text)) {
      return diag({ id: 'connection', category: 'server', title: 'Cannot reach the server',
        summary: 'The connection itself failed. This is usually server/address/firewall — not evidence against any mod, so no mod is named here.',
        confidence: 'low', suspect: null, evidence: findAll(ls, /Connection timed out|Connection refused/i, 2),
        steps: ['Confirm the server is actually running.', 'Re-check the address and port (default 25565) character by character.', 'Check firewall / port forwarding on the server side.', 'Try joining a known-good server to separate "my connection" from "that server".'],
        orders: 'No mod gets blamed for a refused connection without evidence.', meta: meta,
        missingInfo: ['whether the server was running', 'the exact address/port used'] });
    }

    /* 13. Watchdog */
    if (/single server tick took/i.test(text)) {
      return diag({ id: 'watchdog', category: 'world', title: 'Server watchdog: one tick took too long',
        summary: 'A single server tick exceeded the limit and the watchdog killed the server. Something is stalling the main thread.',
        confidence: 'medium', suspect: meta.suspected[0] || null,
        evidence: findAll(ls, /single server tick took/i, 1),
        steps: ['Read the stack trace under the watchdog message — the top frames name what was running.', 'Profile with spark if it recurs, and remove/update the mod or entity at the top.',
          'Do not just set max-tick-time=-1: that trades a crash for a frozen server.'],
        orders: 'Disabling the watchdog hides the disease and keeps the symptom.', meta: meta });
    }

    /* 14. Datapack / recipe parse errors */
    if (/JsonSyntaxException|ParsingException/.test(text) && /datapack|recipe|loot_tables|Couldn't parse/i.test(text)) {
      return diag({ id: 'datapack', category: 'world', title: 'Datapack / data file parse errors',
        summary: 'Data files (recipes/loot tables/tags) fail to parse, usually from a datapack or mod built for another version. Confidence is limited — these errors are often noise, not the fatal crash.',
        confidence: 'low', suspect: null,
        evidence: findAll(ls, /Couldn't parse|JsonSyntaxException/i, 2),
        steps: ['Back up the world.', 'Disable recently added datapacks one at a time and reload.', 'If a mod is named in the parse errors, update it to match Minecraft ' + (meta.minecraft || 'your version') + '.'],
        orders: 'Parse errors are symptoms until proven fatal. Bisect, do not purge.', meta: meta,
        missingInfo: ['the fatal error at the end of the log, if the game actually crashed'] });
    }

    /* 15. Log ends mid-load (truncated latest.log): last mod being mixed is first suspect */
    var tail = ls.filter(function (l) { return l.trim(); }).slice(-15);
    var tailText = tail.join('\n');
    var hasFatal = /Description:|Preparing crash report|FATAL/.test(text);
    var lastLine = tail[tail.length - 1] || '';
    m = lastLine.match(/([a-z0-9_\-]+)\.mixins\.json/) || lastLine.match(/from mod ([a-z0-9_\-]+)/i);
    if (!hasFatal && m && /Mixing|mixin/i.test(tailText) && !/\bDone \(/.test(text)) {
      var lastMod = m[1].replace(/\.mixins$/, '');
      return diag({ id: 'truncated-load', category: 'launch', title: 'Log ends mid-load — first suspect: ' + lastMod,
        summary: 'This log stops abruptly while ' + lastMod + ' is applying its Mixins, with no crash report and no "Done" startup line. That makes ' + lastMod + ' the first suspect, not a convicted culprit — the log may simply be truncated.',
        confidence: 'low-medium', suspect: lastMod,
        evidence: tail.slice(-2).map(function (l) { return clean(l); }),
        steps: ['Back up the world/server first.',
          'Temporarily remove ' + lastMod + ' (and its companion library mod, if it has one) and start again.',
          'If it starts, update ' + lastMod + ' to a matching build before adding it back. If it still dies at the same point, restore it and paste the complete new log — including the very end.'],
        orders: 'A log that ends mid-sentence accuses whoever was speaking. Verify before you convict.', meta: meta,
        missingInfo: ['the complete log including its final lines', 'any crash report generated'] });
    }

    /* 16. Insufficient evidence / no match — never invent a mod */
    var networkOnly = /SocketException|Network is unreachable/i.test(text);
    return diag({ id: 'no-match', category: 'unknown',
      title: networkOnly ? 'Not enough evidence to diagnose' : 'No known crash signature found',
      summary: networkOnly
        ? 'All this excerpt proves is a network socket failure. That alone cannot distinguish server-down, wrong address/port, firewall, or a version problem — so no cause (and no mod) is named.'
        : 'No known signature matched. The deepest cause found is quoted below; anything more specific would be invented, so it is not.',
      confidence: 'low', suspect: null,
      evidence: [meta.description ? 'Description: ' + meta.description : null, meta.deepestCause, findLine(ls, /SocketException/)].filter(Boolean),
      steps: ['Confirm Minecraft version, loader and Java version all match your pack.',
        'Bisect: disable half your mods, test, and narrow down — one variable at a time.',
        'Paste the complete latest.log (or crash report) plus what you were doing when it crashed into a help post.'],
      orders: 'Low confidence and an honest question beats a confident wrong answer.', meta: meta,
      missingInfo: ['the complete latest.log or crash report', 'your mod list', 'what changed right before it started crashing'] });
  }

  function missingDep(meta, ls, dep, requester, range) {
    return diag({ id: 'missing-dependency', category: 'launch', title: 'Missing dependency: ' + dep,
      summary: (requester ? requester + ' requires ' : 'A mod requires ') + dep + (range ? ' (' + range + ')' : '') + ', but it is not installed.',
      confidence: 'high', suspect: dep,
      evidence: findAll(ls, new RegExp('requires.*' + dep.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '|' + dep.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' is not installed|Mod ID:', 'i'), 3),
      steps: ['Download ' + dep + (range ? ' ' + range : '') + ' built for Minecraft ' + (meta.minecraft || 'your version') + ' + ' + (meta.loader || 'your loader') + ' from Modrinth/CurseForge.',
        'Put the .jar in mods/ (a Forge file will not work on Fabric, or vice versa).',
        'Restart and verify. If it now names a different missing piece, repeat — dependencies can chain.'],
      orders: 'Install the dependency, not a random newer version of the mod that asked for it.', meta: meta });
  }

  /* Second-log comparison: after a failed fix, is this the SAME crash, a
     changed error (progress — the first fix likely landed), or unknowable?
     Pure function of two diagnosis objects; names no new suspect. */
  function compareDiagnoses(prev, next) {
    if (!prev || !next) return null;
    var changes = [];
    var pm = prev.meta || {}, nm = next.meta || {};
    [['minecraft', 'Minecraft'], ['loader', 'Loader'], ['java', 'Java']].forEach(function (pair) {
      if (pm[pair[0]] && nm[pair[0]] && pm[pair[0]] !== nm[pair[0]])
        changes.push(pair[1] + ': ' + pm[pair[0]] + ' → ' + nm[pair[0]]);
    });
    function modIds(meta) {
      var s = {};
      (meta.mods || []).forEach(function (x) { s[String(x).split(' ')[0]] = 1; });
      return s;
    }
    var pMods = modIds(pm), nMods = modIds(nm);
    var removed = Object.keys(pMods).filter(function (x) { return !nMods[x]; });
    var added = Object.keys(nMods).filter(function (x) { return !pMods[x]; });
    if (removed.length) changes.push('Mods no longer in the log: ' + removed.slice(0, 8).join(', ') + (removed.length > 8 ? ' (+' + (removed.length - 8) + ' more)' : ''));
    if (added.length) changes.push('Mods newly in the log: ' + added.slice(0, 8).join(', ') + (added.length > 8 ? ' (+' + (added.length - 8) + ' more)' : ''));
    if (prev.suspect && next.suspect && prev.suspect !== next.suspect)
      changes.push('Named suspect: ' + prev.suspect + ' → ' + next.suspect);

    var weak = function (d) { return d.id === 'no-match' || d.id === 'insufficient'; };
    var verdict, summary;
    if (weak(prev) || weak(next)) {
      verdict = 'unknown';
      summary = 'One of the two logs has no provable signature, so CrashMD cannot honestly say whether the crash changed. Compare the deepest cause quoted in each prescription, and paste the complete new log if this one was truncated.';
    } else if (prev.id === next.id && (prev.suspect || null) === (next.suspect || null)) {
      verdict = 'same-crash';
      summary = 'Same diagnosis as last time (' + next.title + '). The previous fix either was not applied, was applied to a different instance/folder, or did not take — check that first before trying a new fix. If you did apply it exactly, say so in your help post; that fact changes the diagnosis.';
    } else if (prev.id === next.id) {
      verdict = 'moved-on';
      summary = 'Same kind of crash, but it now names a different suspect. That usually means the first problem was fixed and the next one in line is showing — work the new prescription, one variable at a time.';
    } else {
      verdict = 'changed-error';
      summary = 'The error changed: previously “' + prev.title + '”, now “' + next.title + '”. A changed error usually means the first fix landed and uncovered the next problem — that is progress, not a new mystery. Follow the new prescription.';
    }
    return { verdict: verdict, summary: summary, changes: changes,
      previousTitle: prev.title, currentTitle: next.title };
  }

  return { diagnose: diagnose, extractMeta: extractMeta, compareDiagnoses: compareDiagnoses, _clean: clean };
});
