// Shared helpers. User-provided text is assigned with textContent, not innerHTML.
const $ = (id) => document.getElementById(id);
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function link(text, href, style) {
  const a = element("a", text, style);
  a.href = href;
  return a;
}
function button(text, style, action) {
  const b = element("button", text, style);
  b.type = "button";
  b.addEventListener("click", action);
  return b;
}
async function api(url, method = "GET", data) {
  const options = { method, headers: { "X-PawMatch-Request": "1" } };
  if (data !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(data);
  }
  const response = await fetch("/api/" + url, options);
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || "Something went wrong.");
    error.status = response.status;
    throw error;
  }
  return result;
}
let account = null;
const levels = ["Low", "Moderate", "High"];
const experience = ["First-time", "Some experience", "Experienced"];
const exercise = ["Lower", "Moderate", "High"];
async function setupNav() {
  try {
    account = (await api("me")).user;
    if (!account) return;
    const links = $("account-links");
    links.replaceChildren(
      link("My shortlist", "/dashboard"),
      button("Log out", "text-button", async () => {
        try {
          await api("logout", "POST");
          location.href = "/";
        } catch (e) {
          alert(e.message);
        }
      }),
    );
  } catch (e) {
    console.error(e);
  }
}
function img(b) {
  const image = element("img");
  image.src = b.image;
  image.alt = "Stylized illustration for " + b.name;
  image.loading = "lazy";
  return image;
}
function profileLink(b) {
  return "/breed?id=" + encodeURIComponent(b.id);
}
function card(b, result) {
  const article = element("article", undefined, "card");
  article.append(img(b));
  const content = element("div", undefined, "card-content");
  if (result)
    content.append(
      element("p", result.score + "% compatibility", "result-score"),
    );
  content.append(element("h3", b.name));
  const chips = element("div", undefined, "chips");
  chips.append(
    element("span", b.size, "chip"),
    element("span", exercise[b.exercise] + " exercise", "chip"),
  );
  content.append(chips, element("p", b.description));
  if (result) {
    const detail = element("details", undefined, "result-details");
    detail.open = true;
    detail.append(element("summary", "Why this match?"));
    for (const [label, items] of [
      ["Strengths", result.strengths],
      ["Challenges", result.challenges],
    ]) {
      detail.append(element("strong", label));
      const ul = element("ul");
      for (const item of items.length
        ? items
        : ["No concerns flagged by these criteria."])
        ul.append(element("li", item));
      detail.append(ul);
    }
    content.append(detail);
  }
  content.append(link("View profile →", profileLink(b), "button secondary"));
  article.append(content);
  return article;
}
function showCards(target, breeds) {
  target.replaceChildren();
  if (!breeds.length) {
    target.append(
      element(
        "p",
        "No breeds match these filters. Try changing your search.",
        "empty",
      ),
    );
    return;
  }
  for (const b of breeds) target.append(card(b));
}
async function home() {
  showCards($("featured"), (await api("breeds")).slice(0, 3));
}
async function catalogue() {
  const breeds = await api("breeds");
  const ids = [
    "size",
    "exercise",
    "grooming",
    "shedding",
    "noise",
    "experience",
  ];
  function render() {
    const search = $("search").value.trim().toLowerCase();
    const filtered = breeds.filter(
      (b) =>
        b.name.toLowerCase().includes(search) &&
        ids.every((id) => !$(id).value || String(b[id]) === $(id).value) &&
        (!$("apartment").checked || b.apartment),
    );
    $("count").textContent =
      filtered.length + " of " + breeds.length + " breeds";
    showCards($("catalogue"), filtered);
  }
  $("search").addEventListener("input", render);
  for (const id of [...ids, "apartment"])
    $(id).addEventListener("change", render);
  $("reset").addEventListener("click", () => {
    $("search").value = "";
    for (const id of ids) $(id).value = "";
    $("apartment").checked = false;
    render();
  });
  render();
}
async function profile() {
  const id = new URLSearchParams(location.search).get("id");
  const breeds = await api("breeds");
  const b = breeds.find((x) => x.id === id);
  const target = $("breed-detail");
  target.replaceChildren();
  if (!b) {
    target.append(
      element("h1", "Breed not found"),
      link("Browse all breeds", "/breeds"),
    );
    return;
  }
  const layout = element("div", undefined, "detail-layout");
  layout.append(img(b));
  const info = element("div");
  info.append(
    element("p", "BREED PROFILE", "eyebrow"),
    element("h1", b.name),
    element("p", b.description, "lead"),
  );
  const traits = element("div", undefined, "trait-grid");
  for (const [name, value] of [
    ["Size", b.size],
    ["Exercise", exercise[b.exercise]],
    ["Training time", levels[b.training]],
    ["Grooming", levels[b.grooming]],
    ["Shedding", levels[b.shedding]],
    ["Barking", levels[b.noise]],
    ["Experience", experience[b.experience]],
    [
      "Apartment suitability",
      b.apartment ? "Often adaptable" : "May be challenging",
    ],
    ["Children", b.children ? "May suit with supervision" : "Assess carefully"],
    [
      "Other pets",
      b.pets ? "May adapt with introductions" : "Assess carefully",
    ],
  ]) {
    const t = element("div", undefined, "trait");
    t.append(element("span", name), element("strong", value));
    traits.append(t);
  }
  info.append(
    traits,
    element("h2", "The commitment"),
    element("p", b.commitment),
  );
  const msg = element("p");
  msg.setAttribute("role", "status");
  const save = button("Save to my shortlist", "button", async () => {
    save.disabled = true;
    try {
      await api("saved", "POST", { breedId: b.id });
      msg.textContent = "Saved! View your shortlist.";
      save.textContent = "Saved ✓";
    } catch (e) {
      if (e.status === 401) {
        location.href = "/login?next=dashboard";
        return;
      }
      msg.textContent = e.message;
      save.disabled = false;
    }
  });
  info.append(
    save,
    msg,
    element(
      "p",
      "Every dog is different. Discuss individual needs with the shelter or rescue.",
      "disclaimer",
    ),
    link("Explore breed information at AKC", b.source),
  );
  layout.append(info);
  target.append(layout);
}
async function quiz() {
  const questions = await api("questions");
  const list = $("question-list");
  questions.forEach((q, i) => {
    const field = element("fieldset");
    field.append(element("legend", i + 1 + ". " + q.label));
    q.options.forEach((opt, j) => {
      const label = element("label", undefined, "option");
      const radio = element("input");
      radio.type = "radio";
      radio.name = q.key;
      radio.value = j;
      radio.required = true;
      label.append(radio, document.createTextNode(opt));
      field.append(label);
    });
    list.append(field);
  });
  function progress() {
    const count = new FormData($("quiz-form"));
    $("progress").value = [...count.keys()].length;
    $("progress-text").textContent =
      $("progress").value + " of " + questions.length + " answered";
  }
  list.addEventListener("change", progress);
  progress();
  $("quiz-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const submit = form.querySelector("button");
    submit.disabled = true;
    $("quiz-error").textContent = "";
    try {
      const answers = {};
      for (const [key, value] of new FormData(form))
        answers[key] = Number(value);
      const results = await api("match", "POST", answers);
      const target = $("result-list");
      target.replaceChildren();
      for (const result of results) target.append(card(result.breed, result));
      $("quiz-panel").parentElement.hidden = true;
      $("results").hidden = false;
      $("results").focus();
      $("results").scrollIntoView({ behavior: "smooth" });
    } catch (err) {
      $("quiz-error").textContent = err.message;
    } finally {
      submit.disabled = false;
    }
  });
  $("retake").addEventListener("click", () => {
    $("results").hidden = true;
    $("quiz-panel").parentElement.hidden = false;
    $("quiz-form").reset();
    progress();
    $("quiz-panel").scrollIntoView();
  });
}
function auth(mode) {
  $("auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const submit = form.querySelector("button");
    submit.disabled = true;
    $("auth-error").textContent = "";
    try {
      await api(mode, "POST", Object.fromEntries(new FormData(form)));
      location.href = "/dashboard";
    } catch (err) {
      $("auth-error").textContent = err.message;
    } finally {
      submit.disabled = false;
    }
  });
}
async function dashboard() {
  if (!account) {
    location.href = "/login";
    return;
  }
  $("welcome").textContent =
    "Welcome, " + account.name + ". Keep track of your adoption research.";
  const breeds = await api("breeds");
  const target = $("saved-list");
  async function render() {
    const saved = await api("saved");
    target.replaceChildren();
    if (!saved.length) {
      const empty = element("div", undefined, "empty");
      empty.append(
        element("h3", "Your shortlist is empty"),
        element("p", "Save a breed from its profile to start your research."),
        link("Browse breeds", "/breeds", "button"),
      );
      target.append(empty);
      return;
    }
    for (const item of saved) {
      const b = breeds.find((x) => x.id === item.breedId);
      if (!b) continue;
      const article = element("article", undefined, "card");
      article.append(img(b));
      const content = element("div", undefined, "card-content");
      content.append(
        element("h3", b.name),
        link("View profile", profileLink(b)),
      );
      const form = element("form");
      const sl = element("label", "Research status");
      sl.htmlFor = "status-" + item.id;
      const select = element("select");
      select.id = sl.htmlFor;
      for (const status of ["Considering", "Researching", "Ready to visit"]) {
        const opt = element("option", status);
        opt.value = status;
        select.append(opt);
      }
      select.value = item.status;
      const nl = element("label", "My notes");
      nl.htmlFor = "note-" + item.id;
      const note = element("textarea");
      note.id = nl.htmlFor;
      note.maxLength = 500;
      note.value = item.note;
      const actions = element("div", undefined, "actions");
      const update = element("button", "Save changes", "button");
      update.type = "submit";
      const remove = button("Remove", "button secondary", async () => {
        if (!confirm("Remove " + b.name + " from your shortlist?")) return;
        try {
          await api("saved/" + item.id, "DELETE");
          $("dashboard-message").textContent = "Breed removed.";
          await render();
        } catch (err) {
          $("dashboard-message").textContent = err.message;
        }
      });
      actions.append(update, remove);
      form.append(sl, select, nl, note, actions);
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        update.disabled = true;
        try {
          await api("saved/" + item.id, "PATCH", {
            note: note.value,
            status: select.value,
          });
          $("dashboard-message").textContent = "Changes saved.";
        } catch (err) {
          $("dashboard-message").textContent = err.message;
        } finally {
          update.disabled = false;
        }
      });
      content.append(form);
      article.append(content);
      target.append(article);
    }
  }
  await render();
}
async function init() {
  await setupNav();
  const pages = {
    index: home,
    breeds: catalogue,
    breed: profile,
    quiz,
    login: () => auth("login"),
    register: () => auth("register"),
    dashboard,
  };
  try {
    if (pages[document.body.dataset.page])
      await pages[document.body.dataset.page]();
  } catch (e) {
    $("main").append(
      element("p", "Unable to load this page: " + e.message, "error wrap"),
    );
  }
}
init();
