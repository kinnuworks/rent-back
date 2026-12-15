// No network on the phone shows up as a raw Java or fetch error; say it plainly instead.
const OFFLINE = /UnknownHostException|Unable to resolve host|Network request failed|ENOTFOUND|ECONNREFUSED|timed? ?out/i

export function formatError(error: unknown) {
  if (error instanceof Error) {
    return OFFLINE.test(error.message) ? 'No connection to the network right now. Check your internet and tap Check to try again.' : error.message
  }
  if (error && typeof error === 'object' && 'message' in error) {
    return String(error.message)
  }
  if (typeof error === 'string' && error.trim().length > 0) {
    return error
  }
  return 'Unknown error occurred'
}
