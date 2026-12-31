/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const root = path.resolve(__dirname, "../src");
const cache = new Map();
function load(filename) {
  if (cache.has(filename)) return cache.get(filename).exports;
  const loaded = { exports: {} }; cache.set(filename, loaded);
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const localRequire = (specifier) => {
    if (specifier.startsWith("@/") || specifier.startsWith(".")) {
      const base = specifier.startsWith("@/") ? path.join(root, specifier.slice(2)) : path.resolve(path.dirname(filename), specifier);
      return load([base, `${base}.ts`, `${base}.tsx`].find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()));
    }
    return require(specifier);
  };
  new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);
  return loaded.exports;
}

test("required change password keeps its three fields and an exit without a bypass", () => {
  const { AuthProvider } = load(path.join(root, "context/auth-provider.tsx"));
  const { ChangePasswordModal } = load(path.join(root, "components/auth/change-password-modal.tsx"));
  const html = renderToStaticMarkup(React.createElement(AuthProvider, null,
    React.createElement(ChangePasswordModal, { required: true, onClose: () => {}, onLogout: async () => {} })));
  assert.match(html, /Current Password/);
  assert.match(html, /New Password/);
  assert.match(html, /Confirm New Password/);
  assert.match(html, /Sign Out/);
  assert.doesNotMatch(html, />Cancel</);
  assert.doesNotMatch(html, /aria-label="Tutup modal"/);
  assert.equal((html.match(/aria-label="Tampilkan password"/g) ?? []).length, 3);
});

test("Superadmin reset form targets the selected user without asking for the old password", () => {
  const { ResetPasswordModal } = load(path.join(root, "app/(system)/users/components/reset-password-modal.tsx"));
  const html = renderToStaticMarkup(React.createElement(ResetPasswordModal, {
    user: { id: "u-1", name: "User One", email: "user@example.test", role: "QC", status: "Active", lastActive: "Never" },
    onClose: () => {}, onSave: async () => {},
  }));
  assert.match(html, /User One \/ user@example\.test/);
  assert.match(html, /Confirm New Password/);
  assert.doesNotMatch(html, /Current Password/);
  assert.equal((html.match(/aria-label="Tampilkan password"/g) ?? []).length, 2);
});

test("User Management exposes reset only when its authorized handler is provided", () => {
  const { UserTable } = load(path.join(root, "app/(system)/users/components/user-table.tsx"));
  const user = { id: "u-1", name: "User One", email: "user@example.test", role: "QC", status: "Active", lastActive: "Never" };
  const authorized = renderToStaticMarkup(React.createElement(UserTable, {
    users: [user], onEdit: () => {}, onDelete: () => {}, onResetPassword: () => {},
  }));
  const restricted = renderToStaticMarkup(React.createElement(UserTable, {
    users: [user], onEdit: () => {}, onDelete: () => {},
  }));
  assert.match(authorized, /Reset password for User One/);
  assert.doesNotMatch(restricted, /Reset password for User One/);
});
