/** ログイン後の移動先は同一サイト内の絶対パスに限定する。 */
export function safeAuthReturnPath(path?: unknown): string {
  if (
    typeof path !== "string" ||
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("\\") ||
    /[\u0000-\u0020\u007f]/.test(path)
  )
    return "/";
  return path;
}
