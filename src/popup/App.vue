<script setup>
import { computed, onMounted, ref } from "vue";
import { loadVault } from "@/shared/vault";

const activeHost = ref("");
const vault = ref([]);
const status = ref("");

const filteredEntries = computed(() => {
  if (!activeHost.value) return [];
  return vault.value.filter((item) => item.hostname === activeHost.value);
});

function getHostname(url) {
  if (!url) return "";
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function refresh() {
  vault.value = await loadVault();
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
    status.value = "未找到当前标签页";
    return;
  }
  status.value = "正在填充...";
  try {
    const response = await sendFillMessage(tab.id, entry);
    status.value = response?.ok ? "已填充" : response?.reason || "填充失败";
  } catch (error) {
    const message = String(error?.message || "");
    status.value = message
      ? `填充失败：${message}`
      : "填充失败，请刷新页面后重试";
  }
}

async function openSidePanel() {
  const tab = await getActiveTab();
  if (!tab?.id || !chrome.sidePanel?.open) return;
  await chrome.sidePanel.open({ tabId: tab.id });
}

onMounted(async () => {
  const tab = await getActiveTab();
  activeHost.value = getHostname(tab?.url);
  await refresh();
});
</script>

<template>
  <div class="shell">
    <header class="top">
      <div>
        <p class="eyebrow">本地快速填充</p>
        <h1>快速填充</h1>
        <p class="sub">凭据仅保存在本机，点击后才会填充。</p>
      </div>
      <button class="ghost" type="button" @click="openSidePanel">管理</button>
    </header>

    <section class="card">
      <div class="card-head">
        <div>
          <h2>当前站点</h2>
          <p class="muted">{{ activeHost || "未检测到当前站点" }}</p>
        </div>
        <span class="badge">手动填充</span>
      </div>
      <div v-if="filteredEntries.length" class="list">
        <div v-for="item in filteredEntries" :key="item.id" class="entry">
          <div>
            <div class="entry-title">{{ item.label }}</div>
            <div class="entry-sub">{{ item.username }}</div>
          </div>
          <button class="primary" type="button" @click="fillEntry(item)">
            填充
          </button>
        </div>
      </div>
      <div v-else class="empty">当前站点暂无保存的账号。</div>
    </section>

    <p v-if="status" class="status">{{ status }}</p>
  </div>
</template>

<style scoped>
.shell {
  display: grid;
  gap: 12px;
  animation: rise 420ms ease-out;
}

.top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.eyebrow {
  text-transform: uppercase;
  letter-spacing: 0.18em;
  font-size: 10px;
  color: var(--muted);
  margin: 0 0 6px;
}

h1 {
  font-size: 20px;
  margin: 0;
}

.sub {
  margin: 6px 0 0;
  color: var(--muted);
  font-size: 12px;
}

.card {
  background: var(--card);
  border: 1px solid var(--stroke);
  border-radius: 14px;
  padding: 12px;
  display: grid;
  gap: 10px;
  box-shadow: 0 8px 16px rgba(0, 0, 0, 0.08);
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

h2 {
  margin: 0;
  font-size: 13px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.muted {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}

.list {
  display: grid;
  gap: 10px;
}

.entry {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  background: var(--soft);
  border-radius: 12px;
  padding: 10px;
  border: 1px solid var(--stroke);
  align-items: center;
}

.entry-title {
  font-weight: 600;
  font-size: 13px;
}

.entry-sub {
  color: var(--muted);
  font-size: 12px;
}

button {
  border: none;
  border-radius: 10px;
  padding: 8px 12px;
  font: inherit;
  cursor: pointer;
}

button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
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

.empty {
  border: 1px dashed var(--stroke);
  border-radius: 12px;
  padding: 10px;
  color: var(--muted);
  background: var(--soft);
}

.badge {
  border-radius: 999px;
  padding: 4px 10px;
  background: var(--soft);
  color: var(--muted);
  font-size: 11px;
  border: 1px solid var(--stroke);
}

.status {
  margin: 0;
  font-size: 12px;
  color: var(--muted);
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
