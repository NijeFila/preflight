FROM denoland/deno:2.1.4

WORKDIR /app

COPY deno.json main.ts ./
RUN deno cache main.ts

EXPOSE 8000

USER deno

CMD ["deno", "run", "--allow-net", "--allow-env", "main.ts"]
