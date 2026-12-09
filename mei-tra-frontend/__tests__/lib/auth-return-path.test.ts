import { safeAuthReturnPath } from "@/lib/auth-return-path";
it.each(["/support/admin", "/profile?edit=game-log-learning", "/rooms"])(
  "keeps local destinations: %s",
  (path) => {
    expect(safeAuthReturnPath(path)).toBe(path);
  },
);
it.each([
  null,
  undefined,
  ["//external.example"],
  "",
  "https://external.example",
  "//external.example",
  "/\\external.example",
  "/\texternal.example",
])("rejects invalid destinations: %s", (path) => {
  expect(safeAuthReturnPath(path)).toBe("/");
});
