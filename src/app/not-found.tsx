import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md py-24 text-center">
      <p className="text-accent text-xs font-semibold tracking-widest uppercase">404</p>
      <h1 className="mt-2 text-2xl font-semibold">Page not found</h1>
      <p className="text-muted-foreground mt-2 text-sm">
        The page you are looking for does not exist or is no longer available.
      </p>
      <Link href="/" className="text-navy-600 mt-6 inline-block text-sm hover:underline">
        Go to the home page
      </Link>
    </main>
  );
}
