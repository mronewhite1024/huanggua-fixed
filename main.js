const navUrl = "https://hgdja1.com/api/site/go-home?view=redirect";
const legacyNavUrls = ["https://hgdja1.com/", "https://hgdja12.com/"];
const userAgent =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36";
const hostTtlMs = 30 * 60 * 1000;
const hostCacheKey = "huanggua.latestHost.v1";
const seedHosts = [
  // 官方导航 API 当前推荐的「极速线路（建议收藏）」，实测最快且稳定
  "https://d3gdfxfa8kdgut.cloudfront.net",
  // 旧 CloudFront 与官方站仍然可访问，作为第二、第三顺位
  "https://d8f14stqpeue2.cloudfront.net",
  "https://hgaihub.com",
  "https://hgdja12.com",
  // 老的动态子域名保留兜底，站点若切回这些线路仍可识别
  "https://7be7.ebmkgvdwd.cc",
  "https://j9z70.ebmkgvdwd.cc",
  "https://nnmmd.ebmkgvdwd.cc",
  "https://nzva7.ebmkgvdwd.cc",
  "https://k031tm.ebmkgvdwd.cc",
  "https://hgdja1.com",
];
const allowedHostSuffixes = [
  // 官方导航 API 下发的极速 CloudFront 线路，必须显式放行，否则会被 allowedCandidate 丢弃
  "d3gdfxfa8kdgut.cloudfront.net",
  // 站点线路是动态随机子域名（如 ulofs/jd2ld3.ebmkgvdwd.cc），放行整个主域
  "ebmkgvdwd.cc",
  "7be7.ebmkgvdwd.cc",
  "j9z70.ebmkgvdwd.cc",
  "nnmmd.ebmkgvdwd.cc",
  "nzva7.ebmkgvdwd.cc",
  "k031tm.ebmkgvdwd.cc",
  "hgdja12.com",
  "hgdja1.com",
  "hgaihub.com",
  "d8f14stqpeue2.cloudfront.net",
];
const categoriesList = [
  { id: "recommend", name: "推荐" },
  { id: "ai-duanju", name: "AI 短剧" },
  { id: "ai-manju", name: "AI 漫剧" },
  { id: "ai-yuanchuang", name: "原创短剧" },
  { id: "newest", name: "最新" },
  { id: "ranks/hot", name: "热榜" },
];
const categoryIds = {
  recommend: true,
  "ai-duanju": true,
  "ai-manju": true,
  "ai-yuanchuang": true,
  newest: true,
  "ranks/hot": true,
};
const hostLinkPattern =
  /https?:\\?\/\\?\/(?:[a-zA-Z0-9-]+\\?\.)+[a-zA-Z]{2,}(?:\\?:[0-9]+)?(?:\\?\/[^\\s"'<>]*)?/gi;
const aliasPattern = /href="\/video\/([0-9]+)"/;
const imgTagPattern = /<img\b[^>]*>/gi;
const imgAttrPattern = /([a-zA-Z:_-]+)\s*=\s*"([^"]*)"/g;
const coverPathPattern = /(\/_img\/[A-Za-z0-9+/=]+\.(?:jpeg|jpg|png|webp))/;
const ogImagePattern =
  /<meta\b[^>]*(?:property|name)=["']og:image["'][^>]*content=["']([^"']+)["']/i;
const ogImageAltPattern =
  /<meta\b[^>]*content=["']([^"']+)["'][^>]*(?:property|name)=["']og:image["']/i;
const altPattern = /<img[^>]+alt="([^"]+)"/;
const episodePattern = /(?:更新至|全)\s*(\d+)\s*集/;
const heatPattern = /([0-9.]+万?)\s*热度/;
const h1Pattern = /<h1[^>]*>([\s\S]*?)<\/h1>/i;
const metaDescriptionPattern =
  /<meta\s+name="description"\s+content="([^"]*)"/i;
const playUrlPattern = /"source_url"\s*:\s*"([^"]+)"/;
const escapedM3u8Pattern = /https?:\\u002[Ff]\\u002[Ff][^"]+?\.m3u8[^"]*/;
const genericM3u8Pattern = /https?:\/\/[^"'\s]+\.m3u8[^"'\s]*/;
const payloadPattern =
  /<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i;
const tagPattern = /<[^>]*>/g;

let cachedHost = "";
let cachedAt = 0;

function text(value) {
  if (value === null || value === undefined) {
    return "";
  }
  return String(value).trim();
}

function firstNonEmpty() {
  for (let index = 0; index < arguments.length; index++) {
    const value = text(arguments[index]);
    if (value !== "") {
      return value;
    }
  }
  return "";
}

function htmlUnescape(value) {
  return String(value)
    .replace(/&#x([0-9a-f]+);/gi, function (entity, code) {
      const number = parseInt(code, 16);
      return number > 0 && number <= 0x10ffff
        ? String.fromCodePoint(number)
        : entity;
    })
    .replace(/&#(\d+);/g, function (entity, code) {
      const number = parseInt(code, 10);
      return number > 0 && number <= 0x10ffff
        ? String.fromCodePoint(number)
        : entity;
    })
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'");
}

function stripTags(value) {
  return htmlUnescape(String(value === null || value === undefined ? "" : value).replace(tagPattern, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function base64Raw(value) {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const bytes = [];
  for (let index = 0; index < value.length; index++) {
    let code = value.charCodeAt(index);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (
      code >= 0xd800 &&
      code <= 0xdbff &&
      index + 1 < value.length &&
      value.charCodeAt(index + 1) >= 0xdc00 &&
      value.charCodeAt(index + 1) <= 0xdfff
    ) {
      const next = value.charCodeAt(++index);
      const point = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
      bytes.push(
        0xf0 | (point >> 18),
        0x80 | ((point >> 12) & 0x3f),
        0x80 | ((point >> 6) & 0x3f),
        0x80 | (point & 0x3f),
      );
    } else {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index];
    const b = index + 1 < bytes.length ? bytes[index + 1] : 0;
    const c = index + 2 < bytes.length ? bytes[index + 2] : 0;
    output += alphabet[a >> 2];
    output += alphabet[((a & 3) << 4) | (b >> 4)];
    if (index + 1 < bytes.length) {
      output += alphabet[((b & 15) << 2) | (c >> 6)];
    }
    if (index + 2 < bytes.length) {
      output += alphabet[c & 63];
    }
  }
  return output.replace(/=+$/, "");
}

function fetchResponse(address, referer, timeoutMs) {
  const response = host.fetchText({
    url: address,
    referer: referer,
    userAgent: userAgent,
    timeoutMs: timeoutMs || 20000,
  });
  return typeof response === "string" ? { body: response } : response || {};
}

function fetchText(address, referer, timeoutMs) {
  const response = fetchResponse(address, referer, timeoutMs);
  const status = Number(response.status || 0);
  if (status >= 400) {
    throw new Error("HTTP " + status + "：" + address);
  }
  return text(response.body);
}

// 播放页经 CDN 缓存会返回含过期 auth_key 的 m3u8（表现为播放 HTTP 404）。
// 追加随机查询参数强制回源，确保拿到当前有效的鉴权地址。
function withCacheBust(address) {
  const sep = address.indexOf("?") >= 0 ? "&" : "?";
  return address + sep + "_cb=" + Date.now() + "-" + Math.floor(Math.random() * 100000);
}

function cacheReadHost() {
  try {
    const value = text(host.cacheGet(hostCacheKey));
    if (value === "") return "";
    const parsed = JSON.parse(value);
    return typeof parsed.host === "string" ? parsed.host.replace(/\/+$/, "") : "";
  } catch (error) {
    return "";
  }
}

function cacheWriteHost(value) {
  try {
    host.cacheSet(
      hostCacheKey,
      JSON.stringify({ host: value, updatedAt: Date.now() }),
      hostTtlMs
    );
  } catch (error) {}
}

function allowedCandidate(value) {
  const candidate = text(value).replace(/\/+$/, "");
  const match = /^https:\/\/([^/:?#]+)(?::[0-9]+)?$/i.exec(candidate);
  if (!match) return false;
  const hostname = match[1].toLowerCase();
  return allowedHostSuffixes.some(function (suffix) {
    return hostname === suffix || hostname.endsWith("." + suffix);
  });
}

function extractCandidateUrls(body) {
  const source = htmlUnescape(String(body || "")).replace(/\\\//g, "/");
  return source.match(/https?:\/\/[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/[^\s"'<>]*)?/gi) || [];
}

function addCandidate(list, seen, value) {
  let candidate = text(value).replace(/[),.;]$/, "");
  const match = /^https?:\/\/[^/]+/i.exec(candidate);
  if (!match) return;
  candidate = match[0].replace(/\/+$/, "").replace(/^http:/i, "https:");
  if (!allowedCandidate(candidate) || seen[candidate]) return;
  seen[candidate] = true;
  list.push(candidate);
}

function validateHost(candidate) {
  for (const path of ["/ai-duanju/", "/aiduanju", "/"]) {
    try {
      const body = fetchText(candidate + path, candidate + "/", 12000);
      if (body.includes("黄瓜短剧") && (body.includes("hg-drama-card") || body.includes("/drama/"))) {
        return true;
      }
    } catch (error) {}
  }
  return false;
}

function getHost(forceRefresh) {
  if (!forceRefresh && cachedHost !== "" && Date.now() - cachedAt < hostTtlMs) {
    return cachedHost;
  }
  if (!forceRefresh) {
    const persisted = cacheReadHost();
    if (persisted !== "") {
      cachedHost = persisted;
      cachedAt = Date.now();
      return persisted;
    }
  }

  const candidates = [];
  const seen = {};
  // 先把当前确认最快、最稳的线路放到最前面。导航接口本身会把老的动态子域名
  // 放在前面，若照单全收，用户会先被已失效/高延迟的旧线路拖住。
  for (const seed of seedHosts) addCandidate(candidates, seen, seed);
  if (cachedHost !== "") addCandidate(candidates, seen, cachedHost);
  const persisted = cacheReadHost();
  if (persisted !== "") addCandidate(candidates, seen, persisted);
  for (const address of [navUrl].concat(legacyNavUrls)) {
    try {
      const response = fetchResponse(address, address, 15000);
      const headers = response.headers || {};
      addCandidate(candidates, seen, response.url || response.finalUrl || "");
      addCandidate(candidates, seen, headers.location || headers.Location || "");
      for (const match of extractCandidateUrls(response.body)) {
        addCandidate(candidates, seen, match);
      }
    } catch (error) {}
  }

  for (const candidate of candidates) {
    if (validateHost(candidate)) {
      cachedHost = candidate;
      cachedAt = Date.now();
      cacheWriteHost(candidate);
      return candidate;
    }
  }
  throw new Error(
    "黄瓜短剧未发现可用线路。请先开启 VPN 刷新最新地址，再关闭 VPN 重试"
  );
}

function fetchPageWithRefresh(address, referer, validator) {
  let body = "";
  try {
    body = fetchText(address, referer);
    if (!validator || validator(body)) return body;
  } catch (error) {}

  const refreshedHost = getHost(true);
  const pathMatch = /^https?:\/\/[^/]+(\/[^?#]*)?(?:[?#].*)?$/i.exec(address);
  const path = pathMatch && pathMatch[1] ? pathMatch[1] : "/";
  body = fetchText(refreshedHost + path, refreshedHost + "/");
  if (validator && !validator(body)) {
    throw new Error("黄瓜短剧最新地址已刷新，但页面结构仍不可用");
  }
  return body;
}

function payloadValue(values, value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return value;
  }
  const index = Math.trunc(value);
  if (index < 0 || index >= values.length) {
    return undefined;
  }
  return values[index];
}

function payloadString(values, value) {
  const resolved = payloadValue(values, value);
  if (typeof resolved === "string") {
    return resolved.trim();
  }
  if (typeof resolved === "number" && Number.isFinite(resolved)) {
    return String(resolved);
  }
  return "";
}

function payloadInt(values, value) {
  const number = parseInt(payloadString(values, value), 10);
  return number > 0 && number <= 99999 ? number : 0;
}

function payloadCover(values, value) {
  const resolved = payloadValue(values, value);
  if (resolved && typeof resolved === "object" && !Array.isArray(resolved)) {
    return {
      url: payloadString(values, resolved.url),
      fallback: payloadString(values, resolved.fallback_url),
    };
  }
  return { url: payloadString(values, value), fallback: "" };
}

function parsePayload(body) {
  const match = payloadPattern.exec(body);
  if (match === null || match.length !== 2) {
    return {};
  }
  let values;
  try {
    values = JSON.parse(host.preserveIntegers(match[1]));
  } catch (error) {
    return {};
  }
  if (!Array.isArray(values)) {
    return {};
  }
  const items = {};
  for (const row of values) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(row, "cover")) {
      continue;
    }
    const slug = payloadString(values, row.slug);
    const cover = payloadCover(values, row.cover);
    if (slug === "" || (cover.url === "" && cover.fallback === "")) {
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(items, slug)) {
      continue;
    }
    items[slug] = {
      cover: cover.url,
      fallback: cover.fallback,
      title: payloadString(values, row.title),
      episodes: payloadInt(values, row.total_episode_count),
      heat: payloadString(values, row.heat_7d),
    };
  }
  return items;
}

function coverProxy(siteHost, raw) {
  const address = text(raw);
  // 站点 /_img/ 封面代理已失效（404），外链图片改为直连返回空
  if (address === "") {
    return "";
  }
  if (address.startsWith("/_img/") || address.startsWith("/api/media/")) {
    return siteHost + address;
  }
  if (!/^https?:\/\//i.test(address) || /[\s]/.test(address)) {
    return "";
  }
  return ""; // 新版站点图片直连即可，不再走失效的 /_img/ 代理
  let extension = "";
  const dot = address.lastIndexOf(".");
  if (dot > 0) {
    const tail = address.slice(dot);
    if (tail.length <= 6 && !/[\/?]/.test(tail)) {
      extension = tail;
    }
  }
  if (extension === "") {
    extension = ".jpeg";
  }
  return siteHost + "/_img/" + base64Raw(address) + extension;
}

function coverAddress(siteHost, raw, fallback) {
  const proxy = coverProxy(siteHost, raw);
  if (proxy !== "") {
    return proxy;
  }
  const value = text(fallback);
  if (value.startsWith("/") && !value.startsWith("//")) {
    return siteHost + value;
  }
  if (/^https?:\/\//i.test(value)) {
    return value;
  }
  return "";
}

function metaImage(body, siteHost) {
  for (const pattern of [ogImagePattern, ogImageAltPattern]) {
    const match = pattern.exec(body);
    if (match === null || match.length !== 2) {
      continue;
    }
    const value = text(match[1]);
    if (value === "" || value.includes("social-default")) {
      continue;
    }
    if (value.startsWith("//")) {
      return "https:" + value;
    }
    if (value.startsWith("/")) {
      return siteHost + value;
    }
    if (/^https?:\/\//i.test(value)) {
      return value;
    }
  }
  return "";
}

function cardImage(body) {
  let cover = "";
  let title = "";
  const tags = body.match(imgTagPattern) || [];
  for (const tag of tags.slice(0, 16)) {
    const attributes = {};
    let match;
    imgAttrPattern.lastIndex = 0;
    while ((match = imgAttrPattern.exec(tag)) !== null) {
      attributes[match[1].toLowerCase()] = text(match[2]);
    }
    let path = "";
    for (const key of [
      "data-src",
      "data-original",
      "data-lazy-src",
      "src",
      "srcset",
    ]) {
      const value = attributes[key] || "";
      if (value === "" || /cover-placeholder/i.test(value)) {
        continue;
      }
      const coverMatch = coverPathPattern.exec(value);
      if (coverMatch !== null) {
        path = coverMatch[1];
        break;
      }
      // 站点新版封面代理：/api/media/r2-image?ticket=...（实测 HTTP 200）
      if (/^\/api\/media\//i.test(value)) {
        path = value.replace(/&amp;/g, "&");
        break;
      }
      if (value.startsWith("//")) {
        path = "https:" + value.replace(/&amp;/g, "&");
        break;
      }
      if (/^https?:\/\//i.test(value) && /\.(?:jpe?g|png|webp)/i.test(value)) {
        path = value.replace(/&amp;/g, "&");
        break;
      }
    }
    if (path === "") {
      continue;
    }
    if (cover === "") {
      cover = path;
      title = attributes.alt || "";
    }
    if (title !== "") {
      break;
    }
  }
  return { cover: cover, title: title };
}

function dramaFromCard(segment, siteHost, payload) {
  let alias = "";
  const hrefPos = segment.indexOf('href="/video/');
  if (hrefPos >= 0) {
    const rest = segment.slice(hrefPos + 13);
    const endPos = rest.indexOf('/');
    if (endPos > 0) alias = rest.slice(0, endPos);
  }
  if (alias === "") {
    return null;
  }
  const image = cardImage(segment);
  let title = text(image.title);
  if (title === "") {
    const altMatch = altPattern.exec(segment);
    if (altMatch !== null) {
      title = stripTags(altMatch[1]);
    }
  }
  const entry = payload[alias] || null;
  if (title === "" && entry !== null) {
    title = entry.title;
  }
  if (title === "") {
    return null;
  }
  let cover = "";
  if (image.cover !== "") {
    cover = coverAddress(siteHost, image.cover, image.cover);
  } else if (entry !== null) {
    cover = coverAddress(siteHost, entry.cover, entry.fallback);
  }
  let episodes = 0;
  const episodeMatch = episodePattern.exec(segment);
  if (episodeMatch !== null) {
    episodes = parseInt(episodeMatch[1], 10) || 0;
  }
  if (episodes === 0 && entry !== null) {
    episodes = entry.episodes;
  }
  let heat = "";
  const heatMatch = heatPattern.exec(segment);
  if (heatMatch !== null) {
    heat = heatMatch[1] + "热度";
  }
  if (heat === "" && entry !== null && entry.heat !== "") {
    heat = entry.heat + "热度";
  }
  const drama = {
    id: host.dramaId(alias),
    source: host.source,
    sourceId: alias,
    title: title,
    name: title,
    channelName: "短剧",
    totalEpisode: String(episodes),
    episodeCount: String(episodes),
  };
  if (cover !== "") {
    drama.cover = cover;
    drama.coverUrl = cover;
  }
  if (heat !== "") {
    drama.views = heat;
  }
  return drama;
}

function parseCards(body, siteHost) {
  let segments = body.split('<article data-xpch="card-drama"');
  if (segments.length < 2) {
    segments = body.split('<div class="hg-drama-card"');
  }
  if (segments.length < 2) {
    return [];
  }
  const payload = parsePayload(body);
  const items = [];
  const seen = {};
  for (const segment of segments.slice(1)) {
    const drama = dramaFromCard(segment, siteHost, payload);
    if (drama === null || seen[drama.sourceId]) {
      continue;
    }
    seen[drama.sourceId] = true;
    items.push(drama);
  }
  return items;
}

function chaptersFor(body, siteHost, alias) {
  const pattern = new RegExp("/video/" + escapeRegex(alias) + "/ep-(\\d+)/", "g");
  const numbers = {};
  let match;
  while ((match = pattern.exec(body)) !== null) {
    const number = parseInt(match[1], 10);
    if (number > 0 && number <= 9999) {
      numbers[number] = true;
    }
  }
  const ordered = Object.keys(numbers)
    .map(function (value) {
      return parseInt(value, 10);
    })
    .sort(function (a, b) {
      return a - b;
    });
  if (ordered.length === 0) {
    ordered.push(1);
  } else if (ordered.indexOf(1) < 0 && ordered[0] > 1) {
    ordered.unshift(1); // 新版站点详情页即第 1 集，链接从 ep-2 开始
  }
  return ordered.map(function (number) {
    return {
      id: host.chapterId(alias, "ep-" + number),
      source: host.source,
      title: "第" + number + "集",
      pageUrl:
        siteHost + "/video/" + encodeURIComponent(alias) + "/ep-" + number + "/",
      currentEpisode: number,
    };
  });
}

function categories() {
  return categoriesList.map(function (entry) {
    return { id: entry.id, name: entry.name };
  });
}

function validCategory(category) {
  const value = text(category);
  return value === "" || categoryIds[value] === true;
}

function catalogPage(page, category) {
  const currentPage = Math.max(1, Math.floor(Number(page) || 1));
  if (currentPage > 1) {
    return { items: [], hasMore: false };
  }
  const value = text(category);
  if (!validCategory(value)) {
    throw new Error("黄瓜短剧分类无效");
  }
  const siteHost = getHost();
  const path = value === "" || value === "recommend" ? "/" : "/" + value;
  const body = fetchPageWithRefresh(siteHost + path, siteHost + "/", function (value) {
    return value.includes("黄瓜短剧") && (value.includes("<article data-xpch") || value.includes("hg-drama-card"));
  });
  const items = parseCards(body, siteHost);
  if (items.length === 0) {
    throw new Error("黄瓜短剧没有返回剧集，请稍后重试");
  }
  return { items: items, hasMore: false };
}

function home() {
  let items = [];
  try {
    items = catalogPage(1, "recommend").items.slice(0, 5);
  } catch (error) {
    // Keep the category navigation available if the landing-page catalog is temporarily unavailable.
  }
  return { categories: categories(), items: items };
}

function search(page, query) {
  const currentPage = Math.max(1, Math.floor(Number(page) || 1));
  if (currentPage > 1) {
    return { items: [], hasMore: false };
  }
  const keyword = text(query);
  if (keyword === "") {
    return { items: [], hasMore: false };
  }
  const siteHost = getHost();
  const address = siteHost + "/search/?q=" + encodeURIComponent(keyword);
  const body = fetchText(address, siteHost + "/", 20000);
  if (!body.includes("黄瓜短剧") && !body.includes("hg-drama-card")) {
    throw new Error("黄瓜短剧搜索结果不可用");
  }
  const items = parseCards(body, siteHost);
  return { items: items, hasMore: false };
}

function detail(sourceId) {
  const alias = text(sourceId);
  if (alias === "" || /[\/?#]/.test(alias)) {
    throw new Error("黄瓜短剧剧集 ID 无效");
  }
  const siteHost = getHost();
  const pageUrl = siteHost + "/video/" + alias;
  const body = fetchPageWithRefresh(pageUrl, siteHost + "/", function (value) {
    return /<h1\b/i.test(value);
  });
  let title = "";
  const titleMatch = h1Pattern.exec(body);
  if (titleMatch !== null) {
    title = stripTags(titleMatch[1]);
  }
  if (title === "") {
    throw new Error("黄瓜短剧未返回剧集信息");
  }
  let desc = "";
  const descMatch = metaDescriptionPattern.exec(body);
  if (descMatch !== null) {
    desc = text(descMatch[1]);
  }
  let cover = "";
  // 优先用当前视频专属封面：详情页 og:image 通常是 /share/video/<alias>/cover，
  // 天然对应本剧；cardImage 会扫到页面里「相关推荐」的其他剧集封面，导致串图。
  // 先取 og:image，若它确实是本剧专属（路径含本剧 id）则直接用。
  const social = metaImage(body, siteHost);
  if (social !== "" && social.indexOf("/" + alias) >= 0) {
    cover = social;
  }
  if (cover === "") {
    const entry = parsePayload(body)[alias];
    if (entry) {
      cover = coverAddress(siteHost, entry.cover, entry.fallback);
    }
  }
  // 兜底才用 cardImage；但如果抓到的图 alt 标题与当前 h1 不符，视为其他剧集封面，丢弃。
  if (cover === "") {
    const image = cardImage(body);
    if (image.cover !== "" && (image.title === "" || !title || image.title === title || title.indexOf(image.title) >= 0)) {
      cover = coverAddress(siteHost, image.cover, image.cover);
    }
  }
  if (cover === "" && social !== "") {
    cover = social;
  }
  if (cover === "") {
    cover = metaImage(body, siteHost);
  }
  const chapters = chaptersFor(body, siteHost, alias);
  const drama = {
    id: host.dramaId(alias),
    source: host.source,
    sourceId: alias,
    title: title,
    name: title,
    channelName: "短剧",
    totalEpisode: String(chapters.length),
    episodeCount: String(chapters.length),
  };
  if (desc !== "") {
    drama.desc = desc;
    drama.intro = desc;
  }
  if (cover !== "") {
    drama.cover = cover;
    drama.coverUrl = cover;
  }
  return { drama: drama, chapters: chapters };
}

function unescapeUrl(raw) {
  let value = String(raw)
    .replace(/\\u002[Ff]/g, "/")
    .replace(/\\u0026/g, "&")
    .replace(/&amp;/g, "&")
    .replace(/&#38;/g, "&")
    .replace(/\\\//g, "/");
  try {
    value = JSON.parse('"' + value.replace(/"/g, '\\"') + '"');
  } catch (error) {}
  return value;
}

function parsePlayUrl(body) {
  const source = playUrlPattern.exec(body);
  if (source !== null && /^https?:/i.test(source[1])) {
    return unescapeUrl(source[1]);
  }
  const escaped = escapedM3u8Pattern.exec(body);
  if (escaped !== null) {
    return unescapeUrl(escaped[0]);
  }
  const generic = genericM3u8Pattern.exec(body);
  return generic === null ? "" : unescapeUrl(generic[0]);
}

function resolveMedia(task) {
  const chapter = task && task.chapter ? task.chapter : {};
  let pageUrl = firstNonEmpty(chapter.pageUrl, chapter.videoUrl);
  if (pageUrl === "") {
    const alias = text(task && task.dramaId).split(":").pop();
    const episode = Number(chapter.currentEpisode || task.index || 0);
    if (alias !== "" && episode > 0) {
      pageUrl =
        getHost() +
        "/video/" +
        encodeURIComponent(alias) +
        "/ep-" +
        Math.floor(episode) +
        "/";
    }
  }
  if (pageUrl === "") {
    throw new Error("黄瓜短剧播放地址无效");
  }
  // 先用带随机参数的地址强制回源，避免命中 CDN 缓存拿到过期 auth_key。
  const bustUrl = withCacheBust(pageUrl);
  let body = "";
  try {
    const response = fetchResponse(bustUrl, pageUrl, 20000);
    body = text(response.body);
  } catch (error) {}
  if (parsePlayUrl(body) === "") {
    body = fetchPageWithRefresh(bustUrl, pageUrl, function (value) {
      return parsePlayUrl(value) !== "";
    });
  }
  const media = parsePlayUrl(body);
  if (media === "") {
    throw new Error("黄瓜短剧没有返回播放地址");
  }
  return host.finishMedia({ url: media, referer: pageUrl });
}

module.exports = {
  validCategory: validCategory,
  categories: categories,
  home: home,
  catalogPage: catalogPage,
  search: search,
  detail: detail,
  resolveMedia: resolveMedia,
};
