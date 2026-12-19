const OWN_CODE =
  /^(archive_[a-z_]+(:[A-Z_]+)?|invalid_archive_key|missing_archive_object)$/;
const PROVIDER_NAME = /^[A-Za-z][A-Za-z0-9]{0,63}$/;

// Returns a code that is safe to print: one of our own archive_* messages, or
// the exception class name an SDK gives (such as AccessDenied). Never the
// message of a provider error, which can carry payloads or request details.
export function archiveErrorCode(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown';
  if (OWN_CODE.test(error.message)) return error.message;
  if (error.name !== 'Error' && PROVIDER_NAME.test(error.name))
    return error.name;
  return 'unknown';
}
