import { notFound } from 'next/navigation';
import { isKnownConsolePath } from '../config/known-route';
export { ConsoleApp } from './console-app';

/** The persistent layout owns the interactive shell; routes supply navigation and the correct HTTP status. */
export async function ConsoleRoute({ params }: { params: Promise<{ screen?: string[] }> }) {
  const { screen = [] } = await params;
  if (!isKnownConsolePath('/' + screen.map(encodeURIComponent).join('/'))) notFound();
  return null;
}
