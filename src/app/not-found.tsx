import Link from "next/link";

export default function NotFound() {
  return (
    <div className="wrap section">
      <h1>That page is not here.</h1>
      <p>
        <Link href="/">Back home</Link>
      </p>
    </div>
  );
}
