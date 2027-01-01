function runLimited(items, limit, worker, onSettled) {
  var results = new Array(items.length);
  var next = 0;

  function lane() {
    if (next >= items.length) return Promise.resolve();
    var index = next++;
    return new Promise(function (resolve) {
      resolve(worker(items[index], index));
    })
      .then(
        function (value) { return { ok: true, value: value }; },
        function (error) { return { ok: false, error: error }; }
      )
      .then(function (result) {
        results[index] = result;
        if (onSettled) onSettled(index, result);
        return lane();
      });
  }

  var lanes = [];
  for (var l = 0; l < Math.min(limit, items.length); l++) lanes.push(lane());
  return Promise.all(lanes).then(function () { return results; });
}

function uniqueNames(names) {
  var used = Object.create(null);
  return names.map(function (name) {
    name = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_");
    var dot = name.lastIndexOf(".");
    var unique = name;
    for (var n = 2; used[unique.toLowerCase()]; n++) {
      unique = dot > 0 ? name.slice(0, dot) + "_" + n + name.slice(dot) : name + "_" + n;
    }
    used[unique.toLowerCase()] = true;
    return unique;
  });
}

function dismissItems(items, dismissed, cleared) {
  for (var i = 0; i < items.length; i++) {
    dismissed.add(items[i].hash);
    cleared[items[i].url] = items[i];
  }
}

function restoreItems(dismissed, cleared) {
  var restored = [];
  for (var url in cleared) {
    dismissed.delete(cleared[url].hash);
    restored.push(cleared[url]);
    delete cleared[url];
  }
  return restored;
}

function selectRange(ids, anchorId, currentId) {
  var from = ids.indexOf(anchorId);
  var to = ids.indexOf(currentId);
  if (from < 0 || to < 0) return [currentId];
  return ids.slice(Math.min(from, to), Math.max(from, to) + 1);
}

function contentRangeTotal(headers) {
  for (var i = 0; i < (headers || []).length; i++) {
    if (headers[i].name.toLowerCase() === "content-range") {
      var m = /\/(\d+)\s*$/.exec(headers[i].value);
      return m ? Number(m[1]) : 0;
    }
  }
  return 0;
}

function hasMediaBody(url, status) {
  if (url.indexOf("http:") !== 0 && url.indexOf("https:") !== 0) return true;
  return (status >= 200 && status <= 299) || status === 304;
}
