import { NewWork } from '@/components/NewWork';
import { NOVEL_TYPES } from '@/lib/types';

/** The kind of work is part of the address, so that Back leads to the choice again. */
export default async function NewWorkPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type } = await searchParams;
  return <NewWork type={NOVEL_TYPES.find((name) => name === type)} />;
}
