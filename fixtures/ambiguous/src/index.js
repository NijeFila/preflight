function slugify(text) {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatNote(note) {
  const title = note.title || 'Untitled';
  const created = new Date(note.createdAt).toISOString().slice(0, 10);
  return `${title} (${created})`;
}

function sortByDate(notes) {
  return [...notes].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

module.exports = { slugify, formatNote, sortByDate };
