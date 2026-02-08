const store = window.ConstellationStore;
const state = {
  team: store.getTeam()
};

const dom = {
  teamNameInput: document.getElementById("teamNameInput"),
  timezoneInput: document.getElementById("timezoneInput"),
  saveTeamMetaBtn: document.getElementById("saveTeamMetaBtn"),
  addMemberBtn: document.getElementById("addMemberBtn"),
  teamStats: document.getElementById("teamStats"),
  memberGrid: document.getElementById("memberGrid"),
  activityFeed: document.getElementById("activityFeed"),
  memberDialog: document.getElementById("memberDialog"),
  memberForm: document.getElementById("memberForm"),
  cancelMemberBtn: document.getElementById("cancelMemberBtn")
};

init();

function init() {
  dom.teamNameInput.value = state.team.name;
  dom.timezoneInput.value = state.team.timezone;
  bindEvents();
  render();
  store.syncNow().catch(() => null);
}

function bindEvents() {
  window.addEventListener("constellation:team-updated", () => {
    state.team = store.getTeam();
    dom.teamNameInput.value = state.team.name;
    dom.timezoneInput.value = state.team.timezone;
    render();
  });

  dom.saveTeamMetaBtn.addEventListener("click", () => {
    state.team.name = dom.teamNameInput.value.trim() || "Constellation Team";
    state.team.timezone = dom.timezoneInput.value.trim() || "America/Los_Angeles";
    store.saveTeam(state.team);
    store.addActivity(`Workspace profile updated: ${state.team.name}.`, "team");
    state.team = store.getTeam();
    render();
  });

  dom.addMemberBtn.addEventListener("click", () => dom.memberDialog.showModal());
  dom.cancelMemberBtn.addEventListener("click", () => dom.memberDialog.close());

  dom.memberForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const payload = new FormData(dom.memberForm);
    const member = {
      id: store.uid(),
      name: String(payload.get("name")).trim(),
      email: String(payload.get("email")).trim(),
      role: String(payload.get("role")).trim() || "Member",
      status: "active"
    };
    state.team.members.push(member);
    store.saveTeam(state.team);
    store.addActivity(`Member added: ${member.name} (${member.role}).`, "team");
    state.team = store.getTeam();
    dom.memberForm.reset();
    dom.memberDialog.close();
    render();
  });
}

function render() {
  renderStats();
  renderMembers();
  renderActivity();
}

function renderStats() {
  const activeMembers = state.team.members.filter((member) => member.status === "active").length;
  const invitedMembers = state.team.members.filter((member) => member.status === "invited").length;

  const cards = [
    { label: "Workspace", value: state.team.name },
    { label: "Active Members", value: activeMembers },
    { label: "Invited", value: invitedMembers },
    { label: "Recent Events", value: state.team.activity.length }
  ];

  dom.teamStats.innerHTML = "";
  cards.forEach((item) => {
    const card = document.createElement("article");
    card.className = "stat-card";
    card.innerHTML = `<p class="label">${item.label}</p><p class="value value-small">${item.value}</p>`;
    dom.teamStats.append(card);
  });
}

function renderMembers() {
  dom.memberGrid.innerHTML = "";
  if (!state.team.members.length) {
    dom.memberGrid.innerHTML = `<p class="empty-state">No members added yet.</p>`;
    return;
  }

  state.team.members.forEach((member) => {
    const card = document.createElement("article");
    card.className = "member-card";
    card.innerHTML = `
      <div class="member-card-head">
        <div>
          <h3>${member.name}</h3>
          <p class="summary">${member.email}</p>
        </div>
        <span class="tag">${member.status}</span>
      </div>
      <div class="thread-card-meta">
        <span>${member.role}</span>
        <button class="link-btn remove-member-btn" data-member-id="${member.id}">Remove</button>
      </div>
    `;
    dom.memberGrid.append(card);
  });

  dom.memberGrid.querySelectorAll(".remove-member-btn").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.memberId;
      const target = state.team.members.find((item) => item.id === id);
      if (!target) return;
      state.team.members = state.team.members.filter((item) => item.id !== id);
      store.saveTeam(state.team);
      store.addActivity(`Member removed: ${target.name}.`, "team");
      state.team = store.getTeam();
      render();
    });
  });
}

function renderActivity() {
  dom.activityFeed.innerHTML = "";
  if (!state.team.activity.length) {
    dom.activityFeed.innerHTML = `<p class="empty-state">No activity yet.</p>`;
    return;
  }

  state.team.activity.slice(0, 14).forEach((item) => {
    const row = document.createElement("article");
    row.className = "activity-row";
    row.innerHTML = `
      <div>
        <p class="summary">${item.message}</p>
        <p class="eyebrow">${item.type}</p>
      </div>
      <span class="summary">${store.formatRelative(item.at)}</span>
    `;
    dom.activityFeed.append(row);
  });
}
