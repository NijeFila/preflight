import { Link, Outlet } from 'react-router'

export default function App() {
  return (
    <div className="shell">
      <header>
        <strong>Trail Notes</strong>
        <nav>
          <Link to="/">Home</Link>
          <Link to="/about">About</Link>
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  )
}
