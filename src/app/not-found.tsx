export default function NotFound() {
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", textAlign: "center", padding: 24 }}>
      <div>
        <h1 style={{ fontSize: 28 }}>Lost your way?</h1>
        <p style={{ color: "#b3b3b3" }}>This page isn’t on Fiveshare.</p>
        <a href="/" style={{ display: "inline-block", marginTop: 12, background: "#FE9301", color: "#111", padding: "12px 20px", borderRadius: 6, fontWeight: 800, textDecoration: "none" }}>Fiveshare Home</a>
      </div>
    </main>
  );
}
