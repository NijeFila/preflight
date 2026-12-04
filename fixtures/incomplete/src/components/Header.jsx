export default function Header({ title }) {
  return (
    <header className="app-header">
      <h1>{title}</h1>
      <nav>
        <a href="/">Shop</a>
        <a href="/service">Service</a>
        <a href="/contact">Contact</a>
      </nav>
    </header>
  );
}
