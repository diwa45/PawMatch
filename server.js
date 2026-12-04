const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const { questions, validateAnswers, matchBreeds } = require("./matching");
const scrypt = promisify(crypto.scrypt);
const breeds = require("./data/breeds.json");
const publicDir = path.join(__dirname, "public");
const dataDir = path.resolve(
  process.env.DATA_DIR || path.join(__dirname, "data"),
);
const usersFile = path.join(dataDir, "users.json");
const production = process.env.NODE_ENV === "production";
const secret =
  process.env.JWT_SECRET ||
  (production ? "" : crypto.randomBytes(48).toString("hex"));
if (secret.length < 32)
  throw new Error("Set JWT_SECRET to at least 32 characters.");
fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(usersFile))
  fs.writeFileSync(usersFile, "[]", { mode: 0o600 });
function readUsers() {
  return JSON.parse(fs.readFileSync(usersFile, "utf8"));
}
// Single process: no await between reading and writing the user data.
function writeUsers(users) {
  fs.writeFileSync(usersFile + ".tmp", JSON.stringify(users, null, 2), {
    mode: 0o600,
  });
  fs.renameSync(usersFile + ".tmp", usersFile);
}
function sign(value) {
  return crypto.createHmac("sha256", secret).update(value).digest("base64url");
}
function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}
const jwtHeader = encode({ alg: "HS256", typ: "JWT" });
function issueToken(id, sessionId) {
  const body = encode({
    sub: id,
    jti: sessionId,
    exp: Math.floor(Date.now() / 1000) + 3600,
  });
  const value = jwtHeader + "." + body;
  return value + "." + sign(value);
}
function verifyToken(token) {
  try {
    if (!token || token.length > 2048) return null;
    const parts = token.split(".");
    if (parts.length !== 3 || parts[0] !== jwtHeader) return null;
    const expected = Buffer.from(sign(parts[0] + "." + parts[1]));
    const actual = Buffer.from(parts[2]);
    if (
      actual.length !== expected.length ||
      !crypto.timingSafeEqual(actual, expected)
    )
      return null;
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString());
    if (
      typeof payload.sub !== "string" ||
      typeof payload.jti !== "string" ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= Math.floor(Date.now() / 1000)
    )
      return null;
    return payload;
  } catch {
    return null;
  }
}
function currentUser(req, users) {
  const cookie = (req.headers.cookie || "")
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith("pawmatch="));
  const token = verifyToken(cookie?.slice(9));
  return token
    ? users.find((u) => u.id === token.sub && u.sessionId === token.jti)
    : undefined;
}
function setCookie(res, token, maxAge) {
  res.setHeader(
    "Set-Cookie",
    `pawmatch=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${production ? "; Secure" : ""}`,
  );
}
async function hashPassword(
  password,
  salt = crypto.randomBytes(16).toString("hex"),
) {
  const hash = await scrypt(password, salt, 64);
  return salt + ":" + hash.toString("hex");
}
async function checkPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  const candidate = Buffer.from(
    (await hashPassword(password, salt)).split(":")[1],
    "hex",
  );
  return crypto.timingSafeEqual(candidate, Buffer.from(hash, "hex"));
}
function json(res, status, value) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(value));
}
function error(res, status, message) {
  json(res, status, { error: message });
}
async function body(req) {
  if (!((req.headers["content-type"] || "").split(";")[0].trim().toLowerCase() === "application/json"))
    throw Object.assign(new Error("Send JSON data."), { status: 415 });
  if (Number(req.headers["content-length"]) > 16384) {
    req.resume();
    throw Object.assign(new Error("Request too large."), { status: 413 });
  }
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;

    if (size > 16384) {
      throw Object.assign(new Error("Request too large."), { status: 413 });
    }

    chunks.push(chunk);
  }

  const text = Buffer.concat(chunks).toString("utf8");
  try {
    const obj = JSON.parse(text);
    if (!obj || Array.isArray(obj) || typeof obj !== "object") throw Error();
    return obj;
  } catch {
    throw Object.assign(new Error("Invalid JSON object."), { status: 400 });
  }
}
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function credentials(data) {
  return (
    typeof data.email === "string" &&
    data.email.length <= 254 &&
    emailPattern.test(data.email.trim()) &&
    typeof data.password === "string" &&
    data.password.length >= 8 &&
    data.password.length <= 128
  );
}
const attempts = new Map();
function limited(req) {
  const now = Date.now();
  for (const [key, value] of attempts)
    if (value.until <= now) attempts.delete(key);
  const ip = req.socket.remoteAddress;
  const value = attempts.get(ip) || { count: 0, until: now + 60000 };
  value.count++;
  attempts.set(ip, value);
  return value.count > 20;
}
const pages = {
  "/": "index.html",
  "/breeds": "breeds.html",
  "/breed": "breed.html",
  "/quiz": "quiz.html",
  "/login": "login.html",
  "/register": "register.html",
  "/dashboard": "dashboard.html",
  "/about": "about.html",
};
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};
function staticFile(req, res, url) {
  let relative = pages[url];
  if (!relative && /^\/(css|js|images)\/[a-z0-9-]+\.(css|js|svg)$/.test(url))
    relative = url.slice(1);
  if (!relative) return error(res, 404, "Page not found.");
  const file = path.join(publicDir, relative);
  if (!fs.existsSync(file)) return error(res, 404, "Page not found.");
  res.writeHead(200, {
    "Content-Type": types[path.extname(file)],
    "Cache-Control": "no-cache",
  });
  if (req.method === "HEAD") res.end();
  else res.end(fs.readFileSync(file));
}
async function handler(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  );
  const url = new URL(req.url, "http://localhost").pathname;
  const method = req.method;
  if (!url.startsWith("/api/")) {
    if (!["GET", "HEAD"].includes(method))
      return error(res, 405, "Method not allowed.");
    if (url === "/dashboard" && !currentUser(req, readUsers())) {
      res.writeHead(302, {
        Location: "/login?next=dashboard",
        "Cache-Control": "no-store",
      });
      return res.end();
    }
    return staticFile(req, res, url);
  }
  // Custom header prevents cross-site HTML form submissions; no CORS is enabled.
  if (
    !["GET", "HEAD"].includes(method) &&
    req.headers["x-pawmatch-request"] !== "1"
  )
    return error(res, 403, "Invalid request origin.");
  if (method === "GET" && url === "/api/breeds") return json(res, 200, breeds);
  if (method === "GET" && url === "/api/questions")
    return json(res, 200, questions);
  if (method === "POST" && url === "/api/match") {
    const a = await body(req);
    if (!validateAnswers(a))
      return error(
        res,
        400,
        "Please answer every question with a valid option.",
      );
    return json(res, 200, matchBreeds(breeds, a));
  }
  if (method === "POST" && ["/api/register", "/api/login"].includes(url)) {
    if (limited(req))
      return error(res, 429, "Too many attempts. Try again in one minute.");
    const data = await body(req);
    if (!credentials(data))
      return error(
        res,
        400,
        "Use a valid email and a password of 8–128 characters.",
      );
    const email = data.email.trim().toLowerCase();
    if (url === "/api/register") {
      if (
        typeof data.name !== "string" ||
        !data.name.trim() ||
        data.name.trim().length > 60
      )
        return error(res, 400, "Enter a name of 1–60 characters.");
      const passwordHash = await hashPassword(data.password);
      const users = readUsers();
      if (users.some((u) => u.email === email))
        return error(res, 409, "An account already exists for that email.");
      const user = {
        id: crypto.randomUUID(),
        name: data.name.trim(),
        email,
        passwordHash,
        sessionId: crypto.randomUUID(),
        saved: [],
      };
      users.push(user);
      writeUsers(users);
      setCookie(res, issueToken(user.id, user.sessionId), 3600);
      return json(res, 201, { name: user.name });
    }
    const record = readUsers().find((u) => u.email === email);
    const valid = record
      ? await checkPassword(data.password, record.passwordHash)
      : (await hashPassword(data.password), false);
    if (!valid) return error(res, 401, "Incorrect email or password.");
    const users = readUsers();
    const user = users.find((u) => u.id === record.id);
    user.sessionId = crypto.randomUUID();
    writeUsers(users);
    setCookie(res, issueToken(user.id, user.sessionId), 3600);
    return json(res, 200, { name: user.name });
  }
  const users = readUsers();
  const user = currentUser(req, users);
  if (method === "GET" && url === "/api/me")
    return json(res, 200, { user: user ? { name: user.name } : null });
  if (method === "POST" && url === "/api/logout") {
    if (user) {
      user.sessionId = null;
      writeUsers(users);
    }
    setCookie(res, "", 0);
    return json(res, 200, { ok: true });
  }
  if (!user) return error(res, 401, "Please log in first.");
  if (method === "GET" && url === "/api/saved")
    return json(res, 200, user.saved);
  if (method === "POST" && url === "/api/saved") {
    const data = await body(req);
    // Re-read after awaiting the request body to avoid stale writes and check ownership again.
    const fresh = readUsers();
    const owner = currentUser(req, fresh);
    if (!owner) return error(res, 401, "Please log in again.");
    if (!breeds.some((b) => b.id === data.breedId))
      return error(res, 400, "Choose an existing breed.");
    if (owner.saved.some((s) => s.breedId === data.breedId))
      return error(res, 409, "This breed is already saved.");
    const saved = {
      id: crypto.randomUUID(),
      breedId: data.breedId,
      note: "",
      status: "Considering",
    };
    owner.saved.push(saved);
    writeUsers(fresh);
    return json(res, 201, saved);
  }
  const savedRoute = /^\/api\/saved\/([a-f0-9-]+)$/.exec(url);
  if (savedRoute && ["PATCH", "DELETE"].includes(method)) {
    const data = method === "PATCH" ? await body(req) : null;
    const fresh = readUsers();
    const owner = currentUser(req, fresh);
    if (!owner) return error(res, 401, "Please log in again.");
    const index = owner.saved.findIndex((s) => s.id === savedRoute[1]);
    if (index === -1) return error(res, 404, "Saved breed not found.");
    if (method === "DELETE") {
      owner.saved.splice(index, 1);
      writeUsers(fresh);
      return json(res, 200, { ok: true });
    }
    if (
      typeof data.note !== "string" ||
      data.note.length > 500 ||
      !["Considering", "Researching", "Ready to visit"].includes(data.status)
    )
      return error(
        res,
        400,
        "Use a valid status and a note of up to 500 characters.",
      );
    owner.saved[index].note = data.note;
    owner.saved[index].status = data.status;
    writeUsers(fresh);
    return json(res, 200, owner.saved[index]);
  }
  return error(res, 404, "Endpoint not found.");
}
const server = http.createServer((req, res) =>
  handler(req, res).catch((err) => {
    if (!res.headersSent)
      error(
        res,
        err.status || 500,
        err.status ? err.message : "Unexpected server error.",
      );
    else res.end();
    if (!err.status) console.error(err);
  }),
);
if (require.main === module)
  server.listen(Number(process.env.PORT || 3000), "0.0.0.0", () =>
    console.log("PawMatch running on port " + (process.env.PORT || 3000)),
  );
module.exports = server;
