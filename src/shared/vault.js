export async function loadVault() {
  const data = await chrome.storage.local.get({ vault: [] })
  return Array.isArray(data.vault) ? data.vault : []
}

export async function saveVault(vault) {
  await chrome.storage.local.set({ vault })
}

export function normalizeHostname(value) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  try {
    const url = raw.includes('://') ? new URL(raw) : new URL(`https://${raw}`)
    return url.hostname
  }
  catch {
    return raw.replace(/\/.*$/, '')
  }
}
