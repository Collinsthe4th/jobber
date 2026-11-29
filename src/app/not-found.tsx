import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <h1 className="text-xl font-bold">Not found</h1>
      <p className="mt-2 text-sm text-stone-600">This page does not exist, or it belongs to another account.</p>
      <Link href="/jobs" className="btn mt-6">Back to jobs</Link>
    </div>
  );
}
