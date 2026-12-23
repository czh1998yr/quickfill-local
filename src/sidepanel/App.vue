<script setup>
import { computed, onMounted, ref } from "vue";
import { loadVault, normalizeHostname, saveVault } from "@/shared/vault";

const vault = ref([]);
const filter = ref("");
const label = ref("");
const hostname = ref("");
const username = ref("");
const password = ref("");
const status = ref("");
const revealId = ref("");
const activePage = ref("add");
let statusTimer;

const totalCount = computed(() => vault.value.length);

const filteredEntries = computed(() => {
  const query = filter.value.trim().toLowerCase();
  if (!query) return vault.value;
  return vault.value.filter((item) => {
    return (
      item.label.toLowerCase().includes(query) ||
      item.hostname.toLowerCase().includes(query) ||
      item.username.toLowerCase().includes(query)
    );
  });
});

const groupedEntries = computed(() => {
  const groups = {};
  for (const item of filteredEntries.value) {
    const key = item.hostname || "unknown";
    if (!groups[key]) groups[key] = [];
    groups[key].push(item);
  }
  return Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0]));
});

const canAdd = computed(() => {
  return (
    label.value.trim() &&
    normalizeHostname(hostname.value) &&
    username.value.trim() &&
    password.value
  );
});

async function refresh() {
  vault.value = await loadVault();
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function setStatus(message) {
  status.value = message;
  if (statusTimer) window.clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => {
    status.value = "";
  }, 1800);
}

function sendMessageOnce(tabId, entry) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(
      tabId,
      {
        type: "fill",
        payload: { username: entry.username, password: entry.password },
      },
      (response) => {
        const err = chrome.runtime.lastError;
        if (err) {
          reject(err);
        } else {
          resolve(response);
        }
      }
    );
  });
}

async function ensureContentScript(tabId) {
  if (!chrome.scripting?.executeScript) return;
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["src/content/main.js"],
  });
}

async function sendFillMessage(tabId, entry) {
  try {
    return await sendMessageOnce(tabId, entry);
  } catch (error) {
    const message = String(error?.message || "");
    if (message.includes("Receiving end does not exist")) {
      await ensureContentScript(tabId);
      return await sendMessageOnce(tabId, entry);
    }
    throw error;
  }
}

async function fillEntry(entry) {
  const tab = await getActiveTab();
  if (!tab?.id) {
    setStatus("未找到当前标签页");
    return;
  }
  setStatus("正在填充...");
  try {
    const response = await sendFillMessage(tab.id, entry);
    setStatus(response?.ok ? "已填充" : response?.reason || "填充失败");
  } catch (error) {
    const message = String(error?.message || "");
    setStatus(message ? `填充失败：${message}` : "填充失败");
  }
}

async function addEntry() {
  const normalized = normalizeHostname(hostname.value);
  if (!canAdd.value || !normalized) return;
  const entry = {
    id: crypto.randomUUID(),
    label: label.value.trim(),
    hostname: normalized,
    username: username.value.trim(),
    password: password.value,
  };
  const next = [...vault.value, entry];
  await saveVault(next);
  vault.value = next;
  label.value = "";
  username.value = "";
  password.value = "";
  setStatus("已保存");
}

async function removeEntry(id) {
  const next = vault.value.filter((item) => item.id !== id);
  await saveVault(next);
  vault.value = next;
}

async function copyPassword(value) {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    setStatus("复制成功");
  } catch {
    setStatus("复制失败");
  }
}

function toggleReveal(id) {
  revealId.value = revealId.value === id ? "" : id;
}

function getHostname(url) {
  if (!url) return "";
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

async function useActiveSite() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const host = getHostname(tab?.url);
  if (host) hostname.value = host;
}

onMounted(async () => {
  await refresh();
  await useActiveSite();
});
</script>

<template>
  <div class="shell">
    <header class="hero">
      <div>
        <p class="eyebrow">本地快速填充</p>
        <h1>账号管理</h1>
        <p class="sub">仅管理你手动添加的账号，不会采集网页输入。</p>
        <span class="count">已保存 {{ totalCount }} 条</span>
      </div>
    </header>

    <section class="panel tabs">
      <button
        class="tab"
        :class="{ active: activePage === 'add' }"
        type="button"
        @click="activePage = 'add'"
      >
        新增账号
      </button>
      <button
        class="tab"
        :class="{ active: activePage === 'list' }"
        type="button"
        @click="activePage = 'list'"
      >
        已保存账号
      </button>
    </section>

    <section v-if="activePage === 'add'" class="panel">
      <div class="panel-head">
        <h2>新增账号</h2>
        <button class="ghost" type="button" @click="useActiveSite">
          使用当前站点
        </button>
      </div>
      <form class="form" @submit.prevent="addEntry">
        <label>
          名称
          <input v-model="label" placeholder="个人账号" />
        </label>
        <label>
          站点
          <input v-model="hostname" placeholder="example.com" />
        </label>
        <label>
          用户名
          <input v-model="username" placeholder="name@example.com" />
        </label>
        <label>
          密码
          <input v-model="password" type="password" />
        </label>
        <button class="primary" type="submit" :disabled="!canAdd">保存</button>
      </form>
      <p v-if="status" class="status">{{ status }}</p>
    </section>

    <section v-else class="panel">
      <div class="panel-head">
        <h2>已保存账号</h2>
        <input
          v-model="filter"
          class="search"
          placeholder="按名称/站点/用户名筛选"
        />
      </div>
      <div v-if="groupedEntries.length" class="group-list">
        <details
          v-for="[host, items] in groupedEntries"
          :key="host"
          class="group"
        >
          <summary>
            <span class="group-title">{{ host }}</span>
            <span class="group-count">{{ items.length }} 条</span>
          </summary>
          <div class="list">
            <article v-for="item in items" :key="item.id" class="entry">
              <div class="entry-main">
                <div class="entry-title">{{ item.label }}</div>
                <div class="entry-sub">{{ item.username }}</div>
                <div class="password-row">
                  <span class="password-mask">
                    {{ revealId === item.id ? item.password : "****" }}
                  </span>
                </div>
                <div class="action-row">
                  <button
                    class="text-button"
                    type="button"
                    @click="toggleReveal(item.id)"
                  >
                    {{ revealId === item.id ? "隐藏" : "显示" }}
                  </button>
                  <button
                    class="text-button"
                    type="button"
                    @click="copyPassword(item.password)"
                  >
                    复制
                  </button>
                  <button
                    class="text-button"
                    type="button"
                    @click="fillEntry(item)"
                  >
                    填充
                  </button>
                </div>
              </div>
              <div class="entry-actions">
                <button
                  class="danger"
                  type="button"
                  @click="removeEntry(item.id)"
                >
                  删除
                </button>
              </div>
            </article>
          </div>
        </details>
      </div>
      <div v-else class="empty">暂无保存的账号，请先添加。</div>
    </section>

    <footer class="footer">作者：海先生</footer>

    <div v-if="status" class="toast">
      {{ status }}
    </div>
  </div>
</template>

<style scoped>
.shell {
  padding: 28px;
  display: grid;
  gap: 20px;
}

.hero {
  background: var(--card);
  border-radius: 20px;
  padding: 24px;
  border: 1px solid var(--stroke);
  box-shadow: 0 12px 24px rgba(0, 0, 0, 0.08);
}

.eyebrow {
  text-transform: uppercase;
  letter-spacing: 0.28em;
  font-size: 11px;
  color: var(--muted);
  margin: 0 0 8px;
}

h1 {
  margin: 0;
  font-size: 26px;
  font-weight: 600;
}

.sub {
  margin: 8px 0 12px;
  color: var(--muted);
  max-width: 520px;
  font-size: 13px;
}

.count {
  display: inline-flex;
  padding: 6px 10px;
  font-size: 12px;
  color: var(--muted);
  border: 1px solid var(--stroke);
  border-radius: 8px;
  background: var(--soft);
}

.panel {
  background: var(--card);
  border: 1px solid var(--stroke);
  border-radius: 18px;
  padding: 18px;
  display: grid;
  gap: 14px;
  box-shadow: 0 10px 20px rgba(0, 0, 0, 0.06);
}

.tabs {
  padding: 6px;
  grid-template-columns: repeat(2, 1fr);
  display: grid;
  gap: 8px;
  background: var(--soft);
  border-radius: 14px;
}

.tab {
  background: transparent;
  border: 1px solid transparent;
  border-radius: 12px;
  padding: 10px 12px;
  font-weight: 600;
  color: var(--muted);
}

.tab.active {
  background: #ffffff;
  border-color: var(--stroke);
  color: var(--ink);
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.08);
}

.panel-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

h2 {
  margin: 0;
  font-size: 13px;
  text-transform: uppercase;
  letter-spacing: 0.18em;
  color: var(--muted);
}

.form {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
}

label {
  display: grid;
  gap: 6px;
  font-size: 12px;
  color: var(--muted);
}

input {
  border-radius: 10px;
  border: 1px solid rgba(60, 60, 67, 0.2);
  padding: 10px 12px;
  font: inherit;
  background: #fff;
  transition: border-color 160ms ease, box-shadow 160ms ease;
}

input:focus {
  outline: none;
  border-color: rgba(10, 132, 255, 0.5);
  box-shadow: 0 0 0 3px rgba(10, 132, 255, 0.2);
}

.search {
  max-width: 260px;
  background: #fff;
}

.group-list {
  display: grid;
  gap: 12px;
}

.group {
  border: 1px solid var(--stroke);
  border-radius: 14px;
  background: #ffffff;
  padding: 6px 10px 10px;
  box-shadow: 0 6px 12px rgba(0, 0, 0, 0.04);
}

.group summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  list-style: none;
  padding: 6px 4px;
}

.group summary::-webkit-details-marker {
  display: none;
}

.group-title {
  font-weight: 600;
}

.group-count {
  font-size: 12px;
  color: var(--muted);
}

.list {
  display: grid;
  gap: 12px;
}

.entry {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 12px;
  padding: 12px 0;
  border-radius: 0;
  background: transparent;
  border: none;
}

.entry + .entry {
  border-top: 1px solid var(--stroke);
  padding-top: 14px;
}

.entry-title {
  font-weight: 600;
  font-size: 14px;
}

.entry-sub {
  color: var(--muted);
  font-size: 13px;
}

.entry-actions {
  display: grid;
  gap: 8px;
  justify-items: end;
}

.password-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 6px;
}

.action-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 6px;
}

.password-mask {
  font-family: ui-monospace, "SF Mono", SFMono-Regular, Consolas,
    "Liberation Mono", monospace;
  font-size: 12px;
  background: transparent;
  padding: 0;
  border: none;
  color: var(--muted);
  min-width: 48px;
}

.text-button {
  border: none;
  background: transparent;
  padding: 0;
  font-size: 12px;
  cursor: pointer;
  color: var(--accent);
}

.danger {
  background: transparent;
  color: #d0021b;
  padding: 6px 0;
  font-size: 12px;
}

.empty {
  border: 1px dashed var(--stroke);
  border-radius: 14px;
  padding: 14px;
  color: var(--muted);
  background: var(--soft);
}

button {
  border: none;
  border-radius: 10px;
  padding: 8px 12px;
  font: inherit;
  cursor: pointer;
}

.primary {
  background: linear-gradient(135deg, #0a84ff, #3aa0ff);
  color: #fff;
}

.ghost {
  background: #ffffff;
  border: 1px solid rgba(60, 60, 67, 0.25);
  color: var(--ink);
}

.status {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}

.footer {
  text-align: center;
  font-size: 12px;
  color: var(--muted);
  padding-bottom: 6px;
}

.toast {
  position: sticky;
  bottom: 12px;
  margin: 0 auto;
  width: max-content;
  padding: 8px 12px;
  border-radius: 999px;
  background: #1d1d1f;
  color: #ffffff;
  font-size: 12px;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.18);
}
</style>
