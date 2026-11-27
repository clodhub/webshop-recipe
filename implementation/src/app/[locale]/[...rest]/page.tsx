import { notFound } from 'next/navigation';

// Any path no page answers shows the shop's own not-found page, in the visitor's language.
export default function UnknownPage() {
  notFound();
}
