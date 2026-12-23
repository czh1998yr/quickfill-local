import { defineManifest } from "@crxjs/vite-plugin";
import pkg from "./package.json";

export default defineManifest({
  manifest_version: 3,
  name: "QuickFill Local",
  version: pkg.version,
  icons: {
    48: "public/logo.png",
  },
  action: {
    default_icon: {
      48: "public/logo.png",
    },
    default_popup: "src/popup/index.html",
  },
  content_scripts: [
    {
      js: ["src/content/main.js"],
      matches: ["http://*/*", "https://*/*"],
    },
  ],
  permissions: ["storage", "activeTab", "sidePanel", "scripting"],
  host_permissions: ["http://*/*", "https://*/*"],
  side_panel: {
    default_path: "src/sidepanel/index.html",
  },
});
