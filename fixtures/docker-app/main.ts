const port = Number(Deno.env.get("PORT") ?? "8000");

Deno.serve({ port }, (req: Request) => {
  const url = new URL(req.url);

  if (url.pathname === "/health") {
    return Response.json({ status: "ok" });
  }

  return new Response("Hello from Deno\n");
});
