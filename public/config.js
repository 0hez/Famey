/* CreatorHub config. Same-origin by default: the Render server serves both this site and the API at /api.
   To host the website on GitHub Pages instead, set window.CREATORHUB_API_BASE before this file loads
   (for example "https://your-app.onrender.com/api"). */
window.CREATORHUB_CONFIG = {
  apiBase: window.CREATORHUB_API_BASE || (location.origin + "/api"),
  publishableKey: "public"
};
