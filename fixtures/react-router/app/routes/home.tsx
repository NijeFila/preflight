import type { Route } from './+types/home';

export async function loader() {
  const response = await fetch(`${process.env.NOTES_API_URL}/notes`);
  return { notes: (await response.json()) as { id: string; title: string }[] };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <ul>
      {loaderData.notes.map((note) => (
        <li key={note.id}>{note.title}</li>
      ))}
    </ul>
  );
}
