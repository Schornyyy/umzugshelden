/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS-Vorlader für Node */
// Für Skripte außerhalb von Next: "server-only" durch ein leeres Modul ersetzen.
const Module = require("node:module");
const path = require("node:path");

const empty = path.join(process.cwd(), "node_modules/next/dist/compiled/server-only/empty.js");
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return request === "server-only" ? empty : resolve.call(this, request, ...rest);
};
