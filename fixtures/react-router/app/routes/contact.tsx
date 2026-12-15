import { Form } from 'react-router';
import type { Route } from './+types/contact';

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  await fetch(`${process.env.NOTES_API_URL}/messages`, {
    method: 'POST',
    body: JSON.stringify({ message: form.get('message') }),
  });
  return { sent: true };
}

export default function Contact({ actionData }: Route.ComponentProps) {
  return actionData?.sent ? (
    <p>Thank you.</p>
  ) : (
    <Form method="post">
      <textarea name="message" />
      <button type="submit">Send</button>
    </Form>
  );
}
