// Link previews for shared milestones (/m/:slug). WhatsApp, X, LinkedIn and
// others don't run the app's JavaScript, so this sends them the app page
// with the milestone's title and picture filled in. People get the same page
// and the app takes over as usual.
const API = (process.env.VITE_API_URL || "https://becoming-zjo8.onrender.com").replace(/\/$/, "");

const escape = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function withPreview(html, share, url) {
  const title = share ? share.preview.title : "A milestone on Becoming";
  const description = share ? share.preview.description : "Name the person you want to become. Becoming maps the path and walks it with you.";
  const tags = [
    `<meta property="og:type" content="article" />`,
    `<meta property="og:site_name" content="Becoming" />`,
    `<meta property="og:title" content="${escape(title)}" />`,
    `<meta property="og:description" content="${escape(description)}" />`,
    `<meta property="og:url" content="${escape(url)}" />`,
    `<meta name="twitter:title" content="${escape(title)}" />`,
    `<meta name="twitter:description" content="${escape(description)}" />`,
  ];
  if (share?.image_url) {
    tags.push(
      `<meta property="og:image" content="${escape(share.image_url)}" />`,
      `<meta property="og:image:width" content="1080" />`,
      `<meta property="og:image:height" content="1080" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:image" content="${escape(share.image_url)}" />`
    );
  } else {
    tags.push(`<meta name="twitter:card" content="summary" />`);
  }
  return html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escape(title)} · Becoming</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${escape(description)}" />`)
    .replace("</head>", `    ${tags.join("\n    ")}\n  </head>`);
}

export default async function handler(req, res) {
  const slug = String(req.query.slug || "").replace(/[^\w-]/g, "").slice(0, 40);
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const origin = `https://${host}`;
  const page = await fetch(`${origin}/index.html`);
  let html = await page.text();
  let share = null;
  try {
    const response = await fetch(`${API}/api/shares/public/${slug}`, { signal: AbortSignal.timeout(7000) });
    if (response.ok) share = await response.json();
  } catch {
    // The API is slow to wake up or the link is off: send the plain page.
  }
  html = withPreview(html, share, `${origin}/m/${slug}`);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", share ? "public, max-age=0, s-maxage=300" : "no-store");
  res.status(200).send(html);
}
