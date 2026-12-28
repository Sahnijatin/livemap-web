// The free-account step of the free tools. Anyone can fill a tool in; the finished file needs a free LiveMap account.
// What was typed stays in this browser, on livemap.in. Only the tool's name and a random key go to app.livemap.in/free-tool
// (livemap-cloud, web/src/freeTool.tsx), which signs the person in and sends them back with the same key after #account=.
//   Account.ready()         true once this browser came back signed in, for 30 days
//   Account.ask(tool, text) keeps the text and goes to the sign-in step. False, and nothing happens, if the browser cannot keep it
//   Account.back(tool)      the kept text, once, after coming back (signed in or not). Otherwise null
(function (root) {
  var HOUR = 3600000, MONTH = 30 * 24 * HOUR, KEPT = 'livemap:free-tool', READY = 'livemap:free-account';
  function read(k) { try { return JSON.parse(root.localStorage.getItem(k)); } catch (e) { return null; } }
  function drop(k) { try { root.localStorage.removeItem(k); } catch (e) { /* nothing was kept */ } }
  function kept() { var k = read(KEPT); if (k && Date.now() - k.at < HOUR) return k; if (k) drop(KEPT); return null; }

  // Back from the web app: the key must be the one this browser left with.
  var m = /^#account=([a-z0-9]{16,64})$/.exec(root.location.hash);
  if (m) {
    var k = kept();
    if (k && k.key === m[1]) try { root.localStorage.setItem(READY, JSON.stringify({ at: Date.now() })); } catch (e) { /* it asks again next time */ }
    root.history.replaceState(null, '', root.location.pathname + root.location.search);
  }

  root.Account = {
    ready: function () { var r = read(READY); return !!r && Date.now() - r.at < MONTH; },
    ask: function (tool, text) {
      var key = [].map.call(root.crypto.getRandomValues(new Uint8Array(16)), function (b) { return (b + 256).toString(16).slice(1); }).join('');
      try { root.localStorage.setItem(KEPT, JSON.stringify({ tool: tool, key: key, text: text, at: Date.now() })); } catch (e) { return false; }
      root.location.assign('https://app.livemap.in/free-tool?tool=' + encodeURIComponent(tool) + '&key=' + key);
      return true;
    },
    back: function (tool) {
      var k = kept();
      if (!k || (tool && k.tool !== tool)) return null;
      drop(KEPT);
      return k.text;
    }
  };
})(window);
