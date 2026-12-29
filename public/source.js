// Stands in for the script of a source while the server has none, see downloads.py. A source exports the same.
export const GERMAN = {};

export function addToPage() {
  document.body.classList.add("no-source");
}

export const connectSource = () => () => {};
