// Vercel entry: vercel.json rewrites every request here, so the Express app in dist/
// runs as one Node function. Built once per instance and reused while the instance is warm.
import { createApp } from "../dist/app.js";
import { loadConfig } from "../dist/config.js";

let appPromise;

function getApp() {
  if (!appPromise) {
    appPromise = createApp(loadConfig())
      .then(({ app }) => app)
      .catch((error) => {
        appPromise = undefined;
        throw error;
      });
  }
  return appPromise;
}

export default async function handler(req, res) {
  try {
    const app = await getApp();
    app(req, res);
  } catch (error) {
    console.error("[boot] API failed to start", error);
    if (res.headersSent) return;
    res.statusCode = 500;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: { code: "INTERNAL", message: "The API could not start. Check the function logs." } }));
  }
}
