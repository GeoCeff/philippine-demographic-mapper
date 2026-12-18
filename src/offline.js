"use strict";

// Keeps the app and its main map usable without a connection. Only the published site registers it.
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
