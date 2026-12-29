// Requests to the server. Reports when the server wants a password, so the app can ask for it in one place.

export async function request(path, options) {
  const response = await fetch(path, options);
  if (response.status === 401) window.dispatchEvent(new Event("locked"));
  return response;
}

export const postJson = (path, value) => request(path, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(value),
  signal: AbortSignal.timeout(10000),
});
