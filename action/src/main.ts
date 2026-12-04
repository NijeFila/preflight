import { runAction } from './run.js';

process.exitCode = await runAction({
  env: process.env,
  stdout: (text) => process.stdout.write(text),
});
