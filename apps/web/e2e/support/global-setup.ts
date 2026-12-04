import { writeFixtureZips } from './fixtures';

export default async function globalSetup(): Promise<void> {
  await writeFixtureZips();
}
